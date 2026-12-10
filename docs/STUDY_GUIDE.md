# GamersHub Study Guide

A guide for explaining GamersHub in interviews and thesis defenses. Each section points to the real files so you can open the code while you study.

Live site: https://gamers-hub-red.vercel.app  
API: https://gamershub-api.onrender.com  
Repo: https://github.com/jamessabby/GamersHub

---

## 1. The project in 30 seconds

GamersHub is a web platform for a university esports community. Students sign up, verify their school, and then use a social feed, browse tournaments, schedules, leaderboards, events, and livestreams. Admins moderate content and run tournaments. A superadmin manages roles and reviews the audit log.

**Stack**

| Layer | Technology | Hosted on |
|---|---|---|
| Frontend | Plain HTML, CSS, JavaScript (no framework) | Vercel (static hosting) |
| Backend | Node.js + Express 5 REST API | Render (free web service) |
| Database | Microsoft SQL Server (T-SQL) | Azure SQL Database (free serverless tier) |
| Email | Brevo transactional email API (SMTP fallback for local use) | Brevo |
| Sign-in | Username/password + email code, or Google OAuth | Google Cloud |

How a request travels: the browser loads pages from Vercel, those pages call the API on Render, and the API reads and writes Azure SQL. Nothing runs on a personal laptop.

---

## 2. System architecture

### 2.1 Frontend (`frontend/`)

- Pages are grouped by who uses them: `auth/` (landing, login, register, MFA, school verification), `player/`, `admin/`, `superadmin/`, and `public/` (tournament registration and payment result pages).
- `frontend/shared/js/auth-state.js` is the most important frontend file:
  - Stores the session (`gh_session`) in `localStorage` and the in-progress MFA ticket (`gh_pending_mfa`) in `sessionStorage`.
  - Wraps `fetch` so every API call gets an `Authorization: Bearer <token>` header.
  - Sends each role to its own dashboard, and sends users with no school info to the school verification page.
  - Holds the backend URL (`window.GAMERSHUB_API_BASE`).
- User text is put into the page through `innerHTML`, so it is escaped first with `escapeHtml` to prevent XSS. See `player/js/dashboard.js` and `player/js/events.js`.

### 2.2 Backend (`backend/src/`)

Entry point: `app.js`. It sets up CORS, trusts Render's proxy (so rate limits see real visitor IPs), mounts the PayMongo webhook **before** the JSON body parser (it needs the raw body for signature checks), then mounts each domain's routes.

Every domain follows the same four layers:

| Layer | File pattern | Job | Example |
|---|---|---|---|
| Route | `*.routes.js` | URL + middleware wiring | `auth/auth.routes.js` |
| Controller | `*.controller.js` | Read the request, call the service, choose the status code | `auth/auth.controller.js` |
| Service | `*.service.js` | Business rules and validation | `auth/auth.service.js` |
| Repository | `*.repository.js` | Parameterized SQL queries | `users/user.repository.js` |

**Why layers:** each part changes for one reason. SQL can change without touching business rules, and rules can be tested without HTTP.

Domains: `auth`, `users` (profiles, friends, notifications), `feed`, `reactions`, `stream`, `tournaments`, `events`, `admin` (admin + superadmin), `audit`, `payments`.

**Microservices framing (be honest about this):** the code is split by service the way microservices would be, and each service owns its tables. But it runs as **one process with one database**, so it is a *modular monolith*, or "microservices-inspired". Splitting it into separate deployable services would be a later step.

### 2.3 Middleware (`backend/src/middleware/`)

- `requireAuth`: reads the bearer token, hashes it, looks up the session in `AUTH_SESSION`, loads the user, and rejects with 401 if anything is missing or expired.
- `optionalAuth`: same lookup, but lets anonymous visitors through (used for public pages that can personalize).
- `requireRole("admin", "superadmin")`: 403 unless the user has one of the roles.
- `ensureScopedUserAccess("userId")`: a user may only change *their own* profile, friends, and notifications; admins are allowed through.
- `rate-limit.middleware.js`: caps login, MFA, sign-up, and email-sending requests per IP (returns 429).

