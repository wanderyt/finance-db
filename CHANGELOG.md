# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.15.1] - 2026-11-29

### Fixed
- Fix Drizzle Studio exiting at startup with `Cannot find module './necessity.js'`. `drizzle-kit studio` cannot load local imports from `src/db/schema.ts`, so `NECESSITY_LEVELS` and `TAX_STATUSES` now live in `schema.ts`. `necessity.ts` and `tax.ts` re-export them.

## [1.15.0] - 2026-11-25

### Added
- Add `fin_items.tax_status` with `taxable` (计税), `exempt` (免税), and `tax` (税) values.
- Return `taxStatus`, `effectiveCategory`, and `effectiveSubcategory` in MCP item queries.
- Add an `effective` category scope that matches the item pair, or the record pair when the item has none.
- Add a one-time SQL migration that marks tax and tip rows and clears item pairs that copy the record pair.
- Add tests for the migration, effective category queries, and record assembly.

### Changed
- Use the `effective` scope as the default for `query_fin_items_by_category`. The earlier default was `either`.
- Preserve item category pairs and tax status from receipt analysis through `build_fin_record` and `create_fin_record`.
- Show item pairs and 计税 / 免税 labels in the review summary.
- Rename the `personal_priority` label from 享受 to 品质, matching new-finance 1.21.1.

## [1.14.0] - 2026-11-06

### Added
- Add 必需, 享受, 可选, and 突发 spending priorities with record defaults and item overrides.
- Add optional item reasons that users can edit.
- Add a one-time SQL migration with Docker execution guidance.
- Include the SQLite CLI in the Docker image for manual migrations.
- Add isolated tests for migration constraints, inheritance, receipt suggestions, and HTTP creation.

### Changed
- Return raw and effective item priorities in MCP queries.
- Preserve receipt priorities and reasons through MCP record assembly and creation.
- Show priorities and reasons in the review summary and accept complete reviewed item overrides.
- Document migration checks for databases shared with new-finance.

## [1.13.0] - 2026-10-28

### Added
- Add the `fin_photos` schema, types, and an idempotent SQL patch for product photos.
- Let `create_fin_record` attach up to six product photos through `photo_paths`.
- Validate product photo formats and the 5 MiB file limit before sending uploads.
- Add isolated tests for the schema, backups, restore, cleanup, and MCP uploads.

### Changed
- Save the complete sibling `uploads` directory with each manual or scheduled SQLite backup.
- Verify referenced receipt and product photo files before publishing a backup.
- Remove each expired backup's uploads directory during retention cleanup.
- Document database migration, shared storage, and restore of database and image backups.

## [1.12.0] - 2026-07-20

### Added
- 3 MCP **write / receipt-intake tools** (`src/mcp/tools/fin-write.ts`) so an agent (Todd) can turn a receipt image into a saved fin record with a human-in-the-loop review step. These are thin HTTP clients of the `new-finance` app — they do **not** touch the read-only SQLite handle; the app owns the Gemini receipt analysis, FX conversion, and the actual writes:
  - `analyze_receipt({ image_path })` — POSTs the image to `new-finance` `POST /api/receipts/analyze`; returns the extracted structured data (merchant, city, date, currency, totals, line items, suggested category — all in cents). No write.
  - `build_fin_record({ analysis, overrides? })` — pure assembly (no HTTP/DB): maps an `analyze_receipt` result into a complete `CreateFinRequest` payload and returns `{ record, summary }`, where `summary` is a dollars recap to show the user for approval. Normalizes the naive Gemini date to ISO-8601 UTC.
  - `create_fin_record({ record, image_path? })` — POSTs the confirmed payload to `new-finance` `POST /api/fin/create`; returns the created record (finId, all four currency amounts, fxId).
- MCP tool handlers may now be async (`src/mcp/tools/types.ts`) — the write tools await HTTP; existing sync read tools are unchanged.
- MCP config gains `financeApiUrl` (`FINANCE_API_URL`, default `http://localhost:3000`) and `financeApiKey` (`FINANCE_MCP_KEY`), used only by the write tools to authenticate to `new-finance` via an `X-Api-Key` header.

