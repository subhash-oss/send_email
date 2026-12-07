// Handles one validated form submission: email it to the form's active verified recipients
// plus its CC list, and store it in the history either way.
import { sendMail } from '../mailer.js';
import { addEmail } from '../../db/emails.repository.js';
import { getActiveVerified } from '../../db/recipients.repository.js';
import { parseAddressList } from '../../utils/email.js';
import { renderEmail, replyToFrom } from './fields.js';

// Saving history must never break the visitor's submit, so failures here are only logged.
async function record(entry) {
  try {
    await addEmail(entry);
  } catch (err) {
    console.error('Failed to save submission:', err.message);
  }
}

export async function submitForm(form, values) {
  const { subject, text, html } = renderEmail(form, values);
  const recipients = parseAddressList((await getActiveVerified(form.id)).map((r) => r.email));
  // Skip CC addresses already in To so nobody gets the email twice.
  const toSet = new Set(recipients.map((r) => r.toLowerCase()));
  const cc = form.cc.filter((a) => !toSet.has(a.toLowerCase()));
  const base = { formId: form.id, data: values, recipients, cc, subject, body: text };

  if (recipients.length === 0) {
    // Kept as "failed" so the submission isn't lost; the dashboard shows why.
    await record({ ...base, status: 'failed', error: 'No active verified recipients for this form.' });
    return;
  }

  try {
    const info = await sendMail({ to: recipients.join(', '), cc, replyTo: replyToFrom(form.fields, values), subject, text, html });
    await record({
      ...base,
      status: 'sent',
      messageId: info.messageId,
      accepted: (info.accepted ?? []).map(String),
      rejected: (info.rejected ?? []).map(String),
    });
  } catch (err) {
    console.error(`Form "${form.slug}" email failed:`, err.message);
    await record({ ...base, status: 'failed', error: err.message });
  }
}
