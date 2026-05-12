# graded.me — Reddit OAuth Integration

This repository contains the Reddit OAuth integration for [graded.me](https://graded.me), submitted for review under Reddit's Responsible Builder Policy.

---

## What is graded.me?

graded.me is a portable reputation platform for trading card game (TCG) collectors and traders. The TCG hobby — Pokémon, Magic: The Gathering, and similar — is largely peer-to-peer. Buyers and sellers trade on Discord, Reddit, TCGPlayer, eBay, and in person at conventions, but reputation is siloed: an eBay seller rating means nothing on Reddit, and a Discord vouch channel is invisible everywhere else.

graded.me aggregates verified signals from platforms a trader already uses into a single public profile. Traders share a link to their graded.me profile when initiating trades so counterparties can assess trustworthiness before committing.

**graded.me is not a marketplace.** We do not facilitate transactions, hold funds, or escrow goods. We display reputation data only.

---

## Why Reddit?

Reddit's r/[TCG] communities (e.g. r/pkmntcgtrades, r/magiccardmarket) are active peer-to-peer trading hubs. Many traders already build reputation there through post history and community vouches. Reddit account age is a meaningful signal: a long-standing, active account is meaningfully less likely to be a throwaway scam account than a week-old one.

Linking Reddit allows a graded.me user to voluntarily surface their Reddit username and account tenure on their public profile, giving trade counterparties one more verified data point.

---

## Requested scope: `identity`

We request **only the `identity` scope**.

| Field | Source | How it's used |
|---|---|---|
| `name` | `GET /api/v1/me` | Displayed on user's public graded.me profile as their verified Reddit username |
| `created_utc` | `GET /api/v1/me` | Derived into an account age label (e.g. "3 years") shown on profile. Raw timestamp is stored internally to recompute the label as time passes. |

**We do not access, store, or display:**
- Post history, comment history, or karma score
- Subreddit memberships
- Private messages or inbox
- Vote records
- Any content the user has created

---

## Data handling

- **Storage:** Reddit username and account creation timestamp are stored in our database, associated with the user's graded.me profile. The OAuth refresh token is encrypted at rest (AES-256-GCM).
- **Display:** Username and derived account age label appear on the user's public graded.me profile page. Nothing else.
- **Retention:** Data is deleted when the user disconnects their Reddit account from graded.me, or when they delete their graded.me account entirely.
- **No resale:** We do not sell, share, or monetize Reddit data. It is used exclusively to populate the user's own public profile.
- **No scraping:** All data is fetched via the official Reddit OAuth API with a valid access token obtained through user consent. We do not scrape Reddit pages or use unofficial endpoints.

---

## OAuth flow

```
User clicks "Connect Reddit" on their graded.me profile
  → GET /auth/reddit
    Redirects to https://www.reddit.com/api/v1/authorize
    scope=identity, duration=permanent, response_type=code
  → User approves on Reddit
  → Reddit redirects to https://api.graded.me/auth/reddit/callback?code=...
  → Server exchanges code for access + refresh tokens
  → Server calls GET https://oauth.reddit.com/api/v1/me
  → Stores: name, created_utc, encrypted refresh token
  → User is redirected back to their graded.me profile
```

Tokens are refreshed on a daily background cron. On `invalid_grant` (revocation), the linked account row is deleted and the user is prompted to reconnect.

Users can disconnect their Reddit account at any time from their graded.me profile settings, which deletes the stored username, timestamp, and refresh token.

---

## Code

- [`src/routes/auth.ts`](src/routes/auth.ts) — OAuth redirect and callback routes
- [`src/services/reddit.ts`](src/services/reddit.ts) — Token exchange, user info fetch, refresh logic
- [`.env.example`](.env.example) — Required environment variables

---

## Tech stack

- Node.js + TypeScript
- Fastify (HTTP framework)
- Prisma (database ORM)
- AES-256-GCM for refresh token encryption at rest

---

## Contact

**Project:** graded.me  
**Operator:** Graded LLC (Illinois)  
**Email:** hello@graded.me  
**Live site:** https://graded.me
