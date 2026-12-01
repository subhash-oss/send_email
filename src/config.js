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

  auth: {
    user: env.DASHBOARD_USER,
    pass: env.DASHBOARD_PASS,
  },
};
