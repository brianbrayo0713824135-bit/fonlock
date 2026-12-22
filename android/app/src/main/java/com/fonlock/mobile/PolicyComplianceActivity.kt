package com.fonlock.mobile

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.Intent
import android.os.Bundle

/**
 * Handles Android Enterprise ADMIN_POLICY_COMPLIANCE after provisioning completes.
 * Confirms actual Device Owner status via DevicePolicyManager before continuing.
 */
class PolicyComplianceActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val policyManager = getSystemService(DEVICE_POLICY_SERVICE) as DevicePolicyManager
        val isOwner = policyManager.isDeviceOwnerApp(packageName)
        if (isOwner) {
            getSharedPreferences("fonlock_dpc", MODE_PRIVATE).edit()
                .putBoolean("provisioningCompleted", true)
                .apply()
            setResult(RESULT_OK)
        } else {
            setResult(RESULT_CANCELED)
        }
        val launch = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            putExtra("extra_provisioning_complete", isOwner)
        }
        startActivity(launch)
        finish()
    }
}
