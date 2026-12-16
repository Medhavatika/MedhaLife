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

## Accounts

Anyone can browse the home page and the course catalog. Opening a module or
its PDF notes requires an account.

- **Sign-up and sign-in** are at `/login.html`, in English and Hindi.
- **Passwords** are hashed with scrypt (OWASP-recommended settings) and a
  random salt per user. Plain passwords are never stored or logged.
- **Sessions** use a random token in an `HttpOnly`, `SameSite=Lax` cookie
  (`Secure` in production). The database stores only a SHA-256 hash of each
  token. Sessions last 7 days, renewed while the user stays active. Signing
  out deletes the session on the server.
- **Module and notes links** stay on the server. `/api/courses` leaves them
  out, and `/go/module/:id` and `/go/notes/:id` redirect to them only for
  signed-in users. Signed-out users are sent to sign-in and brought back
  afterwards.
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
| `js/auth.js` | Shows who is signed in, sign-in/out buttons |
| `js/login.js` | The sign-in and create-account forms |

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
  service.
