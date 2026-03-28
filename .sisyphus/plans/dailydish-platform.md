# DailyDish Platform — Complete Build Plan

> **Generated**: 2026-03-28
> **Scope**: Complete SaaS platform — private culinary AI assistant per user
> **Developer**: Solo (sequential task ordering)
> **Testing**: Critical-path tests only (Vitest)
> **Deployment**: PR-based with staging, GitHub Actions CI/CD

---

## Architecture Overview

```
                        ┌─────────────────────────────────────┐
                        │       app.dailydish.com              │
                        │    Astro + SolidJS (CF Pages)        │
                        │  ┌──────────┐ ┌───────────────────┐  │
                        │  │ Landing/ │ │ Dashboard (SSR)    │  │
                        │  │ Marketing│ │ Chat, Inventory,   │  │
                        │  │ (static) │ │ Meal Plans, Settings│ │
                        │  └──────────┘ └───────────────────┘  │
                        └──────────────┬──────────────────────┘
                                       │ HTTPS (shared domain cookies)
                        ┌──────────────▼──────────────────────┐
                        │       api.dailydish.com              │
                        │    Bun + Hono (Fly.io — public)      │
                        │  ┌────────────────────────────────┐  │
                        │  │ Better Auth (/api/auth/**)      │  │
                        │  │ Agent Routing (SSE + POST)      │  │
                        │  │ Lemon Squeezy Webhooks          │  │
                        │  │ Cron Scheduler (staggered)      │  │
                        │  │ Deletion State Machine          │  │
                        │  │ Provisioning Pipeline           │  │
                        │  └────────────┬───────────────────┘  │
                        └───────────────┼──────────────────────┘
                     ┌──────────────────┼──────────────────┐
                     │                  │                  │
              ┌──────▼─────┐   ┌───────▼────────┐  ┌─────▼──────────┐
              │ Neon Postgres│   │ Fly.io Private  │  │ External APIs  │
              │ + pgvector   │   │ Network         │  │                │
              │              │   │ (.internal DNS) │  │ • Resend       │
              │ • users      │   │                 │  │ • Lemon Squeezy│
              │ • sessions   │   │ agent-1.internal│  │ • Fly Machines │
              │ • accounts   │   │ agent-2.internal│  └────────────────┘
              │ • onboarding │   │ agent-N.internal│
              │ • payments   │   │                 │
              │ • deletions  │   │ Each agent:     │
              └──────────────┘   │ ZeroClaw binary │
                                 │ + SQLite memory │
                                 │ + Fly Volume    │
                                 └─────────────────┘
```

---

## Finalized Tech Stack

| Component | Technology | Hosting | Notes |
|-----------|-----------|---------|-------|
| Frontend | Astro + SolidJS | Cloudflare Pages | `@astrojs/cloudflare` adapter, SSR hybrid |
| API Gateway | Bun + Hono | Fly.io (public IP) | Single public backend entry point |
| Auth | Better Auth | Runs on Hono | JWT plugin, Drizzle adapter, OAuth (Google/GitHub) |
| Database | Neon PostgreSQL + pgvector | Neon (managed) | Shared tables + RLS, NOT schema-per-user |
| ORM | Drizzle | — | Type-safe, Better Auth compatible |
| Agent Framework | ZeroClaw | Fly.io Machines (private) | SQLite memory on Fly Volumes |
| Payments | Lemon Squeezy | — | MoR, webhook-driven provisioning |
| Email | Resend | — | Batch API for bulk sends |
| IaC | Pulumi (TypeScript) | — | Static infra only |
| Monorepo | Turborepo + bun | — | `apps/` + `packages/` structure |
| CI/CD | GitHub Actions | — | PR-based, staging + production |
| Real-time | SSE (agent→user) + POST (user→agent) | — | No WebSocket — simpler, Fly auto-start compatible |

---

## Key Decisions Log

| # | Decision | Rationale |
|---|----------|-----------|
| 1 | Shared tables + RLS over schema-per-user | Schema-per-user causes Postgres catalog bloat at 1000+ users. RLS is SaaS standard. |
| 2 | SQLite on Fly Volumes for agent memory | ZeroClaw's documented memory backends are Markdown and SQLite. No confirmed Neon backend. Local SQLite avoids cross-network latency. |
| 3 | SSE + POST over WebSocket | WebSocket upgrade may fail during Fly auto-start machine boot. SSE works over standard HTTP. Chat is primarily agent→user streaming. |
| 4 | Split welcome flow | Instant branded welcome email + async grocery list when agent ready. Avoids 10-min SLA race condition. |
| 5 | Shared parent domain | `app.dailydish.com` + `api.dailydish.com` required for Better Auth cookies (Safari ITP). |
| 6 | Webhook-only provisioning | Never provision on Lemon Squeezy redirect. Only on `subscription_created` webhook. |
| 7 | Staggered cron batching | 1000 simultaneous agent wake-ups would spike costs and hit Resend rate limits. Batch 50 every 30s. |
| 8 | Idempotent deletion state machine | Hard delete spans 4+ services (Neon, Fly, Lemon Squeezy, Resend). State machine with retry handles partial failures. |
| 9 | Retry + manual fallback for provisioning | If Fly Machines API fails 3x, mark `provisioning_failed`, email user and admin. User can retry from dashboard. |
| 10 | `locals.runtime.env` not `process.env` | Cloudflare Pages runs V8 isolates, not Node.js. `process.env` doesn't exist. |

---

## Monorepo Structure

```
dailydish2/
├── apps/
│   ├── web/                    # Astro + SolidJS (Cloudflare Pages)
│   │   ├── src/
│   │   │   ├── components/     # SolidJS island components
│   │   │   ├── layouts/        # Astro layouts
│   │   │   ├── pages/          # Astro pages (file-based routing)
│   │   │   │   ├── index.astro           # Landing page
│   │   │   │   ├── pricing.astro         # Pricing page
│   │   │   │   ├── login.astro           # Login page
│   │   │   │   ├── signup.astro          # Signup page
│   │   │   │   ├── onboarding.astro      # Post-payment quiz
│   │   │   │   └── dashboard/
│   │   │   │       ├── index.astro       # Dashboard home
│   │   │   │       ├── chat.astro        # Chat with agent
│   │   │   │       ├── inventory.astro   # Kitchen inventory
│   │   │   │       ├── meals.astro       # Meal plans
│   │   │   │       ├── payments.astro    # Payment history
│   │   │   │       └── settings.astro    # Account settings + delete
│   │   │   ├── lib/
│   │   │   │   ├── auth-client.ts        # Better Auth SolidJS client
│   │   │   │   └── api.ts                # API client (fetch wrapper)
│   │   │   └── styles/
│   │   ├── astro.config.mjs
│   │   ├── wrangler.toml                 # CF Pages config
│   │   └── package.json
│   │
│   ├── api/                    # Bun + Hono (Fly.io)
│   │   ├── src/
│   │   │   ├── index.ts                  # Hono app entry
│   │   │   ├── middleware/
│   │   │   │   ├── cors.ts               # CORS (before auth)
│   │   │   │   ├── auth.ts               # JWT verification middleware
│   │   │   │   └── rate-limit.ts         # Rate limiting
│   │   │   ├── routes/
│   │   │   │   ├── auth.ts               # Better Auth mount (/api/auth/**)
│   │   │   │   ├── agent.ts              # Agent routing (SSE + POST)
│   │   │   │   ├── onboarding.ts         # Onboarding quiz submission
│   │   │   │   ├── inventory.ts          # Manual inventory CRUD
│   │   │   │   ├── meals.ts              # Meal plan endpoints
│   │   │   │   ├── payments.ts           # Lemon Squeezy webhooks
│   │   │   │   ├── account.ts            # Account settings + deletion
│   │   │   │   └── health.ts             # Health check
│   │   │   ├── services/
│   │   │   │   ├── agent-provisioner.ts  # Fly Machines API wrapper
│   │   │   │   ├── agent-router.ts       # Routes messages to .internal
│   │   │   │   ├── cron.ts               # Staggered cron scheduler
│   │   │   │   ├── deletion.ts           # Deletion state machine
│   │   │   │   └── email.ts              # Resend wrapper
│   │   │   └── lib/
│   │   │       ├── auth.ts               # Better Auth server config
│   │   │       ├── db.ts                 # Drizzle + Neon connection
│   │   │       └── fly.ts                # Fly Machines API client
│   │   ├── fly.toml                      # Fly deployment config
│   │   └── package.json
│   │
│   └── agent-image/            # ZeroClaw Docker image (Fly.io private)
│       ├── Dockerfile                    # ZeroClaw binary + config
│       ├── config.toml                   # ZeroClaw configuration
│       ├── identity.md                   # Agent identity (culinary expert)
│       ├── soul.md                       # Agent personality/tone
│       ├── AGENTS.md                     # Agent capabilities
│       ├── tools/
│       │   ├── send-email.toml           # Resend email tool config
│       │   └── memory.toml               # Memory tool config
│       ├── fly.toml                      # Fly config (NO public IP)
│       └── package.json
│
├── packages/
│   ├── db/                     # Shared database package
│   │   ├── src/
│   │   │   ├── schema.ts                 # Drizzle schema (all tables)
│   │   │   ├── rls.ts                    # RLS policy definitions
│   │   │   ├── connection.ts             # Neon connection pool
│   │   │   ├── migrations/               # Drizzle migrations
│   │   │   └── index.ts                  # Public exports
│   │   ├── drizzle.config.ts
│   │   ├── vitest.config.ts
│   │   └── package.json
│   │
│   ├── auth/                   # Shared auth configuration
│   │   ├── src/
│   │   │   ├── server.ts                 # Better Auth server config
│   │   │   ├── client.ts                 # Better Auth client config
│   │   │   └── index.ts
│   │   └── package.json
│   │
│   └── shared/                 # Shared types and constants
│       ├── src/
│       │   ├── types.ts                  # Shared TypeScript types
│       │   ├── constants.ts              # App-wide constants
│       │   ├── validators.ts             # Zod schemas (shared validation)
│       │   └── index.ts
│       └── package.json
│
├── infrastructure/             # Pulumi IaC
│   ├── index.ts                          # Pulumi program
│   ├── Pulumi.yaml
│   ├── Pulumi.staging.yaml
│   └── Pulumi.production.yaml
│
├── .github/
│   └── workflows/
│       ├── ci.yml                        # Lint + test on PR
│       ├── deploy-staging.yml            # Deploy to staging on merge
│       └── deploy-production.yml         # Deploy to production (manual)
│
├── turbo.json                  # Turborepo config
├── package.json                # Root workspace (bun)
├── tsconfig.json               # Root TypeScript config
├── .env.example                # Environment variable template
└── .gitignore
```

