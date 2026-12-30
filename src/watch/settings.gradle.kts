// Aven on the watch (docs/watch.md). Its workout rules are the phone core's own files, compiled in from src/native.
// AVEN_MAVEN: another copy of Maven Central, for the cloud, where the original answers "too many requests".
fun RepositoryHandler.central() = System.getenv("AVEN_MAVEN")?.let { maven(it) } ?: mavenCentral()
pluginManagement {
    repositories {
        google()
        System.getenv("AVEN_MAVEN")?.let { maven(it) } ?: mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement { repositories { google(); central() } }
rootProject.name = "aven-watch"
include(":app")
