plugins { id("com.android.application") }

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
}