### Notes
- The write tools require the `new-finance` app to be running and reachable at `FINANCE_API_URL`, and `FINANCE_MCP_KEY` to match the app's env. They error clearly if the key is unset.
- Requires Node ≥18 for global `fetch`/`FormData`/`Blob`.

## [1.11.0] - 2026-06-08

### Added
- GitHub Actions Docker Hub publishing workflow (`.github/workflows/docker-publish.yml`) that builds `Dockerfile` after merges to `main` (or on manual dispatch) and pushes both `wanderyt/finance-db:<package-json-version>` and `wanderyt/finance-db:latest`. The versioned tag is read from `package.json`, so this release publishes `wanderyt/finance-db:1.11.0`. Requires the `DOCKERHUB_TOKEN` repository secret (Docker Hub access token for user `wanderyt`)
- `.dockerignore` exclusions so local SQLite databases, backups, env files, dependencies, and build output are never sent in Docker build contexts

## [1.10.1] - 2026-05-18

### Changed (data only — no code or API change)
- SQL migration `migrations/004_normalize_merchant_names.sql` consolidates merchant- and subcategory-name variants to canonical forms so the new discovery tools return one row per real-world entity instead of fragmented spellings:
  - `T&T`, `大统华` → `T&T Supermarket` (169 rows)
  - `Costco Wholesale` → `Costco` (defensive — 0 rows match today, future-proofs against extractor drift)
  - `Food Basic` → `Food Basics` (61 rows)
  - Subcategory dedup under `居家`: `美发美容` → `美容美发` (11 rows)
- Total of 241 rows updated, wrapped in a single `BEGIN`/`COMMIT` transaction for atomicity. Pre- and post-migration `SELECT` counts are printed by the script so the operator can sanity-check the merge.
- Runbook (backup → host-side or `docker exec` apply) is documented in the SQL file's header. The base image (`node:20-alpine`) doesn't ship with the `sqlite3` CLI; the runbook covers the one-shot `apk add sqlite` step needed for the in-container path.
- Server `SERVER_VERSION` and `package.json` version intentionally **not** bumped — no code changes.

## [1.10.0] - 2026-05-18

### Added
- 6 MCP **discovery tools** so AI clients can introspect the value space before calling the `query_fin_items_by_*` tools. Each returns rows ordered by `last_seen DESC, count DESC, value ASC` — recency wins so newer canonical values (e.g. a merchant name introduced by a recent extractor update) rank above legacy variants, but `count` is still surfaced so the client can see relative frequency:
  - `get_all_merchants` — distinct `fin.merchant` values
  - `get_all_cities` — distinct `fin.city` values
  - `get_all_categories` — distinct `fin.category` values (transaction-level only — line-item categories are intentionally not unioned in)
  - `get_all_subcategories` — distinct `fin.subcategory` values; optional `category` filter to scope to subcategories under a specific category
  - `get_all_brands` — distinct `fin_items.brand_name` values
  - `get_all_products` — distinct `(fin_items.name, fin_items.brand_name)` pairs; optional `search` / `brand` / `merchant` filters
- `DiscoveryRepository` (`src/repositories/discovery.repository.ts`) — read-only repository backing the discovery tools. Filters out NULL and whitespace-only values, **excludes future-dated transactions** (`fin.date <= datetime('now')`) so scheduled/recurring rows like rent and subscriptions don't dominate the recency-ordered view, and supports optional case-insensitive substring search
- `src/repositories/pagination.ts` — shared `DEFAULT_USER_ID = 1`, `DEFAULT_LIMIT = 50`, `MAX_LIMIT = 500`, and `clampLimit()` consumed by both `FinItemsRepository` and `DiscoveryRepository` (no longer cross-imported between the two repos)
- Shared `McpTool` interface and `runTool` helper (`src/mcp/tools/types.ts`) so both tool families can register into a single dispatch map
- Discovery zod schemas in `src/mcp/schemas.ts`
- Smoke-test coverage for every discovery method in `src/scripts/mcp-smoke.ts` (run via `yarn test:mcp`)
- SQL-level verification for every discovery query in `scripts/verify-mcp-sql.py`

