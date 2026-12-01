// Entry point: prepare the database, then start the HTTP server.
import { config } from './config.js';
import { createApp } from './app.js';
import { initDb } from './db/pool.js';
import { verifySmtp } from './services/mailer.js';
import { isAuthConfigured } from './middleware/auth.js';

try {
  await initDb();
  console.log('Database ready');
} catch (err) {
  console.error(`Could not connect to PostgreSQL: ${err.message}`);
  console.error('Check DATABASE_URL in .env and that the database exists.');
  process.exit(1);
}

if (!isAuthConfigured) {
  console.warn('Login not configured: set DASHBOARD_USER and DASHBOARD_PASS in .env. All requests will get 503.');
}

if (/\/\/(localhost|127\.0\.0\.1)\b/.test(config.appUrl)) {
  console.warn(
    `Verification links point to ${config.appUrl}, which only works on this computer. ` +
      'Set APP_URL in .env to an address recipients can reach.',
  );
}

createApp().listen(config.port, () => {
  console.log(`Email sender running at http://localhost:${config.port}`);
  console.log(`Dashboard at http://localhost:${config.port}/dashboard.html`);
  verifySmtp();
});
