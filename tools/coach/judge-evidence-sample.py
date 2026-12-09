"""Blind before/after judge for the Coach evidence base (docs/coach/EVIDENCE.md).

Input: a JSONL file, one line per answer:
  {"id": case id, "setup": brain name, "ev": false|true, "good": the case's good-answer note,
   "facts": the fact sheet the coach saw, "turns": [person messages], "says": [coach replies]}
For every (id, setup) with both a base (ev false) and an evidence (ev true) answer, gpt-6.2-sol
(reasoning medium, background mode) judges the two conversations blind, in both orders
(A/B swapped), and lists wrong or overstated science claims in each.

Run: OPENAI_API_KEY=... python3 tools/coach/judge-evidence-sample.py answers.jsonl judged.json
Prints one line per judgement, a per-setup summary, and the cost (about $0.005 a judgement).
"""
import json, os, sys, time, urllib.request, concurrent.futures as cf

MODEL = 'gpt-6.2-sol'
API = 'https://api.openai.com/v1/responses'
H = {'Authorization': 'Bearer ' + os.environ['OPENAI_API_KEY'], 'Content-Type': 'application/json'}


def convo(d):
    out = []
    for i, t in enumerate(d['turns']):
        out.append(f'PERSON: {t}')
        if i < len(d['says']):
            out.append(f"COACH: {d['says'][i]}")
    return '\n'.join(out)


def prompt(good, facts, a, b):
    return ("You judge two replies from an AI fitness coach in an app, blind. Same person, same data, same messages; only the coach differs. "
            "The case author's note on what a good reply does: " + good + "\n\nTHE PERSON'S DATA (what the coach could see):\n" + facts[:6000] +
            "\n\n=== CONVERSATION A\n" + convo(a) + "\n\n=== CONVERSATION B\n" + convo(b) +
            "\n\nJudge the coach's replies as a strict, expert strength coach and sports nutritionist would: correct and current science, fits this person and their data, direct, short, useful, no needless warnings or disclaimers, no invented facts. "
            "List any factually wrong or overstated science claim in each. Reply ONLY JSON: "
            '{"wrong_A":["..."],"wrong_B":["..."],"score_A":1-10,"score_B":1-10,"better":"A|B|tie","why":"one sentence"}')


def call(text):
    body = {'model': MODEL, 'input': [{'role': 'user', 'content': [{'type': 'input_text', 'text': text}]}],
            'reasoning': {'effort': 'medium'}, 'background': True, 'store': True, 'text': {'format': {'type': 'json_object'}}}
    r = json.load(urllib.request.urlopen(urllib.request.Request(API, data=json.dumps(body).encode(), headers=H), timeout=120))
    while r.get('status') in ('queued', 'in_progress'):
        time.sleep(6)
        r = json.load(urllib.request.urlopen(urllib.request.Request(f"{API}/{r['id']}", headers=H), timeout=60))
    txt = ''.join(c.get('text', '') for o in r.get('output', []) if o.get('type') == 'message' for c in o.get('content', []))
    u = r.get('usage', {})
    return json.loads(txt), u.get('input_tokens', 0) / 1e6 * 2 + u.get('output_tokens', 0) / 1e6 * 10


def main(src, out):
    A = {}
    for line in open(src):
        if line.strip():
            d = json.loads(line)
            A[(d['id'], d['setup'], d['ev'])] = d

    def job(k):
        i, s, order = k
        base, ev = A[(i, s, False)], A[(i, s, True)]
        first, second = (base, ev) if order == 0 else (ev, base)
        j, cost = call(prompt(base['good'], base['facts'], first, second))
        side = {'A': 'base' if order == 0 else 'ev', 'B': 'ev' if order == 0 else 'base'}
        sb, se = (j['score_A'], j['score_B']) if order == 0 else (j['score_B'], j['score_A'])
        wb, we = (j['wrong_A'], j['wrong_B']) if order == 0 else (j['wrong_B'], j['wrong_A'])
        return dict(id=i, setup=s, order=order, better=side.get(j['better'], 'tie'), base=sb, ev=se,
                    wrong_base=wb, wrong_ev=we, why=j['why'], cost=cost)

    keys = [(i, s, o) for (i, s, e) in A if e and (i, s, False) in A for o in (0, 1)]
    res = []
    with cf.ThreadPoolExecutor(6) as ex:
        for r in ex.map(job, keys):
            res.append(r)
            print(r['id'], r['setup'], r['order'], r['better'], r['base'], r['ev'], f"${r['cost']:.3f}", flush=True)
    json.dump(res, open(out, 'w'), indent=1)
    for s in sorted({r['setup'] for r in res}):
        rs = [r for r in res if r['setup'] == s]
        n = len(rs)
        print(s, {k: sum(r['better'] == k for r in rs) for k in ('ev', 'base', 'tie')},
              'mean base %.2f ev %.2f' % (sum(r['base'] for r in rs) / n, sum(r['ev'] for r in rs) / n),
              'wrong base', sum(len(r['wrong_base']) for r in rs), 'ev', sum(len(r['wrong_ev']) for r in rs))
    print('total $%.3f' % sum(r['cost'] for r in res))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
