"""Does a tap on the panel's "Tick set" button still count right after the panel was dragged?

  python tap_after_drag.py LABEL [--rounds N]

For the React Native test app (dev.aven2.blurtest.rn), already open with "Moving: Off" (the screen must be
still, or the accessibility dump never settles). Each round: drag the panel up or down, wait for it to
settle, find "Tick set" where it now is, tap it, and check the "Sets done" number moved on. Reanimated's
fast prop path (ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS) can make React Native's own Pressable drop such taps.
Input is sent only while the test app is in front.
"""
import argparse, re, sys, time

from measure import in_front, sh

PKG = "dev.aven2.blurtest.rn"
SWIPES = ["input swipe 720 2000 720 900 300", "input swipe 720 470 720 1700 300"]


def screen() -> str:
    sh("uiautomator dump /sdcard/tap-check.xml >/dev/null")
    return sh("cat /sdcard/tap-check.xml")


def button(xml: str) -> tuple[int, int] | None:
    for node in re.findall(r"<node [^>]*>", xml):
        if 'text="Tick set"' in node:
            x1, y1, x2, y2 = map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', node).groups())
            return (x1 + x2) // 2, (y1 + y2) // 2
    return None


def sets_shown(xml: str) -> list[str]:
    # the ring holds two stacked numbers (previous and current); both are listed, in screen order
    return re.findall(r'text="(\d)"', xml)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("label"); ap.add_argument("--rounds", type=int, default=6)
    a = ap.parse_args()
    print(f"== tap after drag: {a.label}")
    ok = 0
    for i in range(a.rounds):
        if not in_front(PKG):
            sys.exit("  stopped: the test app is not in front")
        sh(SWIPES[i % 2]); time.sleep(1.5)
        before = screen(); at = button(before)
        if not at:
            print(f"  round {i+1}: 'Tick set' not found on screen"); continue
        if not in_front(PKG):
            sys.exit("  stopped: the test app is not in front")
        sh(f"input tap {at[0]} {at[1]}"); time.sleep(1.2)
        after = sets_shown(screen())
        counted = after != sets_shown(before)
        ok += counted
        print(f"  round {i+1}: button at {at}, numbers {sets_shown(before)} -> {after}: {'counted' if counted else 'TAP LOST'}")
    print(f"  {ok} of {a.rounds} taps counted")


if __name__ == "__main__":
    main()
