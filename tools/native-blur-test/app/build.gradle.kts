plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "dev.aven2.blurtest"
    compileSdk = 36
    defaultConfig {
        applicationId = "dev.aven2.blurtest"
        minSdk = 31 // live blur (RenderEffect) needs Android 12+
        targetSdk = 36
        versionCode = 1
        versionName = "0.1"
    }
    buildTypes {
        // The test is about smoothness, so the phone gets an optimised build, signed with the debug key.
        named("release") {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { compose = true }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2026.03.01"))
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.profileinstaller:profileinstaller:1.4.1")
}
