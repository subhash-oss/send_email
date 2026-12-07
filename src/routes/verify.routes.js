// Public verification pages (no login): recipients open these from the link in their email.
// GET shows a "Confirm" button; only the POST verifies. Email security scanners often open links
// automatically, and a GET that verified would let them confirm on the recipient's behalf.
import { Router } from 'express';
import { findByToken, verifyByToken } from '../db/recipients.repository.js';
import { hashToken, isTokenFormat } from '../services/verification.js';
import { page, escapeHtml } from '../views/public-page.js';

const router = Router();

const invalidPage = page(
  'Link not valid',
  '<div class="center"><h1>This link is not valid</h1><p>It may have expired, already been used, or the address was changed. Ask the sender to resend the verification email.</p></div>',
);

router.get('/', async (req, res) => {
  const { token } = req.query;
  const recipient = isTokenFormat(token) ? await findByToken(hashToken(token)) : null;
  if (!recipient) return res.status(400).type('html').send(invalidPage);
  res.type('html').send(
    page(
      'Confirm your email',
      `<div class="center"><h1>Confirm your email</h1>
       <p>Confirm that <strong>${escapeHtml(recipient.email)}</strong> may receive submissions from the <strong>${escapeHtml(recipient.form_name)}</strong> form.</p>
       <form method="post" action="/verify">
         <input type="hidden" name="token" value="${escapeHtml(token)}">
         <button type="submit">Confirm my email</button>
       </form></div>`,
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
      `<div class="center"><h1>Email confirmed ✓</h1><p><strong>${escapeHtml(recipient.email)}</strong> will now receive submissions from the <strong>${escapeHtml(recipient.form_name)}</strong> form. You can close this page.</p></div>`,
    ),
  );
});

export default router;
