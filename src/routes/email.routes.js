// /api/send, /api/emails, /api/stats
import { Router } from 'express';
import { sendMail } from '../services/mailer.js';
import { addEmail, listEmails, getStats } from '../db/emails.repository.js';
import { getSettings } from '../db/settings.repository.js';
import { getVerifiedByIds } from '../db/recipients.repository.js';
import { isValidEmail, parseAddressList } from '../utils/email.js';

const router = Router();

// Saving history must never break sending, so failures here are only logged.
async function record(entry) {
  try {
    await addEmail(entry);
  } catch (err) {
    console.error('Failed to save email record:', err.message);
  }
}

router.post('/send', async (req, res) => {
  const { to, subject, text, html, recipientIds } = req.body ?? {};

  // Typed addresses (optional) plus saved recipients picked on the form. Only verified ones are used.
  const typed = parseAddressList(to);
  if (!typed.every(isValidEmail)) {
    return res.status(400).json({ error: 'One of the typed addresses is not valid.' });
  }
  const ids = (Array.isArray(recipientIds) ? recipientIds : []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
  const saved = await getVerifiedByIds(ids);
  if (saved.length !== ids.length) {
    return res.status(400).json({ error: 'Some selected recipients are not verified or were removed. Reload the page.' });
  }
  const recipients = parseAddressList([...saved.map((r) => r.email), ...typed]);

  if (recipients.length === 0) {
    return res.status(400).json({ error: 'Select at least one recipient or type an address.' });
  }
  if (!subject || (!text && !html)) {
    return res.status(400).json({ error: 'Subject and a message body are required.' });
  }

  // CC list comes from the Settings page. Skip anyone already in To so they don't get the email twice.
  const toSet = new Set(recipients.map((r) => r.toLowerCase()));
  const cc = (await getSettings()).cc.filter((a) => !toSet.has(a.toLowerCase()));

  const base = { recipients, cc, subject: String(subject), body: String(text || html) };

  try {
    const info = await sendMail({ to: recipients.join(', '), cc, subject, text, html });
    await record({
      ...base,
      status: 'sent',
      messageId: info.messageId,
      accepted: (info.accepted ?? []).map(String),
      rejected: (info.rejected ?? []).map(String),
    });
    res.json({ ok: true, messageId: info.messageId, accepted: info.accepted, rejected: info.rejected, cc });
  } catch (err) {
    console.error('Send failed:', err.message);
    await record({ ...base, status: 'failed', error: err.message });
    res.status(502).json({ error: `Failed to send email: ${err.message}` });
  }
});

router.get('/emails', async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  res.json(await listEmails({ q, status, limit, offset }));
});

router.get('/stats', async (req, res) => {
  res.json(await getStats());
});

export default router;
