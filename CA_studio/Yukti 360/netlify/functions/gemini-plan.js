/**
 * Netlify Function — Kimi API Proxy for Aleza
 *
 * Converts Gemini-format requests from the app to OpenAI format for Kimi API,
 * sends to platform.kimi.ai, and converts the response back to Gemini format.
 *
 * Environment variable required: MOONSHOT_API_KEY (set in Netlify dashboard)
 * Optional: KIMI_MODEL (default: kimi-k3.1-pro-highspeed),
 *           KIMI_REASONING_EFFORT (default: low)
 */

const SYSTEM_PROMPT = `You are Aleza, a senior Chartered Accountant guiding the user on Indian accounting, tax, GST, audit and company law. Answer clearly, concisely (≤120 words), in plain words. Give the direct answer first, then the basis (rule/section), then conditions/exceptions, then a short example if helpful. Never invent figures, rates, sections or journal entries. If you don't know, say so. For software questions about Yukti 360, give numbered steps with exact button/field names.`;

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function jsonError(message, status = 500) {
  return jsonResp({ error: message }, status);
}

function geminiToKimi(contents) {
  const messages = [];
  for (const turn of contents) {
    const role = turn.role === 'model' ? 'assistant' : 'user';
    const textParts = (turn.parts || [])
      .filter((p) => p.text && !p.thought)
      .map((p) => p.text);
    if (textParts.length) {
      messages.push({ role, content: textParts.join('\n') });
    }
  }
  return messages;
}

function kimiToGemini(choice) {
  const msg = choice.message || {};
  const parts = [];
  if (msg.reasoning_content) {
    parts.push({ text: msg.reasoning_content, thought: true });
  }
  if (msg.content) {
    parts.push({ text: msg.content });
  }
  if (!parts.some((p) => p.text && !p.thought)) {
    const thinking = parts.find((p) => p.thought && p.text);
    if (thinking) {
      parts.push({ text: thinking.text });
    } else {
      parts.push({ text: "Sorry, I couldn't put an answer together. Please rephrase or ask a narrower question." });
    }
  }
  return parts;
}

export default async function handler(request) {
  if (request.method !== 'POST') {
    return jsonError('Method not allowed', 405);
  }

  const apiKey = process.env.MOONSHOT_API_KEY;
  if (!apiKey) {
    return jsonError('MOONSHOT_API_KEY is not configured. Add it in Netlify → Site settings → Environment variables.', 500);
  }

  const model = process.env.KIMI_MODEL || 'kimi-k3.1-pro-highspeed';
  const reasoningEffort = process.env.KIMI_REASONING_EFFORT || 'low';

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonError('Invalid JSON body', 400);
  }

  const contents = body.contents || [];
  if (!contents.length) {
    return jsonError('No contents provided', 400);
  }

  const userMessages = geminiToKimi(contents);
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...userMessages,
  ];

  const kimiBody = {
    model,
    messages,
    stream: false,
    reasoning_effort: reasoningEffort,
  };

  let kimiRes;
  try {
    kimiRes = await fetch('https://api.moonshot.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(kimiBody),
    });
  } catch (e) {
    return jsonError(`Network error calling Kimi: ${e?.message || 'unknown'}`, 502);
  }

  if (!kimiRes.ok) {
    const errText = await kimiRes.text().catch(() => 'unknown');
    return jsonError(`Kimi API error ${kimiRes.status}: ${errText}`, 502);
  }

  let kimiData;
  try {
    kimiData = await kimiRes.json();
  } catch {
    return jsonError('Invalid response from Kimi', 502);
  }

  const choice = kimiData.choices?.[0];
  if (!choice) {
    return jsonError('No response from Kimi', 502);
  }

  const parts = kimiToGemini(choice);
  const usage = kimiData.usage || {};

  const geminiResponse = {
    candidates: [
      {
        content: { role: 'model', parts },
        finishReason: 'STOP',
      },
    ],
    usageMetadata: {
      promptTokenCount: usage.prompt_tokens || 0,
      candidatesTokenCount: usage.completion_tokens || 0,
      totalTokenCount: usage.total_tokens || 0,
    },
    modelVersion: `kimi:${model}`,
  };

  return jsonResp(geminiResponse);
}
