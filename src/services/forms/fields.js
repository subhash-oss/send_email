// Rules for form fields: checking the field list from the builder, checking a visitor's
// submission against it, and turning a submission into an email.
import { isValidEmail } from '../../utils/email.js';
import { escapeHtml } from '../../utils/html.js';

export const FIELD_TYPES = ['text', 'email', 'tel', 'number', 'date', 'textarea', 'select', 'checkbox'];
const MAX_FIELDS = 30;
const MAX_OPTIONS = 50;
const MAX_LABEL = 100;
const MAX_LENGTH = { textarea: 5000, default: 500 };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const STARTER_FIELDS = [
  { key: 'name', label: 'Name', type: 'text', required: true, placeholder: '', options: [] },
  { key: 'email', label: 'Email', type: 'email', required: true, placeholder: '', options: [] },
  { key: 'message', label: 'Message', type: 'textarea', required: true, placeholder: '', options: [] },
];

export class FieldError extends Error {}

const keyFrom = (label) =>
  label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'field';

// Cleans the field list sent by the dashboard builder. Throws FieldError with a readable message.
export function normalizeFields(input) {
  if (!Array.isArray(input)) throw new FieldError('Fields must be a list.');
  if (input.length === 0) throw new FieldError('Add at least one field.');
  if (input.length > MAX_FIELDS) throw new FieldError(`A form can have at most ${MAX_FIELDS} fields.`);

  const used = new Set();
  return input.map((raw, i) => {
    const label = String(raw?.label ?? '').trim();
    if (!label) throw new FieldError(`Field ${i + 1} needs a label.`);
    if (label.length > MAX_LABEL) throw new FieldError(`Label "${label.slice(0, 20)}…" is too long.`);
    const type = FIELD_TYPES.includes(raw?.type) ? raw.type : 'text';

    // Keep an existing key so past submissions still line up; otherwise make one from the label.
    let key = typeof raw?.key === 'string' && /^[a-z0-9_]{1,40}$/.test(raw.key) ? raw.key : keyFrom(label);
    for (let n = 2; used.has(key); n++) key = `${keyFrom(label).slice(0, 36)}_${n}`;
    used.add(key);

    let options = [];
    if (type === 'select') {
      options = [...new Set((Array.isArray(raw.options) ? raw.options : []).map((o) => String(o).trim()).filter(Boolean))];
      if (options.length === 0) throw new FieldError(`"${label}" is a dropdown, so it needs at least one option.`);
      if (options.length > MAX_OPTIONS) throw new FieldError(`"${label}" can have at most ${MAX_OPTIONS} options.`);
    }
    return {
      key,
      label,
      type,
      required: Boolean(raw.required),
      placeholder: String(raw?.placeholder ?? '').trim().slice(0, 200),
      options,
    };
  });
}

// Checks a visitor's submission. Returns the cleaned values (key → string) and errors (key → message).
export function validateSubmission(fields, body) {
  const values = {};
  const errors = {};
  for (const f of fields) {
    const raw = body?.[f.key];
    if (f.type === 'checkbox') {
      // HTML forms send "on"; JSON clients may send true, "true", "yes" or 1.
      const checked = raw === true || ['on', 'yes', 'true', '1'].includes(String(raw ?? '').toLowerCase());
      if (f.required && !checked) errors[f.key] = 'Please tick this box.';
      values[f.key] = checked ? 'Yes' : 'No';
      continue;
    }
    const value = String((Array.isArray(raw) ? raw[0] : raw) ?? '').trim();
    values[f.key] = value;
    if (!value) {
      if (f.required) errors[f.key] = 'This field is required.';
      continue;
    }
    const max = MAX_LENGTH[f.type] ?? MAX_LENGTH.default;
    if (value.length > max) errors[f.key] = `Please keep this under ${max} characters.`;
    else if (f.type === 'email' && !isValidEmail(value)) errors[f.key] = 'Enter a valid email address.';
    else if (f.type === 'number' && !Number.isFinite(Number(value))) errors[f.key] = 'Enter a number.';
    else if (f.type === 'date' && !(DATE_RE.test(value) && !Number.isNaN(Date.parse(value)))) errors[f.key] = 'Enter a valid date.';
    else if (f.type === 'select' && !f.options.includes(value)) errors[f.key] = 'Choose one of the options.';
  }
  return { values, errors };
}

// The first filled-in email field, used as Reply-To so recipients can answer the visitor directly.
export function replyToFrom(fields, values) {
  const f = fields.find((x) => x.type === 'email' && values[x.key]);
  return f ? values[f.key] : undefined;
}

// Builds the notification email for one submission. Every visitor value is escaped.
export function renderEmail(form, values) {
  const template = form.email_subject || `New submission: ${form.name}`;
  const subject = template
    .replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/g, (_, key) => values[key] ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 200) || `New submission: ${form.name}`;

  const rows = form.fields.map((f) => [f.label, values[f.key] || '—']);
  const text = `New submission from the "${form.name}" form.\n\n` + rows.map(([l, v]) => `${l}:\n${v}\n`).join('\n');
  const html =
    `<p>New submission from the <strong>${escapeHtml(form.name)}</strong> form.</p>` +
    '<table cellpadding="8" style="border-collapse:collapse;font-family:system-ui,sans-serif;font-size:14px">' +
    rows
      .map(
        ([l, v]) =>
          `<tr><th align="left" valign="top" style="border-bottom:1px solid #ddd;color:#555;white-space:nowrap">${escapeHtml(l)}</th>` +
          `<td style="border-bottom:1px solid #ddd;white-space:pre-wrap">${escapeHtml(v)}</td></tr>`,
      )
      .join('') +
    '</table>';
  return { subject, text, html };
}
