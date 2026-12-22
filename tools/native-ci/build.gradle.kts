// The phone app's workout rules (Rules.kt) tested on a plain JVM, with no Android SDK, no emulator, no phone.
// Rules.kt is pure (it only uses org.json), so this file builds it and runs RulesTest, which replays the hand-written
// cases and the TypeScript reference's traces. Run it: `gradle -p tools/native-ci test` (the CI does the same).
// The real module build (src/native/modules/aven-core/android/build.gradle) still happens in Omar's phone build.
plugins {
  kotlin("jvm") version "2.0.21"
}

repositories { mavenCentral() }

val core = layout.projectDirectory.dir("../../src/native/modules/aven-core/android/src")

sourceSets {
  main { kotlin.setSrcDirs(listOf(core.dir("main/java"))); kotlin.include("**/Rules.kt", "**/ProblemRules.kt") }
  test {
    kotlin.setSrcDirs(listOf(core.dir("test/java")))
    resources.setSrcDirs(listOf(core.dir("test/resources")))
  }
}

dependencies {
  implementation("org.json:json:20250517")
  testImplementation("junit:junit:4.13.2")
}


tasks.test {
  systemProperty("aven.contracts", layout.projectDirectory.dir("../../src/contracts/examples").asFile.absolutePath)
  testLogging { events("failed"); showStandardStreams = false }
}
