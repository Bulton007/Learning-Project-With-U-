import java.util.Properties
import java.util.UUID

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Without a production keystore, release builds use a separate preview app
// ID and a machine-local preview certificate. No signing files live in Git.
val signingFile = rootProject.file("key.properties")
val preview = !signingFile.exists()
val previewHome = File(System.getProperty("user.home"), ".bytebay")
val previewStore = File(previewHome, "preview.p12")
val passwordFile = File(previewHome, "preview.password")
val credentials = Properties().apply {
    if (!preview) signingFile.inputStream().use { load(it) }
}

android {
    namespace = "com.bytebay.bytebay"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        manifestPlaceholders["byteBayLabel"] = "ByteBay"
        applicationId = "com.bytebay.bytebay"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        create("byteBayRelease") {
            if (preview) {
                storeFile = previewStore
                storeType = "PKCS12"
                keyAlias = "bytebay-preview"
                storePassword = if (passwordFile.exists()) passwordFile.readText().trim() else UUID.randomUUID().toString()
                keyPassword = storePassword
            } else {
                storeFile = rootProject.file(credentials.getProperty("storeFile"))
                storePassword = credentials.getProperty("storePassword")
                keyAlias = credentials.getProperty("keyAlias")
                keyPassword = credentials.getProperty("keyPassword")
            }
        }
    }
    buildTypes {
        getByName("release") {
            if (preview) {
                applicationIdSuffix = ".preview"
                manifestPlaceholders["byteBayLabel"] = "ByteBay Preview"
            }
            signingConfig = signingConfigs.getByName("byteBayRelease")
        }
    }
}

if (preview) {
    val password = requireNotNull(android.signingConfigs.getByName("byteBayRelease").storePassword)
    val prepareKey = tasks.register("prepareByteBayPreviewKey") {
        doLast {
            if (previewStore.exists()) {
                check(passwordFile.exists()) { "Restore the matching ByteBay preview password file." }
            } else {
                if (previewHome.mkdirs()) {
                    previewHome.setReadable(false, false)
                    previewHome.setWritable(false, false)
                    previewHome.setExecutable(false, false)
                    previewHome.setReadable(true, true)
                    previewHome.setWritable(true, true)
                    previewHome.setExecutable(true, true)
                }
                if (passwordFile.createNewFile()) passwordFile.writeText(password)
                check(passwordFile.readText().trim() == password) { "Preview signing changed. Retry the build." }
                val keytool = File(System.getProperty("java.home"), "bin/keytool")
                val command = ProcessBuilder(
                    keytool.absolutePath, "-genkeypair", "-noprompt", "-storetype", "PKCS12",
                    "-keystore", previewStore.absolutePath, "-storepass:env", "BB_PREVIEW_PASSWORD",
                    "-alias", "bytebay-preview", "-keyalg", "RSA", "-keysize", "3072",
                    "-validity", "3650", "-dname", "CN=ByteBay Preview"
                )
                command.environment()["BB_PREVIEW_PASSWORD"] = password
                check(command.inheritIO().start().waitFor() == 0) { "Could not create preview certificate." }
            }
        }
    }
    tasks.matching { it.name == "validateSigningRelease" || it.name == "preReleaseBuild" }
        .configureEach { dependsOn(prepareKey) }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
