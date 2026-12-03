# The 3 Dec drag test: React Native without and with the sync-props flag, against Compose.
# BASELINE_APK and FIXED_APK: the two React Native builds (before and after the package.json flag).
ADB="/c/Users/Omara/AppData/Local/Android/Sdk/platform-tools/adb.exe"; P=192.168.0.188:34323
M="python $(dirname "$0")/measure.py"
UP="input swipe 720 2000 720 900 300"; DOWN="input swipe 720 470 720 1700 300"
fresh() { "$ADB" -s $P shell am force-stop $1; "$ADB" -s $P shell monkey -p $1 -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 5; }
tap() { "$ADB" -s $P shell dumpsys activity activities | grep -m1 topResumedActivity | grep -q " $1/" && "$ADB" -s $P shell input tap $2 $3; sleep 1.5; }
drag() { $M $1 "$2" --samples 8 --action "$UP" --action "$DOWN"; }
RN=dev.aven2.blurtest.rn; C=dev.aven2.blurtest
"$ADB" -s $P install -r "$BASELINE_APK" | tail -1
fresh $RN; drag $RN "RN baseline, blur 24, moving on"
fresh $RN; tap $RN 453 2671; drag $RN "RN baseline, blur OFF, moving on"
fresh $RN; tap $RN 658 2847; drag $RN "RN baseline, blur 24, moving OFF"
fresh $C; drag $C "Compose, blur 24, moving on"
"$ADB" -s $P install -r "$FIXED_APK" | tail -1
fresh $RN; drag $RN "RN sync-props flag, blur 24, moving on"
fresh $RN; $M $RN "RN sync-props flag, hands-off" --samples 3
fresh $RN; drag $RN "RN sync-props flag, blur 24, moving on (repeat)"
