import { Router } from 'express';
import { isSmtpConfigured } from '../services/mailer.js';
import { config } from '../config.js';

const router = Router();

router.get('/health', (req, res) => {
  res.json({ status: 'ok', smtpConfigured: isSmtpConfigured, appUrl: config.appUrl });
});

export default router;
