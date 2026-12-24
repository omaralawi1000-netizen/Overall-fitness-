# The home lab (24 Dec 2026)
Home rebuilt natively (`src/native/modules/aven-home`), outside the app: to compare it with the sketch on a computer, and to try and measure it on a phone. Everything here uses one made-up day, `day.json`. Nothing here is in the app.

**Pictures of the places** are not in the repo (57 MB). They are the `www/` folder of the whole-app sketch: `aven2/whole-app-2026-12-24/www/` in the project's shared folder.

## On a computer: `pictures/`
Draws exactly what the phone would, with the same code: the land through OpenGL, the glass and the words through Skia, which is what Android draws with. Needs Java 21 and Mesa.

    gradle -p tools/native-app/home-lab :pictures:installDist
    EGL_PLATFORM=surfaceless PICTURES_OPTS="-Dhome=…/day.json -Dland=…/assets/land -Dfonts=…/assets/fonts" \
      pictures/build/install/pictures/bin/pictures <www> <folder> <width> <height> <density> at=al:0:0:12 up=2 shot=list open=steps shot=page

Steps: `at=place:sun:azimuth:hour`, `up=n` (the list, n rests up), `list=v`, `day=n`, `open=id`, `page=v` (0 to 1, stopped halfway), `close`, `wait=ms`, `shot=name`.

## On a phone: `app/`
An app of its own ("Home try", `dev.aven2.homelab`), so it can't touch Aven or its data. Three ways to draw the same Home:
- **A** the sketch in a web view, as the app's Home is made today
- **B** the land by the chip on a thread of its own, the glass by the phone's own drawing over it (Android 13 and up)
- **C** the land with the glass in the same drawing (every phone)

      ANDROID_HOME=… gradle -p tools/native-app/home-lab -Pplaces=<www> :app:assembleRelease
      node tools/native-app/home-lab/measure.mjs <adb serial> <apk> <folder for the results>

`measure.mjs` installs it, lets a finger of its own walk through the day, the list and the steps' page (with catches halfway), and writes down pictures a second, late ones, the chip's time, memory, and what the screen really showed. About a minute and a half for each way; nobody touches the phone meanwhile. By hand: open "Home try" and pick a way.
