/**
 * Aleza local bridge (dev server only).
 *
 * The in-app Aleza (src/lib/carp/agent.ts) posts Gemini-format requests to
 * /.netlify/functions/gemini-plan. On localhost, vite.config.ts hands them to this
 * module, which answers them with the LOCAL Ollama model instead of Google Gemini:
 * no API key, and nothing leaves this PC.
 *
 *   Gemini request  -> Ollama /api/chat (messages + tools) -> Gemini-shaped response
 *
 * Settings (optional, in .env): ALEZA_OLLAMA_HOST (default http://127.0.0.1:11434),
 * ALEZA_MODEL (qwen3.5:4b), ALEZA_NUM_CTX (16384), ALEZA_NUM_PREDICT (2048).
 */
import http from 'node:http';

export function configFromEnv(env = {}) {
  const int = (v, d) => (Number.parseInt(v, 10) > 0 ? Number.parseInt(v, 10) : d);
  return {
    host: (env.ALEZA_OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/+$/, ''),
    model: env.ALEZA_MODEL || 'qwen3.5:4b',
    numCtx: int(env.ALEZA_NUM_CTX, 16384),
    numPredict: int(env.ALEZA_NUM_PREDICT, 2048),
  };
}

const textOf = (parts, keep = () => true) =>
  parts.filter((p) => typeof p.text === 'string' && keep(p)).map((p) => p.text).join('');

/** Gemini generateContent body -> Ollama /api/chat body. */
export function toOllama(body, cfg) {
  const messages = [];
  const system = textOf(body.systemInstruction?.parts || []);
  if (system) messages.push({ role: 'system', content: system });

  for (const turn of body.contents || []) {
    const parts = turn.parts || [];
    if (turn.role === 'model') {
      const toolCalls = parts.filter((p) => p.functionCall).map((p) => ({
        function: { name: p.functionCall.name, arguments: p.functionCall.args || {} },
      }));
      messages.push({
        role: 'assistant',
        content: textOf(parts, (p) => !p.thought),
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      });
      continue;
    }
    for (const p of parts) {
      if (p.functionResponse) {
        messages.push({
          role: 'tool',
          tool_name: p.functionResponse.name,
          content: JSON.stringify(p.functionResponse.response ?? {}),
        });
      }
    }
    const text = textOf(parts);
    const images = parts.filter((p) => p.inlineData?.mimeType?.startsWith('image/')).map((p) => p.inlineData.data);
    if (text || images.length) messages.push({ role: 'user', content: text, ...(images.length ? { images } : {}) });
  }

  const tools = (body.tools || [])
    .flatMap((t) => t.functionDeclarations || [])
    .map((fd) => ({
      type: 'function',
      function: {
        name: fd.name,
        description: fd.description || '',
        parameters: fd.parameters || { type: 'object', properties: {} },
      },
    }));

  const gen = body.generationConfig || {};
  return {
    model: cfg.model,
    messages,
    ...(tools.length ? { tools } : {}),
    stream: false,
    think: false, // a CPU can't afford a hidden reasoning pass on every step
    keep_alive: '30m',
    options: {
      temperature: typeof gen.temperature === 'number' ? gen.temperature : 0.3,
      num_ctx: cfg.numCtx,
      num_predict: Math.min(gen.maxOutputTokens || cfg.numPredict, cfg.numPredict),
    },
  };
}

/** Ollama /api/chat response -> Gemini generateContent response. */
export function toGemini(data) {
  const msg = data.message || {};
  const parts = [];
  if (msg.thinking) parts.push({ text: msg.thinking, thought: true });
  const content = (msg.content || '').replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();
  if (content) parts.push({ text: content });
  for (const call of msg.tool_calls || []) {
    let args = call.function?.arguments ?? {};
    if (typeof args === 'string') {
      try { args = JSON.parse(args); } catch { args = {}; }
    }
    if (call.function?.name) parts.push({ functionCall: { name: call.function.name, args } });
  }
  if (!parts.some((p) => p.functionCall || (p.text && !p.thought))) {
    parts.push({ text: "Sorry, I couldn't put an answer together. Please rephrase or ask a narrower question." });
  }
  return {
    candidates: [{
      content: { role: 'model', parts },
      finishReason: data.done_reason === 'length' ? 'MAX_TOKENS' : 'STOP',
    }],
    usageMetadata: {
      promptTokenCount: data.prompt_eval_count ?? 0,
      candidatesTokenCount: data.eval_count ?? 0,
      totalTokenCount: (data.prompt_eval_count ?? 0) + (data.eval_count ?? 0),
    },
    modelVersion: `ollama:${data.model || ''}`,
  };
}

/** POST JSON with node:http: no client-side timeout, because a CPU answer can take minutes. */
function postJson(url, payload) {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(payload));
    const req = http.request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': data.length },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(data);
  });
}

/**
 * Answer one in-app Aleza request with the local model. Returns { status, data }.
 * Error texts avoid the words the app's friendlyError() maps to "check the API key".
 */
export async function handleRequest(body, cfg, log = () => {}) {
  const started = Date.now();
  const payload = toOllama(body, cfg);
  let reply;
  try {
    reply = await postJson(`${cfg.host}/api/chat`, payload);
  } catch (e) {
    return { status: 503, data: { error: `Local model offline: Ollama is not answering on ${cfg.host} (${e.code || e.message}). Start the Ollama app.` } };
  }
  let data;
  try { data = JSON.parse(reply.text); } catch { data = { error: reply.text.slice(0, 300) }; }
  if (reply.status >= 400 || data.error) {
    return { status: 502, data: { error: `Local model (${cfg.model}) failed: ${data.error || reply.status}` } };
  }
  const out = toGemini(data);
  const calls = (data.message?.tool_calls || []).map((c) => c.function?.name).join(', ');
  log(`[aleza-local] ${cfg.model}: prompt ${data.prompt_eval_count ?? '?'} tok in ` +
      `${((data.prompt_eval_duration || 0) / 1e9).toFixed(1)} s, answer ${data.eval_count ?? '?'} tok in ` +
      `${((data.eval_duration || 0) / 1e9).toFixed(1)} s, total ${((Date.now() - started) / 1000).toFixed(1)} s` +
      (calls ? ` | tool calls: ${calls}` : '') + (data.done_reason === 'length' ? ' | CUT OFF at num_predict' : ''));
  return { status: 200, data: out };
}
