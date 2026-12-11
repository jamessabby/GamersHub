# GamersHub

A web-based university esports management platform for DLSU-D. It brings authentication, tournaments, livestreams, and social interaction into one place, with role-based access control and a structured RESTful backend.

**Live site:** https://gamers-hub-red.vercel.app
**API:** https://gamershub-api.onrender.com

> The API runs on a free Render tier, so the first request after a period of inactivity may take a few seconds to wake up.

<!-- 📸 SCREENSHOT 1 (hero): Landing page or User Dashboard, full-width.
     Suggested file: docs/screenshots/hero.png -->
![GamersHub dashboard](docs/screenshots/hero.png)

---

## Features

**For players**
- Social feed with posts (text, image, video), reactions, comments, and GIFs
- Friends system and notifications
- Tournaments, game schedule, and leaderboards
- Team registration for tournaments
- Livestream explorer, including a Twitch section
- University events page and editable profile

**For admins**
- Admin dashboard and analytics
- User management (moderator level)
- Stream moderation and publishing
- Tournament, schedule, leaderboard, and event management
- Registration review and approval

**For superadmins**
- Promote or demote users between `user` and `admin` (superadmin only)
- Reports generation
- Audit log of sensitive actions

<!-- 📸 SCREENSHOT 2: Player view, e.g. Tournaments or Livestream Explorer.
     Suggested file: docs/screenshots/player.png -->
![Player view](docs/screenshots/player.png)

<!-- 📸 SCREENSHOT 3: Admin view, e.g. Analytics or User Management.
     Suggested file: docs/screenshots/admin.png -->
![Admin view](docs/screenshots/admin.png)

<!-- 📸 SCREENSHOT 4: Superadmin view, e.g. Audit log or RBAC page.
     Suggested file: docs/screenshots/superadmin.png -->
![Superadmin view](docs/screenshots/superadmin.png)

---

## Tech Stack

| Layer | Technology | Hosting |
|---|---|---|
| Frontend | Plain HTML, CSS, JavaScript (no framework) | Vercel |
| Backend | Node.js + Express 5 REST API | Render |
| Database | Microsoft SQL Server (T-SQL) | Azure SQL Database |
| Email | Brevo transactional email API (SMTP fallback locally) | Brevo |
| Sign-in | Username/password + email code (MFA), Google OAuth | Google Cloud |
| Other | bcrypt, multer, nodemailer, Giphy, Twitch/IGDB, PayMongo (integrated, off in production) | |

## Architecture

The browser loads static pages from Vercel, those pages call the Express API on Render, and the API reads and writes Azure SQL.

<!-- 📸 SCREENSHOT 5 (optional): Architecture or Database diagram (your Figma "Database Diagram" works well).
     Suggested file: docs/screenshots/architecture.png -->
![Architecture diagram](docs/screenshots/architecture.png)

The backend is a **modular monolith** ("microservices-inspired"): code is split by service, and each service owns its tables, but everything runs as one process with one database.

Every domain follows the same four layers:

| Layer | Pattern | Job |
|---|---|---|
| Route | `*.routes.js` | URL and middleware wiring |
| Controller | `*.controller.js` | Reads the request, calls the service, picks the status code |
| Service | `*.service.js` | Business rules and validation |
| Repository | `*.repository.js` | Parameterized SQL queries |

Domains: `auth`, `users`, `feed`, `reactions`, `stream`, `tournaments`, `events`, `admin`, `audit`, `payments`.

## Security

- **MFA:** password login returns a short-lived signed ticket, then a 6-digit code is emailed. Only the code's SHA-256 hash is stored in the ticket, and verification is timing-safe.
- **Sessions:** random 32-byte tokens, with only the hash stored in the database (7-day expiry).
- **RBAC:** roles are `user`, `admin`, `superadmin`, enforced server-side with `requireRole`, not just hidden in the UI.
- **OAuth 2.0:** Google sign-in with a signed `state` value.
- **Injection and XSS:** all SQL is parameterized, and user text is escaped before it reaches `innerHTML`.
- **Abuse protection:** per-IP rate limits on login, MFA, sign-up, and email sending.
- **Uploads:** size limits and file-type filters via multer.
- **Webhooks:** PayMongo webhook signatures are verified with HMAC.

