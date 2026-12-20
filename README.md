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

Settings can go in a `.env` file (copy `.env.example`); real environment
variables win over it.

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
| Admin | (command line, above) | — | Approves teachers and any student; everyone's status; per-teacher statistics; site-wide charts; moves a student to another teacher; deletes accounts |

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
- Lists of people show 50 at a time, with **Show more** for the rest.
- **Deleting** an account (admins only) removes it with its sessions,
  activity and reset links. A deleted teacher's students stay, without a
  teacher, for an admin to reassign. Admins cannot delete themselves or
  another admin.

## Passwords

- **Change password:** every dashboard has an Account section. Changing the
  password signs out the user's other devices.
- **Forgotten password:** there is no email, so staff hand out reset links.
  A teacher clicks **Reset password** on one of their students (an admin, on
  any student or teacher) and sends the link privately, for example on
  WhatsApp. The link works once, expires after 24 hours, and stops working
  if a newer link is made or the password is changed. Using it sets the new
  password, signs the user out everywhere else, and signs them in.
- Whoever holds a link can set the password, so treat it like a password.
  Teachers can make links only for their own students. The token sits after
  the `#` in the URL, so browsers never send it to the server or in
  `Referer` headers.
- **An admin who forgot their own password** runs, on the server:

  ```bash
  npm run reset-link -- admin@example.com
  ```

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
  `Permissions-Policy`, and HSTS in production.

Data lives in `data/medhaskill.db` (SQLite, git-ignored).

## Running it in production

- **Health check:** `GET /healthz` answers `{"ok":true}` while the database
  responds, for uptime monitors and load balancers.
- **Logs:** in production each request is logged on one line (time, method,
  path, status, duration, IP). Query strings are left out. Errors go to
  stderr.
- **Housekeeping:** at start-up and every hour the server deletes expired
  sessions and spent reset links, and student activity older than
  `ACTIVITY_RETENTION_DAYS` (365 by default).
- **Backups:** `npm run backup` writes a consistent copy of the database to
  `data/backups/` while the server runs, and keeps the newest 14. Run it
  daily (cron, or your host's scheduler) and copy that folder to another
  machine or storage bucket: a backup on the same disk does not survive the
  disk. To restore, stop the server and put a backup in place of
  `medhaskill.db`.
- **Shutdown:** on `SIGTERM` or `SIGINT` the server finishes open requests
  and closes the database cleanly.
- Pages are gzip-compressed; images are cached for a week.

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
| `server/password-reset.js` | One-time reset tokens |
| `server/maintenance.js` | Hourly clean-up of old sessions, links and activity |
| `server/make-admin.js` | Promotes an account to admin |
| `server/reset-link.js` | Prints a reset link (command line) |
| `server/backup.js` | Database backups |
| `js/auth.js` | Shows who is signed in; Dashboard and sign-in/out buttons |
| `js/login.js` | The sign-in and create-account forms |
| `js/reset-password.js` | The reset link page |
| `js/dashboard.js` | Student, teacher and admin dashboards |

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `HOST` | `127.0.0.1`, or `0.0.0.0` in production | Interface to bind |
| `NODE_ENV` | — | Set to `production` for `Secure` cookies, HSTS and request logs |
| `PUBLIC_URL` | — | The site's address, e.g. `https://medhaskill.in`. Used in reset links and to accept the site's own requests behind a proxy |
| `DATABASE_PATH` | `data/medhaskill.db` | SQLite file location |
| `TRUST_PROXY` | off | Set (e.g. `1`) behind a reverse proxy so rate limits see real client IPs |
| `ACTIVITY_RETENTION_DAYS` | `365` | Days of activity to keep; `0` keeps it forever |
| `LOG_REQUESTS` | on in production | `1` or `0` |
| `BACKUP_DIR` | `data/backups` | Where `npm run backup` writes |
| `BACKUP_KEEP` | `14` | How many backups to keep |

## Deploying

The site needs a host that runs Node.js and keeps files on disk between
restarts (for the database), such as a VPS, Render with a persistent disk, or
Railway with a volume. Static-only hosting (GitHub Pages, a plain Vercel
static deploy) will not run it.

In production, serve over HTTPS and set `NODE_ENV=production`: session cookies
are then `Secure`, so sign-in does not work over plain HTTP. Behind a proxy,
also set `TRUST_PROXY`, and set `PUBLIC_URL`.

### With Docker

```bash
docker build -t medhaskill .
docker run -d --name medhaskill --restart unless-stopped -p 3000:3000 \
  -v medhaskill-data:/app/data \
  -e PUBLIC_URL=https://your-domain -e TRUST_PROXY=1 \
  medhaskill
```

The image runs as a non-root user with `NODE_ENV=production` and keeps the
database in the `/app/data` volume. Docker checks `/healthz` every 30 seconds.
Run backups inside the container with
`docker exec medhaskill node --disable-warning=ExperimentalWarning server/backup.js`.

### Checks on every push

`.github/workflows/test.yml` runs the tests on Node 22 and 24, builds the
Docker image and checks that it starts and answers `/healthz`.

### Before going live

- [ ] A domain and HTTPS (a reverse proxy such as Caddy or nginx, or the
      host's own HTTPS), with `NODE_ENV=production`, `PUBLIC_URL` and
      `TRUST_PROXY` set.
- [ ] A persistent disk or volume for `data/`.
- [ ] Daily `npm run backup`, copied off the server, and one test restore.
- [ ] An uptime monitor on `/healthz`.
- [ ] The first admin created with `npm run make-admin`.
- [ ] A privacy policy. The site stores names, emails and learning activity,
      possibly of minors; India's Digital Personal Data Protection Act applies.
- [ ] A decision on the public module sites (see below).

Rate limits are kept in memory, so run a single server process, or move them
to a shared store such as Redis before scaling out.

## Known limits

- The modules and PDFs are hosted on their own `*.vercel.app` sites, which
  are public. This server hides those links from signed-out users, but anyone
  who already has a link can open it directly. Closing that gap needs changes
  to those sites (for example, checking a token from this server).
- There is no email: no self-service password reset and no email
  verification. Both need an email provider (e.g. Amazon SES, Resend,
  Brevo). Nobody is emailed when they are approved; they see it on their
  dashboard.
- The database uses Node's built-in SQLite module, which Node still marks
  experimental (the warning is hidden). It is stable in practice, but pin
  the Node major version you deploy.
- Dashboards load every person at once and page through them in the browser.
  That is fine for thousands of accounts; much beyond that, the APIs should
  page on the server.
