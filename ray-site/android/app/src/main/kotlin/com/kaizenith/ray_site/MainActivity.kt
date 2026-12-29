package com.kaizenith.ray_site

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.security.MessageDigest

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val messenger = flutterEngine.dartExecutor.binaryMessenger
        MethodChannel(messenger, "ray_site/device").setMethodCallHandler { call, result ->
            if (call.method == "stableId") result.success(stableId()) else result.notImplemented()
        }
        MethodChannel(messenger, "ray_site/update").setMethodCallHandler { call, result ->
            when (call.method) {
                "info" -> result.success(
                    mapOf(
                        "build" to versionCode(),
                        "abi" to Build.SUPPORTED_ABIS.firstOrNull(),
                        "selfUpdate" to canSelfUpdate(),
                    ),
                )
                "canInstall" -> result.success(canInstall())
                "install" -> install(call, result)
                else -> result.notImplemented()
            }
        }
    }

    // ANDROID_ID is fixed per app signing key, user and phone: it survives reinstalling the app and
    // changes only on a factory reset. Hashed so the raw value never leaves the phone.
    @SuppressLint("HardwareIds")
    private fun stableId(): String? {
        val androidId = Settings.Secure.getString(contentResolver, Settings.Secure.ANDROID_ID)
        if (androidId.isNullOrBlank()) return null
        return hex(MessageDigest.getInstance("SHA-256").digest("ray-site:$androidId".toByteArray()))
    }

    private fun versionCode(): Long {
        val info = packageManager.getPackageInfo(packageName, 0)
        @Suppress("DEPRECATION")
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else info.versionCode.toLong()
    }

    // The Google Play build leaves this permission out, because Play does the updating there.
    private fun canSelfUpdate(): Boolean {
        val info = packageManager.getPackageInfo(packageName, PackageManager.GET_PERMISSIONS)
        return info.requestedPermissions?.contains(Manifest.permission.REQUEST_INSTALL_PACKAGES) == true
    }

    // Android 8+ asks the person once to let this app install updates; this opens that setting.
    private fun canInstall(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()) return true
        startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
        return false
    }

    // Checks the downloaded APK against the published checksum off the main thread, then hands it to
    // Android's installer, which asks the person to confirm.
    private fun install(call: MethodCall, result: MethodChannel.Result) {
        val path = call.argument<String>("path")
        val expected = call.argument<String>("sha256")?.lowercase()
        if (path == null || expected == null) {
            result.error("BAD_ARGS", "path and sha256 are required", null)
            return
        }
        Thread {
            val file = File(path)
            val matches = file.exists() && sha256(file) == expected
            runOnUiThread {
                if (!matches) {
                    file.delete()
                    result.success("mismatch")
                    return@runOnUiThread
                }
                val uri = FileProvider.getUriForFile(this, "$packageName.updates", file)
                val intent = Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(intent)
                result.success("started")
            }
        }.start()
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                digest.update(buffer, 0, read)
            }
        }
        return hex(digest.digest())
    }

    private fun hex(bytes: ByteArray): String =
        bytes.joinToString("") { byte -> (byte.toInt() and 0xff).toString(16).padStart(2, '0') }
}
