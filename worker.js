// XCALIBER backend — Cloudflare Worker
// Holds your Anthropic API key, builds the prompt, and enforces limits.
//
// Required secret:   ANTHROPIC_API_KEY
// Optional secret:   PAID_CODES   (comma-separated access codes for paying customers)
// Optional KV bind:  LIMITS       (Workers KV namespace, used for the free daily limit)
// Optional var:      ALLOWED_ORIGIN (e.g. https://xcaliber-ai.github.io)

const MODELS = {
  lite: 'claude-haiku-5-5',
  standard: 'claude-sonnet-5-5',
  advanced: 'claude-opus-5-5',
};
const FREE_PER_DAY = 3;
const MAX_PROBLEM = 2000;
const TONES = ['Strategic', 'Analytical', 'Direct', 'Creative', 'Conservative'];

function cors(env, req) {
  const origin = env.ALLOWED_ORIGIN || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Access-Code',
    'Vary': 'Origin',
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function systemPrompt(tone, industry, size, options) {
  const ctx = [
    industry ? 'Industry: ' + industry : '',
    size ? 'Business size: ' + size : '',
    options ? 'Options being considered: ' + options : '',
    'Tone: ' + tone,
  ].filter(Boolean).join('\n');
  return `You are XCALIBER, an AI decision-support assistant for business owners.
Context:
${ctx}

Respond ONLY in this exact format:

DECISION: [One specific, actionable decision]

CONFIDENCE: [X%]

REASONING:
1. [Reason]
2. [Reason]
3. [Reason]

ASSUMPTIONS: [Key assumptions this depends on]

RISK: [Primary risk and how to reduce it]

TIMELINE: [Concrete timeline]

ALTERNATIVE: [Backup plan]

XCALIBER VERDICT: [One closing sentence]

Be ${tone.toLowerCase()} and specific. Use numbers where helpful. Do not claim certainty.`;
}

export default {
  async fetch(req, env) {
    const h = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, h);
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'Server is not configured.' }, 500, h);

    let body;
    try { body = await req.json(); } catch { return json({ error: 'Invalid JSON.' }, 400, h); }

    const problem = String(body.problem || '').trim().slice(0, MAX_PROBLEM);
    if (!problem) return json({ error: 'Please describe your problem.' }, 400, h);
    const tone = TONES.includes(body.tone) ? body.tone : 'Strategic';
    const industry = String(body.industry || '').slice(0, 80);
    const size = String(body.size || '').slice(0, 80);
    const options = String(body.options || '').slice(0, 300);

    // Paid or free?
    const code = (req.headers.get('X-Access-Code') || '').trim();
    const paidCodes = (env.PAID_CODES || '').split(',').map(s => s.trim()).filter(Boolean);
    const isPaid = code !== '' && paidCodes.includes(code);

    // Free users always get the Lite model and a daily cap.
    let tier = MODELS[body.tier] ? body.tier : 'standard';
    if (!isPaid) {
      tier = 'lite';
      if (env.LIMITS) {
        const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
        const day = new Date().toISOString().slice(0, 10);
        const key = `free:${day}:${ip}`;
        const used = parseInt((await env.LIMITS.get(key)) || '0', 10);
        if (used >= FREE_PER_DAY) {
          return json({ error: `Free limit reached (${FREE_PER_DAY}/day). Try again tomorrow or choose a plan.` }, 429, h);
        }
        await env.LIMITS.put(key, String(used + 1), { expirationTtl: 60 * 60 * 36 });
      }
    }

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODELS[tier],
        max_tokens: 1024,
        system: systemPrompt(tone, industry, size, options),
        messages: [{ role: 'user', content: problem }],
      }),
    });

    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      return json({ error: (data.error && data.error.message) || 'Upstream error.' }, 502, h);
    }
    return json(data, 200, h);
  },
};
