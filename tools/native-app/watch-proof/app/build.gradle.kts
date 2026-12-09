import java.util.Properties

plugins { id("com.android.application") }

// The linked build signs with the phone test app's key (the Data Layer only joins the same app id and key). The key
// stays outside the repo, in the folder build-signed.mjs uses.
val keyProps = Properties().apply {
    val f = file("${System.getenv("AVEN_KEY_DIR") ?: (System.getProperty("user.home") + "/.aven2-keys")}/test.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "dev.aven2.watchtest"
    compileSdk = 36
    defaultConfig {
        applicationId = "dev.aven2.watchtest"
        minSdk = 33
        targetSdk = 36
        versionCode = 1
        versionName = "proof"
    }
    buildFeatures { buildConfig = true }
    signingConfigs {
        if (keyProps.getProperty("storeFile") != null) create("phoneTest") {
            storeFile = file(keyProps.getProperty("storeFile"))
            storePassword = keyProps.getProperty("storePassword")
            keyAlias = keyProps.getProperty("keyAlias")
            keyPassword = keyProps.getProperty("keyPassword")
        }
    }
    flavorDimensions += "link"
    productFlavors {
        // on the watch by itself (the first proving step)
        create("alone") {
            dimension = "link"
            buildConfigField("boolean", "LINKED", "false")
            signingConfig = signingConfigs.getByName("debug")
        }
        // talking to the phone test app's core: same app id and key as the phone side
        create("linked") {
            dimension = "link"
            applicationId = "dev.aven2.test"
            buildConfigField("boolean", "LINKED", "true")
            signingConfig = signingConfigs.findByName("phoneTest")
        }
    }
    buildTypes { getByName("debug") { signingConfig = null } }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.wear:wear-ongoing:1.1.0")
    implementation("androidx.health:health-services-client:1.0.0")
    implementation("com.google.guava:listenablefuture:1.0")
    implementation("com.google.android.gms:play-services-wearable:19.0.0")
}
