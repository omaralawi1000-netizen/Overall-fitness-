# The home lab (24 Dec 2026)
Home rebuilt natively (`src/native/modules/aven-home`), outside the app: to compare it with the sketch on a computer, and to try and measure it on a phone. Everything here uses one made-up day, `day.json`. Nothing here is in the app.

**Pictures of the places** are not in the repo (57 MB). They are the `www/` folder of the whole-app sketch: `aven2/whole-app-2026-12-24/www/` in the project's shared folder.

## On a computer: `pictures/`
Draws exactly what the phone would, with the same code: the land through OpenGL, the glass and the words through Skia, which is what Android draws with. Needs Java 21 and Mesa.

    gradle -p tools/native-app/home-lab :pictures:installDist
    EGL_PLATFORM=surfaceless PICTURES_OPTS="-Dhome=…/day.json -Dland=…/assets/land -Dfonts=…/assets/fonts" \
      pictures/build/install/pictures/bin/pictures <www> <folder> <width> <height> <density> at=al:0:0:12 up=2 shot=list open=steps shot=page

Also in `PICTURES_OPTS`: `-Dclock` (what each pass of the land costs here; only good for comparing), `-Dwhole` (the land drawn also where glass hides it), `-Dbare` (the land alone, as `<name>.land.png`).

Steps: `at=place:sun:azimuth:hour`, `up=n` (the list, n rests up), `list=v`, `day=n`, `open=id`, `page=v` (0 to 1, stopped halfway), `span=v` (its week, month and year: 1.5 is half way from the second to the third; the day file says them under `far`), `close`, `plus=id` (the plus on a widget: the weight's opens its small pop-up), `weigh=v` (that pop-up stopped halfway), `fly=place` (off to another place; it lasts 3.4 s, so `wait=1700` is half way), `since=place:hour:hour he last looked` (just opened, its light sets out from then; -24 is another day), `wait=ms`, `shot=name`.

## On a phone: `app/`
An app of its own ("Home try", `dev.aven2.homelab`), so it can't touch Aven or its data. Three ways to draw the same Home:
- **A** the sketch in a web view, as the app's Home is made today
- **B** the land by the chip on a thread of its own, the glass by the phone's own drawing over it (Android 13 and up)
- **C** the land with the glass in the same drawing (every phone)

      ANDROID_HOME=… gradle -p tools/native-app/home-lab -Pplaces=<www> :app:assembleRelease
      node tools/native-app/home-lab/measure.mjs <adb serial> <apk> <folder for the results>

Two more, for finding out what costs the time:
- **P** how many pictures a second the phone gives an app at all, asked for in seven ways, untouched and with a finger on it
- **T** what each pass of the land costs the chip, whole and with one part left out at a time (`bench.json`: the words in the shader and what stands there instead; `vn` as the sketch has it is "S oldnoise")

      node tools/native-app/home-lab/measure.mjs <adb serial> <apk> <folder> P,T,B,B:yields=0+half=0

One screen by hand, at a place and an hour: `adb shell am start -n dev.aven2.homelab/dev.aven2.homelab.LabActivity --es way B --es place bf --ef hour 22`.

**Squares in the blur:** `python3 tools/native-app/home-lab/squares.py page.png` on a true screenshot (1080 x 2412) of Your week, opened. About 0.3 is right at 22:00 and 0.6 at noon; 0.9 and more is a chip that doesn't blend (the OnePlus, 31 Dec). Other places on the screen as `x,y,w,h`, without words in them.

`-Pbeside=<name>` builds it under a name of its own (`dev.aven2.homelab.<name>`), to stand beside another one; `APP=<that name>` tells `measure.mjs`.

What stands after a way switches off one of the things that make room for the finger (`Tries` in `phone/LandThread.kt`): `yields` the land lets the screen go first, `paced` the land at most 60 a second, `holes` nothing drawn where glass hides it, `half` the land's inside every other picture while only glass moves, `hold` for how long the land holds its last picture when a movement starts (in ms, 200); `frozen=1` stops the land altogether.

`measure.mjs` installs it, lets a finger of its own walk through the day, the list and the steps' page (with catches halfway, then its month and year) and the small pop-up for his weight, and writes down pictures a second, late ones, the chip's time, memory, and what the screen really showed. About a minute and a half for each way; nobody touches the phone meanwhile. By hand: open "Home try" and pick a way.
