// Builds the Express app: middleware, static files, API routes and error handling.
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { basicAuth } from './middleware/auth.js';
import { config } from './config.js';
import verifyRoutes from './routes/verify.routes.js';
import publicFormRoutes from './routes/public-forms.routes.js';
import publicApiRoutes from './routes/public-api.routes.js';
import healthRoutes from './routes/health.routes.js';
import emailRoutes from './routes/email.routes.js';
import formsRoutes from './routes/forms.routes.js';
import recipientsRoutes from './routes/recipients.routes.js';
import configRoutes from './routes/config.routes.js';
import chatRoutes from './routes/chat.routes.js';

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

export function createApp() {
  const app = express();
  // Behind a reverse proxy, TRUST_PROXY lets the rate limit see visitors' real IP addresses.
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);

  // Public (no login): recipients open the verification link, visitors fill in forms.
  app.use('/verify', express.urlencoded({ extended: false, limit: '10kb' }), verifyRoutes);
  app.use('/f', publicFormRoutes);
  app.use('/api/public', publicApiRoutes); // JSON submit API for custom form UIs on other websites

  app.use(basicAuth); // protects everything below, including the static pages
  app.use(express.json({ limit: '1mb' }));
  app.get('/', (req, res) => res.redirect('/dashboard.html'));
  app.use(express.static(publicDir));

  app.use('/api', healthRoutes);
  app.use('/api', emailRoutes);
  app.use('/api', formsRoutes);
  app.use('/api', recipientsRoutes);
  app.use('/api', configRoutes);
  app.use('/api', chatRoutes);

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // Express 5 forwards errors from async handlers here.
  app.use((err, req, res, next) => {
    console.error(`${req.method} ${req.originalUrl} failed:`, err.message);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
