// /api/config: read-only view of the current configuration for the Settings page. Passwords are never included.
import { Router } from 'express';
import { config } from '../config.js';
import { isSmtpConfigured } from '../services/mailer.js';

const router = Router();

function describeDatabase(url) {
  try {
    const u = new URL(url);
    return {
      host: u.hostname,
      port: u.port || '5432',
      database: decodeURIComponent(u.pathname.slice(1)),
      user: decodeURIComponent(u.username),
    };
  } catch {
    return null;
  }
}

router.get('/config', (req, res) => {
  const { smtp } = config;
  res.json({
    app: { port: config.port, appUrl: config.appUrl },
    smtp: {
      configured: isSmtpConfigured,
      host: smtp.host || null,
      port: smtp.port,
      secure: smtp.secure,
      user: smtp.user || null,
      from: smtp.from || null,
      passwordSet: Boolean(smtp.pass),
    },
    database: describeDatabase(config.databaseUrl),
    login: { user: config.auth.user || null, passwordSet: Boolean(config.auth.pass) },
  });
});

export default router;
