// Google Gemini (free tier available). Manual function-calling loop with the @google/genai SDK.
import { GoogleGenAI, ApiError } from '@google/genai';
import { config } from '../../config.js';
import { tools, runTool } from './tools.js';
import { buildSystemPrompt, AiError } from './prompt.js';

const MAX_TOOL_ROUNDS = 8;

// Try the configured model first, then the fallbacks. Free-tier traffic is often turned away
// with 503 "high demand" or 429 when a model is busy, while a lighter model still answers.
const MODELS = [config.ai.geminiModel, ...config.ai.geminiFallbackModels].filter((m, i, all) => m && all.indexOf(m) === i);
const RETRY_ON_NEXT_MODEL = new Set([429, 500, 503, 504]);

// A busy model can take ~15–30 s just to say "busy", so skip it for a while after it fails.
const BUSY_COOLDOWN_MS = 2 * 60 * 1000;
const busyUntil = new Map(); // model → timestamp
const isCoolingDown = (model) => (busyUntil.get(model) ?? 0) > Date.now();

let client = null;
const getClient = () => (client ??= new GoogleGenAI({ apiKey: config.ai.geminiKey }));

const functionDeclarations = tools.map((t) => ({
  name: t.name,
  description: t.description,
  parametersJsonSchema: t.parameters,
}));

function toAiError(err, model) {
  if (!(err instanceof ApiError)) return err;
  console.error(`Gemini API error ${err.status} (${model}):`, err.message);
  if (err.status === 429) {
    return new AiError(429, "The free Gemini limit has been reached for now. Try again in a minute, or tomorrow if today's limit is used up.");
  }
  if (err.status === 503 || err.status === 500 || err.status === 504) {
    return new AiError(503, "Google's free Gemini models are busy right now. Please try again in a minute.");
  }
  if (err.status === 401 || err.status === 403) {
    return new AiError(503, 'The Gemini key in .env (GEMINI_API_KEY) was rejected. Check it and restart.');
  }
  if (err.status === 400 || err.status === 404) {
    return new AiError(503, `Gemini rejected the request. Check GEMINI_API_KEY and the model name (${model}) in .env.`);
  }
  return new AiError(502, 'The Gemini service returned an error. Please try again.');
}

export async function askGemini(history) {
  // Models not cooling down go first; if every model is cooling down, try them all anyway.
  const ready = MODELS.filter((m) => !isCoolingDown(m));
  const order = ready.length ? ready : MODELS;

  let lastErr;
  let lastModel;
  for (const [i, model] of order.entries()) {
    try {
      const result = await askWithModel(model, history);
      busyUntil.delete(model);
      return result;
    } catch (err) {
      lastErr = err;
      lastModel = model;
      const retryable = err instanceof ApiError && RETRY_ON_NEXT_MODEL.has(err.status);
      if (!retryable) throw toAiError(err, model);
      busyUntil.set(model, Date.now() + BUSY_COOLDOWN_MS);
      if (i < order.length - 1) console.warn(`Gemini ${model} unavailable (${err.status}); trying ${order[i + 1]}`);
    }
  }
  throw toAiError(lastErr, lastModel);
}

// One full question/answer on a single model (the whole tool loop stays on that model).
async function askWithModel(model, history) {
  const used = new Set();
  const contents = history.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  const requestConfig = {
    systemInstruction: buildSystemPrompt(),
    tools: [{ functionDeclarations }],
  };

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await getClient().models.generateContent({ model, contents, config: requestConfig });

    const calls = response.functionCalls ?? [];
    if (calls.length === 0) {
      const text = (response.text ?? '').trim();
      if (text) return { reply: text, toolsUsed: [...used], model };
      if (response.promptFeedback?.blockReason) return { reply: "Sorry, I can't help with that request.", toolsUsed: [...used], model };
      return { reply: "I couldn't come up with an answer. Please try rephrasing.", toolsUsed: [...used], model };
    }

    // Send the model's turn back unchanged (it can carry signatures Gemini needs), then the tool results.
    contents.push(response.candidates[0].content);
    const parts = [];
    for (const call of calls) {
      used.add(call.name);
      const output = await runTool(call.name, call.args);
      parts.push({ functionResponse: { id: call.id, name: call.name, response: { output } } });
    }
    contents.push({ role: 'user', parts });
  }
  return { reply: 'That needed more lookups than I can do in one answer. Try a narrower question.', toolsUsed: [...used], model };
}
