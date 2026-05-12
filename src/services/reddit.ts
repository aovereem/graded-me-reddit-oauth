import crypto from 'crypto'

const REDDIT_TOKEN_URL = 'https://www.reddit.com/api/v1/access_token'
const REDDIT_ME_URL = 'https://oauth.reddit.com/api/v1/me'

// User-Agent required by Reddit API policy: platform:app_id:version (by /u/username)
const USER_AGENT = 'web:graded.me:v1.0 (by /u/gradedme)'

export interface RedditUserInfo {
  username: string
  createdUtc: number  // Unix timestamp — stored to recompute age label as time passes
}

export interface TokenResponse {
  accessToken: string
  refreshToken: string
}

// Exchange authorization code for tokens
export async function exchangeCode(
  code: string,
  redirectUri: string,
  clientId: string,
  clientSecret: string,
): Promise<TokenResponse> {
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')
  const res = await fetch(REDDIT_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': USER_AGENT,
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    }),
  })

  if (!res.ok) throw new Error(`Reddit token exchange failed: ${res.status}`)
  const data = await res.json() as { access_token: string; refresh_token: string }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
  }
}

// Fetch user identity — only name and created_utc are used
export async function fetchUserInfo(accessToken: string): Promise<RedditUserInfo> {
  const res = await fetch(REDDIT_ME_URL, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'User-Agent': USER_AGENT,
    },
  })

  if (!res.ok) throw new Error(`Reddit /me failed: ${res.status}`)
  const data = await res.json() as { name: string; created_utc: number }

  return {
    username: data.name,
    createdUtc: data.created_utc,
  }
}

// Refresh an expired access token using the stored refresh token
// Returns null if the token has been revoked (hard failure — caller should delete the linked account)
export async function refreshAccessToken(
  refreshToken: string,
  clientId: string,
  clientSecret: string,
): Promise<string | null> {
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')
  const res = await fetch(REDDIT_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': USER_AGENT,
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  })

  if (res.status === 400 || res.status === 401) {
    // Hard revocation — token is gone, linked account should be removed
    return null
  }

  if (!res.ok) throw new Error(`Reddit token refresh failed: ${res.status}`)
  const data = await res.json() as { access_token: string }
  return data.access_token
}

// AES-256-GCM encryption for refresh token storage at rest
const ALGORITHM = 'aes-256-gcm'

export function encryptToken(plaintext: string, keyHex: string): string {
  const key = Buffer.from(keyHex, 'hex')
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, encrypted]).toString('base64')
}

export function decryptToken(ciphertext: string, keyHex: string): string {
  const key = Buffer.from(keyHex, 'hex')
  const buf = Buffer.from(ciphertext, 'base64')
  const iv = buf.subarray(0, 12)
  const tag = buf.subarray(12, 28)
  const encrypted = buf.subarray(28)
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(tag)
  return decipher.update(encrypted) + decipher.final('utf8')
}