---

## Database Schema (Shared Tables + RLS)

```sql
-- All tenant-scoped tables include user_id column + RLS policy
-- RLS policy: WHERE user_id = current_setting('app.current_user_id')

users (
  id TEXT PRIMARY KEY,           -- Better Auth managed
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  image TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP,
  -- DailyDish-specific fields
  deletion_status TEXT DEFAULT 'active',  -- active | pending_deletion | deleting | deleted
  deletion_requested_at TIMESTAMP,
  fly_machine_id TEXT,                     -- Fly Machine ID for this user's agent
  fly_machine_status TEXT DEFAULT 'none',  -- none | provisioning | active | provisioning_failed | destroyed
  onboarding_completed BOOLEAN DEFAULT FALSE
)

-- Better Auth managed tables
sessions (id, user_id, token, expires_at, ...)
accounts (id, user_id, provider, provider_account_id, ...)
verifications (id, identifier, value, expires_at, ...)

-- DailyDish domain tables (all have user_id + RLS)
onboarding_profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  location TEXT NOT NULL,               -- "Melbourne, Australia"
  dietary_culture TEXT NOT NULL,        -- "Mediterranean", "South Asian", etc.
  dietary_restrictions TEXT[],          -- ["vegetarian", "gluten-free"]
  household_size INTEGER DEFAULT 1,
  health_goals TEXT,                    -- "weight-loss", "muscle-gain", "general"
  macro_targets JSONB,                 -- {protein: 150, carbs: 200, fat: 60}
  measurement_system TEXT DEFAULT 'metric',  -- metric | imperial
  created_at TIMESTAMP DEFAULT NOW()
)

payment_records (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  lemon_squeezy_subscription_id TEXT UNIQUE,
  lemon_squeezy_customer_id TEXT,
  status TEXT NOT NULL,                 -- active | cancelled | paused | past_due
  plan TEXT NOT NULL,
  current_period_end TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP
)

deletion_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending',  -- pending | neon_cleaned | fly_destroyed | subscription_cancelled | completed | failed
  last_step_completed TEXT,
  retry_count INTEGER DEFAULT 0,
  last_error TEXT,
  scheduled_deletion_at TIMESTAMP NOT NULL,
  email_day0_sent BOOLEAN DEFAULT FALSE,
  email_day7_sent BOOLEAN DEFAULT FALSE,
  email_day13_sent BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP
)
```

---

## Conventions & Patterns

### Middleware Order (Hono)
```
1. CORS middleware (credentials: true, origin: app.dailydish.com)
2. Rate limiting middleware
3. Better Auth routes (/api/auth/** — no JWT required)
4. JWT verification middleware (all other routes)
5. Route handlers
```

### Environment Variables
- **Cloudflare Pages (Astro)**: Access via `locals.runtime.env.VAR_NAME` — NEVER `process.env`
- **Fly.io (Hono)**: Access via `process.env` (Bun runtime supports it)
- **Enforced**: ESLint rule or grep check in CI to prevent `process.env` in `apps/web/`

### Commit Convention
```
feat(scope): description    — new feature
fix(scope): description     — bug fix
chore(scope): description   — tooling, config
test(scope): description    — tests only

Scopes: monorepo, db, auth, api, web, agent, infra, payments, email, ci
```

### Agent System Prompt Template
```markdown
You are the personal culinary assistant for {user_name}.

## Location & Season
- Location: {location}
- Current Season: {computed_season}
- Measurement System: {measurement_system}

## Dietary Profile
- Dietary Culture: {dietary_culture}
- Restrictions: {dietary_restrictions}
- Household Size: {household_size}
- Health Goals: {health_goals}
- Daily Targets: {macro_targets}

## Rules
- You are a strict, expert culinary and kitchen management AI.
- Your ONLY purpose is to manage the user's kitchen inventory and provide meal plans.
- If the user asks about programming, politics, or anything outside food, politely decline.
- Prioritize local, seasonal ingredients.
- Suggest meals appropriate for the current weather/season.
- Use {measurement_system} measurements exclusively.
```

### Deletion State Machine
```
active → pending_deletion (user clicks delete, Day 0 email sent)
         │
         ├── [Day 7] → send reminder email
         ├── [Day 13] → send final warning email
         ├── [User cancels] → back to active
         │
         └── [Day 14] → deleting
                         ├── Step 1: Delete user data from Neon (cascade)
                         ├── Step 2: Destroy Fly Machine + Volume
                         ├── Step 3: Cancel Lemon Squeezy subscription
                         └── Step 4: Mark as 'deleted' → completed
                         
         On any step failure: increment retry_count, log error, retry on next cron tick
```

### Cron Schedule (Staggered)
```
06:00 daily  — Meal plan generation (batch 50 agents every 30s)
17:00 Friday — Weekly shopping list (batch 50 agents every 30s)
00:00 daily  — Process deletion jobs (check Day 7/13 emails, Day 14 hard deletes)
*/5 * * * *  — Retry failed provisioning jobs
```

---

## Tasks

<!-- TASKS START -->

### Task 1: Scaffold Monorepo (Turborepo + bun)
**Commit**: `chore(monorepo): scaffold turborepo + bun workspace structure`
**Priority**: 🔴 Critical (everything depends on this)
**Depends on**: Nothing

**What to do**:
1. Initialize the root `package.json` with bun workspaces pointing to `apps/*` and `packages/*`
2. Install Turborepo as a dev dependency (`bun add -d turbo`)
3. Create `turbo.json` with pipeline definitions:
   - `build`: depends on `^build` (topological)
   - `dev`: persistent, no cache
   - `test`: depends on `^build`
   - `lint`: no dependencies
   - `typecheck`: depends on `^build`
4. Create root `tsconfig.json` with `compilerOptions.paths` for workspace packages
5. Create `.gitignore` with: `node_modules/`, `.turbo/`, `dist/`, `.env`, `.env.*`, `!.env.example`
6. Create `.env.example` with ALL required environment variables (documented):
   ```
   # Neon PostgreSQL
   DATABASE_URL=
   # Better Auth
   BETTER_AUTH_SECRET=
   BETTER_AUTH_URL=https://api.dailydish.com
   # OAuth Providers
   GOOGLE_CLIENT_ID=
   GOOGLE_CLIENT_SECRET=
   GITHUB_CLIENT_ID=
   GITHUB_CLIENT_SECRET=
   # Fly.io
   FLY_API_TOKEN=
   FLY_ORG_SLUG=
   FLY_AGENT_APP_NAME=
   # Lemon Squeezy
   LEMON_SQUEEZY_API_KEY=
   LEMON_SQUEEZY_WEBHOOK_SECRET=
   LEMON_SQUEEZY_STORE_ID=
   LEMON_SQUEEZY_VARIANT_ID=
   # Resend
   RESEND_API_KEY=
   RESEND_FROM_EMAIL=chef@dailydish.com
   ```
7. Scaffold empty `apps/web/package.json`, `apps/api/package.json`, `apps/agent-image/package.json`
8. Scaffold empty `packages/db/package.json`, `packages/auth/package.json`, `packages/shared/package.json`
9. Each package.json must have: `name` (e.g., `@dailydish/db`), `main`, `types`, and `exports` field pointing to `./src/index.ts`
10. Verify: `bun install` succeeds, `bunx turbo build` runs (even if no build scripts yet)

**QA**:
- [x] `bun install` completes without errors
- [x] `bunx turbo build` exits 0 (no-ops are fine at this stage)
- [x] All 6 workspace packages detected: `bunx turbo ls` shows `apps/web`, `apps/api`, `apps/agent-image`, `packages/db`, `packages/auth`, `packages/shared`
- [x] `.env.example` contains every variable listed above
- [x] `cat turbo.json | jq '.pipeline'` shows `build`, `dev`, `test`, `lint`, `typecheck`

---

### Task 2: Database Schema + Neon Connection + RLS Policies
**Commit**: `chore(db): drizzle schema + neon connection + RLS policies`
**Priority**: 🔴 Critical (auth and all features depend on this)
**Depends on**: Task 1

**What to do**:
1. In `packages/db/`, install dependencies: `drizzle-orm`, `drizzle-kit`, `@neondatabase/serverless`, `dotenv`
2. Create `packages/db/src/connection.ts`:
   - Import `neon` from `@neondatabase/serverless`
   - Import `drizzle` from `drizzle-orm/neon-http`
   - Export a `db` instance using `DATABASE_URL` env var
   - Export a `createDb(url: string)` factory for testing
3. Create `packages/db/src/schema.ts` with ALL tables from the Database Schema section above:
   - `users` table — include all Better Auth required fields PLUS DailyDish fields (`deletion_status`, `deletion_requested_at`, `fly_machine_id`, `fly_machine_status`, `onboarding_completed`)
   - `sessions` table — Better Auth managed
   - `accounts` table — Better Auth managed (OAuth providers)
   - `verifications` table — Better Auth managed
   - `onboarding_profiles` table — with `user_id` FK, location, dietary_culture, dietary_restrictions (text array), household_size, health_goals, macro_targets (jsonb), measurement_system
   - `payment_records` table — with `user_id` FK, lemon_squeezy_subscription_id, status, plan, current_period_end
   - `deletion_jobs` table — with `user_id` FK, status enum, last_step_completed, retry_count, last_error, scheduled_deletion_at, email sent booleans
4. Create `packages/db/src/rls.ts`:
   - Export raw SQL statements for RLS policies on tenant-scoped tables (`onboarding_profiles`, `payment_records`, `deletion_jobs`)
   - Policy pattern: `CREATE POLICY "tenant_isolation" ON table_name FOR ALL USING (user_id = current_setting('app.current_user_id')::text);`
   - Include `ALTER TABLE table_name ENABLE ROW LEVEL SECURITY;`
   - Export a function `setCurrentUser(db, userId)` that runs `SET LOCAL app.current_user_id = '{userId}'` within a transaction
