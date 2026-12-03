// Picks the AI provider for the dashboard chat.
// AI_PROVIDER=gemini|claude forces one; otherwise Gemini (free tier) is used when GEMINI_API_KEY is set,
// then Claude when ANTHROPIC_API_KEY is set.
import { config } from '../../config.js';
import { askGemini } from './gemini.js';
import { askClaude } from './claude.js';

export { AiError } from './prompt.js';

function pickProvider() {
  const { provider, geminiKey, anthropicKey } = config.ai;
  if (provider === 'gemini') return geminiKey ? 'gemini' : null;
  if (provider === 'claude') return anthropicKey ? 'claude' : null;
  if (geminiKey) return 'gemini';
  if (anthropicKey) return 'claude';
  return null;
}

export const aiProvider = pickProvider();

export const aiLabel = { gemini: `Google Gemini (${config.ai.geminiModel})`, claude: 'Anthropic Claude' }[aiProvider] ?? null;

/** history: [{ role: 'user' | 'assistant', content }] ending with the user's question → { reply, toolsUsed } */
export function askAssistant(history) {
  if (aiProvider === 'gemini') return askGemini(history);
  if (aiProvider === 'claude') return askClaude(history);
  throw new Error('No AI provider configured');
}
