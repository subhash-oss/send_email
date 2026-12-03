// POST /api/chat: the dashboard's AI assistant. The browser keeps the conversation and sends it each time.
import { Router } from 'express';
import { askAssistant, aiProvider, aiLabel, AiError } from '../services/ai/index.js';

const router = Router();
const MAX_TURNS = 20; // messages kept from the conversation (older ones are dropped)
const MAX_CHARS = 4000; // per message

router.get('/chat/status', (req, res) => {
  res.json({ configured: Boolean(aiProvider), provider: aiProvider, label: aiLabel });
});

router.post('/chat', async (req, res) => {
  if (!aiProvider) {
    return res.status(503).json({ error: 'The AI assistant is not set up. Add GEMINI_API_KEY (free) to .env and restart the app.' });
  }

  const raw = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const history = raw
    .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.trim() }))
    .slice(-MAX_TURNS);

  // The conversation must start with the user and end with the user's new question.
  while (history.length && history[0].role !== 'user') history.shift();
  if (!history.length || history.at(-1).role !== 'user') {
    return res.status(400).json({ error: 'Send a question.' });
  }
  if (history.some((m) => m.content.length > MAX_CHARS)) {
    return res.status(400).json({ error: `Messages must be at most ${MAX_CHARS} characters.` });
  }

  try {
    res.json(await askAssistant(history));
  } catch (err) {
    if (err instanceof AiError) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

export default router;