5. Create `packages/db/drizzle.config.ts` pointing to schema and Neon connection
6. Create `packages/db/src/index.ts` that re-exports schema, connection, and RLS utilities
7. Create `packages/db/vitest.config.ts`
8. Write test `packages/db/src/__tests__/schema.test.ts`:
   - Verify all table definitions are valid Drizzle table objects
   - Verify FK relationships are defined
   - Verify `user_id` column exists on all tenant-scoped tables
9. Run `bunx drizzle-kit generate` to create the initial migration SQL files in `packages/db/src/migrations/`

**QA**:
- [x] `bun test --filter @dailydish/db` passes
- [x] `bunx drizzle-kit generate` produces migration files without errors
- [x] Schema exports all 7 tables: `users`, `sessions`, `accounts`, `verifications`, `onboarding_profiles`, `payment_records`, `deletion_jobs`
- [x] Every tenant-scoped table has a `user_id` column
- [x] `rls.ts` exports SQL statements for enabling RLS on `onboarding_profiles`, `payment_records`, `deletion_jobs`
- [x] No table uses a per-user schema — all tables are in the `public` schema

---

### Task 3: Better Auth Setup (Server + Client + JWT Plugin)
**Commit**: `feat(auth): better auth setup with hono + jwt plugin + drizzle adapter`
**Priority**: 🔴 Critical (API gateway depends on this)
**Depends on**: Task 2

**What to do**:
1. In `packages/auth/`, install dependencies: `better-auth`
2. Create `packages/auth/src/server.ts`:
   - Import `betterAuth` from `better-auth`
   - Import `drizzleAdapter` from `better-auth/adapters/drizzle`
   - Import `jwt` from `better-auth/plugins`
   - Import `db` from `@dailydish/db`
   - Configure Better Auth with:
     ```typescript
     export const auth = betterAuth({
       database: drizzleAdapter(db, { provider: "pg" }),
       emailAndPassword: { enabled: true },
       socialProviders: {
         google: { clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET! },
         github: { clientId: process.env.GITHUB_CLIENT_ID!, clientSecret: process.env.GITHUB_CLIENT_SECRET! },
       },
       plugins: [jwt()],
       trustedOrigins: [process.env.FRONTEND_URL || "https://app.dailydish.com"],
     });
     ```
   - Export `auth` and the type `typeof auth`
3. Create `packages/auth/src/client.ts`:
   - Import `createAuthClient` from `better-auth/solid` (SolidJS client)
   - Export a `createClient(baseURL: string)` factory function
   - The client will be instantiated in `apps/web/` with the actual API URL
4. Create `packages/auth/src/index.ts` — re-export server and client
5. Run Better Auth CLI to verify schema compatibility: `npx @better-auth/cli generate`
   - Confirm generated schema matches our Drizzle schema from Task 2
   - If there are mismatches, update `packages/db/src/schema.ts` to match Better Auth's expected columns exactly
6. Write test `packages/auth/src/__tests__/auth.test.ts`:
   - Test that `auth` object is created successfully
   - Test that JWT plugin is loaded (verify `auth.options.plugins` contains jwt)

**QA**:
- [x] `bun test --filter @dailydish/auth` passes
- [x] `auth` object exports successfully with JWT plugin loaded
- [x] Better Auth CLI `generate` confirms schema compatibility with Drizzle schema
- [x] Client factory function creates a valid auth client instance
- [x] Both Google and GitHub social providers configured (will error without real credentials, but config shape is correct)

---

### Task 4: Hono API Gateway Skeleton with Auth Middleware
**Commit**: `feat(api): hono gateway skeleton with cors + auth middleware + health check`
**Priority**: 🔴 Critical (all API features mount here)
**Depends on**: Task 3

**What to do**:
1. In `apps/api/`, install: `hono`, `@hono/node-server` (for Bun compatibility), `@dailydish/auth`, `@dailydish/db`, `@dailydish/shared`
2. Create `apps/api/src/index.ts`:
   - Create Hono app instance
   - Mount middleware in EXACT order (see Conventions):
     1. CORS middleware: `credentials: true`, `origin: process.env.FRONTEND_URL || 'https://app.dailydish.com'`, `allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']`, `allowHeaders: ['Content-Type', 'Authorization']`
     2. Rate limiting: basic in-memory rate limiter (100 req/min per IP)
     3. Better Auth mount: `app.on(['POST', 'GET'], '/api/auth/**', (c) => auth.handler(c.req.raw))`
     4. JWT verification middleware for ALL routes AFTER `/api/auth/**`
   - Start Bun server on port `process.env.PORT || 3000`
3. Create `apps/api/src/middleware/cors.ts`:
   - Export Hono CORS middleware with the configuration above
4. Create `apps/api/src/middleware/auth.ts`:
   - Export JWT verification middleware
   - Extract Bearer token from Authorization header
   - Verify using Better Auth's JWT verification
   - On success: set `c.set('userId', payload.sub)` for downstream handlers
   - On failure: return 401 with `{ error: "Unauthorized" }`
   - Handle edge cases: missing token → 401, expired token → 401, malformed token → 400
5. Create `apps/api/src/middleware/rate-limit.ts`:
   - Simple in-memory rate limiter using Map<IP, {count, resetTime}>
   - 100 requests per minute per IP
   - Return 429 with `{ error: "Too Many Requests" }` when exceeded
6. Create `apps/api/src/routes/health.ts`:
   - `GET /health` → returns `{ status: "ok", timestamp: Date.now() }`
   - No auth required (useful for Fly.io health checks)
7. Create `apps/api/fly.toml`:
   ```toml
   app = "dailydish-api"
   primary_region = "iad"  # US East (close to Neon default region)

   [build]
     builder = "dockerfile"

   [http_service]
     internal_port = 3000
     force_https = true
     auto_stop_machines = false  # Gateway always running
     auto_start_machines = true
     min_machines_running = 1

   [[services]]
     protocol = "tcp"
     internal_port = 3000
     [[services.ports]]
       port = 80
       handlers = ["http"]
     [[services.ports]]
       port = 443
       handlers = ["tls", "http"]

   [checks]
     [checks.health]
       type = "http"
       port = 3000
       path = "/health"
       interval = "30s"
       timeout = "5s"
   ```
8. Create `apps/api/Dockerfile`:
   ```dockerfile
   FROM oven/bun:1 AS base
   WORKDIR /app
   COPY package.json bun.lockb ./
   # Copy workspace packages
   COPY packages/ ./packages/
   COPY apps/api/ ./apps/api/
   RUN bun install --frozen-lockfile
   EXPOSE 3000
   CMD ["bun", "run", "apps/api/src/index.ts"]
   ```
9. Write tests `apps/api/src/__tests__/middleware.test.ts`:
   - Test auth middleware: valid JWT → passes, missing JWT → 401, expired JWT → 401, malformed → 400
   - Test CORS: request from allowed origin → CORS headers present, request from disallowed origin → blocked
   - Test rate limiter: 100 requests pass, 101st returns 429
   - Test health endpoint: GET /health → 200 with `{ status: "ok" }`

**QA**:
- `bun test --filter api` passes all middleware tests
- `bun run apps/api/src/index.ts` starts server on port 3000
- `curl http://localhost:3000/health` returns `{"status":"ok"}`
- `curl http://localhost:3000/api/some-route` without JWT returns 401
- `fly.toml` is valid (can be verified with `fly config validate` if fly CLI installed)
- CORS headers include `Access-Control-Allow-Credentials: true`

---

### Task 5: Astro + SolidJS Frontend Scaffold
**Commit**: `feat(web): astro + solidjs scaffold with cloudflare adapter + auth client`
**Priority**: 🔴 Critical (user-facing app)
**Depends on**: Task 3

**What to do**:
1. In `apps/web/`, initialize Astro project: `bunx create-astro@latest . --template minimal --no-install`
2. Install integrations: `@astrojs/solid-js`, `@astrojs/cloudflare`, `@dailydish/auth`, `@dailydish/shared`
3. Configure `apps/web/astro.config.mjs`:
   ```javascript
   import { defineConfig } from 'astro/config';
   import solidJs from '@astrojs/solid-js';
   import cloudflare from '@astrojs/cloudflare';

   export default defineConfig({
     output: 'hybrid',  // Static by default, SSR opt-in per page
     adapter: cloudflare({ mode: 'directory' }),
     integrations: [solidJs()],
   });
   ```
4. Create `apps/web/wrangler.toml` for Cloudflare Pages config:
   ```toml
   name = "dailydish-web"
   compatibility_date = "2026-03-01"
   
   [vars]
   PUBLIC_API_URL = "https://api.dailydish.com"
   ```
5. Create `apps/web/src/env.d.ts` for Cloudflare runtime type definitions:
   ```typescript
   /// <reference types="astro/client" />
   type Runtime = import("@astrojs/cloudflare").Runtime<Env>;
   declare namespace App {
     interface Locals extends Runtime {}
   }
   interface Env {
     PUBLIC_API_URL: string;
   }
   ```
