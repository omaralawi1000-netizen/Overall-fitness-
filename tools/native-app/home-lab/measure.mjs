// Installs the small Home app on a phone, lets it walk through Home three ways and brings the numbers back. Touches nothing else on
// the phone: the app has its own name (dev.aven2.homelab) and its own made-up day.
//   node tools/native-app/home-lab/measure.mjs <adb serial> <home-lab.apk> <folder for the results> [ways, P,T,B,A,C,B] [hour, 12] [film]
// P: how many pictures a second the phone gives an app at all; T: what each part of the land costs its chip; B:yields=0+half=0 is B
// with one of its savings off (Tries in LandThread.kt). About a minute for each way, two for T. Nobody touches the phone meanwhile; screen on and unlocked. film: the same walk filmed instead of
// measured (filming costs the phone work, so never both at once). ADB in the environment: where adb is, when it isn't on the path; APP: the app's name, when it was built to stand beside another (-Pbeside=cause: dev.aven2.homelab.cause).
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [serial, apk, out, ways = 'P,T,B,A,C,B', hour = '12', film] = process.argv.slice(2)
if (!out) { console.error('measure.mjs <adb serial> <home-lab.apk> <folder> [ways] [hour] [film]'); process.exit(1) }
const APP = process.env.APP ?? 'dev.aven2.homelab'
const ADB = process.env.ADB ?? 'adb'
const adb = (...a) => execFileSync(ADB, ['-s', serial, ...a], { encoding: 'utf8', maxBuffer: 1 << 26 })
const sh = (c) => adb('shell', c)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
mkdirSync(out, { recursive: true })
adb('install', '-r', apk)
const all = []
let n = 0
const note = (name, c) => { let t; try { t = sh(c) } catch (e) { t = String(e) } writeFileSync(join(out, name), t) }
note('phone.txt', `getprop ro.build.version.oplusrom; getprop ro.build.display.id; for t in system global secure; do echo "- $t"; settings list $t | grep -iE 'refresh|fps|frame_rate|low_power|screen_res'; done; dumpsys battery | grep -E 'level|temperature|powered'; dumpsys thermalservice | head -30`)
for (const wanted of ways.split(',')) {
  n++
  const [way, tries = ''] = wanted.split(':'); let touched = false
  sh(`am force-stop ${APP}`); sh('logcat -c'); sh('dumpsys SurfaceFlinger --timestats -clear -enable')
  sh(`am start -n ${APP}/dev.aven2.homelab.LabActivity --es way ${way} --ez walk true --ef hour ${hour}${tries ? ` --es tries ${tries.replaceAll('+', ',')}` : ''}`)
  const camera = film ? spawn(ADB, ['-s', serial, 'shell', 'screenrecord --bit-rate 24000000 --time-limit 75 /sdcard/home-lab.mp4']) : null
  const busy = []   // how hard the graphics chip works, where the phone says it (Qualcomm)
  let log = ''
  for (let i = 0; i < 300; i++) {
    await wait(1000)
    if (film) { log = sh('logcat -d -s HOMELAB:I AndroidRuntime:E'); if (/DONE|FATAL|gone:/.test(log)) break; continue }
    const g = sh('cat /sys/class/kgsl/kgsl-3d0/gpu_busy_percentage /sys/class/kgsl/kgsl-3d0/gpuclk 2>/dev/null || true').trim().split(/\s+/)
    if (g.length > 2) busy.push([i, +g[0], Math.round(+g[2] / 1e6)])
    if ((i === 3 || i === 20) && !'PT'.includes(way)) writeFileSync(join(out, `${n}-${way}-${i}s.png`), execFileSync(ADB, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }))
    log = sh('logcat -d -s HOMELAB:I AndroidRuntime:E')
    if (/TOUCH/.test(log) && !touched) { touched = true; note('rates.txt', `dumpsys SurfaceFlinger | grep -iE 'refresh|frame ?rate|override|vote|fps' | head -120; echo ----; dumpsys display | grep -iE 'refreshrate|frame ?rate|mode' | head -80`); spawn(ADB, ['-s', serial, 'shell', 'input swipe 500 1500 560 1200 23000']) }
    if (/DONE|FATAL|gone:/.test(log)) break
  }
  if (camera) { sh('pkill -INT screenrecord || true'); await wait(3000); adb('pull', '/sdcard/home-lab.mp4', join(out, `${n}-${way}.mp4`)); sh(`rm /sdcard/home-lab.mp4; am force-stop ${APP}`); console.log(`${n} ${way} filmed`); continue }
  const text = [...log.matchAll(/HOMELAB *: RESULT (.*)/g)].map((m) => m[1].trimEnd()).join('')
  const memory = /TOTAL PSS:\s+(\d+)/.exec(sh(`dumpsys meminfo ${APP}`))?.[1]
  writeFileSync(join(out, `${n}-${way}${tries.replaceAll('=', '')}-shown.txt`), sh('dumpsys SurfaceFlinger --timestats -dump -maxlayers 12'))
  sh('dumpsys SurfaceFlinger --timestats -disable'); sh(`am force-stop ${APP}`)
  if (!text) { console.error(`${way}: no numbers`); writeFileSync(join(out, `${n}-${way}-log.txt`), log); continue }
  if ('PT'.includes(way)) { const r = { run: n, way, ...JSON.parse(text) }; all.push(r); console.log(`${n} ${way}`, JSON.stringify(r, null, 1)); continue }
  const r = { run: n, tries, ...JSON.parse(text), memoryMB: memory ? Math.round(memory / 1024) : null, busy }
  all.push(r); console.log(`${n} ${wanted}  there after ${r.openMs} ms, ${r.memoryMB} MB`)
  for (const p of ['rest', 'day', 'list', 'grow', 'far', 'weigh', 'still']) if (r[p]) console.log(`   ${p.padEnd(6)} screen ${line(r[p].screen)}${r[p].land.pictures ? `\n          land   ${line(r[p].land)}` : ''}${moves(r[p].moves)}${r[p].steps ? `\n          steps  ${JSON.stringify(r[p].steps).replace(/["{}]/g, '')}` : ''}`)
}
if (!film) writeFileSync(join(out, 'numbers.json'), JSON.stringify(all, null, 1))
// Home's own movements: only these can stutter. Between them the glass is drawn again when the land has moved, about 30 a second, so the screen's worst gap says nothing there.
function moves(m) { if (!m?.length) return ''; const w = m.reduce((a, b) => (b[2] > a[2] ? b : a)), f = m.map((x) => x[5]).filter((x) => x >= 0); return `\n          moves  ${m.length}, longest wait ${w[2]} ms at ${w[3]} of ${w[0]} ms, late ${m.reduce((a, x) => a + x[4], 0)} of ${m.reduce((a, x) => a + x[1], 0)} pictures${f.length ? `, first picture ${Math.max(...f)} ms after the finger at most` : ''}` }
function line(o) { return o.pictures ? `${o.pictures} pictures, ${o.perSecond ?? '-'} a second, ${o.late ?? 0} late (${o.late2 ?? 0} badly), worst gap ${o.worstGap ?? '-'} ms, work ${o.work50}/${o.work95} ms, chip ${o.chip50 ?? '-'}/${o.chip95 ?? '-'} ms` : 'nothing drawn' }
