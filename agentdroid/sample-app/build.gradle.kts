plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.agentdroid.sample"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.agentdroid.sample"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
    }

    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.14"
    }

    packagingOptions {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }

    testOptions {
        unitTests {
            isIncludeAndroidResources = true
            // Robolectric handles Android framework classes
            all {
                // This will be configured by Robolectric plugin
            }
        }
    }
}

tasks.withType<org.gradle.api.tasks.testing.Test> {
    jvmArgs("--add-exports=java.base/jdk.internal.misc=ALL-UNNAMED", "--add-modules=jdk.httpserver")
}
tasks.withType<org.jetbrains.kotlin.gradle.tasks.KotlinCompile> {
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.4")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.compose.ui:ui:1.7.3")
    implementation("androidx.compose.ui:ui-tooling-preview:1.7.3")
    implementation("androidx.compose.material3:material3:1.3.1")
    implementation("androidx.compose.material3:material3-window-size-class:1.3.1")

    // Test dependencies
    testImplementation("org.robolectric:robolectric:4.11.1")
    testImplementation("org.robolectric:shadows-framework:4.11.1")
    testImplementation("org.robolectric:shadows-httpclient:4.11.1")
    testImplementation("androidx.test:core:1.6.0")
    testImplementation("androidx.test:rules:1.6.0")
    testImplementation("androidx.test.ext:junit:1.2.1")
    testImplementation("androidx.compose.ui:ui-test-manifest:1.7.3")
    testImplementation("androidx.compose.ui:ui-test:1.7.3")
    testImplementation("androidx.compose.ui:ui-test-junit4:1.7.3")
    testImplementation("androidx.compose.ui:ui-test-android:1.7.3")
    testImplementation("org.junit.jupiter:junit-jupiter:5.10.2")
    testImplementation("org.mockito:mockito-core:5.12.0")

    // AgentDroid runtime for testing
    testImplementation(project(":runtime"))
}