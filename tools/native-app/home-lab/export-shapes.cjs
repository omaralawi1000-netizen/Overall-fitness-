// Takes the drawn icons and training figures out of the sketch for the native screens.   node export-shapes.cjs <the sketch's www folder>
// Each becomes a list of [f filled | e filled with holes | s a line, how strong, its path]; circles and boxes become paths, so there is one kind of shape to draw.
const fs = require('fs'), path = require('path'), vm = require('vm');
const www = process.argv[2], out = path.join(__dirname, '../../../src/native/modules/aven-home/android/src/main/assets/look/shapes.json');
const box = { document: { querySelectorAll: () => [] } }; vm.createContext(box);
vm.runInContext(`${fs.readFileSync(path.join(www, 'icons.js'), 'utf8')}\n${fs.readFileSync(path.join(www, 'figs.js'), 'utf8')}\nthis.out = { icon: ICONS, figure: HPF.f }`, box);
// the sketch's made-up week has only some of the training figures; the rest are the app's own, by the same hand
const own = vm.runInContext(`(() => { ${fs.readFileSync(path.join(__dirname, '../../../src/native/home/page/figs.js'), 'utf8')}\nreturn FIGS; })()`, box);
for (const [k, v] of Object.entries(own)) box.out.figure[k] ??= v.replace(/'/g, '"');
const n = (v) => String(+(+v).toFixed(3));
function parts(svg) {
  const list = [], around = [{}];
  for (const [, end, tag, body] of svg.matchAll(/<(\/?)([a-z]+)([^>]*?)\/?>/g)) {
    if (tag === 'g') { if (end) around.pop(); else around.push({ ...around.at(-1), ...attrs(body) }); continue; }
    if (end) continue;
    const a = { ...around.at(-1), ...attrs(body) }; let d = a.d;
    if (tag === 'circle') d = `M${n(+a.cx - +a.r)} ${n(a.cy)}a${n(a.r)} ${n(a.r)} 0 1 0 ${n(2 * a.r)} 0a${n(a.r)} ${n(a.r)} 0 1 0 ${n(-2 * a.r)} 0z`;
    if (tag === 'rect') { const r = Math.min(+a.rx || 0, a.width / 2, a.height / 2), w = a.width - 2 * r, h = a.height - 2 * r, c = (x, y) => `a${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y)}`; d = `M${n(+a.x + r)} ${n(a.y)}h${n(w)}${c(r, r)}v${n(h)}${c(-r, r)}h${n(-w)}${c(-r, -r)}v${n(-h)}${c(r, -r)}z`; }
    list.push([a.stroke === 'none' || (a.fill && a.fill !== 'none') ? (a['fill-rule'] === 'evenodd' ? 'e' : 'f') : 's', +(a.opacity ?? 1), d]);
  }
  return list;
}
const attrs = (s) => Object.fromEntries([...s.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
fs.writeFileSync(out, JSON.stringify(Object.fromEntries(Object.entries(box.out).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([i, s]) => [i, parts(s)]))]))));
console.log(fs.statSync(out).size);
