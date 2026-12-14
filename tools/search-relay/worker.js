// The Coach's search relay (docs/coach/MODELS-AND-SEARCH.md §4, route B; README.md beside this file).
// Brave's Search API sends no CORS headers, so the Coach web page can't read it from the phone's browser. This Worker
// does one thing: it passes the page's LLM Context request on to Brave and adds the CORS headers. It holds no key (the
// key comes from the phone in the request, as the Claude key does), stores nothing and logs nothing.
const UPSTREAM = 'https://api.search.brave.com/res/v1/llm/context';
const PATH = '/res/v1/llm/context';
/** the Coach page (live and preview) and the dev server; nothing else may use it from a browser */
const ORIGINS = ['https://omaralawi1000-netizen.github.io', 'http://localhost:5173', 'http://127.0.0.1:5173'];
/** only the parameters the Coach sends */
const PARAMS = ['q', 'country', 'search_lang', 'maximum_number_of_tokens', 'maximum_number_of_urls', 'freshness'];

export default {
  async fetch(req) {
    const origin = req.headers.get('origin') ?? '';
    const cors = ORIGINS.includes(origin)
      ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET', 'access-control-allow-headers': 'accept, x-subscription-token', 'access-control-max-age': '86400', vary: 'origin' }
      : null;
    if (!cors) return new Response('Forbidden', { status: 403 });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    if (req.method !== 'GET' || url.pathname !== PATH) return new Response('Not found', { status: 404, headers: cors });
    const key = req.headers.get('x-subscription-token') ?? '';
    const q = url.searchParams.get('q') ?? '';
    if (!key) return new Response('No key', { status: 401, headers: cors });
    if (!q || q.length > 400) return new Response('Bad query', { status: 400, headers: cors });
    const out = new URLSearchParams();
    for (const p of PARAMS) if (url.searchParams.has(p)) out.set(p, url.searchParams.get(p));
    const res = await fetch(`${UPSTREAM}?${out}`, { headers: { accept: 'application/json', 'x-subscription-token': key } });
    return new Response(res.body, { status: res.status, headers: { 'content-type': res.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store', ...cors } });
  },
};
