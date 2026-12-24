// Installs the small Home app on a phone, lets it walk through Home three ways and brings the numbers back. Touches nothing else on
// the phone: the app has its own name (dev.aven2.homelab) and its own made-up day.
//   node tools/native-app/home-lab/measure.mjs <adb serial> <home-lab.apk> <folder for the results> [ways, B,A,C,B] [hour, 12]
// About a minute and a half for each way. Nobody touches the phone meanwhile; screen on and unlocked.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [serial, apk, out, ways = 'B,A,C,B', hour = '12'] = process.argv.slice(2)
if (!out) { console.error('measure.mjs <adb serial> <home-lab.apk> <folder> [ways] [hour]'); process.exit(1) }
const APP = 'dev.aven2.homelab'
const adb = (...a) => execFileSync('adb', ['-s', serial, ...a], { encoding: 'utf8', maxBuffer: 1 << 26 })
const sh = (c) => adb('shell', c)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
mkdirSync(out, { recursive: true })
adb('install', '-r', apk)
const all = []
let n = 0
for (const way of ways.split(',')) {
  n++
  sh(`am force-stop ${APP}`); sh('logcat -c'); sh('dumpsys SurfaceFlinger --timestats -clear -enable')
  sh(`am start -n ${APP}/.LabActivity --es way ${way} --ez walk true --ef hour ${hour}`)
  const busy = []   // how hard the graphics chip works, where the phone says it (Qualcomm)
  let log = ''
  for (let i = 0; i < 150; i++) {
    await wait(1000)
    const g = sh('cat /sys/class/kgsl/kgsl-3d0/gpu_busy_percentage /sys/class/kgsl/kgsl-3d0/gpuclk 2>/dev/null || true').trim().split(/\s+/)
    if (g.length > 2) busy.push([i, +g[0], Math.round(+g[2] / 1e6)])
    if (i === 3 || i === 20) writeFileSync(join(out, `${n}-${way}-${i}s.png`), execFileSync('adb', ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }))
    log = sh('logcat -d -s HOMELAB:I AndroidRuntime:E')
    if (/DONE|FATAL/.test(log)) break
  }
  const text = [...log.matchAll(/HOMELAB *: RESULT (.*)/g)].map((m) => m[1].trimEnd()).join('')
  const memory = /TOTAL PSS:\s+(\d+)/.exec(sh(`dumpsys meminfo ${APP}`))?.[1]
  writeFileSync(join(out, `${n}-${way}-shown.txt`), sh('dumpsys SurfaceFlinger --timestats -dump -maxlayers 12'))
  sh('dumpsys SurfaceFlinger --timestats -disable'); sh(`am force-stop ${APP}`)
  if (!text) { console.error(`${way}: no numbers`); writeFileSync(join(out, `${n}-${way}-log.txt`), log); continue }
  const r = { run: n, ...JSON.parse(text), memoryMB: memory ? Math.round(memory / 1024) : null, busy }
  all.push(r); console.log(`${n} ${way}  there after ${r.openMs} ms, ${r.memoryMB} MB`)
  for (const p of ['rest', 'day', 'list', 'grow', 'still']) if (r[p]) console.log(`   ${p.padEnd(6)} screen ${line(r[p].screen)}${r[p].land.pictures ? `\n          land   ${line(r[p].land)}` : ''}`)
}
writeFileSync(join(out, 'numbers.json'), JSON.stringify(all, null, 1))
function line(o) { return o.pictures ? `${o.pictures} pictures, ${o.perSecond ?? '-'} a second, ${o.late ?? 0} late (${o.late2 ?? 0} badly), worst gap ${o.worstGap ?? '-'} ms, work ${o.work50}/${o.work95} ms, chip ${o.chip50 ?? '-'}/${o.chip95 ?? '-'} ms` : 'nothing drawn' }
