"""Frame measurements for the blur test apps on Omar's phone, over adb (USB or Wi-Fi).

  python measure.py PKG LABEL [--action "input swipe ..."]... [--samples N]

PKG is dev.aven2.blurtest (Compose) or dev.aven2.blurtest.rn (React Native). Each sample: clear the
window's frame record in SurfaceFlinger, run the next action (cycling through --action), wait --wait s (0.85 by default, so the whole
window fits SurfaceFlinger's 128-frame history even with adb delay), read when each frame actually
reached the screen, and say where in the window each late gap fell. Then gfxinfo totals and a per-phase breakdown of
the slow frames (framestats). Actions are sent only while PKG is the app in front, so a crash never
sends taps into another app. Set PHONE=ip:port if more than one device is connected.
"""
import argparse, os, statistics, subprocess, sys, threading, time

ADB = os.path.expandvars(r"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe")
PHONE = os.environ.get("PHONE", "192.168.0.188:34323")
BUDGET_MS = 1000 / 120


def sh(cmd: str) -> str:
    return subprocess.run([ADB, "-s", PHONE, "shell", cmd], capture_output=True, text=True).stdout


def in_front(pkg: str) -> bool:
    for line in sh("dumpsys activity activities").splitlines():
        if "topResumedActivity" in line:
            return f" {pkg}/" in line
    return False


def layer(pkg: str) -> str:
    for line in sh("dumpsys SurfaceFlinger --list").splitlines():
        i = line.find(f"VRI-{pkg}/")
        if i >= 0:
            return line[i:].split()[0].rstrip("}")
    sys.exit(f"no window for {pkg}: is it open?")


def present_times(text: str) -> list[int]:
    # --latency: first line is the refresh period, then "desired actual-present frame-ready" in ns.
    t = []
    for row in text.splitlines()[1:]:
        p = row.split()
        if len(p) == 3 and p[1].isdigit() and 0 < int(p[1]) < 9e18:
            t.append(int(p[1]))
    return sorted(t)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("pkg"); ap.add_argument("label")
    ap.add_argument("--action", action="append", default=[])
    ap.add_argument("--samples", type=int, default=5)
    ap.add_argument("--wait", type=float, default=0.85)
    a = ap.parse_args()
    if not in_front(a.pkg):
        sys.exit(f"{a.pkg} is not the app in front; nothing sent")
    L = layer(a.pkg)
    print(f"== {a.label}  ({a.pkg})")
    sh(f"dumpsys gfxinfo {a.pkg} reset")
    all_gaps: list[float] = []
    for i in range(a.samples):
        if not in_front(a.pkg):
            print("  stopped: app no longer in front"); break
        sh(f"dumpsys SurfaceFlinger --latency-clear '{L}'")
        th = None
        if a.action:
            th = threading.Thread(target=sh, args=(a.action[i % len(a.action)],)); th.start()
        time.sleep(a.wait)
        t = present_times(sh(f"dumpsys SurfaceFlinger --latency '{L}'"))
        if th: th.join()
        if len(t) < 3:
            print("  no frames"); continue
        d = [(y - x) / 1e6 for x, y in zip(t, t[1:])]
        all_gaps += d
        span = (t[-1] - t[0]) / 1e9
        at = [round((t[k + 1] - t[0]) / 1e6) for k, x in enumerate(d) if x > BUDGET_MS * 1.5]
        print(f"  {len(d)} gaps over {span:.2f}s = {len(d)/span:.0f} Hz; median {statistics.median(d):.1f} ms; "
              f"late (>{BUDGET_MS*1.5:.1f} ms) {len(at)}" + (f" at {at} ms" if at else "") + f"; >21 ms {sum(x > 21 for x in d)}")
    if all_gaps:
        late = sum(x > BUDGET_MS * 1.5 for x in all_gaps)
        print(f"  total: {len(all_gaps)} frame gaps, {late} late ({100*late/len(all_gaps):.1f} %)")
    g = sh(f"dumpsys gfxinfo {a.pkg} framestats")
    keep = ("Total frames", "Janky frames:", "99th percentile", "Missed Vsync", "Slow UI", "Slow issue",
            "Frame deadline missed:", "99th gpu", "High input latency", "Slow bitmap")
    seen = []  # framestats repeats the summary per window; keep each line once
    for l in g.splitlines():
        l = l.strip()
        if l.startswith(keep) and l not in seen:
            seen.append(l)
    print("  gfxinfo: " + "; ".join(seen))
    phases(g)


def phases(g: str) -> None:
    """framestats: per frame, how long each stage took. Shows where the slow frames spend their time."""
    lines = g.splitlines()
    try:
        start = lines.index("---PROFILEDATA---")
    except ValueError:
        return
    head = lines[start + 1].rstrip(",").split(",")
    col = {n: i for i, n in enumerate(head)}
    need = ["Flags", "IntendedVsync", "HandleInputStart", "AnimationStart", "PerformTraversalsStart",
            "DrawStart", "SyncStart", "IssueDrawCommandsStart", "FrameCompleted"]
    if any(n not in col for n in need):
        return
    rows = []
    for l in lines[start + 2:]:
        if l.startswith("---"): break
        p = l.rstrip(",").split(",")
        if len(p) < len(head) or p[col["Flags"]] != "0": continue
        v = {n: int(p[col[n]]) for n in need}
        ms = lambda a_, b_: max(0, (v[b_] - v[a_]) / 1e6)
        rows.append({
            "total": ms("IntendedVsync", "FrameCompleted"),
            "wait+input": ms("IntendedVsync", "AnimationStart"),
            "animation": ms("AnimationStart", "PerformTraversalsStart"),
            "layout+record": ms("PerformTraversalsStart", "SyncStart"),
            "sync": ms("SyncStart", "IssueDrawCommandsStart"),
            "gpu-issue+swap": ms("IssueDrawCommandsStart", "FrameCompleted"),
        })
    if not rows: return
    slow = [r for r in rows if r["total"] > BUDGET_MS * 2]
    def avg(rs, k): return sum(r[k] for r in rs) / len(rs)
    keys = ["wait+input", "animation", "layout+record", "sync", "gpu-issue+swap", "total"]
    print(f"  phases, all {len(rows)} frames (ms avg): " + ", ".join(f"{k} {avg(rows,k):.1f}" for k in keys))
    if slow:
        print(f"  phases, {len(slow)} frames over {BUDGET_MS*2:.1f} ms (ms avg): " + ", ".join(f"{k} {avg(slow,k):.1f}" for k in keys))


if __name__ == "__main__":
    main()
