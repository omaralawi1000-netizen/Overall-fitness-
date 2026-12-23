# The second phone sitting (asked for by the outside review, 3 Dec): drag test with the Reanimated flag
# off, on, off, on, on two builds where only that flag differs, then taps right after a drag.
# FLAGOFF_APK, FLAGON_APK: gesture-handler buttons, flag off / on. RNPRESS_APK: flag on, React Native's Pressable.
ADB="/c/Users/Omara/AppData/Local/Android/Sdk/platform-tools/adb.exe"; P=${PHONE:-192.168.0.188:34323}
D=$(dirname "$0"); M="python $D/measure.py"; RN=dev.aven2.blurtest.rn
UP="input swipe 720 2000 720 900 300"; DOWN="input swipe 720 470 720 1700 300"
install() {  # install, then prove the phone runs exactly this file
  "$ADB" -s $P install -r "$1" | tail -1
  local dev; dev=$("$ADB" -s $P shell pm path $RN | sed 's/package://' | tr -d '\r')
  echo "  build: $(basename "$1") local $(sha256sum "$1" | cut -c1-12) phone $("$ADB" -s $P shell sha256sum "$dev" | cut -c1-12)"
}
fresh() { "$ADB" -s $P shell am force-stop $RN; "$ADB" -s $P shell monkey -p $RN -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 5; }
still() { "$ADB" -s $P shell dumpsys activity activities | grep -m1 topResumedActivity | grep -q " $RN/" && "$ADB" -s $P shell input tap 658 2847; sleep 1.5; }
drag() { fresh; $M $RN "$1" --samples 8 --action "$UP" --action "$DOWN"; }
for round in 1 2; do
  install "$FLAGOFF_APK"; drag "flag OFF (round $round)"
  install "$FLAGON_APK";  drag "flag ON (round $round)"
done
install "$FLAGON_APK";  fresh; still; (cd "$D" && python tap_after_drag.py "flag ON, gesture-handler button")
install "$RNPRESS_APK"; fresh; still; (cd "$D" && python tap_after_drag.py "flag ON, React Native Pressable")
install "$FLAGOFF_APK"; fresh; still; (cd "$D" && python tap_after_drag.py "flag OFF, gesture-handler button")
