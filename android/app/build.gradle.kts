plugins {
    id("com.android.application")
}

android {
    namespace = "com.expend.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.expend.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 10
        versionName = "1.1.8"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
