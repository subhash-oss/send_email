// /api/emails and /api/stats: submission history, optionally for one form (?formId=).
import { Router } from 'express';
import { listEmails, getStats } from '../db/emails.repository.js';

const router = Router();

const formIdOf = (req) => {
  const n = Number(req.query.formId);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
};

router.get('/emails', async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  res.json(await listEmails({ q, status, formId: formIdOf(req), limit, offset }));
});

router.get('/stats', async (req, res) => {
  res.json(await getStats(formIdOf(req)));
});

export default router;
