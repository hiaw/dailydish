# Decisions
- Used `bun` as the package manager.
- Used `turbo` for monorepo management.
- Configured workspaces for `apps/*` and `packages/*`.
- Added `packageManager` field to root `package.json`.
- Renamed `pipeline` to `tasks` in `turbo.json` to comply with Turbo 2.0.

# Decisions
- Added `"exports": { ".": "./src/index.ts" }` to all workspace `package.json` files.
