// Google's copy of Maven Central comes first: Maven Central itself often refuses GitHub's shared machines
// ("429 Too Many Requests", 14 and 22 Dec). What the copy lacks still comes from the usual places.
pluginManagement {
  repositories {
    maven("https://maven-central.storage-download.googleapis.com/maven2/")
    gradlePluginPortal()
  }
}
dependencyResolutionManagement {
  repositories {
    maven("https://maven-central.storage-download.googleapis.com/maven2/")
    mavenCentral()
  }
}
rootProject.name = "aven-core-rules"
