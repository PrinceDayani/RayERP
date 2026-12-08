package com.kaizenith.ray_site

import android.annotation.SuppressLint
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.security.MessageDigest

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "ray_site/device").setMethodCallHandler { call, result ->
            if (call.method == "stableId") result.success(stableId()) else result.notImplemented()
        }
    }

    // ANDROID_ID is fixed per app signing key, user and phone: it survives reinstalling the app and
    // changes only on a factory reset. Hashed so the raw value never leaves the phone.
    @SuppressLint("HardwareIds")
    private fun stableId(): String? {
        val androidId = Settings.Secure.getString(contentResolver, Settings.Secure.ANDROID_ID)
        if (androidId.isNullOrBlank()) return null
        val digest = MessageDigest.getInstance("SHA-256").digest("ray-site:$androidId".toByteArray())
        return digest.joinToString("") { byte -> (byte.toInt() and 0xff).toString(16).padStart(2, '0') }
    }
}
