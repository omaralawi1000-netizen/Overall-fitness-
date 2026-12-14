# The Coach's search relay

Why it exists: the Coach searches with Brave's LLM Context API (route B, `docs/coach/MODELS-AND-SEARCH.md` §4 and §7).
Brave's API sends no CORS headers (checked 13 Dec 2026: a preflight gets `405`, a GET has no
`Access-Control-Allow-Origin`), so the Coach web page can't read it from the phone's browser. This tiny Cloudflare Worker
passes the page's request on to Brave and adds those headers. Nothing else.

Why a relay and not the phone app: the Coach Omar uses every day is the web page (`src/app/coach.html`); the phone app
is being remade and has no Coach yet. The app can call Brave directly later (a native request has no CORS), with the same
`braveSearch` in `src/coach/search.ts` and Brave's own address as the base. Why Cloudflare: free (100,000 requests a
day), no server to keep running, starts in milliseconds (a sleeping free host would add seconds to the 2.8 s answer).

What it does and doesn't do:
- Only `GET /res/v1/llm/context`, only the six parameters the Coach sends (`freshness` added 14 Dec), only from the Coach page's address (and the
  dev server). Anything else gets 403 or 404.
- It holds no key. The Brave key is typed into the Coach's Settings and stays on the phone; the page sends it with each
  search, as it sends the Claude key to Claude. So anyone who finds the address can only spend their own key.
- It stores nothing and logs nothing (`observability` off). Brave sees the search words, which he agreed to on 13 Dec.

Put it online (once, on Omar's PC): double-click `deploy.bat`. The first time Cloudflare opens in the browser: sign in
and press Allow. The address it prints (`https://aven-search.<name>.workers.dev`) goes into `SEARCH_RELAY` in
`src/app/coach.ts`. To change it later, edit `worker.js` and double-click again.
