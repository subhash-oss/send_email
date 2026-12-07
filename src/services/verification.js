// Creates verification tokens and sends the "please confirm" email to a recipient.
import crypto from 'node:crypto';
import { config } from '../config.js';
import { sendMail } from './mailer.js';
import { setVerificationToken } from '../db/recipients.repository.js';
import { escapeHtml } from '../utils/html.js';

const TOKEN_TTL_HOURS = 48;

export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
export const isTokenFormat = (token) => typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);


// `recipient` needs id, email, name and form_name.
// New random token per send; only its hash is stored, so a database leak doesn't expose working links.
export async function sendVerificationEmail(recipient) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + TOKEN_TTL_HOURS * 3600 * 1000);
  await setVerificationToken(recipient.id, hashToken(token), expiresAt);

  const link = `${config.appUrl}/verify?token=${token}`;
  const greeting = recipient.name ? `Hi ${recipient.name},` : 'Hi,';
  const sender = config.smtp.from;
  const what = recipient.form_name ? `submissions from the "${recipient.form_name}" form` : 'their emails';

  await sendMail({
    to: recipient.email,
    subject: 'Please confirm your email address',
    text:
      `${greeting}\n\n${sender} would like to add you as a recipient for ${what}.\n\n` +
      `Confirm your address by opening this link (valid for ${TOKEN_TTL_HOURS} hours):\n${link}\n\n` +
      `If you weren't expecting this, ignore this email and you won't receive anything.`,
    html:
      `<p>${escapeHtml(greeting)}</p>` +
      `<p>${escapeHtml(sender)} would like to add you as a recipient for ${escapeHtml(what)}.</p>` +
      `<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#fff;` +
      `text-decoration:none;border-radius:6px;font-weight:600">Confirm my email</a></p>` +
      `<p style="color:#666;font-size:13px">This link is valid for ${TOKEN_TTL_HOURS} hours. ` +
      `If you weren't expecting this, ignore this email and you won't receive anything.</p>`,
  });
}
