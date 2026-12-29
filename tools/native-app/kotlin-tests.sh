#!/usr/bin/env bash
# The Kotlin core's compile and its tests on an ordinary Linux computer or in the cloud: two minutes the first time, then
# half a minute, where GitHub's phone build takes almost two hours to say the same. The files that need Expo stay out, so
# the phone build is still the one that proves the whole app. Needs Java 21 and gradle 8.13 or newer.
#   tools/native-app/kotlin-tests.sh ['*CorePhoneTest*']
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
core=$repo/src/native/modules/aven-core/android
work=${AVEN_KOTLIN_DIR:-/tmp/aven-kotlin}
sdk=${ANDROID_HOME:-$work/sdk}
mkdir -p "$work/core"
if [ ! -d "$sdk/platforms/android-36" ]; then
  mkdir -p "$sdk/cmdline-tools"
  curl -fsSL -o "$work/tools.zip" https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
  unzip -q -o "$work/tools.zip" -d "$work/unpacked"
  mv "$work/unpacked/cmdline-tools" "$sdk/cmdline-tools/latest"
  yes 2>/dev/null | "$sdk/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$sdk" --licenses >/dev/null 2>&1 || true
  "$sdk/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$sdk" 'platforms;android-36' >/dev/null 2>&1
fi
echo "sdk.dir=$sdk" > "$work/local.properties"
printf 'android.useAndroidX=true\norg.gradle.jvmargs=-Xmx4g\norg.gradle.workers.max=4\n' > "$work/gradle.properties"
# Google's copy of Maven Central: the original says "too many requests" to the cloud's shared address
cat > "$work/settings.gradle" <<'G'
pluginManagement { repositories { google(); maven { url 'https://maven-central.storage-download.googleapis.com/maven2/' }; gradlePluginPortal() } }
dependencyResolutionManagement { repositories { google(); maven { url 'https://maven-central.storage-download.googleapis.com/maven2/' } } }
include ':core'
G
cat > "$work/build.gradle" <<'G'
plugins {
  id 'com.android.library' version '8.12.0' apply false
  id 'org.jetbrains.kotlin.android' version '2.2.0' apply false
}
G
cat > "$work/core/build.gradle" <<G
plugins { id 'com.android.library'; id 'org.jetbrains.kotlin.android' }
android {
  namespace 'dev.aven2.core'
  compileSdk 36
  defaultConfig { minSdk 24 }
  sourceSets.main.manifest.srcFile '$core/src/main/AndroidManifest.xml'
  sourceSets.main.res.srcDirs = ['$core/src/main/res']
  sourceSets.main.java.srcDirs = ['$work/src/main']
  sourceSets.test.java.srcDirs = ['$core/src/test/java']
  sourceSets.test.resources.srcDirs = ['$core/src/test/resources']
  testOptions {
    unitTests.includeAndroidResources = true
    unitTests.all {
      maxHeapSize = '3g'
      systemProperty 'aven.contracts', '$repo/src/contracts/examples'
      testLogging { events 'failed'; exceptionFormat 'full' }
    }
  }
}
kotlin { jvmToolchain(21) }
dependencies {
  testImplementation 'junit:junit:4.13.2'
  testImplementation 'org.json:json:20250517'
  testImplementation 'org.robolectric:robolectric:4.18.1'
}
G
rm -rf "${work:?}/src/main"; mkdir -p "$work/src/main"
grep -L 'import expo' "$core"/src/main/java/dev/aven2/core/*.kt | xargs cp -t "$work/src/main"
cd "$work"
gradle :core:testDebugUnitTest --console=plain ${1:+--tests "$1"} 2>&1 | grep -v '^Picked up\|^> Task\|^w: '
