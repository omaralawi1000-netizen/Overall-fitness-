// Throwaway watch test app (Stage 0 watch proving step, docs/native-app.md). Not the real watch app.
pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositories { google(); mavenCentral() } }
rootProject.name = "watch-proof"
include(":app")