### Changed
- `buildFinItemsTools()` now takes a `FinItemsRepository` argument (was zero-arg) and pre-binds it into each tool's handler closure. Internal refactor — no observable change to MCP clients
- `runTool()` signature changed from `(tool, repo, input)` to `(tool, input)` for the same reason; lives in `src/mcp/tools/types.ts` (re-exported from `tools/fin-items.ts` for back-compat with any in-repo imports)
- The 5 existing `query_fin_items_by_*` tool descriptions now point at the matching `get_all_*` tool as a "Tip" so AI clients discover the canonical-value workflow at `tools/list` time
- Bumped `package.json` version and `SERVER_VERSION` to 1.10.0

### Notes on backwards compatibility
- Strictly additive on the MCP wire: 6 new tools, no existing tool's name / required fields / result shape changed. Per the policy in `docs/mcp-server.md`, this is a **minor** version bump
- Recency ordering uses `MAX(fin.date)` (transaction date, not insert time). If old receipts are ever backfilled with the newer extractor, those values will look historical even when freshly normalized. The doc calls this out; a future `created_at` column on `fin` would resolve it without changing the tool surface
- The future-date filter compares `fin.date` lexicographically against `datetime('now')`. Because `fin.date` carries two formats (legacy `YYYY-MM-DD HH:MM:SS` and ISO `YYYY-MM-DDTHH:MM:SS.000Z`), a same-day ISO row could be misclassified as future (ASCII `T` > space). Day-boundary comparisons are correct, which covers the common case (excluding 2029-dated scheduled transactions)

## [1.9.0] - 2026-05-09

### Added
- MCP server (`src/mcp/`) exposing read-only finance-db queries over JSON-RPC stdio for use by external MCP clients (e.g. the `openclaw` project, Claude Desktop)
- 5 query tools, each joining `fin_items` to its parent `fin` transaction and returning the line item plus full transaction context (date, merchant, city, category, all four currency amounts):
  - `query_fin_items_by_merchant` — substring or exact merchant match (case-insensitive)
  - `query_fin_items_by_date_range` — inclusive `from`/`to` date window
  - `query_fin_items_by_city` — substring or exact city match (case-insensitive)
  - `query_fin_items_by_category` — category + optional subcategory, with `scope: "fin" | "item" | "either"` to control whether to match the transaction-level or line-item-level category
  - `query_fin_items_by_product` — match by `name`, `brand`, or both (against `fin_items.name` / `fin_items.brand_name`)
- `FinItemsRepository` (`src/repositories/fin-items.repository.ts`) — read-only repository with all 5 query methods. Default sort: `fin.date DESC`, then `fin_items.line_no ASC`. Default page size 50, hard cap 500. All queries hardcoded to `user_id = 1` via `DEFAULT_USER_ID` (DB is single-user)
- MCP-only logger (`src/mcp/logger.ts`) writing exclusively to stderr — required because the JSON-RPC protocol uses stdout
- MCP-only config (`src/mcp/config.ts`) reading just `DATABASE_URL` (default `./db/finance.db`) and `MCP_LOG_LEVEL`, decoupled from the heavyweight global env validation
- Zod input schemas (`src/mcp/schemas.ts`) and JSON Schemas for `tools/list`
- TypeScript smoke test (`src/scripts/mcp-smoke.ts`, runnable via `yarn test:mcp`) that exercises every repository method against `finance.db`
- Python SQL-level verifier (`scripts/verify-mcp-sql.py`) that confirms join, predicate, and ordering semantics without requiring Node deps
- New design doc `docs/mcp-server.md` documenting tools, result shape, configuration, client wiring, and architecture
- npm scripts: `mcp:dev` (tsx watch), `mcp:start` (compiled), `test:mcp` (smoke test); `bin.finance-db-mcp` entry pointing at `dist/mcp/server.js`