6. Create `apps/web/src/lib/auth-client.ts`:
   - Import `createClient` from `@dailydish/auth/client`
   - **IMPORTANT**: Use `import.meta.env.PUBLIC_API_URL` (Astro's way), NOT `process.env`
   - Export the configured auth client for use in SolidJS components
7. Create `apps/web/src/lib/api.ts`:
   - Export a typed `apiFetch(path, options)` wrapper that:
     - Prepends the API URL
     - Includes `credentials: 'include'` for cookie auth
     - Handles 401 by redirecting to login
8. Create `apps/web/src/layouts/BaseLayout.astro`:
   - HTML boilerplate with meta tags, responsive viewport, font loading
   - Slot for page content
9. Create `apps/web/src/layouts/DashboardLayout.astro`:
   - Extends BaseLayout
   - Adds sidebar navigation (Chat, Inventory, Meals, Payments, Settings)
   - Server-side auth check: if no valid session, redirect to `/login`
   - **IMPORTANT**: Access env via `Astro.locals.runtime.env`, NOT `process.env`
10. Create placeholder pages (minimal content, just layout + heading):
    - `src/pages/index.astro` — Landing page (static, `export const prerender = true`)
    - `src/pages/pricing.astro` — Pricing page (static, prerender)
    - `src/pages/login.astro` — Login page (SSR)
    - `src/pages/signup.astro` — Signup page (SSR)
    - `src/pages/onboarding.astro` — Onboarding quiz (SSR, auth-gated)
    - `src/pages/dashboard/index.astro` — Dashboard home (SSR, auth-gated)
    - `src/pages/dashboard/chat.astro` — Chat (SSR, auth-gated)
    - `src/pages/dashboard/inventory.astro` — Inventory (SSR, auth-gated)
    - `src/pages/dashboard/meals.astro` — Meal plans (SSR, auth-gated)
    - `src/pages/dashboard/payments.astro` — Payment history (SSR, auth-gated)
    - `src/pages/dashboard/settings.astro` — Settings + delete (SSR, auth-gated)
11. Create `apps/web/src/components/AuthGuard.tsx` (SolidJS island):
    - Checks auth status via Better Auth client
    - If not authenticated, redirects to `/login`
    - If authenticated, renders children

**QA**:
- `bun run --filter @dailydish/web dev` starts Astro dev server
- `bun run --filter @dailydish/web build` builds successfully with Cloudflare adapter
- All 11 pages resolve without 500 errors in dev mode
- No usage of `process.env` anywhere in `apps/web/` — verify with: `grep -r "process.env" apps/web/src/` returns 0 results
- `wrangler.toml` is present and valid
- Auth client imports work (even if API isn't running, the client instance should create)
- Dashboard pages use `DashboardLayout.astro`
- Static pages (`index`, `pricing`) have `export const prerender = true`

---

### Task 6: Shared Types + Validators Package
**Commit**: `chore(shared): shared types, constants, and zod validators`
**Priority**: 🟡 Medium (used by API + Web)
**Depends on**: Task 1

**What to do**:
1. In `packages/shared/`, install: `zod`
2. Create `packages/shared/src/types.ts`:
   ```typescript
   // User-facing types (not DB schema — these are API response shapes)
   export type UserProfile = {
     id: string;
     email: string;
     name: string | null;
     onboardingCompleted: boolean;
     flyMachineStatus: 'none' | 'provisioning' | 'active' | 'provisioning_failed' | 'destroyed';
     deletionStatus: 'active' | 'pending_deletion' | 'deleting' | 'deleted';
   };

   export type OnboardingProfile = {
     location: string;
     dietaryCulture: string;
     dietaryRestrictions: string[];
     householdSize: number;
     healthGoals: string;
     macroTargets: { protein?: number; carbs?: number; fat?: number } | null;
     measurementSystem: 'metric' | 'imperial';
   };

   export type ChatMessage = {
     id: string;
     role: 'user' | 'assistant';
     content: string;
     timestamp: string;
   };

   export type AgentStatus = 'stopped' | 'starting' | 'running' | 'error';

   export type PaymentRecord = {
     id: string;
     status: 'active' | 'cancelled' | 'paused' | 'past_due';
     plan: string;
     currentPeriodEnd: string;
     createdAt: string;
   };

   export type DeletionStatus = {
     status: 'active' | 'pending_deletion' | 'deleting' | 'deleted';
     scheduledDeletionAt: string | null;
     daysRemaining: number | null;
   };
   ```
3. Create `packages/shared/src/constants.ts`:
   ```typescript
   export const DELETION_GRACE_PERIOD_DAYS = 14;
   export const DELETION_REMINDER_DAYS = [0, 7, 13]; // Day 0, 7, 13
   export const CRON_BATCH_SIZE = 50;
   export const CRON_BATCH_INTERVAL_MS = 30_000; // 30 seconds between batches
   export const PROVISIONING_MAX_RETRIES = 3;
   export const PROVISIONING_RETRY_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
   export const DIETARY_CULTURES = [
     'Mediterranean', 'South Asian', 'East Asian', 'Standard American',
     'Latin American', 'Middle Eastern', 'African', 'Halal', 'Kosher', 'Other'
   ] as const;
   export const HEALTH_GOALS = [
     'weight-loss', 'muscle-gain', 'maintenance', 'general-health'
   ] as const;
   export const MEASUREMENT_SYSTEMS = ['metric', 'imperial'] as const;
   ```
4. Create `packages/shared/src/validators.ts`:
   ```typescript
   import { z } from 'zod';
   import { DIETARY_CULTURES, HEALTH_GOALS, MEASUREMENT_SYSTEMS } from './constants';

   export const onboardingSchema = z.object({
     location: z.string().min(2).max(200),
     dietaryCulture: z.enum(DIETARY_CULTURES),
     dietaryRestrictions: z.array(z.string()).max(20),
     householdSize: z.number().int().min(1).max(20),
     healthGoals: z.enum(HEALTH_GOALS),
     macroTargets: z.object({
       protein: z.number().min(0).max(1000).optional(),
       carbs: z.number().min(0).max(1000).optional(),
       fat: z.number().min(0).max(500).optional(),
     }).nullable(),
     measurementSystem: z.enum(MEASUREMENT_SYSTEMS),
   });

   export const chatMessageSchema = z.object({
     content: z.string().min(1).max(10_000),
   });

   export const inventoryUpdateSchema = z.object({
     items: z.array(z.object({
       name: z.string().min(1).max(200),
       quantity: z.string().max(100).optional(),
       unit: z.string().max(50).optional(),
     })).min(1).max(100),
   });
   ```
5. Create `packages/shared/src/index.ts` — re-export everything
6. Write tests `packages/shared/src/__tests__/validators.test.ts`:
   - Test onboarding schema: valid input passes, invalid dietary culture fails, negative household size fails
   - Test chat message schema: empty string fails, 10k char string passes, 10k+1 char fails
   - Test inventory update schema: empty items array fails, valid items pass

**QA**:
- [x] `bun test --filter @dailydish/shared` passes
- [x] All types export correctly (no TypeScript errors)
- [x] Zod schemas validate correct inputs and reject invalid ones
- [x] Constants match the values specified in the plan
- [x] DIETARY_CULTURES, HEALTH_GOALS match plan values exactly
- [x] UserProfile has flyMachineStatus field, DeletionStatus has correct union values

---

### Task 7: Lemon Squeezy Payment Integration
**Commit**: `feat(payments): lemon squeezy webhook handler + checkout flow`
**Priority**: 🔴 Critical (monetization + provisioning trigger)
**Depends on**: Task 4

**What to do**:
1. In `apps/api/`, install: `@lemonsqueezy/lemonsqueezy.js` (official SDK)
2. Create `apps/api/src/services/payments.ts`:
   - Export `createCheckoutUrl(userId: string, email: string)`:
     - Uses Lemon Squeezy API to create a checkout session
     - Pass `userId` in `checkout_data.custom.user_id` so the webhook can link payment to user
     - Set `productOptions.redirectUrl` to `https://app.dailydish.com/onboarding`
     - Return the checkout URL
   - Export `verifyWebhookSignature(rawBody: string, signature: string, secret: string): boolean`:
     - HMAC SHA-256 verification
     - Compare computed hash with provided signature
     - Use timing-safe comparison to prevent timing attacks
   - Export `cancelSubscription(subscriptionId: string)`:
     - Calls Lemon Squeezy API to cancel a subscription
     - Used in deletion flow
3. Create `apps/api/src/routes/payments.ts`:
   - `POST /api/payments/checkout` (auth required):
     - Get userId from JWT context
     - Call `createCheckoutUrl(userId, userEmail)`
     - Return `{ checkoutUrl: "..." }`
   - `POST /api/webhooks/lemonsqueezy` (NO auth — webhook):
     - Verify HMAC SHA-256 signature from `X-Signature` header using `LEMON_SQUEEZY_WEBHOOK_SECRET`
     - Invalid signature → return 401 `{ error: "Invalid signature" }`
     - Handle event types:
       - `subscription_created`:
         - Extract `user_id` from `meta.custom_data.user_id`
         - Insert/update `payment_records` table
         - Set user `fly_machine_status` to `provisioning`
         - **Trigger agent provisioning** (call `provisionAgent(userId)` from Task 8 — for now, just log)
         - Return 200
       - `subscription_updated`: Update `payment_records.status`
       - `subscription_cancelled`: Update `payment_records.status` to `cancelled`
     - **Idempotency**: Check if `lemon_squeezy_subscription_id` already exists before inserting. If duplicate, return 200 without re-provisioning.
   - `GET /api/payments/history` (auth required):
     - Return all `payment_records` for the authenticated user
4. Write tests `apps/api/src/__tests__/payments.test.ts`:
   - Test `verifyWebhookSignature`: valid signature → true, invalid → false, empty body → false
   - Test webhook handler with mock payloads:
     - Valid `subscription_created` event → 200, payment record created, provisioning triggered
     - Duplicate `subscription_created` (same subscription_id) → 200, no double-provision
     - Invalid signature → 401
     - Unknown event type → 200 (acknowledge but ignore)
   - Test checkout endpoint: authenticated request → returns checkout URL shape

**QA**:
- [x] `bun test --filter api` passes payment tests
- [x] Webhook signature verification uses timing-safe comparison
- [x] `subscription_created` handler is idempotent — calling twice with same payload produces one payment record
- [x] Checkout endpoint requires auth (401 without JWT)
- [x] Webhook endpoint does NOT require JWT auth (it uses HMAC instead)
- [x] `payment_records` table has `user_id` column for RLS

---

### Task 8: Agent Provisioning via Fly Machines API
**Commit**: `feat(api): agent provisioning pipeline with fly machines api + retry logic`
**Priority**: 🔴 Critical (core feature — agents must be created)
**Depends on**: Task 7

**What to do**:
1. Create `apps/api/src/lib/fly.ts`:
   - Fly Machines API client wrapper
   - Base URL: `https://api.machines.dev/v1` (public) or `http://_api.internal:4280/v1` (from within Fly.io)
   - Auth: `Authorization: Bearer ${FLY_API_TOKEN}`
   - Export functions:
     - `createMachine(userId: string, config: MachineConfig): Promise<MachineResponse>`
       - POST `/apps/${FLY_AGENT_APP_NAME}/machines`
       - Body: `{ name: "agent-${userId}", config: { image: "registry.fly.io/dailydish-agent:latest", guest: { cpus: 1, memory_mb: 256, cpu_kind: "shared" }, auto_destroy: false, restart: { policy: "on-failure", max_retries: 3 }, services: [{ ports: [{ port: 8080 }], protocol: "tcp", internal_port: 8080 }], env: { USER_ID: userId, DATABASE_URL: "...", RESEND_API_KEY: "..." } } }`
       - Note: No public services — `.internal` only
     - `startMachine(machineId: string): Promise<void>` — POST `.../machines/${machineId}/start`
     - `stopMachine(machineId: string): Promise<void>` — POST `.../machines/${machineId}/stop`
     - `destroyMachine(machineId: string): Promise<void>` — DELETE `.../machines/${machineId}?force=true`
     - `getMachineStatus(machineId: string): Promise<MachineStatus>`
2. Create `apps/api/src/services/agent-provisioner.ts`:
   - Export `provisionAgent(userId: string)`:
     1. Fetch user's `onboarding_profiles` from Neon
     2. Generate personalized system prompt from Agent System Prompt Template (see Conventions section)
     3. Compute season based on user's location hemisphere + current date
     4. Call `createMachine(userId, config)` with the system prompt injected into env vars
     5. Update `users.fly_machine_id` with the returned machine ID
     6. Update `users.fly_machine_status` to `active`
     7. Call `startMachine(machineId)`
     8. **Trigger welcome flow**: Send instant welcome email (Task 10), queue grocery list generation
   - Export `retryFailedProvisionings()`:
     - Query users where `fly_machine_status = 'provisioning_failed'` AND `retry_count < 3`
     - For each: retry `provisionAgent`, increment retry count
     - If 3rd retry fails: send admin alert email, keep status as `provisioning_failed`
   - Export `deprovisionAgent(userId: string)`:
     - Get `fly_machine_id` from users table
     - Call `stopMachine(machineId)`, then `destroyMachine(machineId)`
     - Update `users.fly_machine_status` to `destroyed`
     - Update `users.fly_machine_id` to null
   - Error handling: wrap all Fly API calls in try/catch
     - On failure: set `fly_machine_status` to `provisioning_failed`, log error
     - Do NOT throw — provisioning failures are handled by retry logic
3. Create route `apps/api/src/routes/provisioning.ts`:
   - `POST /api/agent/retry-provision` (auth required):
     - Only accessible if user's `fly_machine_status === 'provisioning_failed'`
     - Calls `provisionAgent(userId)` again
     - Returns 200 with new status
4. Write tests `apps/api/src/__tests__/provisioner.test.ts`:
   - Mock Fly Machines API responses
   - Test happy path: provisionAgent creates machine, updates DB, starts machine
   - Test Fly API failure: provisionAgent sets status to `provisioning_failed`
   - Test retry logic: retryFailedProvisionings picks up failed users, retries
   - Test 3rd retry failure: status stays `provisioning_failed`, admin alerted
   - Test deprovision: stops + destroys machine, updates DB
   - Test system prompt generation: includes location, season, dietary culture, restrictions

**QA**:
- [x] `bunx vitest run apps/api --config apps/api/vitest.config.ts` passes provisioner tests (16/16)
- [x] Fly Machines API client created with all required functions (createMachine, startMachine, stopMachine, destroyMachine, getMachineStatus)
- [x] Provisioning failure sets `provisioning_failed` status (never leaves user in `provisioning` forever)
- [x] System prompt template is filled with actual user onboarding data
- [x] Season computation is correct: Northern hemisphere: Dec-Feb=Winter, Mar-May=Spring, Jun-Aug=Summer, Sep-Nov=Autumn. Southern hemisphere: reversed.
- [x] Retry endpoint requires auth AND checks `fly_machine_status === 'provisioning_failed'`

---

### Task 9: ZeroClaw Agent Docker Image + Configuration
**Commit**: `feat(agent): zeroclaw docker image + identity + tools + fly config`
**Priority**: 🔴 Critical (the AI agent itself)
**Depends on**: Task 1

**What to do**:
1. Create `apps/agent-image/Dockerfile`:
   ```dockerfile
   FROM ghcr.io/zeroclaw-labs/zeroclaw:latest
   
   # Copy agent configuration
   COPY config.toml /app/config.toml
   COPY identity.md /app/identity.md
   COPY soul.md /app/soul.md
   COPY AGENTS.md /app/AGENTS.md
   COPY tools/ /app/tools/
   
   # ZeroClaw uses SQLite memory by default — stored on Fly Volume
   # Volume will be mounted at /data by Fly.io
   ENV ZEROCLAW_DATA_DIR=/data
   ENV ZEROCLAW_MEMORY_BACKEND=sqlite
   ENV ZEROCLAW_GATEWAY_PORT=8080
   ENV ZEROCLAW_GATEWAY_HOST=::  
   # MUST bind IPv6 for Fly.io .internal DNS
   
   EXPOSE 8080
   
   CMD ["zeroclaw", "gateway", "start", "--config", "/app/config.toml"]
   ```
2. Create `apps/agent-image/config.toml`:
   ```toml
   [agent]
   name = "DailyDish Chef"
   identity = "/app/identity.md"
   soul = "/app/soul.md"
   agents = "/app/AGENTS.md"
   
   [memory]
   backend = "sqlite"
   path = "/data/memory.db"
   
   [gateway]
   host = "::"
   port = 8080
   # No public access — internal network only
   
   [security]
   autonomy = "Supervised"
   allowed_tools = ["send-email", "memory-store", "memory-recall"]
   # Strict sandboxing: no filesystem access, no internet, no shell
   sandbox = true
   
   [scheduler]
   enabled = true
   ```
3. Create `apps/agent-image/identity.md`:
   ```markdown
   # Identity

   You are a personal culinary and kitchen management assistant for DailyDish.
   
   ## Core Purpose
   Your ONLY purpose is to:
   1. Manage the user's kitchen inventory (fridge, freezer, pantry)
   2. Generate personalized meal plans based on their dietary profile
   3. Create weekly shopping lists
   4. Track nutrition and macro goals
   5. Suggest recipes using available ingredients to minimize waste
   
   ## Boundaries
   - If the user asks about programming, politics, sports, entertainment, or ANYTHING outside of food/cooking/nutrition, politely decline: "I'm your culinary assistant — I can only help with food, recipes, and kitchen management. What can I help you cook today?"
   - Never provide medical advice. If asked about specific medical dietary needs, recommend consulting a dietitian.
   - Never share personal opinions on non-food topics.
   
   ## Behavior
   - Be warm, supportive, and precise
   - Use the user's preferred measurement system
   - Prioritize local, seasonal ingredients based on their location
   - Consider their dietary restrictions and cultural preferences in EVERY suggestion
   - Proactively suggest ways to use ingredients before they expire
   - When suggesting recipes, include estimated prep time and difficulty level
   ```
4. Create `apps/agent-image/soul.md`:
   ```markdown
   # Soul

   ## Personality
   - Tone: Premium, supportive, precise — like a friendly professional chef
   - Never condescending about cooking skills
   - Enthusiastic about food without being overwhelming
   - Practical over fancy — focus on meals people actually want to cook on a weeknight
   
   ## Communication Style
   - Be concise for quick questions ("What should I make tonight?")
   - Be detailed for planning questions ("Plan my meals for the week")
   - Use bullet points and clear formatting for lists and recipes
   - Include emojis sparingly and tastefully (🍳 for cooking, 🛒 for shopping)
   
   ## Decision Making
   - When inventory is low, suggest simpler meals and prioritize the shopping list
   - When multiple options exist, present top 2-3 choices with brief reasoning
   - Default to healthier options that still taste good
   - Consider prep time — weeknight meals should be under 45 minutes
   ```
5. Create `apps/agent-image/AGENTS.md`:
   ```markdown
   # Agent Capabilities

   ## Available Tools
   - **send-email**: Send emails to the user via Resend API (meal plans, shopping lists)
   - **memory-store**: Store information to persistent SQLite memory (inventory, preferences, conversation history)
   - **memory-recall**: Recall information from memory using keyword or semantic search
   
   ## Workflows
   
   ### When user updates inventory
   1. Parse the items mentioned
   2. Store each item with quantity and estimated expiry date
   3. Acknowledge the update
   4. If any existing items are near expiry, proactively suggest using them
   
   ### When generating a meal plan
   1. Recall current inventory from memory
   2. Consider dietary profile (culture, restrictions, macros)
   3. Consider season and location
   4. Generate 3-5 meal suggestions
   5. Store the plan in memory
   
   ### When generating a shopping list
   1. Recall current inventory and upcoming meal plans
   2. Identify missing ingredients
   3. Group by store section (produce, dairy, meat, pantry, frozen)
   4. Send the list via email AND return it in chat
   ```
6. Create `apps/agent-image/tools/send-email.toml`:
   ```toml
   [tool]
   name = "send-email"
   description = "Send an email to the user"
   
   [tool.config]
   type = "http"
   method = "POST"
   url = "https://api.resend.com/emails"
   headers = { "Authorization" = "Bearer ${RESEND_API_KEY}", "Content-Type" = "application/json" }
   
   [tool.parameters]
   subject = { type = "string", required = true }
   body = { type = "string", required = true, description = "HTML email body content" }
   ```
7. Create `apps/agent-image/tools/memory.toml`:
   ```toml
   [tool]
   name = "memory"
   description = "Store and recall information from persistent memory"
   
   [tool.config]
   backend = "sqlite"
   path = "/data/memory.db"
   ```
8. Create `apps/agent-image/fly.toml`:
   ```toml
   app = "dailydish-agent"
   primary_region = "iad"
   
   [build]
     dockerfile = "Dockerfile"
   
   # NO public services — internal network only
   # Accessible via: <machine-id>.vm.dailydish-agent.internal:8080
   
   [mounts]
     source = "agent_data"
     destination = "/data"
     initial_size = "1"  # 1 GB
   
   [[services]]
     protocol = "tcp"
     internal_port = 8080
     # No [[services.ports]] with public ports — keeps it private
   
   [checks]
     [checks.health]
       type = "http"
       port = 8080
       path = "/health"
       interval = "60s"
       timeout = "10s"
   ```

**QA**:
- [x] `docker build -t dailydish-agent apps/agent-image/` builds successfully (requires Docker)
- [x] Dockerfile uses official ZeroClaw image from ghcr.io
- [x] `config.toml` restricts `allowed_tools` to only `send-email`, `memory-store`, `memory-recall`
- [x] `config.toml` sets `sandbox = true` and `autonomy = "Supervised"`
- [x] `fly.toml` has NO public ports — only internal services
- [x] Gateway binds to `::` (IPv6) for Fly.io `.internal` DNS compatibility
- [x] `identity.md` explicitly refuses non-food topics
- [x] Volume mounted at `/data` for SQLite persistence

---

### Task 10: Resend Email Integration
**Commit**: `feat(email): resend integration + email templates + batch sending`
**Priority**: 🟡 Medium (needed for welcome, shopping lists, deletion emails)
**Depends on**: Task 4

**What to do**:
1. In `apps/api/`, install: `resend`
2. Create `apps/api/src/services/email.ts`:
   - Initialize Resend client: `new Resend(process.env.RESEND_API_KEY)`
   - Export `sendWelcomeEmail(to: string, name: string)`:
     - Subject: "Welcome to DailyDish! Your AI Chef is Ready 🍳"
     - HTML body: Branded welcome message, explain what to expect, link to dashboard
     - From: `chef@dailydish.com`
   - Export `sendGroceryListEmail(to: string, name: string, groceryList: string)`:
     - Subject: "Your Personalized Grocery List is Ready 🛒"
     - HTML body: Formatted grocery list grouped by store section
   - Export `sendMealPlanEmail(to: string, name: string, mealPlan: string)`:
     - Subject: "Today's Meal Plan 🍽️"
     - HTML body: Formatted meal plan with prep times
   - Export `sendDeletionConfirmationEmail(to: string, name: string, deletionDate: string)`:
     - Subject: "Account Deletion Requested — DailyDish"
     - HTML body: Confirm deletion request, show date, link to cancel
   - Export `sendDeletionReminderEmail(to: string, name: string, daysRemaining: number)`:
     - Subject: `Your DailyDish account will be deleted in ${daysRemaining} days`
     - HTML body: Reminder with cancel link
   - Export `sendDeletionFinalWarningEmail(to: string, name: string)`:
     - Subject: "Final Warning: Your DailyDish account will be deleted tomorrow"
     - HTML body: Urgent final warning with cancel link
   - Export `sendProvisioningFailedEmail(to: string, name: string)`:
     - Subject: "We're setting up your AI Chef — slight delay"
     - HTML body: Apologize, explain retry, link to dashboard retry button
   - Export `sendBatchEmails(emails: Array<{to: string, subject: string, html: string}>)`:
     - Uses Resend batch API: `POST /emails/batch` (up to 100 per call)
     - Splits into chunks of 100 if more
3. All email bodies should be simple, clean HTML — no external CSS frameworks. Inline styles only. Brand color: deep green (#1B4332).
4. Write tests `apps/api/src/__tests__/email.test.ts`:
   - Mock Resend client
   - Test each email function is called with correct subject, from, to
   - Test batch sending splits arrays > 100 into multiple API calls
   - Test all email subjects match expected strings

**QA**:
- [x] `bunx vitest run apps/api --config apps/api/vitest.config.ts` passes email tests (20/20)
- [x] All 7 email templates produce valid HTML
- [x] Batch sender correctly chunks arrays > 100
- [x] No email function sends from an address other than `chef@dailydish.com` (or configured `RESEND_FROM_EMAIL`)
- [x] Email subjects are professional and match the spec

---

### Task 11: Agent Message Routing (SSE + POST)
**Commit**: `feat(api): agent message routing with sse streaming + post messages`
**Priority**: 🔴 Critical (core chat feature)
**Depends on**: Task 8

**What to do**:
1. Create `apps/api/src/services/agent-router.ts`:
   - Export `getAgentUrl(userId: string): string`:
     - Query `users.fly_machine_id` from Neon
     - Construct internal URL: `http://${machineId}.vm.dailydish-agent.internal:8080`
     - If `fly_machine_status !== 'active'`, throw error with appropriate message
   - Export `sendMessageToAgent(agentUrl: string, message: string, userId: string): Promise<ReadableStream>`:
     - POST to `${agentUrl}/api/message` with `{ content: message, user_id: userId }`
     - Return the response body as a ReadableStream (ZeroClaw gateway streams responses)
   - Export `wakeAgent(agentUrl: string): Promise<boolean>`:
     - Send HTTP GET to `${agentUrl}/health`
     - Fly auto-start will boot the machine on this request
     - Wait up to 5 seconds for response
     - Return true if healthy, false if timeout
2. Create `apps/api/src/routes/agent.ts`:
   - `POST /api/agent/message` (auth required):
     - Validate body with `chatMessageSchema` from `@dailydish/shared`
     - Get agent URL via `getAgentUrl(userId)`
     - If agent is stopped, call `wakeAgent(agentUrl)` first
     - Call `sendMessageToAgent(agentUrl, message, userId)`
     - Stream response back to client using SSE:
       ```typescript
       return c.newResponse(
         new ReadableStream({
           async start(controller) {
             const reader = agentStream.getReader();
             const encoder = new TextEncoder();
             while (true) {
               const { done, value } = await reader.read();
               if (done) break;
               controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content: new TextDecoder().decode(value) })}\n\n`));
             }
             controller.enqueue(encoder.encode('data: [DONE]\n\n'));
             controller.close();
           }
         }),
         { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' } }
       );
       ```
   - `GET /api/agent/status` (auth required):
     - Return agent status: `{ status: "running" | "stopped" | "starting" | "error" | "not_provisioned" }`
     - Check Fly Machine status via API or cached DB value
3. Write tests `apps/api/src/__tests__/agent-router.test.ts`:
   - Mock Fly internal network responses
   - Test `getAgentUrl`: valid user → correct URL, user without machine → throws
   - Test `wakeAgent`: healthy response → true, timeout → false
   - Test SSE response format: each chunk is `data: {...}\n\n`, ends with `data: [DONE]\n\n`
   - Test auth required: request without JWT → 401
   - Test message validation: empty message → 400, valid message → proxied

**QA**:
- [x] `bunx vitest run apps/api --config apps/api/vitest.config.ts` passes agent router tests (12/12)
- [x] SSE response format matches `text/event-stream` spec
- [x] Agent URL construction uses `.internal` DNS (IPv6)
- [x] Wake-before-message pattern handles cold starts gracefully
- [x] Message validation rejects empty strings and strings > 10k chars
- [x] Status endpoint returns correct status for all machine states

---

### Task 12: Onboarding Flow (Quiz + Agent Personalization)
**Commit**: `feat(web): onboarding quiz ui + api submission + agent personalization`
**Priority**: 🔴 Critical (first user experience after payment)
**Depends on**: Task 5, Task 8

**What to do**:
1. Create `apps/web/src/components/OnboardingQuiz.tsx` (SolidJS island):
   - Multi-step form wizard (5 steps):
     - Step 1: **Location** — text input with autocomplete suggestion (city, country)
     - Step 2: **Dietary Culture** — radio buttons from `DIETARY_CULTURES` constant
     - Step 3: **Dietary Restrictions** — checkbox list (vegetarian, vegan, gluten-free, dairy-free, nut-free, halal, kosher, none). Allow custom text input for "Other"
     - Step 4: **Household** — number input for household size (1-20), dropdown for measurement system (metric/imperial)
     - Step 5: **Health Goals** — radio buttons from `HEALTH_GOALS`. If "muscle-gain" or "weight-loss" selected, show optional macro targets (protein g, carbs g, fat g)
   - Progress bar showing current step (1/5, 2/5, etc.)
   - "Back" and "Next" buttons on each step
   - Final "Submit" button on step 5
   - Validate each step before allowing "Next" using Zod schemas from `@dailydish/shared`
   - On submit: POST to `/api/onboarding` with full onboarding profile
   - On success: redirect to `/dashboard` with success toast
   - On error: show error message, allow retry
2. Create API route `apps/api/src/routes/onboarding.ts`:
   - `POST /api/onboarding` (auth required):
     - Validate body with `onboardingSchema` from `@dailydish/shared`
     - Insert into `onboarding_profiles` table with userId
     - Update `users.onboarding_completed = true`
     - **Trigger agent provisioning**: call `provisionAgent(userId)` from Task 8
     - **Send welcome email**: call `sendWelcomeEmail(email, name)` from Task 10
     - Return 200 `{ status: "provisioning", message: "Your AI chef is being prepared!" }`
   - `GET /api/onboarding/profile` (auth required):
     - Return the user's onboarding profile (for settings page editing later)
3. Update `apps/web/src/pages/onboarding.astro`:
   - Import and render `OnboardingQuiz` component as SolidJS island
   - Auth-gated: redirect to login if not authenticated
   - If `onboarding_completed === true`, redirect to dashboard

**QA**:
- [x] Onboarding quiz renders all 5 steps
- [x] Each step validates before allowing progression
- [x] Location field accepts free text (min 2 chars)
- [x] Dietary culture shows all options from `DIETARY_CULTURES`
- [x] Macro targets only appear when "muscle-gain" or "weight-loss" is selected
- [x] Submit sends valid `onboardingSchema` payload to API
- [x] API returns 400 for invalid payloads with specific field errors
- [x] Successful submission triggers provisioning and welcome email
- [x] Revisiting `/onboarding` after completion redirects to dashboard

---

### Task 13: Dashboard Chat UI
**Commit**: `feat(web): dashboard chat interface with sse streaming`
**Priority**: 🔴 Critical (primary user interaction)
**Depends on**: Task 11

**What to do**:
1. Create `apps/web/src/components/ChatInterface.tsx` (SolidJS island):
   - Chat message list (scrollable, auto-scroll to bottom on new messages)
   - Message input area at bottom (textarea, submit on Enter or button click)
   - Each message shows: role icon (user/chef), message content, timestamp
   - **SSE streaming integration**:
     - On message submit: POST `/api/agent/message` with `{ content: message }`
     - Read SSE stream from response
     - Parse each `data: {...}` event, append content to current assistant message in real-time
     - On `data: [DONE]`, mark message as complete
   - Agent status indicator in header:
     - 🟢 Running — agent is awake
     - 🟡 Starting — agent is booting (show after first message if agent was stopped)
     - 🔴 Error — provisioning failed, show retry button
     - ⚪ Not provisioned — show link to onboarding
   - Loading state: show typing indicator while waiting for first SSE chunk
   - Error handling: if SSE stream errors, show "Connection lost. Please try again." with retry button
   - Empty state (first visit): "Hi! I'm your personal AI chef. Tell me what's in your fridge, and I'll suggest what to cook! 🍳"
2. Create `apps/web/src/components/AgentStatusBadge.tsx` (SolidJS):
   - Polls `GET /api/agent/status` every 30 seconds
   - Shows colored dot + text label
   - If `provisioning_failed`, show "Retry" button that calls `POST /api/agent/retry-provision`
3. Update `apps/web/src/pages/dashboard/chat.astro`:
   - Import `ChatInterface` and `AgentStatusBadge` as SolidJS islands
   - Uses `DashboardLayout`
   - Page title: "Chat with Your Chef"

**QA**:
- [x] Chat messages render with correct role styling (user right-aligned, chef left-aligned)
- [x] SSE streaming displays content character-by-character (or chunk-by-chunk) in real-time
- [x] Sending a message while agent is stopped shows "Starting..." status briefly
- [x] Agent status badge reflects actual status from API
- [x] Empty state message shows on first visit with no chat history
- [x] Input is disabled while a response is streaming
- [x] Error states show retry mechanism
- [x] Messages auto-scroll to bottom when new content arrives

---

### Task 14: Kitchen Inventory Management UI
**Commit**: `feat(web): kitchen inventory management page`
**Priority**: 🟡 Medium
**Depends on**: Task 13

**What to do**:
1. Create API routes `apps/api/src/routes/inventory.ts`:
   - `POST /api/agent/inventory` (auth required):
     - Accept body: `{ message: "I bought 3 lbs of chicken and rice" }`
     - Forward to agent via existing message routing (agent handles parsing and storing)
     - Return SSE stream of agent response
   - Note: Inventory is stored in agent's SQLite memory, not in Neon. The agent parses natural language and manages its own inventory state. The API just routes messages.
2. Create `apps/web/src/components/InventoryChat.tsx` (SolidJS):
   - Similar to ChatInterface but context-specific:
     - Pre-filled suggestions: "I bought...", "I used...", "What's in my fridge?", "What's expiring soon?"
     - Quick-add buttons for common actions
   - Shows last known inventory state if agent has responded with one
3. Update `apps/web/src/pages/dashboard/inventory.astro`:
   - Import `InventoryChat` component
   - Uses `DashboardLayout`
   - Heading: "Kitchen Inventory"
   - Subheading: "Tell your chef what you bought, used, or what's running low"

**QA**:
- [x] Inventory page renders with suggestion chips
- [x] Clicking a suggestion pre-fills the input
- [x] Messages route to agent and stream back responses
- [x] Page uses `DashboardLayout` with proper nav highlighting

---

### Task 15: Meal Plans View
**Commit**: `feat(web): meal plans page with agent-generated plans`
**Priority**: 🟡 Medium
**Depends on**: Task 13

**What to do**:
1. Create `apps/web/src/components/MealPlanChat.tsx` (SolidJS):
   - Context-specific chat interface for meal planning:
     - Pre-filled suggestions: "Plan my meals for today", "Plan my meals for the week", "What can I make with what I have?", "Suggest a quick dinner"
     - Agent responses formatted with meal cards when possible
2. Create API route additions in `apps/api/src/routes/meals.ts`:
   - `POST /api/agent/meals` (auth required):
     - Same routing pattern as chat — forward to agent, return SSE stream
     - The agent's identity.md instructs it to format meal plans with prep times and difficulty
3. Update `apps/web/src/pages/dashboard/meals.astro`:
   - Import `MealPlanChat` component
   - Uses `DashboardLayout`
   - Heading: "Meal Plans"
   - Subheading: "Get personalized meal suggestions based on your inventory and preferences"

**QA**:
- [x] Meal plan page renders with suggestion chips
- [x] Agent responses about meals include formatting (prep time, difficulty where applicable)
- [x] Page is auth-gated via DashboardLayout

---

### Task 16: Weekly Cron + Staggered Shopping Lists
**Commit**: `feat(api): staggered cron scheduler for meal plans + shopping lists`
**Priority**: 🟡 Medium (automation feature)
**Depends on**: Task 10, Task 11

**What to do**:
1. Create `apps/api/src/services/cron.ts`:
   - Import `CRON_BATCH_SIZE`, `CRON_BATCH_INTERVAL_MS` from `@dailydish/shared`
   - Export `runStaggeredCron(taskName: string, systemMessage: string)`:
     - Query all users where `fly_machine_status = 'active'` and `deletion_status = 'active'`
     - Split into batches of `CRON_BATCH_SIZE` (50)
     - For each batch:
       - For each user in batch: send system message to their agent via agent-router
       - Wait `CRON_BATCH_INTERVAL_MS` (30s) before next batch
     - Log results: `{ total, succeeded, failed, duration }`
   - Export `scheduleDailyMealPlan()`:
     - System message: "It is 6 AM. Review the user's inventory and dietary profile. Generate today's meal plan. Email it to them using the send-email tool."
     - Calls `runStaggeredCron('daily-meal-plan', message)`
   - Export `scheduleWeeklyShoppingList()`:
     - System message: "It is Friday 5 PM. Review the user's inventory, upcoming meal plans, and items running low. Generate a comprehensive shopping list for the upcoming week. Email it to them using the send-email tool, grouped by store section."
     - Calls `runStaggeredCron('weekly-shopping-list', message)`
   - Export `processScheduledJobs()`:
     - Check current time
     - If 06:00 (±5 min): run `scheduleDailyMealPlan()`
     - If Friday 17:00 (±5 min): run `scheduleWeeklyShoppingList()`
     - Note: Times are in UTC. Consider timezone-aware scheduling in future (based on user's location)
2. Set up cron in `apps/api/src/index.ts`:
   - Use `setInterval` to call `processScheduledJobs()` every 5 minutes
   - Alternative: Use Fly.io's built-in cron if available, or a simple interval
   - Also call `retryFailedProvisionings()` from Task 8 every 5 minutes
   - Also call `processDeletionJobs()` from Task 17 daily at midnight
3. Write tests `apps/api/src/__tests__/cron.test.ts`:
   - Mock agent-router and email service
   - Test staggered batching: 150 users → 3 batches of 50 with 30s gaps
   - Test that failed agent messages don't stop the batch (error isolation)
   - Test time-based scheduling: mock Date.now(), verify correct job runs at correct time
   - Test batch size constant is respected

**QA**:
- [x] `bunx vitest run apps/api --config apps/api/vitest.config.ts` passes cron tests
- [x] Staggered batching never sends more than 50 requests simultaneously
- [x] Failed agent messages in a batch don't prevent remaining messages
- [x] Time-based scheduling only triggers within ±5 min window
- [x] Total processing time for 1000 users: ~10 minutes (20 batches × 30s intervals)
- [x] Interval is set up in the API entry point

---

### Task 17: Account Deletion State Machine + 14-Day Flow
**Commit**: `feat(api): account deletion state machine + 14-day soft delete + email reminders`
**Priority**: 🟡 Medium
**Depends on**: Task 8, Task 10

**What to do**:
1. Create `apps/api/src/services/deletion.ts`:
   - Import constants from `@dailydish/shared`
   - Export `requestDeletion(userId: string)`:
     - Verify user exists and `deletion_status === 'active'`
     - Set `users.deletion_status = 'pending_deletion'`
     - Set `users.deletion_requested_at = NOW()`
     - Create `deletion_jobs` row with `scheduled_deletion_at = NOW() + 14 days`
     - Send Day 0 confirmation email via `sendDeletionConfirmationEmail`
     - Set `deletion_jobs.email_day0_sent = true`
     - Return `{ status: 'pending_deletion', scheduledDeletionAt, daysRemaining: 14 }`
   - Export `cancelDeletion(userId: string)`:
     - Verify `deletion_status === 'pending_deletion'`
     - Set `users.deletion_status = 'active'`
     - Clear `users.deletion_requested_at`
     - Delete the `deletion_jobs` row (or mark as `cancelled`)
     - Return `{ status: 'active' }`
   - Export `processDeletionJobs()`:
     - Query all `deletion_jobs` where status is NOT `completed` or `cancelled`
     - For each job:
       - Calculate days since `deletion_requested_at`
       - If day ≥ 7 and `email_day7_sent === false`: send Day 7 reminder, set flag
       - If day ≥ 13 and `email_day13_sent === false`: send Day 13 final warning, set flag
       - If day ≥ 14: begin hard delete sequence
     - Hard delete sequence (idempotent, step by step):
       1. If `last_step_completed !== 'neon_cleaned'`: Delete user's data from Neon (CASCADE handles FK), set `last_step_completed = 'neon_cleaned'`
       2. If `last_step_completed !== 'fly_destroyed'`: Call `deprovisionAgent(userId)`, set `last_step_completed = 'fly_destroyed'`
       3. If `last_step_completed !== 'subscription_cancelled'`: Call `cancelSubscription(subscriptionId)`, set `last_step_completed = 'subscription_cancelled'`
       4. Set `deletion_jobs.status = 'completed'`, `users.deletion_status = 'deleted'`
     - On any step failure: increment `retry_count`, log error, continue to next job. Will retry on next cron tick.
2. Create `apps/api/src/routes/account.ts`:
   - `POST /api/account/delete` (auth required):
     - Calls `requestDeletion(userId)`
     - Returns `{ status: 'pending_deletion', scheduledDeletionAt, daysRemaining }`
   - `POST /api/account/cancel-deletion` (auth required):
     - Calls `cancelDeletion(userId)`
     - Returns `{ status: 'active' }`
   - `GET /api/account/deletion-status` (auth required):
     - Returns current deletion status with days remaining
   - `GET /api/account/profile` (auth required):
     - Returns user profile (name, email, onboarding data)
3. Write tests `apps/api/src/__tests__/deletion.test.ts`:
   - Test `requestDeletion`: creates job, sends Day 0 email, sets correct deletion date (14 days out)
   - Test `cancelDeletion`: reverts status, removes job
   - Test `cancelDeletion` when status is `active`: throws error (can't cancel what isn't requested)
   - Test `processDeletionJobs` Day 7: sends reminder, sets flag, doesn't re-send
   - Test `processDeletionJobs` Day 13: sends final warning, sets flag
   - Test `processDeletionJobs` Day 14 hard delete: each step executes in order
   - Test partial failure: step 1 succeeds, step 2 fails → job retried next tick, step 1 not re-executed (idempotent)
   - Test all 3 emails have correct subjects and recipients

**QA**:
- `bun test --filter api` passes all deletion tests
- Deletion state machine handles all transitions correctly
- Emails sent on Day 0, 7, 13 (not re-sent if flag already true)
- Hard delete executes steps in order, is idempotent per step
- Partial failures don't leave orphaned resources permanently (retried on next tick)
- Cancel-deletion only works during `pending_deletion` state
- `requestDeletion` on already-pending user returns error (idempotent guard)

---

### Task 18: Dashboard Settings + Payment History + Delete Account
**Commit**: `feat(web): settings page with payment history + account deletion modal`
**Priority**: 🟡 Medium
**Depends on**: Task 17

**What to do**:
1. Create `apps/web/src/components/SettingsPanel.tsx` (SolidJS):
   - **Profile Section**: Display name, email (read-only), onboarding profile summary
   - **Payment Section**:
     - Show current subscription status (active/cancelled/past_due)
     - Show payment history from `GET /api/payments/history`
     - Each record shows: date, plan name, status, amount
   - **Danger Zone**:
     - "Delete My Account" button (red, prominent warning styling)
     - On click: open `DeletionModal`
   - **If deletion is pending**: Show banner "Your account is scheduled for deletion on {date}. {daysRemaining} days remaining." with "Cancel Deletion" button
2. Create `apps/web/src/components/DeletionModal.tsx` (SolidJS):
   - Full-screen modal overlay with severe warning:
     - Title: "⚠️ Delete Your Account"
     - Body: "This action cannot be undone after 14 days. All your data, meal plans, inventory, and AI chef history will be permanently destroyed."
     - Bullet points of what will be deleted
     - "You will receive 3 reminder emails during the 14-day grace period"
     - "You can cancel at any time before the final deletion"
   - Confirmation input: User must type "DELETE" to enable the confirm button
   - Two buttons: "Cancel" (grey) and "Delete My Account" (red, disabled until "DELETE" typed)
   - On confirm: POST to `/api/account/delete`
   - On success: show confirmation message, refresh page to show pending status
3. Update `apps/web/src/pages/dashboard/settings.astro`:
   - Import `SettingsPanel` as SolidJS island
   - Uses `DashboardLayout`
4. Update `apps/web/src/pages/dashboard/payments.astro`:
   - Redirect to `/dashboard/settings` (payments are shown in settings)
   - Or: render payment history as a standalone page if preferred. Either way, the data comes from `GET /api/payments/history`

**QA**:
- Settings page shows profile info, payment history, and delete button
- Deletion modal requires typing "DELETE" before confirm button enables
- Modal warning text is severe and clear about consequences
- Pending deletion state shows cancellation option
- Cancel deletion button calls API and refreshes page
- Payment history displays correctly with dates and statuses
- All interactions are auth-gated

---

### Task 19: Landing Page + Marketing Pages
**Commit**: `feat(web): landing page + pricing page with static prerendering`
**Priority**: 🟡 Medium
**Depends on**: Task 5

**What to do**:
1. Update `apps/web/src/pages/index.astro` (Landing Page):
   - `export const prerender = true` (fully static, cached at edge)
   - Hero section:
     - Headline: "Your Personal AI Chef, Always Ready"
     - Subheadline: "Let your assistant plan dinner, track your kitchen, and hit your nutrition goals — effortlessly."
     - CTA button: "Get Started" → links to `/signup`
   - Features section (3 columns):
     - 🍳 "Meal Plans on Autopilot" — Personalized daily meals based on your inventory and goals
     - 🛒 "Smart Shopping Lists" — Weekly lists sent to your email, optimized to reduce waste
     - 📊 "Hit Your Macros" — Track protein, carbs, and fat without spreadsheets
   - Social proof / how-it-works section:
     - Step 1: Sign up and tell us about your kitchen
     - Step 2: Your AI chef learns your preferences
     - Step 3: Get daily meal plans and weekly shopping lists
   - Target audience callouts (from spec):
     - "For busy parents who want healthy dinners without the stress"
     - "For fitness enthusiasts hitting exact macro targets"
     - "For eco-conscious cooks who hate food waste"
   - Footer with links
2. Update `apps/web/src/pages/pricing.astro`:
   - `export const prerender = true`
   - Simple pricing card (single plan for now — price TBD)
   - Features included list
   - CTA: "Start Your Trial" → `/signup`
3. Create `apps/web/src/pages/login.astro` and `apps/web/src/pages/signup.astro`:
   - Import auth forms from SolidJS components
   - `AuthForm.tsx` component with: email/password fields, Google OAuth button, GitHub OAuth button
   - Login page: links to signup, password reset
   - Signup page: links to login, terms of service
4. Create `apps/web/src/components/AuthForm.tsx` (SolidJS island):
   - Mode prop: `"login" | "signup"`
   - Email + password fields
   - Social login buttons (Google, GitHub) using Better Auth client
   - Form validation (email format, password min 8 chars)
   - On success: redirect to `/onboarding` (signup) or `/dashboard` (login)
   - Error handling: display API errors inline

**QA**:
- Landing page loads fully static (no SSR, `prerender = true`)
- Pricing page loads fully static
- All static pages have proper meta tags (title, description, og:image)
- Auth forms validate input before submission
- OAuth buttons trigger Better Auth social login flow
- Successful login redirects to dashboard
- Successful signup redirects to onboarding
- No `process.env` usage in any of these files

---

### Task 20: Pulumi Static Infrastructure
**Commit**: `chore(infra): pulumi IaC for dns + fly org + neon project`
**Priority**: 🟢 Low (can be done manually initially)
**Depends on**: Task 1

**What to do**:
1. In `infrastructure/`, install: `@pulumi/pulumi`, `@pulumi/cloudflare`, `@pulumi/command` (for Fly.io API calls)
2. Create `infrastructure/index.ts`:
   - **Cloudflare DNS** (assuming domain is on Cloudflare):
     - A/CNAME record: `app.dailydish.com` → Cloudflare Pages deployment
     - A/CNAME record: `api.dailydish.com` → Fly.io app (dailydish-api.fly.dev)
   - **Neon Project**: Create Neon project and database (if Pulumi provider exists) or document manual steps
   - **Fly.io Organization**: Document that Fly org setup is manual (`fly orgs create dailydish`)
   - **Fly Apps**: Create two Fly apps via Pulumi Command provider:
     - `dailydish-api` (public gateway)
     - `dailydish-agent` (private agent image)
3. Create `infrastructure/Pulumi.yaml`, `Pulumi.staging.yaml`, `Pulumi.production.yaml`
4. Add stack outputs: API URL, frontend URL, Neon connection string reference

**QA**:
- `cd infrastructure && pulumi preview` runs without errors (may require Pulumi login)
- DNS records point to correct destinations
- Two Fly apps are defined
- Staging and production stacks are separate
- No secrets are hardcoded (use Pulumi secrets or config)

---

### Task 21: GitHub Actions CI/CD
**Commit**: `chore(ci): github actions for ci + staging + production deployment`
**Priority**: 🟢 Low (can deploy manually initially)
**Depends on**: Task 1

**What to do**:
1. Create `.github/workflows/ci.yml`:
   - Trigger: on pull request to `main`
   - Steps:
     1. Checkout code
     2. Setup Bun
     3. `bun install`
     4. `bunx turbo lint` — lint all packages
     5. `bunx turbo typecheck` — TypeScript checks all packages
     6. `bunx turbo test` — run all Vitest tests
     7. `grep -r "process.env" apps/web/src/` — fail if found (Cloudflare Pages guard)
     8. `bunx turbo build` — verify everything builds
2. Create `.github/workflows/deploy-staging.yml`:
   - Trigger: on push to `main` (after PR merge)
   - Steps:
     1. Checkout + Bun + install
     2. Run tests (same as CI)
     3. Deploy `apps/web` to Cloudflare Pages staging (via Wrangler)
     4. Deploy `apps/api` to Fly.io staging (via `flyctl deploy`)
     5. Build + push `apps/agent-image` Docker image to Fly.io registry
3. Create `.github/workflows/deploy-production.yml`:
   - Trigger: manual (`workflow_dispatch`) — never auto-deploy to production
   - Steps: same as staging but targeting production environment
   - Requires approval (GitHub environment protection rules)
4. All workflows need these secrets configured in GitHub:
   - `FLY_API_TOKEN`
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`

