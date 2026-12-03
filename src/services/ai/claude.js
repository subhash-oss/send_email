// Anthropic Claude (paid). The SDK's tool runner calls the tools and loops until Claude is done.
import Anthropic from '@anthropic-ai/sdk';
import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { config } from '../../config.js';
import { tools, runTool } from './tools.js';
import { buildSystemPrompt, AiError } from './prompt.js';

const MODEL = 'claude-opus-5-5';
const MAX_TOOL_ROUNDS = 8;

let client = null;
const getClient = () => (client ??= new Anthropic({ apiKey: config.ai.anthropicKey }));

function toAiError(err) {
  // APIConnectionError is a subclass of APIError, so it must be checked first.
  if (err instanceof Anthropic.AuthenticationError) {
    return new AiError(503, 'The AI key in .env (ANTHROPIC_API_KEY) was rejected. Check it and restart.');
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new AiError(429, 'The AI service is busy right now. Please try again in a moment.');
  }
  if (err instanceof Anthropic.APIConnectionError) {
    console.error('Claude connection error:', err.message);
    return new AiError(502, 'Could not reach the AI service. Check your internet connection.');
  }
  if (err instanceof Anthropic.APIError) {
    console.error(`Claude API error ${err.status}:`, err.message);
    return new AiError(502, 'The AI service returned an error. Please try again.');
  }
  return err;
}

export async function askClaude(history) {
  const used = new Set();
  const runnable = tools.map((t) =>
    betaTool({
      name: t.name,
      description: t.description,
      inputSchema: t.parameters,
      run: (args) => {
        used.add(t.name);
        return runTool(t.name, args);
      },
    }),
  );

  let final;
  try {
    final = await getClient().beta.messages.toolRunner({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: 'medium' },
      // If Claude declines a request for safety reasons, the API retries it on a fallback model automatically.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: buildSystemPrompt(),
      messages: history,
      tools: runnable,
      max_iterations: MAX_TOOL_ROUNDS,
    }).runUntilDone();
  } catch (err) {
    throw toAiError(err);
  }

  const text = final.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();

  let reply = text;
  if (final.stop_reason === 'refusal') reply = "Sorry, I can't help with that request.";
  else if (final.stop_reason === 'tool_use') reply = text || 'That needed more lookups than I can do in one answer. Try a narrower question.';
  else if (!reply) reply = "I couldn't come up with an answer. Please try rephrasing.";
  return { reply, toolsUsed: [...used] };
}
