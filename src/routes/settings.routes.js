// /api/settings: read and update the settings managed from the dashboard.
import { Router } from 'express';
import { getSettings, updateSettings } from '../db/settings.repository.js';
import { isValidEmail, parseAddressList } from '../utils/email.js';

const router = Router();
const MAX_CC = 50;

router.get('/settings', async (req, res) => {
  res.json(await getSettings());
});

router.put('/settings', async (req, res) => {
  const cc = parseAddressList(req.body?.cc);
  const invalid = cc.filter((a) => !isValidEmail(a));
  if (invalid.length) {
    return res.status(400).json({ error: `Invalid CC address: ${invalid.join(', ')}` });
  }
  if (cc.length > MAX_CC) {
    return res.status(400).json({ error: `At most ${MAX_CC} CC addresses are allowed.` });
  }
  res.json(await updateSettings({ cc }));
});

export default router;
