# postoque-site

Public site for postoque.com — landing page, demo login, and an authenticated
feature-preview dashboard showing the PostoQue module lineup.

## Stack

Node.js + Express + EJS views, session-based auth (`express-session`), single
demo account checked against a bcrypt hash. A real SQLite database
(`better-sqlite3`, pinned to `12.4.1` — see the "better-sqlite3" note below)
backs one table, `beta_signups`, for the landing page's beta-access form.
Everything else on the site is stateless.

## Environment variables

Set these in Coolify (never commit real values):

| Variable | Purpose |
|---|---|
| `PORT` | Port the server listens on (defaults to `3000`). |
| `SESSION_SECRET` | Long random string used to sign session cookies. |
| `DEMO_USER_EMAIL` | Email for the single demo account. |
| `DEMO_USER_PASSWORD_HASH` | bcrypt hash of the demo password. Generate with `node scripts/hash-password.js "the-password"`. |
| `DB_PATH` | Path to the beta-signups SQLite file (defaults to `./data/beta.db`). In production this must point inside a mounted persistent volume (see Deployment below) or every signup is lost on the next redeploy. |

## Local development

```bash
npm install
cp .env.example .env   # fill in SESSION_SECRET and DEMO_USER_PASSWORD_HASH
node scripts/hash-password.js "your-demo-password"   # paste the output into .env
npm start
```

Visit http://localhost:3000. A `data/` directory is created automatically on
first boot for the local SQLite file.

## Beta signups

The landing page (`/#beta`) collects email + optional name/company/note into
the `beta_signups` table. Resubmitting an already-registered email is treated
as success, not an error. Signed-in demo users can pull the full list as CSV
from `/admin/beta-signups.csv`.

## better-sqlite3 version pin

`better-sqlite3` is pinned to the exact version `12.4.1` in `package.json` —
do not bump it casually. Version `13.0.3` segfaults on this project's
deployment host regardless of base image; `12.4.1` is the known-good version
already proven in `postoque-app`. See that project's `decisions.md` for the
full incident.

## Deployment

Built and run via the included `Dockerfile` (Coolify auto-detects it). The
container listens on `PORT` (default `3000`) — make sure Coolify's "Ports
exposes" matches, and the host port mapping points at whatever port your
reverse proxy expects.

**Persistent volume required.** `DB_PATH` must point inside a Docker-managed
named volume mounted into the container (e.g. `/app/data`), the same pattern
already used for `postoque-app`'s `postoque-app-data` volume — otherwise beta
signups are wiped on every redeploy.
