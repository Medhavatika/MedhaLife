# MedhaLife

The MedhaSkill ITI learning website, served by a small Node.js server that
handles user accounts.

## Run it

Requires Node.js 22.13 or newer.

```bash
npm install
npm start        # http://127.0.0.1:3000
npm run dev      # same, restarts when server files change
npm test
```

Opening the HTML files directly, or serving them with a plain static server,
no longer works: the course list and sign-in need the API.

### First admin

Admins cannot sign up through the website. Create an account at
`/login.html`, then promote it from the command line:

```bash
npm run make-admin -- you@example.com
```

## Roles and approval

Anyone can browse the home page and the course catalog. Opening a module or
its PDF notes needs an **approved** account.

| Role | Signs up as | Approved by | Dashboard (`/dashboard.html`) |
| --- | --- | --- | --- |
| Student | Student, picking their teacher from the list of approved teachers (or "not listed") | Their teacher, or an admin | Approval status, courses opened, "continue learning", recent activity |
| Teacher | Teacher | An admin | Approves or rejects their own students; student activity, per-student activity log, active students per day, most opened courses |
| Admin | (command line, above) | — | Approves teachers and any student; everyone's status; per-teacher statistics; site-wide charts; moves a student to another teacher |

- Until approved, users can sign in and see their dashboard, but modules and
  notes stay locked.
- Approving, rejecting or revoking takes effect on the user's next request;
  they do not need to sign in again.
- Teachers only ever see students who chose them. A student with no teacher
  is approved by an admin, who can also assign them a teacher.
- **Activity tracked:** sign-up, sign-in, and each module or notes open
  (through `/go/...`). What a student does inside a module happens on the
  module's own site and is not tracked.
- Teacher and admin statistics cover the last 7, 30 or 90 days, counted in
  the viewer's local days.
- Accounts created before roles existed become pending students when the
  database is upgraded; an admin approves them.

## Accounts and security

- **Sign-up and sign-in** are at `/login.html`, in English and Hindi.
- **Passwords** are hashed with scrypt (OWASP-recommended settings) and a
  random salt per user. Plain passwords are never stored or logged.
- **Sessions** use a random token in an `HttpOnly`, `SameSite=Lax` cookie
  (`Secure` in production). The database stores only a SHA-256 hash of each
  token. Sessions last 7 days, renewed while the user stays active. Signing
  out deletes the session on the server.
- **Module and notes links** stay on the server. `/api/courses` leaves them
  out, and `/go/module/:id` and `/go/notes/:id` redirect to them only for
  approved users. Signed-out users are sent to sign-in and brought back
  afterwards; users awaiting approval are sent to their dashboard.
- **Every dashboard API checks the caller's role on the server.** The pages
  only display what those APIs return.
- **Abuse protection:** login attempts are rate-limited per IP and per email,
  sign-ups per IP. A wrong password and an unknown email get the same answer
  in the same time. Cross-site and non-JSON POSTs are refused.
- **Headers:** Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff`,
  and HSTS in production.

Data lives in `data/medhaskill.db` (SQLite, git-ignored).

### Code map

| Path | What it does |
| --- | --- |
| `server/index.js` | Starts the server, reads configuration |
| `server/app.js` | Routes, static files, security headers |
| `server/auth.js` | Sign-up, sign-in, sign-out, sessions |
| `server/passwords.js` | Password hashing |
| `server/courses.js` | Course catalog and the protected `/go` links |
| `server/dashboard.js` | Dashboard APIs and who may approve or view whom |
| `server/activity.js` | Activity log and the statistics queries |
| `server/db.js` | Schema and numbered migrations |
| `server/make-admin.js` | Promotes an account to admin |
| `js/auth.js` | Shows who is signed in; Dashboard and sign-in/out buttons |
| `js/login.js` | The sign-in and create-account forms |
| `js/dashboard.js` | Student, teacher and admin dashboards |

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `HOST` | `127.0.0.1`, or `0.0.0.0` in production | Interface to bind |
| `NODE_ENV` | — | Set to `production` for `Secure` cookies and HSTS |
| `DATABASE_PATH` | `data/medhaskill.db` | SQLite file location |
| `TRUST_PROXY` | off | Set (e.g. `1`) behind a reverse proxy so rate limits see real client IPs |

## Deploying

The site now needs a host that runs Node.js and keeps files on disk between
restarts (for the database), such as a VPS, Render with a persistent disk, or
Railway with a volume. Static-only hosting (GitHub Pages, a plain Vercel
static deploy) will not run it.

In production, serve over HTTPS and set `NODE_ENV=production`: session cookies
are then `Secure`, so sign-in does not work over plain HTTP. Behind a proxy,
also set `TRUST_PROXY`.

Rate limits are kept in memory, so run a single server process, or move them
to a shared store such as Redis before scaling out.

## Known limits

- The modules and PDFs are hosted on their own `*.vercel.app` sites, which
  are public. This server hides those links from signed-out users, but anyone
  who already has a link can open it directly. Closing that gap needs changes
  to those sites (for example, checking a token from this server).
- There is no password reset or email verification yet; both need an email
  service. Nobody is emailed when they are approved; they see it on their
  dashboard.
- The activity log grows without limit; at large scale, old rows should be
  archived or summarised.
