
## API Gateway Setup
- Hono API Gateway with Better Auth and JWT verification implemented.
- Middleware order is critical: CORS -> Rate Limit -> Auth -> Routes.
- Workspace dependencies need `turbo` or `bun run` to resolve correctly in monorepo.
- `hono/jwt` middleware is a good choice for JWT verification in Hono.
- `better-auth` needs `BETTER_AUTH_SECRET` for JWT verification.
