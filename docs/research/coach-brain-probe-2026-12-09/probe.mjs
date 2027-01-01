import { writeFileSync } from 'node:fs';
const KEY = process.env.AVEN_ANTHROPIC_KEY;
if (!KEY) { console.error('AVEN_ANTHROPIC_KEY is not set'); process.exit(1); }
const PRICE = { 'claude-sonnet-5-5': [2, 10, 0.1, 2.5], 'claude-opus-5-5': [4, 20, 0.2, 5] };
const SEARCH_USD = 0.01;
const SCHEMA = { type: 'object', additionalProperties: false, required: ['say', 'sources'], properties: { say: { type: 'string' }, sources: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['url', 'title'], properties: { url: { type: 'string' }, title: { type: 'string' } } } } } };
const COACH_SYSTEM = 'You are a strength and nutrition coach inside a phone app. Answer in at most 90 words, lead with the one thing that matters and the next step.';
const PERSON = 'Data: male, 19, 78 kg, goal 74 kg for a wrestling tournament on 14 March (14 weeks). Lifts 4x/week, wrestles 2x/week. Bench stuck at 80 kg x 5 for 5 sessions. Eats about 2,700 kcal, 150 g protein. Sleeps 6.5 h on school nights.';
const HARD = `${PERSON}\n\nQuestion: Build me a plan for the next 4 weeks that gets my bench moving again and keeps me on pace for 74 kg without hurting my wrestling.`;
const search = (extra = {}) => ({ type: 'web_search_20260318', name: 'web_search', max_uses: 2, user_location: { type: 'approximate', country: 'DK', timezone: 'Europe/Copenhagen' }, ...extra });
const CALLS = [
  { id: 'A-search+json', model: 'claude-sonnet-5-5', effort: 'low', tools: [search()], format: SCHEMA, max: 1500, q: 'How much protein is in one Arla Protein yoghurt cup sold in Danish supermarkets today?' },
  { id: 'B-search-plain-product', model: 'claude-sonnet-5-5', effort: 'low', tools: [search()], max: 1500, q: 'How much protein is in one Arla Protein yoghurt cup sold in Danish supermarkets today? Answer in 3 short lines with the figures and say which source each comes from.' },
  { id: 'C-search-plain-research', model: 'claude-sonnet-5-5', effort: 'low', tools: [search()], max: 1500, q: 'What have studies published in 2025 or 2026 found about creatine and sleep loss? Answer in 4 short lines; name the study for each claim.' },
  { id: 'D-sonnet-medium', model: 'claude-sonnet-5-5', effort: 'medium', format: SCHEMA, max: 8000, q: HARD },
  { id: 'E-opus-high', model: 'claude-opus-5-5', effort: 'high', format: SCHEMA, max: 8000, q: HARD },
  { id: 'F-sonnet+opus-advisor', model: 'claude-sonnet-5-5', effort: 'medium', format: SCHEMA, max: 8000, beta: 'advisor-tool-2026-03-01', tools: [{ type: 'advisor_20260301', name: 'advisor', model: 'claude-opus-5-5', max_uses: 1 }], q: `${HARD}\n\n(This is a hard planning question: consult the advisor once before you answer.)` },
];
const cost = (model, u = {}) => { const p = PRICE[model]; if (!p) return null; return ((u.input_tokens ?? 0) * p[0] + (u.output_tokens ?? 0) * p[1] + (u.cache_read_input_tokens ?? 0) * p[2] + (u.cache_creation_input_tokens ?? 0) * p[3]) / 1e6; };
const results = [];
for (const c of CALLS) {
  const body = { model: c.model, max_tokens: c.max, system: COACH_SYSTEM, messages: [{ role: 'user', content: c.q }], output_config: { effort: c.effort, ...(c.format ? { format: { type: 'json_schema', schema: c.format } } : {}) }, ...(c.tools ? { tools: c.tools } : {}) };
  const headers = { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01', ...(c.beta ? { 'anthropic-beta': c.beta } : {}) };
  const t0 = Date.now(); let status = 0, msg = {}, errText = '';
  try { const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body) }); status = res.status; const text = await res.text(); try { msg = JSON.parse(text); } catch { errText = text.slice(0, 400); } } catch (e) { errText = String(e).slice(0, 400); }
  const ms = Date.now() - t0; const blocks = msg.content ?? [];
  const searches = msg.usage?.server_tool_use?.web_search_requests ?? 0;
  const advisorIters = (msg.usage?.iterations ?? []).filter((x) => /advisor/.test(x.type ?? ''));
  const tokenUsd = cost(c.model, msg.usage);
  const advisorUsd = advisorIters.reduce((s, it) => s + (cost(it.model ?? 'claude-opus-5-5', it) ?? 0), 0);
  const r = { id: c.id, model: c.model, effort: c.effort, status, ms, stop_reason: msg.stop_reason ?? null, error: msg.error ? `${msg.error.type}: ${String(msg.error.message).slice(0, 300)}` : errText || null, block_types: blocks.map((b) => b.type), searches, citations: blocks.filter((b) => b.type === 'text').flatMap((b) => (b.citations ?? []).map((x) => x.url)), result_urls: blocks.filter((b) => b.type === 'web_search_tool_result' && Array.isArray(b.content)).flatMap((b) => b.content.map((x) => x.url)), advisor_called: blocks.some((b) => b.type === 'advisor_tool_result') || advisorIters.length > 0, usage: msg.usage ?? null, usd: tokenUsd === null ? null : +(tokenUsd + advisorUsd + searches * SEARCH_USD).toFixed(4), text: blocks.filter((b) => b.type === 'text').map((b) => b.text).join('').slice(0, 1800) };
  results.push(r);
  console.log(`${r.id}: HTTP ${status}, ${(ms / 1000).toFixed(1)} s, $${r.usd}, searches ${searches}, citations ${r.citations.length}, advisor ${r.advisor_called}${r.error ? `, error ${r.error}` : ''}`);
}
writeFileSync(new URL('./probe-results.json', import.meta.url), JSON.stringify({ ran: new Date().toISOString(), results }, null, 2));
console.log(`total $${results.reduce((s, r) => s + (r.usd ?? 0), 0).toFixed(3)}; wrote probe-results.json`);
