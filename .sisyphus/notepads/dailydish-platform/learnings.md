
## API Gateway Setup
- Hono API Gateway with Better Auth and JWT verification implemented.
- Middleware order is critical: CORS -> Rate Limit -> Auth -> Routes.
- Workspace dependencies need `turbo` or `bun run` to resolve correctly in monorepo.
- `hono/jwt` middleware is a good choice for JWT verification in Hono.
- `better-auth` needs `BETTER_AUTH_SECRET` for JWT verification.

## Agent Router (Task 9)
- Hono routes use `AppEnv` type with `Variables: { userId: string; jwtPayload: unknown }` for typed context
- Auth middleware sets `userId` via `c.set('userId', payload.sub)` from JWT
- Tests use `bun:test` `mock.module()` for mocking `@dailydish/db` and `drizzle-orm` — must be called before importing the module under test
- Hono's `app.request()` is used for testing routes without a real server
- SSE streaming done via returning `new Response(readableStream)` with appropriate headers — no need for `streamSSE` helper
- Fly internal DNS pattern: `http://{machineId}.vm.{appName}.internal:8080`
- `@dailydish/shared` was added as workspace dependency to api package for `chatMessageSchema`
- Pre-existing test failures in provisioner.test.ts and email.test.ts are unrelated

## Task 8: Agent Provisioner

- `@dailydish/shared` only exports from root `.` — no subpath exports like `@dailydish/shared/constants`. Import directly from `@dailydish/shared`.
- Bun mock `bunMock.module()` for DB: use `Object.assign()` on objects (not primitives) for table identifiers. `Object.assign('string', { ... })` doesn't extend strings.
- Mock DB pattern: create in-memory stores (`userStore`, `profileStore`) keyed by ID and match based on `eq()` returning `col=val` strings.
- `retryFailedProvisionings` queries users by `fly_machine_status = 'provisioning_failed'` — the mock needs to return an iterable array, not just an object with `.limit()`.
- There's already an `agent` route at `/api/agent` (from onboarding task). Provisioning route also mounts at `/api/agent` — no conflict since endpoints differ (`/retry-provision` vs onboarding endpoints).
- The email.test.ts failure (`Missing API key`) is pre-existing — not related to provisioner changes.
