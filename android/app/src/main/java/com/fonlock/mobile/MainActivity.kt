package com.fonlock.mobile

import android.app.admin.DevicePolicyManager
import android.net.Uri
import android.os.Bundle
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : ComponentActivity() {
    private var isDeviceOwner by mutableStateOf(false)
    private var apiBaseUrl by mutableStateOf("")
    private var activationCode by mutableStateOf("")
    private var consentChecked by mutableStateOf(false)
    private var hasDeviceCredential by mutableStateOf(false)
    private var isWorking by mutableStateOf(false)
    private var statusMessage by mutableStateOf("")
    private lateinit var tokenStore: DeviceTokenStore
    private val executor = Executors.newSingleThreadExecutor()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tokenStore = DeviceTokenStore(this)
        apiBaseUrl = getPreferences(MODE_PRIVATE).getString("apiBaseUrl", "") ?: ""
        hasDeviceCredential = tokenStore.hasToken()

        setContent {
            MaterialTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background,
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(24.dp),
                        verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.Start,
                    ) {
                        Text(
                            text = "FonLock",
                            style = MaterialTheme.typography.headlineLarge,
                        )
                        Spacer(modifier = Modifier.height(16.dp))
                        Text(
                            text = "Device status",
                            style = MaterialTheme.typography.titleLarge,
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = if (isDeviceOwner) {
                                "Android reports this app is the device owner."
                            } else {
                                "Android reports this app is not the device owner."
                            },
                            style = MaterialTheme.typography.bodyLarge,
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = "FonLock management mode: reporting only. No lock, app suspension, or remote restriction commands are supported.",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Spacer(modifier = Modifier.height(24.dp))
                        OutlinedTextField(
                            value = apiBaseUrl,
                            onValueChange = {
                                apiBaseUrl = it
                                getPreferences(MODE_PRIVATE).edit()
                                    .putString("apiBaseUrl", it)
                                    .apply()
                            },
                            modifier = Modifier.fillMaxWidth(),
                            label = { Text("FonLock server URL (HTTPS)") },
                            singleLine = true,
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        OutlinedTextField(
                            value = activationCode,
                            onValueChange = { activationCode = it },
                            modifier = Modifier.fillMaxWidth(),
                            label = { Text("One-time activation code") },
                            singleLine = true,
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Column {
                            androidx.compose.foundation.layout.Row(
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Checkbox(
                                    checked = consentChecked,
                                    onCheckedChange = { consentChecked = it },
                                )
                                Text(
                                    text = "I consent to reporting this device's registration status and Android version to the financing business.",
                                    modifier = Modifier.weight(1f),
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                            }
                        }
                        Button(
                            onClick = { enrollDevice() },
                            enabled = !isWorking && consentChecked && activationCode.isNotBlank(),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(if (isWorking) "Working…" else "Activate reporting")
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Button(
                            onClick = { sendCheckIn() },
                            enabled = !isWorking && hasDeviceCredential,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text("Send status check-in")
                        }
                        if (statusMessage.isNotBlank()) {
                            Spacer(modifier = Modifier.height(12.dp))
                            Text(
                                text = statusMessage,
                                style = MaterialTheme.typography.bodyMedium,
                            )
                        }
                        Spacer(modifier = Modifier.height(20.dp))
                        Text(
                            text = "I consent to reporting this device's registration status and Android version to the financing business. FonLock will not collect my location, contacts, app usage, IMEI, or serial number, and this registration does not authorize device restrictions. Activation requires a code issued for a customer-accepted agreement. Any Android Enterprise provisioning must use the supported setup process.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        val policyManager = getSystemService(DEVICE_POLICY_SERVICE) as DevicePolicyManager
        isDeviceOwner = policyManager.isDeviceOwnerApp(packageName)
    }

    override fun onDestroy() {
        executor.shutdown()
        super.onDestroy()
    }

    private fun enrollDevice() {
        val baseUrl = validatedBaseUrl(apiBaseUrl)
        if (baseUrl == null) {
            statusMessage = "Enter a valid HTTPS server URL without a path or query."
            return
        }
        val code = activationCode.trim()
        isWorking = true
        statusMessage = ""
        executor.execute {
            try {
                val response = postJson(
                    "$baseUrl/api/device/enroll",
                    JSONObject()
                        .put("code", code)
                        .put("consent", true)
                        .put("consentVersion", "fonlock-device-reporting-v1"),
                )
                val credential = response.optString("deviceCredential")
                if (credential.length != 43) {
                    throw IOException("The server returned an invalid device credential.")
                }
                tokenStore.saveToken(credential)
                runOnUiThread {
                    hasDeviceCredential = true
                    activationCode = ""
                    consentChecked = false
                    statusMessage = "Device registered in reporting-only mode. No restrictions were applied."
                }
            } catch (error: Exception) {
                runOnUiThread {
                    statusMessage = "Activation failed: ${error.message ?: "Unexpected error"}"
                }
            } finally {
                runOnUiThread { isWorking = false }
            }
        }
    }

    private fun sendCheckIn() {
        val baseUrl = validatedBaseUrl(apiBaseUrl)
        if (baseUrl == null) {
            statusMessage = "Enter a valid HTTPS server URL without a path or query."
            return
        }
        val credential = try {
            tokenStore.readToken()
        } catch (error: Exception) {
            statusMessage = "Stored device credential could not be opened. Re-enrol using a new code."
            return
        }
        if (credential == null) {
            hasDeviceCredential = false
            statusMessage = "No device credential is stored. Ask the business for a new activation code."
            return
        }

        isWorking = true
        statusMessage = ""
        executor.execute {
            try {
                val response = postJson(
                    "$baseUrl/api/device/check-in",
                    JSONObject().put("androidVersion", Build.VERSION.RELEASE),
                    credential,
                )
                runOnUiThread {
                    statusMessage = "Status received: ${response.optString("status")}. Server mode is reporting only; no restrictions were applied."
                }
            } catch (error: Exception) {
                runOnUiThread {
                    statusMessage = "Check-in failed: ${error.message ?: "Unexpected error"}"
                }
            } finally {
                runOnUiThread { isWorking = false }
            }
        }
    }

    private fun validatedBaseUrl(value: String): String? {
        val parsed = Uri.parse(value.trim())
        if (
            parsed.scheme != "https" ||
            parsed.host.isNullOrBlank() ||
            parsed.userInfo != null ||
            parsed.query != null ||
            parsed.fragment != null ||
            (parsed.path.orEmpty().isNotBlank() && parsed.path != "/")
        ) {
            return null
        }
        return "https://${parsed.encodedAuthority}"
    }

    private fun postJson(
        endpoint: String,
        payload: JSONObject,
        bearerToken: String? = null,
    ): JSONObject {
        val connection = URL(endpoint).openConnection() as HttpURLConnection
        connection.requestMethod = "POST"
        connection.connectTimeout = 10_000
        connection.readTimeout = 15_000
        connection.instanceFollowRedirects = false
        connection.doOutput = true
        connection.setRequestProperty("Content-Type", "application/json")
        if (bearerToken != null) {
            connection.setRequestProperty("Authorization", "Bearer $bearerToken")
        }
        try {
            connection.outputStream.use { output ->
                output.write(payload.toString().toByteArray(Charsets.UTF_8))
            }
            val status = connection.responseCode
            val stream = if (status in 200..299) {
                connection.inputStream
            } else {
                connection.errorStream
            }
            val responseBody = stream?.bufferedReader()?.use { it.readText() } ?: ""
            val response = if (responseBody.isBlank()) JSONObject() else JSONObject(responseBody)
            if (status !in 200..299) {
                throw IOException(response.optString("error", "Request failed with HTTP $status."))
            }
            return response
        } finally {
            connection.disconnect()
        }
    }
}
