// Read-only tools the AI assistant can call, written once for every AI provider.
// Each tool: { name, description, parameters (JSON Schema), run(args) → JSON string }.
// `run` cleans its own arguments, because some providers don't validate them against the schema.
import { config } from '../../config.js';
import { isSmtpConfigured } from '../mailer.js';
import { listEmails, getStats, getEmailById, getDailyCounts, getTopRecipients } from '../../db/emails.repository.js';
import { listRecipients } from '../../db/recipients.repository.js';
import { listForms, getForm, getFormBySlug } from '../../db/forms.repository.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const json = (value) => JSON.stringify(value);
const snippet = (text, n = 300) => (text.length > n ? `${text.slice(0, n)}…` : text);

function toInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), min), max);
}
const toStr = (value) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

const FORM_PARAM = { type: 'string', description: 'Optional: limit to one form, by its id or link name (slug) from list_forms.' };

// Resolves the optional "form" argument. Returns { form } (null when not given) or { error }.
async function resolveForm(value) {
  const s = value === undefined || value === null ? '' : String(value).trim();
  if (!s) return { form: null };
  const form = /^\d+$/.test(s) ? await getForm(Number(s)) : await getFormBySlug(s.toLowerCase());
  return form ? { form } : { error: json({ error: `No form "${s}". Call list_forms to see the forms.` }) };
}

export const tools = [
  {
    name: 'get_email_stats',
    description:
      'Counts of form submissions / emails (total, sent, failed, today), for all forms or one form, plus a per-day breakdown of sent and failed emails for the last N days. Use for "how many" and trend questions.',
    parameters: {
      type: 'object',
      properties: {
        days: { type: 'integer', minimum: 1, maximum: 90, description: 'How many recent days to break down (default 7).' },
        form: FORM_PARAM,
      },
      additionalProperties: false,
    },
    run: async (args) => {
      const { form, error } = await resolveForm(args.form);
      if (error) return error;
      const [totals, daily] = await Promise.all([getStats(form?.id), getDailyCounts(toInt(args.days, 7, 1, 90), form?.id)]);
      return json({ form: form?.name ?? 'all forms', totals, daily });
    },
  },

  {
    name: 'search_emails',
    description:
      'Search the submission/email history, newest first. Filter by form, free text (matches subject, body, To and CC addresses), status, and a date range. Returns up to `limit` emails with a body snippet; call get_email for the full body.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Text to look for, e.g. an address, a name or a word from the subject.' },
        status: { type: 'string', enum: ['sent', 'failed'] },
        date_from: { type: 'string', description: 'Start date, inclusive, as YYYY-MM-DD.' },
        date_to: { type: 'string', description: 'End date, exclusive, as YYYY-MM-DD.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Maximum emails to return (default 20).' },
        form: FORM_PARAM,
      },
      additionalProperties: false,
    },
    run: async (args) => {
      const from = toStr(args.date_from);
      const to = toStr(args.date_to);
      for (const d of [from, to]) {
        if (d && !DATE_RE.test(d)) return json({ error: `Invalid date "${d}". Use YYYY-MM-DD.` });
      }
      const status = args.status === 'sent' || args.status === 'failed' ? args.status : undefined;
      const { form, error } = await resolveForm(args.form);
      if (error) return error;
      const { total, rows } = await listEmails({
        q: toStr(args.query),
        status,
        from,
        to,
        formId: form?.id,
        limit: toInt(args.limit, 20, 1, 50),
      });
      return json({
        total_matching: total,
        returned: rows.length,
        emails: rows.map((e) => ({
          id: Number(e.id),
          sent_at: e.created_at,
          form: e.form_name ?? '(deleted form)',
          to: e.recipients,
          cc: e.cc,
          subject: e.subject,
          status: e.status,
          error: e.error,
          body_snippet: snippet(e.body),
        })),
      });
    },
  },

  {
    name: 'get_email',
    description: 'Full details of one submission/email by id: submitted field values (data), complete body, accepted and rejected addresses, message id and error.',
    parameters: {
      type: 'object',
      properties: { id: { type: 'integer', minimum: 1, description: 'The email id from search_emails.' } },
      required: ['id'],
      additionalProperties: false,
    },
    run: async (args) => {
      const id = toInt(args.id, 0, 0, Number.MAX_SAFE_INTEGER);
      if (!id) return json({ error: 'Give a valid email id.' });
      const email = await getEmailById(id);
      return json(email ?? { error: `No email with id ${id}.` });
    },
  },

  {
    name: 'get_top_recipients',
    description: 'Addresses that have received the most emails (To and CC combined), with how many of those sends failed.',
    parameters: {
      type: 'object',
      properties: { limit: { type: 'integer', minimum: 1, maximum: 50, description: 'How many addresses (default 10).' } },
      additionalProperties: false,
    },
    run: async (args) => json(await getTopRecipients(toInt(args.limit, 10, 1, 50))),
  },

  {
    name: 'list_saved_recipients',
    description:
      "Recipients of each form: form, name, email, status (pending or verified), active, when verification was sent and when they verified. A form's submissions go to its recipients that are verified AND active, plus that form's CC list.",
    parameters: { type: 'object', properties: { form: FORM_PARAM }, additionalProperties: false },
    run: async (args) => {
      const { form, error } = await resolveForm(args.form);
      if (error) return error;
      const rows = await listRecipients(form?.id);
      return json(
        rows.map((r) => ({
          form: r.form_name,
          name: r.name,
          email: r.email,
          status: r.status,
          active: r.active,
          verification_sent_at: r.verification_sent_at,
          verified_at: r.verified_at,
          added_at: r.created_at,
        })),
      );
    },
  },

  {
    name: 'list_forms',
    description:
      'All forms: id, name, link name (slug), public link, whether it accepts responses, its fields, its CC list, and counts (submissions, today, failed, active verified recipients).',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    run: async () => {
      const list = await listForms();
      const details = await Promise.all(list.map((f) => getForm(f.id)));
      return json(
        list.map((f, i) => ({
          id: Number(f.id),
          name: f.name,
          slug: f.slug,
          public_link: `${config.appUrl}/f/${f.slug}`,
          accepting_responses: f.accepting,
          fields: details[i].fields.map((x) => ({ label: x.label, type: x.type, required: x.required })),
          cc_list: details[i].cc,
          submissions: f.submissions,
          today: f.today,
          failed: f.failed,
          active_verified_recipients: f.active_recipients,
          recipients_total: f.recipients,
        })),
      );
    },
  },

  {
    name: 'get_config',
    description: 'The current configuration (SMTP server, port, sender address, app link address). Passwords are never included.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    run: async () => {
      const { smtp } = config;
      return json({
        smtp: {
          configured: isSmtpConfigured,
          host: smtp.host,
          port: smtp.port,
          secure_tls: smtp.secure,
          username: smtp.user,
          from: smtp.from,
        },
        app_link_address: config.appUrl,
      });
    },
  },
];

const byName = new Map(tools.map((t) => [t.name, t]));

// Runs a tool by name; unknown tools and crashes come back as an error the model can read.
export async function runTool(name, args) {
  const tool = byName.get(name);
  if (!tool) return json({ error: `Unknown tool "${name}".` });
  try {
    return await tool.run(args && typeof args === 'object' ? args : {});
  } catch (err) {
    console.error(`AI tool ${name} failed:`, err.message);
    return json({ error: 'The lookup failed. Tell the user the data could not be loaded.' });
  }
}