<!-- 📸 SCREENSHOT 6 (optional): Login + MFA verification screen.
     Suggested file: docs/screenshots/mfa.png -->
![MFA verification](docs/screenshots/mfa.png)

## Project Structure

```
GamersHub/
├── backend/
│   ├── src/              # app.js, config, middleware, and one folder per domain
│   ├── sql/              # ordered migrations (000 single-database setup, then 001+)
│   ├── scripts/          # seed-mock-data.js
│   └── SMOKE_TEST.md     # manual endpoint checks
├── frontend/
│   ├── auth/             # landing, login, register, MFA, school verification
│   ├── player/           # dashboard, tournaments, schedule, leaderboards, livestreams, events
│   ├── admin/            # management and analytics pages
│   ├── superadmin/       # RBAC, reports, audit
│   ├── public/           # tournament registration and payment result pages
│   └── shared/           # shared JS, including auth-state.js
├── docs/
│   └── STUDY_GUIDE.md    # in-depth walkthrough of architecture, schema, and auth
└── vercel.json
```

## Getting Started

### Prerequisites
- Node.js 18+
- A Microsoft SQL Server instance (local SQL Server Express or Azure SQL)

### 1. Clone and install
```bash
git clone https://github.com/jamessabby/GamersHub.git
cd GamersHub/backend
npm install
```

### 2. Set up the database
Run `backend/sql/000_single_database_setup.sql` against your SQL Server instance. It is idempotent and creates all tables. Optionally load demo data:

```bash
node scripts/seed-mock-data.js
```

### 3. Configure environment variables
Create `backend/.env` (it is git-ignored):

```env
# Server
PORT=3000
APP_BASE_URL=http://localhost:3000
SESSION_SECRET=change-me

# Database
DB_SERVER=
DB_PORT=1433
DB_NAME=GAMERSHUB
DB_USER=
DB_PASSWORD=
DB_ENCRYPT=true
DB_TRUST_SERVER_CERT=false

# Email (Brevo API, or SMTP for local use)
BREVO_API_KEY=
SMTP_HOST=
SMTP_PORT=
SMTP_SECURE=
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
MFA_CODE_TTL_MINUTES=10

# Google OAuth
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=

# Optional integrations
GIPHY_API_KEY=
TWITCH_CLIENT_ID=
TWITCH_CLIENT_SECRET=
PAYMONGO_SECRET_KEY=
PAYMONGO_WEBHOOK_SECRET=
```

### 4. Run the backend
```bash
npm run dev     # nodemon
# or
npm start
```

### 5. Open the frontend
The frontend is static. Serve the `frontend/` folder with any static server (for example VS Code Live Server), and point `window.GAMERSHUB_API_BASE` in `frontend/shared/js/auth-state.js` at your local API.

## Deployment

| Piece | Setup |
|---|---|
| Vercel | Root directory `frontend`, no build step |
| Render | Root directory `backend`, build `npm install`, start `npm start`, secrets as environment variables |
| Azure SQL | Free serverless tier with auto-pause; firewall allows only known IP ranges |

## Testing

There is no automated test suite yet. Behavior is verified manually with the endpoint checks in [`backend/SMOKE_TEST.md`](backend/SMOKE_TEST.md).

## Known Limitations

- No automated tests
- In-memory rate limiter (a shared store like Redis would be needed for multiple servers)
- Session token is kept in `localStorage`
- CORS currently allows any origin
- Uploaded files live on Render's disk and are wiped on redeploy
- PayMongo payments are integrated but disabled in production; registrations fall back to manual admin approval

See [`docs/STUDY_GUIDE.md`](docs/STUDY_GUIDE.md) for the reasoning behind these trade-offs.

## Documentation

- [Study Guide](docs/STUDY_GUIDE.md): architecture, database design, authentication, and feature map

## Author

**James Jacob E. Sabio**, Computer Engineering, De La Salle University - Dasmariñas
GitHub: [@jamessabby](https://github.com/jamessabby)
