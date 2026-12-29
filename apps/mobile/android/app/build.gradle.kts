plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// `ORG_GRADLE_PROJECT_motorista=true` compila o app de quem dirige, que instala ao lado do outro.
val isDriverApp = findProperty("motorista") == "true"

android {
    namespace = "br.com.eloideerp.eloide_mobile"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = if (isDriverApp) "br.com.eloideerp.motorista" else "br.com.eloideerp.app"
        manifestPlaceholders["appName"] = if (isDriverApp) "oMotora" else "EloideERP"
        manifestPlaceholders["appIcon"] =
            if (isDriverApp) "@drawable/ic_motorista" else "@mipmap/ic_launcher"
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
        // Chave só de testes, pública de propósito: com ela, cada versão instala por cima da
        // anterior. A de publicação entra com a abertura da produção (OPS-04), fora do Git.
        create("teste") {
            storeFile = file("teste.p12")
            storePassword = "eloide-teste"
            keyAlias = "teste"
            keyPassword = "eloide-teste"
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("teste")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