### 2.4 Deployment

| Piece | Setup | Gotcha we hit |
|---|---|---|
| Vercel | Root directory `frontend`, no build step | `vercel.json` had invalid properties (`public`, `rootDirectory`) that broke every deploy |
| Render | Root directory `backend`, `npm install`, `npm start`, secrets as environment variables | Free tier sleeps when idle; UptimeRobot pings `/api/auth/test` every 5 minutes. Free tier also blocks outbound SMTP and has no IPv6, so email moved to Brevo's HTTPS API |
| Azure SQL | Resource group `gamershub-rg`, server `gamershub-sabio`, database `GAMERSHUB`, free serverless offer with auto-pause | Firewall only allows my laptop and Render's IP ranges; the keep-alive ping deliberately avoids the database so it doesn't burn the free compute allowance |

---

## 3. Database design

One Azure SQL database, 21 tables. Setup script: `backend/sql/000_single_database_setup.sql`. Demo data: `backend/scripts/seed-mock-data.js`.

### 3.1 Tables by service

| Service | Tables |
|---|---|
| Auth | `USERS`, `AUTH_SESSION`, `AUDIT_LOG` |
| User profile | `USER_PROFILE`, `FRIENDS` |
| Feed | `POST`, `STREAM`, `COMMENT` (stream chat), `STREAM_REACTION`, `NOTIFICATION`, `EVENT` |
| Reactions | `POST_REACTION`, `POST_COMMENT` |
| Tournaments | `TOURNAMENT`, `TEAM`, `TOURNAMENT_TEAM`, `MATCH`, `MATCH_STATS`, `LEADERBOARD_ENTRY`, `TOURNAMENT_REGISTRATION`, `TOURNAMENT_REGISTRATION_PARTICIPANT` |

### 3.2 Design decisions worth explaining

- **Foreign keys only inside the tournament group.** Cross-service links (for example `POST.USER_ID` to `USERS`) are plain integers. The services used to live in separate databases, and SQL Server can't enforce foreign keys across databases. Keeping it this way preserves service boundaries.
- **Composite primary keys** stop duplicates: `POST_REACTION (POST_ID, USER_ID)` means one reaction per user per post; `FRIENDS (USERA_ID, USERB_ID)` is one row per pair.
- **`PUBLIC_ID` GUID columns** (`USERS`, `TOURNAMENT_REGISTRATION`) give outsiders a non-guessable ID instead of exposing sequential integer IDs.
- **Money in centavos** (`REGISTRATION_FEE_AMOUNT INT`) avoids floating-point rounding errors.
- **Fee snapshot:** `TOURNAMENT_REGISTRATION.FEE_AMOUNT` copies the fee at sign-up, so changing a tournament's fee later doesn't rewrite old registrations.
- **Key/value stats:** `MATCH_STATS (STAT_KEY, STAT_VALUE)` stores any game's stats (kills, assists, ACS) without schema changes.
- **Leaderboard override:** standings are calculated from `MATCH` scores unless rows exist in `LEADERBOARD_ENTRY`, which lets admins correct them by hand.
- **Filtered unique indexes:** `GOOGLE_SUB` is unique only when not null, since most users don't sign in with Google.
- **Email is not unique on purpose:** login is by username, and several demo accounts share one inbox.

### 3.3 Migration story (good interview story)

The project started with five local SQL Server databases (one per service) using Windows authentication. When moving to the cloud: Azure SQL Database does not support `USE` or cross-database joins, so I merged everything into one database, removed database-name prefixes from queries, rebuilt eight tables that had never been scripted by reading the repository queries, and wrote one idempotent setup script plus a transactional seed script.

---

## 4. Authentication and security

### 4.1 Password login with email code (MFA)

