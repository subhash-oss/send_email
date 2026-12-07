// All environment configuration in one place. Values come from .env (loaded by Node's --env-file flag).
const env = process.env;

const port = Number(env.PORT) || 3000;

export const config = {
  port,

  // Public address of this app, used in verification links sent to recipients.
  appUrl: (env.APP_URL || `http://localhost:${port}`).replace(/\/+$/, ''),

  smtp: {
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT) || 587,
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.MAIL_FROM || env.SMTP_USER,
  },

  databaseUrl: env.DATABASE_URL,

  // Express "trust proxy" value when running behind a reverse proxy (e.g. "1" or "loopback"). Empty = off.
  trustProxy: /^\d+$/.test(env.TRUST_PROXY || '') ? Number(env.TRUST_PROXY) : env.TRUST_PROXY || false,

  // Websites allowed to call the public form API from a browser (comma-separated origins,
  // e.g. "https://example.com,https://www.example.com"). Empty or "*" = any website.
  formOrigins: (env.FORM_ALLOWED_ORIGINS || '*')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean),

  // AI assistant on the dashboard. Gemini (free tier) is used if its key is set, otherwise Claude.
  ai: {
    provider: (env.AI_PROVIDER || '').toLowerCase(), // optional: "gemini" or "claude"
    geminiKey: env.GEMINI_API_KEY,
    geminiModel: env.GEMINI_MODEL || 'gemini-3.8-flash',
    // Tried in order when the main model is busy (comma-separated in GEMINI_FALLBACK_MODELS).
    geminiFallbackModels: (env.GEMINI_FALLBACK_MODELS || 'gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean),
    anthropicKey: env.ANTHROPIC_API_KEY,
  },

  auth: {
    user: env.DASHBOARD_USER,
    pass: env.DASHBOARD_PASS,
  },
};
