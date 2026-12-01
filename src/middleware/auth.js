// HTTP Basic Auth for the whole app, using DASHBOARD_USER / DASHBOARD_PASS.
import crypto from 'node:crypto';
import { config } from '../config.js';

const { user: USER, pass: PASS } = config.auth;

export const isAuthConfigured = Boolean(USER && PASS);

// Compare SHA-256 digests so both buffers have equal length for timingSafeEqual.
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function basicAuth(req, res, next) {
  if (!isAuthConfigured) {
    return res
      .status(503)
      .type('text/plain')
      .send('Login is not configured. Set DASHBOARD_USER and DASHBOARD_PASS in .env and restart the server.');
  }

  const [scheme, encoded] = (req.headers.authorization || '').split(' ');
  if (scheme === 'Basic' && encoded) {
    const decoded = Buffer.from(encoded, 'base64').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx !== -1) {
      const userOk = safeEqual(decoded.slice(0, idx), USER);
      const passOk = safeEqual(decoded.slice(idx + 1), PASS);
      if (userOk && passOk) return next();
    }
  }

  res.set('WWW-Authenticate', 'Basic realm="Email Sender", charset="UTF-8"');
  res.status(401).type('text/plain').send('Authentication required.');
}