### Changed
- Bumped `package.json` version to 1.9.0
- Added dependencies: `@modelcontextprotocol/sdk` ^1.0.0, `zod` ^3.23.0
- `src/config/env.ts` no longer throws on missing env vars. Every variable now has a default that matches `.env.example`, so a `.env` file is optional. Numeric/enum values are still validated when explicitly set, so typos still surface. This removes a foot-gun where pointing an MCP client at the wrong entry (`dist/index.js` instead of `dist/mcp/server.js`) produced a confusing crash about `BACKUP_PATH` being missing.

## [1.8.1] - 2026-04-19

### Added
- `brand_name` (nullable TEXT) column on `fin_items` to track product brand (e.g., Kirkland, President's Choice); omitted for unbranded items like loose vegetables
- SQL migration `migrations/003_add_brand_name_to_fin_items.sql`
- `CLAUDE.md` with design doc index and guideline to keep docs up to date after every feature change

## [1.8.0] - 2026-04-16

### Added
- `red_pocket` transaction type for pocket money tracking
- SQL migration (`migrations/002_add_red_pocket_type.sql`) to add `red_pocket` to CHECK constraint
- High-level design document (`docs/high-level-design.md`)

### Fixed
- Backup failure in Docker (`disk I/O error`) caused by WAL checkpoint on read-only database connection
- Removed unnecessary WAL checkpoint in `createBackupForDatabase` — `better-sqlite3`'s `backup()` API handles consistency

### Changed
- Added type-safe union to `transactionType` column in Drizzle schema to match DB CHECK constraint
- Updated `PocketMoneyRepository.findByType()` parameter type from `string` to typed union

## [1.7.0] - 2026-02-02

### Added
- Automated pocket money tracking system for Robin
- Database schema with `pocket_money` and `pocket_money_job_state` tables
- Scheduled job to automatically add $5 weekly allowance every Sunday at 9:00 AM
- Intelligent backfill logic to catch up on missed weeks during service downtime
- Initial balance of $150 (Jan 1, 2026) with automatic history generation
- Comprehensive pocket money feature documentation
- Environment configuration for pocket money schedule and amount

### Changed
- Integrated pocket money job into main application startup/shutdown
- Added pocket money environment variables (POCKET_MONEY_SCHEDULE, POCKET_MONEY_WEEKLY_AMOUNT, POCKET_MONEY_ENABLED)

### Technical
- PocketMoneyRepository for transaction CRUD operations
- PocketMoneyJobStateRepository for job state tracking
- PocketMoneyService with backfill algorithm for missed weeks
- Migration script to initialize tables and seed initial data
- Transaction types: initial, weekly_allowance, bonus, deduction
- Hardcoded to Robin (person_id = 1) for single-child tracking

## [1.6.0] - 2026-01-27

### Added
- Docker Compose configuration for NAS deployment using pre-built image (wanderyt/finance-db)

### Changed
- Switched docker-compose.yml from local build to pre-built image for easier NAS deployment
- Simplified deployment workflow by using published Docker image instead of requiring local builds

## [1.5.0] - 2026-01-26

### Fixed
- Moved tsx from devDependencies to dependencies to ensure it's available after Docker build removes dev dependencies
- Fixed Docker runtime error where tsx was unavailable for start:all command execution
- Resolved issue with db:studio requiring tsx for config generation and studio startup scripts

## [1.4.0] - 2026-01-25

### Changed
- Migrated from Yarn 1.22.22 to Yarn Berry 4.12.0 (latest stable)
- Configured Yarn Berry with `nodeLinker: node-modules` for better-sqlite3 native module compatibility
- Updated Dockerfile to support Yarn Berry with Corepack
- Replaced `--frozen-lockfile` flag with `--immutable` in Dockerfile
- Fixed Dockerfile CMD to use `yarn` instead of `npm`
- Standardized all npm references to yarn across test scripts (test-backup.sh, test-multi-studio.sh)
- Updated README documentation with ~50 npm to yarn replacements
- Updated Claude Code settings for Yarn Berry permissions
- Regenerated yarn.lock in v8 format with enhanced metadata

### Technical
- Lockfile format upgraded from Yarn v1 to Yarn v8
- Added .yarnrc.yml configuration file
- Enabled global cache for faster installations
- Maintained traditional node_modules structure for native module compatibility

## [1.3.0] - 2026-01-25

### Changed
- Migrated from npm to yarn for package management and build tooling
- Updated Dockerfile to use yarn commands with frozen-lockfile for reproducible builds
- Updated all package.json scripts to use yarn instead of npm
- Replaced package-lock.json with yarn.lock

## [1.2.3] - 2026-01-25

### Fixed
- Fixed Docker build by using `npx tsc` instead of `npm run build` to ensure TypeScript compiler binary is properly resolved in Alpine Linux environment

## [1.2.2] - 2026-01-25

### Fixed
- Added explicit TypeScript type imports and annotations to resolve TS4023 and TS2322 compilation errors
- Fixed Docker build by properly typing database exports in database.ts
- Fixed type narrowing issue in StudioManagerService.loadConfig()

## [1.2.1] - 2026-01-25

### Fixed
- Resolved TypeScript compiler not found error in Docker build
- Docker build now installs all dependencies including devDependencies for build step
- Added npm prune to remove devDependencies after build to maintain minimal image size

## [1.2.0] - 2026-01-25

### Changed
- Improved Docker volume configuration for better data management
- Changed Docker volume mount from `./db` to `./data` for external data folder
- Consolidated backup storage within database directory structure (`db/backups`)
- Removed separate backups volume mount for cleaner Docker configuration
- Updated environment configuration to reflect new backup path organization

### Fixed
- Docker volume mounting now properly supports external data directories
- Backup files are now organized within the database directory for better cohesion

## [1.1.0] - 2026-01-25

### Added
- Multi-database support for Drizzle Studio with orchestration service
- Database configuration registry system (databases.config.json)
- Dynamic Drizzle config generation for each database
- StudioManagerService for managing multiple Studio instances
- Support for finance.db (port 4983) and task.db (port 4984)
- Per-database backup functionality with enhanced backup service
- Multi-database backup and cleanup operations
- Testing script for multi-database setup validation

### Changed
- Updated npm scripts to support multi-database workflow
- Enhanced backup system to handle multiple databases independently
- Updated Docker configuration to expose multiple ports (4983, 4984)
- Modified backup job to automatically backup all configured databases
- Backup filename format now includes database ID: `sqlite-backup-<dbId>-<timestamp>.db`

### Documentation
- Added comprehensive multi-database setup guide
- Documented local and remote access via Drizzle Studio proxy
- Added instructions for Docker deployment with multiple databases
- Explained configuration for adding new databases dynamically

## [1.0.0] - 2026-01-25

### Added
- Initial setup with Drizzle ORM for existing finance.db database
- Drizzle Studio integration for web-based database administration
- Comprehensive TypeScript schema definitions for all 10 database tables:
  - users, categories, fin, fin_items, fin_tags
  - fx_snapshots, persons, receipts, schedule_rules, tags
- Automated weekly backup system with node-cron scheduler
- Configurable backup retention (default: 90 days / 3 months)
- Manual backup triggers via npm scripts (`backup:now`, `backup:cleanup`)
- Docker support with Dockerfile and docker-compose.yml
- Volume mounting for persistent database and backup storage
- Winston logging framework with console and file outputs
- Environment-based configuration with validation
- Base repository pattern for type-safe CRUD operations
- Graceful shutdown handling for database connections and schedulers
- WAL mode enabled for better concurrent read performance
- Comprehensive README documentation
- Implementation plan in docs folder

### Configuration
- TypeScript with strict mode and ES2022 target
- ESM module system (NodeNext)
- better-sqlite3 for fast synchronous SQLite operations
- Drizzle Kit for schema introspection and Studio

### Scripts
- `npm run dev` - Development mode with auto-restart
- `npm run build` - Compile TypeScript
- `npm start` - Run compiled application
- `npm run db:studio` - Launch Drizzle Studio
- `npm run backup:now` - Create immediate backup
- `npm run backup:cleanup` - Clean old backups
- Docker scripts for build, up, down, and logs

[1.0.0]: https://github.com/yourusername/finance-db/releases/tag/v1.0.0