Files: `frontend/auth/js/login.js`, `frontend/auth/js/mfa.js`, `backend/src/auth/auth.service.js`, `backend/src/auth/token.util.js`, `backend/src/auth/mail.util.js`.

1. `POST /api/auth/login`: the service finds the user and checks the password with `bcrypt.compare`. No session yet; it returns a **signed MFA ticket** that expires in 5 minutes.
2. The browser stores the ticket in `sessionStorage` and opens the MFA page.
3. `POST /api/auth/mfa/setup`: the server creates a random 6-digit code, emails it, and puts only the code's **SHA-256 hash** inside a new signed ticket. The plain code is never stored.
4. `POST /api/auth/mfa/verify`: the server hashes what the user typed and compares with a **timing-safe** comparison.
5. On success the server creates a session: 32 random bytes as the token. Only the token's hash is saved in `AUTH_SESSION` (7-day expiry). The raw token goes to the browser.

**Why hash the session token?** If the database leaks, the attacker gets hashes, not usable tokens. Same idea as password hashing.

**Signed tickets:** `token.util.js` signs a JSON payload with HMAC-SHA256 using `SESSION_SECRET`. Any change to the payload breaks the signature. This is the same idea as a JWT, implemented by hand.

### 4.2 Google sign-in (OAuth 2.0 authorization code flow)

1. `/api/auth/google/start` redirects to Google with a signed `state` value (protects against forged callbacks).
2. Google sends the user back to `/api/auth/google/callback` with a one-time code.
3. The backend exchanges the code for tokens (server-to-server, with the client secret), then fetches the profile.
4. It finds the user by Google ID, then by verified email, or creates a new user, and creates a session directly. The email code step is skipped because Google already authenticated the user.

### 4.3 Role-based access control (RBAC)

- Roles: `user`, `admin`, `superadmin`, stored in `USERS.USER_ROLE` with a database `CHECK` constraint.
- Enforced on the **server** with `requireRole`, not just by hiding buttons. A regular user calling an admin URL gets 403.
- Only a superadmin can promote or demote users; the change is saved in SQL and written to `AUDIT_LOG`.

### 4.4 Other protections

| Threat | Protection | Where |
|---|---|---|
| SQL injection | Every query uses parameters (`.input(...)`), never string building | all `*.repository.js` |
| Password theft | bcrypt with cost 10 | `auth.service.js` |
| Brute-forcing passwords or the 6-digit code | Per-IP rate limits (10 tries / 15 min; 5 emails / 15 min) | `middleware/rate-limit.middleware.js` |
| XSS | User text escaped before `innerHTML` | `dashboard.js`, `events.js` |
| Fake payment notifications | PayMongo webhook HMAC signature check; rejects everything if no secret is configured | `payments/webhook.routes.js` |
| Large or wrong uploads | multer size limits and file-type filters | `*.upload.js` |
| Leaked secrets | All keys in environment variables, `.env` is git-ignored | Render settings |
| Open database | Azure firewall allows only known IP ranges | Azure Networking |

### 4.5 Known limitations (say these before an interviewer finds them)

- No automated test suite; testing was manual and endpoint-level.
- The rate limiter is in memory: fine for one server, but several servers would need a shared store like Redis.
- The session token lives in `localStorage`, so an XSS bug could steal it. HttpOnly cookies would be safer but need same-site hosting or CSRF protection.
- CORS allows any origin (`*`).
- Uploaded files are stored on Render's disk, which is wiped on redeploy.
- PayMongo payments are integrated in code but turned off in production; registrations fall back to manual admin approval.
- Verification emails come from a Gmail address through Brevo, so they may land in spam. A custom domain would fix that.

---

## 5. Feature map (what to show, where the code is)