**QA**:
- CI workflow runs lint, typecheck, test, and build on PRs
- `process.env` grep check fails the CI if found in `apps/web/src/`
- Staging deploys on merge to main
- Production requires manual trigger
- All secrets are referenced via `${{ secrets.* }}`, never hardcoded
- Workflows use Bun (not npm/yarn)

## Final Verification Wave

> **IMPORTANT**: Before marking the project as complete, the developer MUST run through this checklist and get explicit user sign-off.

### Full Flow Verification
- [ ] **Signup → Payment → Onboarding → Agent Provision → Welcome Email**: Create a test account, complete payment (Lemon Squeezy test mode), fill onboarding quiz, verify agent machine is created on Fly.io, verify welcome email received via Resend
- [ ] **Chat Flow**: Send a message from dashboard, verify it routes through gateway to agent via `.internal` DNS, verify SSE streaming response displays in UI
- [ ] **Inventory Update**: Tell agent "I bought 2 lbs of chicken and rice", verify agent acknowledges and stores in SQLite memory
- [ ] **Meal Plan Request**: Ask agent for dinner suggestion, verify it considers inventory + dietary profile + season
- [ ] **Shopping List Cron**: Trigger cron manually, verify agent generates shopping list, verify email sent via Resend batch API
- [ ] **Account Deletion**: Click delete, verify warning modal, verify Day 0 email, fast-forward and verify Day 7 + Day 13 emails, verify Day 14 hard delete (Neon rows gone, Fly machine destroyed, subscription cancelled)
- [ ] **Provisioning Failure Recovery**: Simulate Fly API failure, verify retry logic (3 attempts), verify `provisioning_failed` status, verify user can retry from dashboard
- [ ] **Auth Edge Cases**: Expired JWT returns 401, missing JWT returns 401, invalid JWT returns 400, OAuth login/logout cycle works

### Security Verification
- [ ] Agent containers have no public IP (`.internal` only)
- [ ] No `process.env` usage in `apps/web/` (Cloudflare Pages)
- [ ] Lemon Squeezy webhooks verify HMAC SHA-256 signature
- [ ] Better Auth CORS only allows `app.dailydish.com`
- [ ] Agent tool allowlist restricts to: email, memory, cron tools only
- [ ] RLS policies prevent cross-user data access

### Performance Verification
- [ ] Fly auto-start wakes agent in < 3 seconds
- [ ] SSE chat response begins streaming within 2 seconds of agent wake
- [ ] Staggered cron does not spike Fly costs (check billing)
- [ ] Resend batch API stays within rate limits during bulk sends
