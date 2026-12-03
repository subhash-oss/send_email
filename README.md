# Email Sender

A small Node.js app (Express + Nodemailer + PostgreSQL) for sending emails over SMTP. It has a send form, verified recipients, a CC list, a history dashboard and a JSON API.

## Project structure

```
email_sender/
├── src/                              # Server code
│   ├── server.js                     # Entry point: set up the database, start the server
│   ├── app.js                        # Express app: middleware, static files, routes, error handler
│   ├── config.js                     # All .env settings in one place
│   ├── middleware/
│   │   └── auth.js                   # Login (HTTP Basic Auth)
│   ├── routes/
│   │   ├── email.routes.js           # POST /api/send, GET /api/emails, GET /api/stats
│   │   ├── recipients.routes.js      # /api/recipients: add, edit, delete, resend verification
│   │   ├── verify.routes.js          # /verify: public confirmation page from the email link
│   │   ├── settings.routes.js        # GET/PUT /api/settings (CC list)
│   │   ├── config.routes.js          # GET /api/config (read-only, no passwords)
│   │   ├── chat.routes.js            # POST /api/chat (AI assistant)
│   │   └── health.routes.js          # GET /api/health
│   ├── services/
│   │   ├── mailer.js                 # Sending email over SMTP (Nodemailer)
│   │   ├── verification.js           # Verification tokens and the confirmation email
│   │   └── ai/                       # AI assistant: shared read-only tools + Gemini (free) / Claude providers
│   ├── utils/
│   │   └── email.js                  # Address validation and list parsing
│   └── db/
│       ├── pool.js                   # PostgreSQL connection; creates the database and tables at startup
│       ├── schema.sql                # Table definitions (emails, recipients, settings)
│       ├── emails.repository.js      # Queries for the emails table
│       ├── recipients.repository.js  # Queries for the recipients table
│       └── settings.repository.js    # Queries for the settings table
├── public/                           # Browser files (behind the login)
│   ├── index.html                    # Send-email form
│   ├── dashboard.html                # Email history dashboard
│   ├── settings.html                 # Recipients, CC list, configuration
│   ├── css/styles.css                # Shared styles (light and dark)
│   └── js/
│       ├── send.js                   # Form logic
│       ├── dashboard.js              # Dashboard logic
│       ├── chat.js                   # AI chat panel on the dashboard
│       └── settings.js               # Settings logic
├── .env.example                      # Template for .env
└── package.json
```

## Setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and fill in:
   - SMTP settings (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`)
   - `DATABASE_URL`, e.g. `postgres://postgres:<password>@localhost:5432/email_sender`
   - `DASHBOARD_USER` and `DASHBOARD_PASS`, the login for the whole app
   - `APP_URL`, the address recipients use to open verification links (see below)
   - `GEMINI_API_KEY` (free) or `ANTHROPIC_API_KEY` (paid), for the AI assistant. Optional; the chat says it's not set up without one.
3. Start with `npm start`, or `npm run dev` to restart automatically on changes.

The database and tables are created automatically on first start. If the database can't be reached, the server exits with an error. If the login isn't set, every request gets a 503.

Pages (port from `PORT` in `.env`): `/` (send form), `/dashboard.html`, `/settings.html`.

## Recipients and verification

1. On **Settings → Recipient emails**, add a name and email. The app emails that address a confirmation link, valid for 48 hours.
2. The link opens a public page (no login) with a **Confirm my email** button. Opening the link alone doesn't verify, because email security scanners open links automatically.
3. Once confirmed, the recipient shows as **Verified**. Every email from the send form goes to all recipients that are **Verified** and **Active**, plus the CC list. Pending recipients never receive emails.
   Use the **Active** checkbox to switch a recipient off or on. New recipients start as Active.
4. **Edit:** changing only the name keeps the status. Changing the email resets it to Pending and sends a new link.
5. **Resend:** for pending recipients, at most once a minute. **Delete** removes the recipient.

Tokens are random, single-use, and stored only as a SHA-256 hash.

**APP_URL matters.** Links point to `APP_URL`. The default, `http://localhost:<PORT>`, only opens on the computer running the app, so recipients elsewhere can't confirm. To verify other people, run the app at an address they can reach and set `APP_URL` to it.

## CC

Addresses saved on Settings → CC addresses are CC'd on every email sent from the form. Anyone already in To is skipped. The CC list used is stored with each email.

## Configuration view

Settings → Configuration shows the current SMTP, database and app settings from `.env`, read-only. Passwords are never sent to the browser; it only says whether each is set. To change something, edit `.env` and restart.

## Dashboard

It shows every send attempt (sent and failed): counts, search across recipients, CC, subject and message, a status filter, and paging. Click a row for details.

## AI assistant

The **Ask AI** button on the dashboard opens a chat that answers:
- **Questions about your data**, such as "how many emails failed this week and why?", "which recipients are pending?" or "who have I emailed most?". It looks these up with read-only tools (`src/services/ai/tools.js`): email stats and daily counts, history search, a single email's details, top recipients, saved recipients, and the CC list and configuration (never passwords).
- **General email questions**: writing and improving emails, deliverability and spam, Gmail/SMTP limits, and so on.

It can't send, edit or delete anything. Each reply lists which lookups it used. The conversation is kept in the browser tab (cleared by **New chat** or closing the tab) and the last 20 messages are sent with each question.

### Choosing the AI

| Provider | Cost | Setting in `.env` |
|---|---|---|
| **Google Gemini** (default) | Free tier with rate limits | `GEMINI_API_KEY` from https://aistudio.google.com/apikey. Optional `GEMINI_MODEL` (default `gemini-3.8-flash`). |
| Anthropic Claude (`claude-opus-5-5`) | Paid per use | `ANTHROPIC_API_KEY`. Used when no Gemini key is set, or with `AI_PROVIDER=claude`. |

Questions and the data the tools return are sent to the chosen provider. **On Gemini's free tier, Google may use that content to improve its products**, so don't use it for confidential email content. Free-tier limits are set per Google project, reset daily at midnight Pacific time, and can change without notice. When a limit is hit, the chat says so.

Code: `src/services/ai/` contains `tools.js` (shared tools), `prompt.js` (instructions), `gemini.js`, `claude.js`, and `index.js` (picks the provider).

## API

Everything except `/verify` requires the login.

| Method & path | Body / query | Notes |
|---|---|---|
| `POST /api/send` | `{ subject, text }` | Sent to every verified, active recipient plus the CC list. Returns 400 if none is active. |
| `GET /api/emails` | `?q=&status=sent\|failed&limit=100&offset=0` | Returns `{ total, rows }`, newest first |
| `GET /api/stats` | | `{ total, sent, failed, today }` |
| `GET /api/recipients` | | All recipients with status |
| `POST /api/recipients` | `{ name, email }` | Creates a pending recipient and sends verification. Returns 409 if the email exists. |
| `PUT /api/recipients/:id` | `{ name, email }` | A new email address resets to pending and re-sends verification |
| `PATCH /api/recipients/:id/active` | `{ active: true|false }` | Turns sending to this recipient on or off |
| `DELETE /api/recipients/:id` | | Returns 204 |
| `POST /api/recipients/:id/resend` | | Returns 429 if called within 60 seconds |
| `GET/PUT /api/settings` | `{ cc: [...] }` | CC list: at most 50 addresses, duplicates removed |
| `GET /api/config` | | Read-only configuration, no passwords |
| `POST /api/chat` | `{ messages: [{ role: "user"\|"assistant", content }] }` | Must end with a user message. Returns `{ reply, toolsUsed }`, or 503 when no AI key is set |
| `GET /api/chat/status` | | `{ configured, provider, label }` |
| `GET /api/health` | | `{ status, smtpConfigured }` |

## Notes

- Gmail / Google Workspace: use `smtp.gmail.com`, port `465`, `SMTP_SECURE=true`, and an App Password.
- `.env` is loaded with Node's built-in `--env-file-if-exists` flag (Node 22+).
# send_email