| Feature | Frontend | Backend |
|---|---|---|
| Social feed, posts, reactions, comments, GIFs | `player/js/dashboard.js` | `feed/`, `reactions/` |
| Friends and notifications | `player/js/dashboard.js`, `profile.js` | `users/` |
| Tournaments, schedule, leaderboard | `player/js/tournaments.js`, `schedule.js`, `leaderboards.js` | `tournaments/` |
| Team registration (+ payment link) | `public/js/tournament-register.js` | `tournaments/`, `payments/` |
| Livestreams (+ Twitch section) | `player/js/livestream.js`, `stream-view.js` | `stream/` |
| Events | `player/js/events.js` | `events/` |
| Admin console (users, streams, tournaments, registrations, analytics) | `shared/js/admin-console.js` | `admin/` |
| Superadmin (roles, reports, audit) | `superadmin/*.html` | `admin/superadmin.routes.js`, `audit/` |

---

## 6. Practice interview questions

**Walk me through what happens when a user logs in.**
Password checked with bcrypt, then a short signed ticket instead of a session. A 6-digit code is emailed and only its hash is kept. When the code matches (timing-safe compare), the server issues a random session token, stores only its hash, and the frontend sends it as a bearer token on every request.

**Why not just use JWTs for sessions?**
Database-backed sessions can be revoked instantly (logout, banned user) by deleting or marking the row. A JWT stays valid until it expires unless you add a blocklist. I do use signed, JWT-style tokens for the short-lived MFA ticket, where revocation doesn't matter.

**How do you stop a regular user from calling admin endpoints?**
`requireRole` middleware on the server returns 403. Hiding the buttons is only cosmetic; the server is the real gate.

**How do you prevent SQL injection?**
Parameterized queries through the `mssql` driver. User input is never concatenated into SQL.

**Is this really microservices?**
It's microservices-inspired: separated by service in code and table ownership, but deployed as one process with one database. True microservices would add separate deployments, separate databases, and network calls between them, which is more operational cost than this project needed.

**What was the hardest problem?**
Deployment. The local SQL Server was lost, so I rebuilt the schema from the code and moved to Azure SQL. Then Render's free tier blocked SMTP, so verification emails timed out; I diagnosed it from the logs (first an IPv6 "network unreachable", then a hang) and switched to an HTTPS email API.

**How would you scale it?**
Move rate limiting and caching to Redis, move uploads to object storage (Azure Blob), add a paid always-on instance, add indexes for the heaviest feed queries, and add automated tests before splitting services out.

**What would you improve first?**
Automated tests, HttpOnly cookie sessions with CSRF protection, a custom email domain, and moving uploads off local disk.

**How did you use AI tools?**
For scaffolding, debugging, and deployment troubleshooting. I reviewed the changes and can explain how each part works, which is what this guide is for.

---

## 7. Concepts to review

- REST: resources, HTTP methods, status codes (200, 201, 400, 401, 403, 404, 409, 429, 500).
- Hashing vs encryption; why bcrypt is slow on purpose; salting.
- HMAC signatures and why timing-safe comparison matters.
- OAuth 2.0 authorization code flow and the `state` parameter.
- Sessions vs JWTs.
- SQL: joins, primary and foreign keys, composite keys, indexes, transactions (the seed script uses one).
- XSS and output escaping; SQL injection and parameters.
- Environment variables and secret management.
- Serverless databases, cold starts, and free-tier tradeoffs.

---

## 8. Suggested reading order

1. `backend/src/app.js` (how the server starts)
2. `backend/src/auth/auth.routes.js`, then `auth.controller.js`, then `auth.service.js` (login, MFA, Google)
3. `backend/src/auth/token.util.js` and `backend/src/middleware/auth.middleware.js` (tokens and sessions)
4. `backend/src/users/user.repository.js` (how SQL is written)
5. `backend/sql/000_single_database_setup.sql` (the schema)
6. `frontend/shared/js/auth-state.js` (how the frontend handles sessions)
7. One full feature end to end, such as tournaments: `tournaments/*.js` with `player/js/schedule.js`

Tip: paste a file into an AI assistant together with this guide and ask it to quiz you on that file.
