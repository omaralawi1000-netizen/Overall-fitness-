import java.util.Properties

plugins { id("com.android.application") }

// Signed with the phone test app's key: the Data Layer only joins the same app id and key. The key stays outside the
// repo, in the folder build-signed.mjs uses. Without it the app still builds, but no phone will talk to it.
val keyProps = Properties().apply {
    val f = file("${System.getenv("AVEN_KEY_DIR") ?: (System.getProperty("user.home") + "/.aven2-keys")}/test.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

// One set of rules for both devices: the phone core's own pure files, not a copy of them in here.
val core = rootDir.resolve("../native/modules/aven-core/android/src/main/java/dev/aven2/core")
val shared = layout.buildDirectory.dir("shared").get().asFile
sync {
    from(core) { include("Rules.kt", "FromWrist.kt", "Nudge.kt", "Words.kt") }
    into(shared.resolve("dev/aven2/core"))
}

android {
    namespace = "dev.aven2.watch"
    compileSdk = 36
    defaultConfig {
        applicationId = "dev.aven2.test"
        minSdk = 33
        targetSdk = 36
        versionCode = 10
        versionName = "0.1"
    }
    signingConfigs {
        if (keyProps.getProperty("storeFile") != null) create("phoneTest") {
            storeFile = file(keyProps.getProperty("storeFile"))
            storePassword = keyProps.getProperty("storePassword")
            keyAlias = keyProps.getProperty("keyAlias")
            keyPassword = keyProps.getProperty("keyPassword")
        }
    }
    buildTypes {
        // not "debuggable": Android draws a debuggable app slowly, and this one is judged on how it moves
        getByName("release") {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("phoneTest") ?: signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    sourceSets.getByName("main").kotlin.directories.add(shared.path)
    testOptions {
        unitTests.isIncludeAndroidResources = true
        unitTests.all {
            it.maxHeapSize = "3g"
            it.systemProperty("aven.repo", rootDir.resolve("../..").canonicalPath)
            it.systemProperty("aven.pictures", System.getenv("AVEN_PICTURES") ?: "")
            it.testLogging { events("failed"); exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.wear:wear:1.3.0")
    implementation("androidx.wear:wear-ongoing:1.1.0")
    implementation("com.google.android.gms:play-services-wearable:19.0.0")
    // play-services brings a fragment library too old for asking for permission the modern way
    constraints { implementation("androidx.fragment:fragment:1.8.6") }
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
    testImplementation("org.robolectric:robolectric:4.18.1")
}
