# ChangeDesk Admin Portal

ChangeDesk is an Astro server-rendered portal for development change requests and WordPress content approvals. WordPress is the identity and content authority, including staged-content and approval status; the Portal owns the change-request workflow and is the only supported place to review and decide staged content for publication.

## Local setup

### 1. Configure environment

From the monorepo root, copy the local-development defaults:

```powershell
Copy-Item .env.example .env
```

Set `WORDPRESS_PORTAL_SHARED_SECRET` to the same random value in the monorepo `.env` and the WordPress Compose environment. Generate a value with `openssl rand -hex 32`; do not commit it. The host `DATABASE_URL` uses `localhost`, while Compose uses `ADMIN_PORTAL_DATABASE_URL` to connect to the `postgres` service.

`WORDPRESS_API_URL` defaults to `http://localhost:8050` on the host. Docker Compose uses `WORDPRESS_API_URL_DOCKER` (default `http://host.docker.internal:8050`) because `localhost` inside the Portal container is not the WordPress host. Use HTTPS for deployed environments.

### 2. Start PostgreSQL

Start only PostgreSQL when running the commands below on the host:

```powershell
docker compose up -d postgres
```

The Compose service publishes port `5432` by default. Set `POSTGRES_PORT` in `.env` if that port is already in use.

### 3. Install, migrate, seed, and run

Run these commands from the monorepo root:

```powershell
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

The Admin Portal is at `http://localhost:4323`. Alternatively, `docker compose up` starts PostgreSQL and the development container, then runs installation, migrations, seeding, and the development servers.

The seed command creates sample change requests and fixture identities, not login accounts. Sign in with an existing WordPress user and an Application Password generated in that user's WordPress profile. The Portal stores the linked WordPress user ID, roles, and capabilities; it does not store the Application Password.

## Identity and roles

The Portal validates WordPress Application Passwords through the WordPress REST API. After login, Portal-to-WordPress actions are signed with `WORDPRESS_PORTAL_SHARED_SECRET`; the plugin verifies the signature, resolves the actual WordPress user, and checks current capabilities before allowing content review or publication. This preserves the WordPress user as the actor in WordPress audit metadata.

Portal workflow access is derived from WordPress roles and capabilities:

- `administrator` can review all four change-request stages.
- `dev_approver_1` through `dev_approver_4` map to Lead, QA, Security, and Release approval respectively. The legacy WordPress role slugs `lead`, `qa`, `security`, and `release` are also recognized.
- `systems_developer` maps to the developer workflow.
- Content editing access is derived from WordPress edit capabilities. Content review access is derived from the WordPress publish capabilities for supported post types or `approve_content_merge`.

The Portal refreshes the acting user's WordPress identity before change-request approvals. WordPress validates content review permissions at the point of each action. Existing local Portal sessions are invalidated when the identity migration is applied; sign in again using a WordPress Application Password.

## WordPress content workflow

Edit and save pages, posts, Services, Values, and Promos in WordPress. The plugin stages edits instead of making them live. The WordPress editor remains the place for content authoring; the Portal shows the current-versus-staged diff and provides Approve, Reject, and Request changes actions. Staged content and its approval state remain stored in WordPress; the Portal does not contain a content editor.

Direct publishing from the WordPress editor is disabled for these content types. WordPress edit locks remain enabled to protect against two people editing the same content at once; a Portal reviewer does not need to open the editor to approve a submission. Users cannot approve their own staged edits.

## Development change requests

The Admin Portal is the development pipeline: requests move through Lead Code Review, QA & Responsive Test, Security & API Audit, and Release Sign-off. The former WordPress `dev_task` workflow UI, approval gate, dashboard widget, and deployment hook are no longer active. Existing `dev_task` records are retained in WordPress as a hidden archive.

After final sign-off, the Portal optionally sends a signed webhook when `DEV_DEPLOYMENT_WEBHOOK_URL` and `DEV_DEPLOYMENT_WEBHOOK_SECRET` are configured. The JSON payload includes the Portal change-request ID and number, repository, branch, linked pull requests, and release timestamp. The receiver should validate `X-AnotherStep-Signature` (`sha256=<HMAC-SHA256>`) and use `Idempotency-Key` to avoid duplicate deployments. Failed deliveries are recorded and can be retried by a Release approver or administrator from the request page. Without a webhook URL, the request is released and the delivery is marked `not configured`.

## Database and sessions

Versioned PostgreSQL migrations are in `database/migrations`; `pnpm db:migrate` records applied filenames in `schema_migrations` and safely skips migrations already applied. Seed data is implemented in `scripts/seed.mjs`.

Portal sessions use random tokens stored as SHA-256 hashes, `HttpOnly`/`SameSite=Lax` cookies, and a seven-day expiry. Passwords and Application Passwords are not stored by the Portal. Astro's same-origin form protection remains enabled. When deploying behind a reverse proxy, set `ADMIN_PORTAL_HOST` to the public hostname (without scheme or port).
