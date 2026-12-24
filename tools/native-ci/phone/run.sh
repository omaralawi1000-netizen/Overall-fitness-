#!/bin/sh
# The workout core's Android tests on a Linux machine. Fetches Google's Android tools once (about 250 MB, outside the repo).
set -e
export ANDROID_HOME="${ANDROID_HOME:-$HOME/.cache/aven-android}"
if [ ! -d "$ANDROID_HOME/platforms/android-36" ]; then
  mkdir -p "$ANDROID_HOME/cmdline-tools"
  zip="$ANDROID_HOME/tools.zip"
  curl -sSfo "$zip" https://dl.google.com/android/repository/commandlinetools-linux-9862592_latest.zip
  unzip -qo "$zip" -d "$ANDROID_HOME/cmdline-tools"; rm "$zip"
  yes | "$ANDROID_HOME/cmdline-tools/cmdline-tools/bin/sdkmanager" --sdk_root="$ANDROID_HOME" "platforms;android-36" "build-tools;35.0.0" > /dev/null
fi
exec gradle -q -p "$(dirname "$0")" testDebugUnitTest "$@"
