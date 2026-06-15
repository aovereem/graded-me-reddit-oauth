import type { FastifyInstance } from 'fastify'
import crypto from 'crypto'
import {
  exchangeCode, fetchUserInfo, encryptToken,
} from '../services/reddit.js'

const REDDIT_AUTH_URL = 'https://www.reddit.com/api/v1/authorize'
const SCOPE = 'identity'

export default async function redditAuthRoutes(app: FastifyInstance) {

  // Step 1 — redirect user to Reddit consent screen
  app.get('/auth/reddit', async (req, reply) => {
    // CSRF protection: random state token stored in Redis, verified on callback
    const state = crypto.randomBytes(16).toString('hex')
    await app.redis.set(`reddit:state:${state}`, '1', 'EX', 600)

    const params = new URLSearchParams({
      client_id:     process.env.REDDIT_CLIENT_ID!,
      response_type: 'code',
      state,
      redirect_uri:  process.env.REDDIT_REDIRECT_URI!,
      duration:      'permanent',  // refresh token lets a daily cron re-check the link is still authorized (revocation/deletion detection) — same identity check, no extra data
      scope:         SCOPE,
    })

    return reply.redirect(`${REDDIT_AUTH_URL}?${params}`)
  })

  // Step 2 — Reddit redirects back with authorization code
  app.get('/auth/reddit/callback', async (req, reply) => {
    const { code, state, error } = req.query as Record<string, string>

    // User declined — send them back to their profile without linking
    if (error === 'access_denied') {
      return reply.redirect(`${process.env.FRONTEND_URL}/profile`)
    }

    // Verify CSRF state token
    const valid = await app.redis.getdel(`reddit:state:${state}`)
    if (!valid) return reply.status(400).send({ error: 'Invalid state' })

    // Exchange code for tokens
    const { accessToken, refreshToken } = await exchangeCode(
      code,
      process.env.REDDIT_REDIRECT_URI!,
      process.env.REDDIT_CLIENT_ID!,
      process.env.REDDIT_CLIENT_SECRET!,
    )

    // Fetch the two fields we use: username and account creation date
    const { username, createdUtc } = await fetchUserInfo(accessToken)

    // Encrypt refresh token before storing
    const encryptedRefreshToken = encryptToken(refreshToken, process.env.TOKEN_KEY!)

    // Upsert so re-auth refreshes tokens in place without creating duplicates
    await app.prisma.linkedAccount.upsert({
      where: {
        userId_platform: { userId: req.user.id, platform: 'REDDIT' },
      },
      create: {
        userId:               req.user.id,
        platform:             'REDDIT',
        platformUsername:     username,
        verificationStatus:   'VERIFIED',
        verificationMethod:   'OAUTH',
        encryptedRefreshToken,
        // scoreData is LinkedAccount's generic per-platform JSON column (named for legacy reasons).
        // For Reddit it holds only createdUtc, used to render the display-only age label. Not a score input.
        scoreData: { createdUtc },
      },
      update: {
        platformUsername:     username,
        verificationStatus:   'VERIFIED',
        encryptedRefreshToken,
        scoreData: { createdUtc },
      },
    })

    // Linking a verified account earns a small fixed trust credit — identical for every platform,
    // awarded for the act of verifying, never derived from any Reddit value. Bust the cached score
    // so that credit shows. The Reddit username/age themselves are display-only and never scored.
    await app.redis.del(`score:v2:${req.user.id}`)

    return reply.redirect(`${process.env.FRONTEND_URL}/u/${req.user.slug}`)
  })
}
