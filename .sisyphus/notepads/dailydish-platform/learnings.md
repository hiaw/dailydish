# Learnings
- Turborepo 2.0+ uses `tasks` instead of `pipeline` in `turbo.json`.
- `packageManager` field is required in root `package.json` for Turborepo to resolve workspaces correctly.
# Learnings
- Added  field to all workspace  files for proper module resolution in Turborepo/Bun workspaces.

# Learnings
- Added `exports` field to all workspace `package.json` files for proper module resolution in Turborepo/Bun workspaces.
## Database Setup
- Configured Drizzle ORM with Neon serverless driver.
- Defined 7 tables in schema.ts.
- Implemented RLS policies in rls.ts.
- Generated initial migrations.
- Verified with tests.
## Auth Setup
- Configured Better Auth with Drizzle adapter and JWT plugin.
- Mapped Better Auth tables to existing schema in packages/db/src/schema.ts.
- Verified schema compatibility with Better Auth CLI.
- Added tests to verify auth object creation and plugin loading.
## Database Schema Update
- Updated  to match Better Auth's expected schema for danielchong, , , and  tables.
- Added  table for JWT plugin.
- Preserved DailyDish-specific fields in danielchong table.
- Generated new migration using No config path provided, using default 'drizzle.config.json'
/Users/danielchong/Development/my-own-projects/dailydish2/drizzle.config.json file does not exist.
## Database Schema Update
- Updated packages/db/src/schema.ts to match Better Auth's expected schema for users, sessions, accounts, and verifications tables.
- Added jwks table for JWT plugin.
- Preserved DailyDish-specific fields in users table.
- Generated new migration using bunx drizzle-kit generate.
