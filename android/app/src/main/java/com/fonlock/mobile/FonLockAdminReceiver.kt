package com.fonlock.mobile

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent

class FonLockAdminReceiver : DeviceAdminReceiver() {
    override fun onEnabled(context: Context, intent: Intent) {
        super.onEnabled(context, intent)
        val policyManager =
            context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        context.getSharedPreferences("fonlock_dpc", Context.MODE_PRIVATE).edit()
            .putBoolean("deviceAdminEnabled", true)
            .putBoolean("deviceOwnerVerified", policyManager.isDeviceOwnerApp(context.packageName))
            .apply()
    }

    override fun onDisabled(context: Context, intent: Intent) {
        super.onDisabled(context, intent)
        context.getSharedPreferences("fonlock_dpc", Context.MODE_PRIVATE).edit()
            .putBoolean("deviceAdminEnabled", false)
            .putBoolean("deviceOwnerVerified", false)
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
