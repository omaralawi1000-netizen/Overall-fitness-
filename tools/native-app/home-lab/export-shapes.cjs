// Takes the drawn icons and training figures, and the digits that fly, out of the sketch for the native screens.   node export-shapes.cjs <the sketch's www folder>
// Each becomes a list of [f filled | e filled with holes | s a line, how strong, its path]; circles and boxes become paths, so there is one kind of shape to draw.
const fs = require('fs'), path = require('path'), vm = require('vm');
const www = process.argv[2], look = path.join(__dirname, '../../../src/native/modules/aven-home/android/src/main/assets/look'), out = path.join(look, 'shapes.json');
const box = { document: { querySelectorAll: () => [] } }; vm.createContext(box);
vm.runInContext(`${fs.readFileSync(path.join(www, 'icons.js'), 'utf8')}\n${fs.readFileSync(path.join(www, 'figs.js'), 'utf8')}\nthis.out = { icon: ICONS, figure: HPF.f }`, box);
// the sketch's made-up week has only some of the training figures; the rest are the app's own, by the same hand
const own = vm.runInContext(`(() => { ${fs.readFileSync(path.join(__dirname, '../../../src/native/home/page/figs.js'), 'utf8')}\nreturn FIGS; })()`, box);
for (const [k, v] of Object.entries(own)) box.out.figure[k] ??= v.replace(/'/g, '"');
// the key that takes a digit back is drawn in the sketch's weight pop-up itself (shared.js)
box.out.icon.erase = '<path fill="none" stroke="currentColor" d="M9.2 5.5h9.3A1.5 1.5 0 0 1 20 7v10a1.5 1.5 0 0 1-1.5 1.5H9.2L3.5 12zM11.5 9.7l4.6 4.6M16.1 9.7l-4.6 4.6"/>';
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
// Every digit as four outlines with the same points (digits.js), where its ink lies in the words' font, and where that of a point and a comma does (measured in Geist, weight 600).
const { cut, words: { dots, ...words } } = vm.runInContext(`(() => { ${fs.readFileSync(path.join(www, 'digits.js'), 'utf8').replace('return { put,', 'return { CUT, put,')}\nreturn { cut: DIGITS.CUT, words: DIGITS.WORDS }; })()`, box);
fs.writeFileSync(path.join(look, 'digits.json'), JSON.stringify({ words: { ...words, '.': [0.0313, 0.1563], ',': [0.0313, 0.1563] }, cut: cut.map((c) => ({ ink: c.ink, on: c.on, ends: c.ends, at: c.at })) }));
