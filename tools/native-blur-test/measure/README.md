# Measuring the blur test on the phone

`measure.py` records when each frame of a test app actually reached the phone's screen (SurfaceFlinger) and
where slow frames spent their time (gfxinfo framestats). Used for every number in
`docs/research/native-vs-web-2026-12-02.md` from 3 Dec on; the 2 Dec numbers came from the same commands typed by hand.

Leave the phone alone on the test app while it runs: the swipes are sent with `adb shell input`, and only while
that app is in front.

The test that compares dragging the glass panel (React Native, then Compose, same swipes):

    python measure.py dev.aven2.blurtest.rn "RN drag" --samples 8 \
      --action "input swipe 720 2000 720 900 300" --action "input swipe 720 470 720 1700 300"

Known limits: SurfaceFlinger keeps only the last 128 frames of a window, so a sample is at most about 1 s at 120 Hz.
`input swipe` moves the finger in a straight line at an even speed, which is not how a thumb moves.
