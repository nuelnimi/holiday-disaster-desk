// One function: messages in, one JSON object out. Models are reached through a connector.
import { spawn } from 'node:child_process';
import { call, status } from './connectors.js';

const DEFAULTS = { openrouter: 'anthropic/claude-haiku-5.5', anthropic: 'claude-haiku-5-5', claude: 'claude-haiku-5-5', gemini: 'gemini-3.5-flash-lite', openai: 'gpt-4.1-mini', cli: 'haiku' };
// Each Gemini model has its own free allowance. When one is used up or busy, the next one answers.
const GEMINI_NEXT = ['gemini-3.1-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'];
const resting = new Map(); // a model that just failed is tried last for a minute

export async function whichModel() {
  if (process.env.MODEL_PROVIDER) return { provider: process.env.MODEL_PROVIDER, name: process.env.MODEL_NAME ?? DEFAULTS[process.env.MODEL_PROVIDER] };
  const s = await status();
  return s.model ? { provider: s.model, name: process.env.MODEL_NAME ?? DEFAULTS[s.model] } : null;
}

export function parseJson(text) {
  const s = String(text);
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('The model did not answer with JSON');
  return JSON.parse(s.slice(a, b + 1));
}

export async function ask(system, messages, trace) {
  const m = await whichModel();
  if (!m) throw Object.assign(new Error('No model is connected'), { code: 'no_model' });
  if (m.provider === 'cli') return askCli(m.name, system, messages);
  if (m.provider === 'gemini') return askGemini([m.name, ...GEMINI_NEXT.filter((n) => n !== m.name)], system, messages, trace);
  if (m.provider === 'anthropic' || m.provider === 'claude') {
    const r = await call(m.provider, '/v1/messages', { trace, timeout: 60_000, headers: { 'anthropic-version': '2023-06-01' },
      json: { model: m.name, max_tokens: 3000, system, messages } });
    return (await r.json()).content.filter((c) => c.type === 'text').map((c) => c.text).join('');
  }
  const path = m.provider === 'openai' ? '/v1/chat/completions' : '/chat/completions';
  const r = await call(m.provider, path, { trace, timeout: 60_000,
    json: { model: m.name, max_tokens: 3000, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, ...messages] } });
  return (await r.json()).choices[0].message.content;
}

async function askGemini(names, system, messages, trace) {
  let last;
  const tired = (n) => (resting.get(n) ?? 0) > Date.now();
  for (const name of [...names.filter((n) => !tired(n)), ...names.filter(tired)]) {
    try {
      const r = await call('gemini', `/v1beta/models/${name}:generateContent`, { trace, timeout: name.includes('lite') ? 12_000 : 20_000, json: {
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] })),
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8000 } } });
      const text = ((await r.json()).candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
      if (text) return text;
      last = new Error('gemini answered with nothing');
    } catch (e) {
      if (e.name !== 'TimeoutError' && ![404, 429, 500, 503].includes(e.status)) throw e;
      last = e; resting.set(name, Date.now() + 60_000);
    }
  }
  throw last;
}

// Uses the Claude Code login that is already on the machine. Handy for local work.
function askCli(model, system, messages) {
  const prompt = messages.map((m) => `${m.role === 'user' ? 'INPUT' : 'YOU SAID'}:\n${m.content}`).join('\n\n');
  return new Promise((resolve, reject) => {
    const p = spawn('claude', ['-p', '--model', model, '--output-format', 'text', '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence', '--system-prompt', system],
      { cwd: process.env.TMPDIR ?? '/tmp', stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    const t = setTimeout(() => p.kill(), 90_000);
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => { clearTimeout(t); code === 0 ? resolve(out) : reject(new Error(`claude exited ${code}: ${err.slice(0, 200)}`)); });
    p.stdin.end(prompt);
  });
}
