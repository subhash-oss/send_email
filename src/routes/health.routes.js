import { Router } from 'express';
import { isSmtpConfigured } from '../services/mailer.js';

const router = Router();

router.get('/health', (req, res) => {
  res.json({ status: 'ok', smtpConfigured: isSmtpConfigured });
});

export default router;
