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
        versionCode = 9
        versionName = "1.1.7"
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
