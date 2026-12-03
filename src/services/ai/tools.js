// Read-only tools the AI assistant can call, written once for every AI provider.
// Each tool: { name, description, parameters (JSON Schema), run(args) → JSON string }.
// `run` cleans its own arguments, because some providers don't validate them against the schema.
import { config } from '../../config.js';
import { isSmtpConfigured } from '../mailer.js';
import { listEmails, getStats, getEmailById, getDailyCounts, getTopRecipients } from '../../db/emails.repository.js';
import { listRecipients } from '../../db/recipients.repository.js';
import { getSettings } from '../../db/settings.repository.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const json = (value) => JSON.stringify(value);
const snippet = (text, n = 300) => (text.length > n ? `${text.slice(0, n)}…` : text);

function toInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), min), max);
}
const toStr = (value) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

export const tools = [
  {
    name: 'get_email_stats',
    description:
      'Overall counts of emails (total, sent, failed, today) plus a per-day breakdown of sent and failed emails for the last N days. Use for "how many" and trend questions.',
    parameters: {
      type: 'object',
      properties: {
        days: { type: 'integer', minimum: 1, maximum: 90, description: 'How many recent days to break down (default 7).' },
      },
      additionalProperties: false,
    },
    run: async (args) => {
      const [totals, daily] = await Promise.all([getStats(), getDailyCounts(toInt(args.days, 7, 1, 90))]);
      return json({ totals, daily });
    },
  },

  {
    name: 'search_emails',
    description:
      'Search the email history, newest first. Filter by free text (matches subject, body, To and CC addresses), status, and a date range. Returns up to `limit` emails with a body snippet; call get_email for the full body.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Text to look for, e.g. an address, a name or a word from the subject.' },
        status: { type: 'string', enum: ['sent', 'failed'] },
        date_from: { type: 'string', description: 'Start date, inclusive, as YYYY-MM-DD.' },
        date_to: { type: 'string', description: 'End date, exclusive, as YYYY-MM-DD.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Maximum emails to return (default 20).' },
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
      const { total, rows } = await listEmails({ q: toStr(args.query), status, from, to, limit: toInt(args.limit, 20, 1, 50) });
      return json({
        total_matching: total,
        returned: rows.length,
        emails: rows.map((e) => ({
          id: Number(e.id),
          sent_at: e.created_at,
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
    description: 'Full details of one email by id: complete body, accepted and rejected addresses, message id and error.',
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
      'The saved recipient list from Settings: name, email, status (pending or verified), active (whether they receive emails from the send page once verified), when verification was sent and when they verified. Emails go to recipients that are verified AND active, plus the CC list.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    run: async () => {
      const rows = await listRecipients();
      return json(
        rows.map((r) => ({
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
    name: 'get_settings_and_config',
    description:
      'The CC list and the current configuration (SMTP server, port, sender address, app link address). Passwords are never included.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    run: async () => {
      const { smtp } = config;
      const settings = await getSettings();
      return json({
        cc_list: settings.cc,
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
