# Email Sender

A small Node.js app (Express + Nodemailer + PostgreSQL) for running **public forms** (contact, enquiry and similar) and emailing every submission over SMTP. Each form has its own fields, its own verified recipients and its own CC list. Everything is managed from one dashboard, which also has a submission history, an AI assistant and a JSON API.

## Project structure

```
email_sender/
├── src/                                # Server code
│   ├── server.js                       # Entry point: set up the database, start the server
│   ├── app.js                          # Express app: public routes, login, static files, API routes
│   ├── config.js                       # All .env settings in one place
│   ├── middleware/
│   │   ├── auth.js                     # Login (HTTP Basic Auth)
│   │   └── rate-limit.js               # In-memory rate limit for public form submissions
│   ├── routes/
│   │   ├── public-forms.routes.js      # /f/<slug>: public form page and submit (no login)
│   │   ├── public-api.routes.js        # /api/public/forms/<slug>: JSON submit API for custom UIs (no login, CORS)
│   │   ├── verify.routes.js            # /verify: public confirmation page from the email link
│   │   ├── forms.routes.js             # /api/forms: create/edit/delete forms, list/add a form's recipients
│   │   ├── recipients.routes.js        # /api/recipients/:id: edit, delete, active on/off, resend verification
│   │   ├── email.routes.js             # GET /api/emails, GET /api/stats (optionally per form)
│   │   ├── config.routes.js            # GET /api/config (read-only, no passwords)
│   │   ├── chat.routes.js              # POST /api/chat (AI assistant)
│   │   └── health.routes.js            # GET /api/health
│   ├── services/
│   │   ├── forms/fields.js             # Field rules: builder validation, submission validation, email rendering
│   │   ├── forms/submit.js             # Emails a submission and stores it in the history
│   │   ├── mailer.js                   # Sending email over SMTP (Nodemailer)
│   │   ├── verification.js             # Verification tokens and the confirmation email
│   │   └── ai/                         # AI assistant: shared read-only tools + Gemini (free) / Claude providers
│   ├── views/public-page.js            # HTML shell for the public pages
│   ├── utils/                          # email.js (address checks), html.js (escaping)
│   └── db/
│       ├── pool.js                     # PostgreSQL connection; creates the database and tables at startup
│       ├── schema.sql                  # Tables (forms, recipients, emails) and migrations
│       ├── forms.repository.js
│       ├── recipients.repository.js
│       └── emails.repository.js
├── public/                             # Dashboard files (behind the login)
│   ├── dashboard.html                  # Stats, forms list, history of all forms, AI chat
│   ├── form.html                       # One form: Submissions, Fields, Recipients, CC, Settings tabs
│   ├── css/styles.css                  # Shared styles (light and dark)
│   └── js/                             # common.js, history.js (shared table), dashboard.js, form.js, chat.js
├── .env.example                        # Template for .env
└── package.json
```

## Setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and fill in:
   - SMTP settings (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`)
   - `DATABASE_URL`, e.g. `postgres://postgres:<password>@localhost:5432/email_sender`
   - `DASHBOARD_USER` and `DASHBOARD_PASS`, the dashboard login
   - `APP_URL`, the public address of the app. Form links and verification links use it (see below).
   - `GEMINI_API_KEY` (free) or `ANTHROPIC_API_KEY` (paid) for the AI assistant. Optional.
   - `TRUST_PROXY` (optional), when running behind a reverse proxy, so the rate limit sees visitors' real IPs.
   - `FORM_ALLOWED_ORIGINS` (optional), the websites allowed to call the form API from a browser. Empty means any website.
3. Start with `npm start`, or `npm run dev` to restart automatically on changes.

The database and tables are created automatically on first start. If the database can't be reached, the server exits with an error. If the login isn't set, every dashboard request gets a 503.

`/` opens the dashboard. Public pages (`/f/...`, `/verify`) and the form API (`/api/public/...`) need no login.

**Upgrading from the single-form version:** on first start, a form called **General** is created, and the existing recipients, the old CC list and the past email history are moved to it.

## Forms

1. On the dashboard, type a name and click **+ New form**. It starts with Name, Email and Message fields and opens on its **Fields** tab.
2. **Fields:** add, remove and reorder fields. The types are short text, long text, email, phone, number, date, dropdown (one option per line) and checkbox. Each field can be required. Saving keeps the internal key of existing fields, so past submissions still show the right labels.
3. **Share it:** the form's public link is `APP_URL/f/<link-name>`. **Copy embed code** gives an `<iframe>` snippet for any website. The form is plain HTML and works without JavaScript.
4. **Settings tab:**
   - name, link name and description;
   - the email subject, which can include field values with `{{key}}`, e.g. `Enquiry from {{name}}`;
   - the thank-you message;
   - **Accepting responses** on/off;
   - **Delete form**, which also removes its recipients but keeps its submissions in the history as "(deleted form)".

### Your own form UI (API)

To use your own design on any website or app, build the form yourself and post it to the form's API. **Copy API example** on the form's page gives a ready `fetch()` call with that form's field keys.

```js
const res = await fetch('https://your-app/api/public/forms/contact', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'Jane', email: 'jane@example.com', message: 'Hello' }),
});
const result = await res.json();
```

- **Keys:** the body keys are the field keys, the same as the HTML form (`GET /api/public/forms/<slug>` lists them). Unknown keys are ignored. A checkbox accepts `true`, `"on"`, `"yes"` or `"1"`. The body can be JSON or urlencoded; multipart `FormData` isn't supported, so send `new URLSearchParams(formData)` instead.
- **Responses:**
  - `200 { ok: true, message }`, where `message` is the form's thank-you message;
  - `400 { ok: false, error, errors: { fieldKey: "message" } }`, to show next to your inputs;
  - `404` when the form is missing or closed;
  - `429` when rate limited;
  - `403` when the website isn't in `FORM_ALLOWED_ORIGINS`.
- **Processing:** the same validation, email, recipients, CC, history and rate limit as the HTML form apply.
- **Spam:**
  - Add a hidden `website` input to get the honeypot check.
  - The 3-second fill-time check is skipped for the API.
- **Calling websites:** any website may call the API by default (CORS). To limit it to your sites, set `FORM_ALLOWED_ORIGINS=https://example.com,https://www.example.com`. Calls from servers, which send no `Origin` header, are always allowed.

### What happens on submit

- The input is checked against the fields: required fields, email and number format, dates, and dropdown values. Errors show next to the fields and the visitor's input is kept.
- The submission is emailed to the form's recipients that are **Verified** and **Active**. The form's CC list is CC'd, minus anyone already in To. The email lists each field and its value. Reply-To is set to the first email field, so recipients can reply straight to the visitor.
- Every submission is stored, with the values, To, CC and result. If the form has no active verified recipients, or sending fails, it is stored as **failed** with the reason, so nothing is lost.

### Spam protection

- A hidden honeypot field.
- A minimum fill time of 3 seconds.
- At most 5 submissions per 10 minutes per visitor IP and form. The limit is in memory and resets on restart.

Bots that trip the first two checks see a normal thank-you page, and nothing is sent or stored.

## Recipients and verification (per form)

Each form has its own recipient list on its **Recipients** tab. The same address can be on several forms, and it is verified separately for each.

1. Add a name and email. The app emails that address a confirmation link, valid for 48 hours, that names the form.
2. The link opens a public page with a **Confirm my email** button. Opening the link alone doesn't verify, because email security scanners open links automatically.
3. Once confirmed, the recipient is **Verified** and receives the form's submissions while **Active** is ticked. New recipients start as Active. Pending recipients never receive anything.
4. **Edit:** changing only the name keeps the status. Changing the email resets it to Pending and sends a new link.
5. **Resend:** for pending recipients, at most once a minute. **Delete** removes the recipient from this form.

Tokens are random, single-use, and stored only as a SHA-256 hash.

**APP_URL matters.** Form links, embeds and verification links all point to `APP_URL`. The default, `http://localhost:<PORT>`, only opens on the computer running the app. For visitors and recipients elsewhere, run the app at an address they can reach and set `APP_URL` to it.

## CC (per form)

A form's **CC** tab holds addresses that are CC'd on every submission of that form. They don't need to verify. The CC list used is stored with each submission.

## Dashboard

- Overall counts: submissions, sent, failed, today.
- **Forms** list: public link (with copy), Accepting/Closed, active recipients (red when there are none), submissions and today. Click a form to open it.
- History of all forms: search, form and status filters, paging. Click a row to see the submitted values, To, CC and the result.

Each form's **Submissions** tab shows the same view for that form only.

## AI assistant

The **Ask AI** button on the dashboard opens a chat that answers:
- **Questions about your data**, for example "how many submissions did the Contact form get this week?", "which recipients are pending?" or "why did yesterday's submissions fail?". It uses read-only tools (`src/services/ai/tools.js`): forms list, stats and daily counts, history search, a single submission's details, top recipients, recipients per form, and configuration (never passwords).
- **General email questions**: writing emails, deliverability and spam, Gmail/SMTP limits, and so on.

It can't send, edit or delete anything. Each reply lists which lookups it used. The conversation is kept in the browser tab (cleared by **New chat** or closing the tab) and the last 20 messages are sent with each question.

### Choosing the AI

| Provider | Cost | Setting in `.env` |
|---|---|---|
| **Google Gemini** (default) | Free tier with rate limits | `GEMINI_API_KEY` from https://aistudio.google.com/apikey. Optional `GEMINI_MODEL` (default `gemini-3.8-flash`). |
| Anthropic Claude (`claude-opus-5-5`) | Paid per use | `ANTHROPIC_API_KEY`. Used when no Gemini key is set, or with `AI_PROVIDER=claude`. |

Questions and the data the tools return are sent to the chosen provider. **On Gemini's free tier, Google may use that content to improve its products**, so don't use it for confidential submissions. Free-tier limits are set per Google project, reset daily at midnight Pacific time, and can change without notice. When a limit is hit, the chat says so.

## API

Everything except `/f/...`, `/verify` and `/api/public/...` requires the login.

| Method & path | Body / query | Notes |
|---|---|---|
| `GET /f/:slug` | | Public form page. Returns 404 if the form is missing or closed. |
| `POST /f/:slug` | form fields (urlencoded) | Public submit. Returns 400 with errors shown, 429 when rate limited. |
| `GET /api/public/forms/:slug` | | Public: the form's name, description, thank-you message and fields (`key, label, type, required, placeholder, options`). Returns 404 if missing or closed. |
| `POST /api/public/forms/:slug` | field keys as JSON or urlencoded | Public submit for custom UIs. Returns `{ ok, message }`, or 400 `{ ok:false, error, errors }`, 404, 429 or 403 (origin not allowed). |
| `GET /api/forms` | | All forms with counts |
| `POST /api/forms` | `{ name, slug? }` | Creates a form with starter fields. Returns 409 if the link name is taken. |
| `GET /api/forms/:id` | | One form, including fields and CC |
| `PUT /api/forms/:id` | any of `{ name, slug, description, fields, cc, email_subject, success_message, accepting }` | Only the given keys change. `fields` is `[{ key?, label, type, required, placeholder, options }]`. `cc` is at most 50 addresses. |
| `DELETE /api/forms/:id` | | Deletes the form and its recipients and keeps its history. Returns 204. |
| `GET /api/forms/:id/recipients` | | The form's recipients |
| `POST /api/forms/:id/recipients` | `{ name, email }` | Adds a pending recipient and sends verification. Returns 409 if the address is already on this form. |
| `PUT /api/recipients/:id` | `{ name, email }` | A new address resets to pending and re-sends verification |
| `PATCH /api/recipients/:id/active` | `{ active: true\|false }` | Turns sending to this recipient on or off |
| `DELETE /api/recipients/:id` | | Returns 204 |
| `POST /api/recipients/:id/resend` | | Returns 429 if called within 60 seconds |
| `GET /api/emails` | `?formId=&q=&status=sent\|failed&limit=100&offset=0` | Returns `{ total, rows }`, newest first. Each row has `form_name` and the submitted `data`. |
| `GET /api/stats` | `?formId=` | `{ total, sent, failed, today }` |
| `GET /api/config` | | Read-only configuration, no passwords |
| `POST /api/chat` | `{ messages: [{ role: "user"\|"assistant", content }] }` | Must end with a user message. Returns `{ reply, toolsUsed }`, or 503 when no AI key is set |
| `GET /api/chat/status` | | `{ configured, provider, label }` |
| `GET /api/health` | | `{ status, smtpConfigured, appUrl }` |

## Notes

- Gmail / Google Workspace: use `smtp.gmail.com`, port `465`, `SMTP_SECURE=true`, and an App Password.
- `.env` is loaded with Node's built-in `--env-file-if-exists` flag (Node 22+).
