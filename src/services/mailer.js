// Sends email over SMTP with Nodemailer.
import nodemailer from 'nodemailer';
import { config } from '../config.js';

const { smtp } = config;
const missing = [
  ['SMTP_HOST', smtp.host],
  ['SMTP_USER', smtp.user],
  ['SMTP_PASS', smtp.pass],
]
  .filter(([, value]) => !value)
  .map(([name]) => name);

export const isSmtpConfigured = missing.length === 0;

const transporter = isSmtpConfigured
  ? nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: { user: smtp.user, pass: smtp.pass },
    })
  : null;

export async function verifySmtp() {
  if (!isSmtpConfigured) {
    console.warn(`SMTP not configured, missing: ${missing.join(', ')}`);
    return false;
  }
  try {
    await transporter.verify();
    console.log('SMTP connection verified');
    return true;
  } catch (err) {
    console.warn(`SMTP verification failed: ${err.message}`);
    return false;
  }
}

export async function sendMail({ to, cc, replyTo, subject, text, html }) {
  if (!isSmtpConfigured) throw new Error(`SMTP not configured, missing: ${missing.join(', ')}`);
  return transporter.sendMail({ from: smtp.from, to, cc: cc?.length ? cc : undefined, replyTo, subject, text, html });
}
