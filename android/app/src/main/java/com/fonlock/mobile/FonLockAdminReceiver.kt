package com.fonlock.mobile

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.os.UserHandle

class FonLockAdminReceiver : DeviceAdminReceiver() {
    override fun onEnabled(context: Context, intent: Intent) {
        super.onEnabled(context, intent)
        val policyManager =
            context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        val prefs = context.getSharedPreferences("fonlock_dpc", Context.MODE_PRIVATE)
        prefs.edit()
            .putBoolean("deviceAdminEnabled", true)
            .putBoolean("deviceOwnerVerified", policyManager.isDeviceOwnerApp(context.packageName))
            .putLong("deviceAdminActivatedAt", prefs.getLong("deviceAdminActivatedAt", System.currentTimeMillis()))
            .putString("deviceAdminLastEvent", "ENABLED")
            .apply()
    }

    override fun onDisabled(context: Context, intent: Intent) {
        super.onDisabled(context, intent)
        context.getSharedPreferences("fonlock_dpc", Context.MODE_PRIVATE).edit()
            .putBoolean("deviceAdminEnabled", false)
            .putBoolean("deviceOwnerVerified", false)
            .putString("deviceAdminLastEvent", "DISABLED")
            .apply()
    }

    override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
        context.getSharedPreferences("fonlock_dpc", Context.MODE_PRIVATE).edit()
            .putString("deviceAdminLastEvent", "DISABLE_REQUESTED")
            .apply()
        return "Deactivating FonLock Device Administrator will disable FonLock administration features. You can continue using Android normally."
    }

    override fun onPasswordChanged(context: Context, intent: Intent, userHandle: UserHandle) {
        super.onPasswordChanged(context, intent, userHandle)
        context.getSharedPreferences("fonlock_dpc", Context.MODE_PRIVATE).edit()
            .putString("deviceAdminLastEvent", "PASSWORD_CHANGED")
            .apply()
    }

    override fun onPasswordFailed(context: Context, intent: Intent, userHandle: UserHandle) {
        super.onPasswordFailed(context, intent, userHandle)
        context.getSharedPreferences("fonlock_dpc", Context.MODE_PRIVATE).edit()
            .putString("deviceAdminLastEvent", "PASSWORD_FAILED")
            .apply()
    }

    override fun onPasswordSucceeded(context: Context, intent: Intent, userHandle: UserHandle) {
        super.onPasswordSucceeded(context, intent, userHandle)
        context.getSharedPreferences("fonlock_dpc", Context.MODE_PRIVATE).edit()
            .putString("deviceAdminLastEvent", "PASSWORD_SUCCEEDED")
            .apply()
    }

    override fun onProfileProvisioningComplete(context: Context, intent: Intent) {
        super.onProfileProvisioningComplete(context, intent)
        val policyManager =
            context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        val isOwner = policyManager.isDeviceOwnerApp(context.packageName)
        context.getSharedPreferences("fonlock_dpc", Context.MODE_PRIVATE).edit()
            .putBoolean("provisioningCompleted", isOwner)
            .putBoolean("deviceOwnerVerified", isOwner)
            .apply()
        val launch = Intent(context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            putExtra("extra_provisioning_complete", isOwner)
        }
        context.startActivity(launch)
    }
}
