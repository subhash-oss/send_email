// Public verification pages (no login): recipients open these from the link in their email.
// GET shows a "Confirm" button; only the POST verifies. Email security scanners often open links
// automatically, and a GET that verified would let them confirm on the recipient's behalf.
import { Router } from 'express';
import { findByToken, verifyByToken } from '../db/recipients.repository.js';
import { hashToken, isTokenFormat } from '../services/verification.js';

const router = Router();

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Self-contained page (the app's stylesheet is behind the login, so styles are inline).
function page(title, bodyHtml) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { --bg:#f5f6f8; --card:#fff; --text:#1d2026; --muted:#666; --accent:#2563eb; --border:#d6d9df; }
  @media (prefers-color-scheme: dark) { :root { --bg:#14161a; --card:#1e2127; --text:#e8eaee; --muted:#9aa0aa; --border:#343842; } }
  body { margin:0; font-family:system-ui,sans-serif; background:var(--bg); color:var(--text); }
  main { max-width:460px; margin:64px auto; padding:0 16px; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:28px; text-align:center; }
  h1 { font-size:1.3rem; margin:0 0 10px; } p { color:var(--muted); line-height:1.5; }
  strong { color:var(--text); word-break:break-all; }
  button { margin-top:12px; padding:12px 22px; border:0; border-radius:8px; background:var(--accent); color:#fff; font:inherit; font-weight:600; cursor:pointer; }
</style></head>
<body><main><div class="card">${bodyHtml}</div></main></body></html>`;
}

const invalidPage = page(
  'Link not valid',
  '<h1>This link is not valid</h1><p>It may have expired, already been used, or the address was changed. Ask the sender to resend the verification email.</p>',
);

router.get('/', async (req, res) => {
  const { token } = req.query;
  const recipient = isTokenFormat(token) ? await findByToken(hashToken(token)) : null;
  if (!recipient) return res.status(400).type('html').send(invalidPage);
  res.type('html').send(
    page(
      'Confirm your email',
      `<h1>Confirm your email</h1>
       <p>Confirm that <strong>${escapeHtml(recipient.email)}</strong> may receive emails from this sender.</p>
       <form method="post" action="/verify">
         <input type="hidden" name="token" value="${escapeHtml(token)}">
         <button type="submit">Confirm my email</button>
       </form>`,
    ),
  );
});

router.post('/', async (req, res) => {
  const { token } = req.body ?? {};
  const recipient = isTokenFormat(token) ? await verifyByToken(hashToken(token)) : null;
  if (!recipient) return res.status(400).type('html').send(invalidPage);
  res.type('html').send(
    page(
      'Email confirmed',
      `<h1>Email confirmed ✓</h1><p><strong>${escapeHtml(recipient.email)}</strong> is now verified. You can close this page.</p>`,
    ),
  );
});

export default router;
