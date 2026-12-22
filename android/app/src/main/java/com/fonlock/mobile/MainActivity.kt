package com.fonlock.mobile

import android.app.KeyguardManager
import android.app.admin.DevicePolicyManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.content.ComponentName
import android.content.Intent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import javax.net.ssl.SSLException
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

class MainActivity : ComponentActivity() {
    private var isDeviceOwner by mutableStateOf(false)
    private var isDeviceAdmin by mutableStateOf(false)
    private var deviceAdminActivatedAt by mutableStateOf<String?>(null)
    private var apiBaseUrl by mutableStateOf("")
    private var activationCode by mutableStateOf("")
    private var consentChecked by mutableStateOf(false)
    private var hasDeviceCredential by mutableStateOf(false)
    private var accountData by mutableStateOf<JSONObject?>(null)
    private var paymentPhone by mutableStateOf("")
    private var paymentAmount by mutableStateOf("")
    private var paymentRequestKey by mutableStateOf<String?>(null)
    private var paymentMessage by mutableStateOf("")
    private var isWorking by mutableStateOf(false)
    private var statusMessage by mutableStateOf("")
    private var customerEmail by mutableStateOf("")
    private var customerPassword by mutableStateOf("")
    private var customerSessionCookie by mutableStateOf("")
    private var customerAccountData by mutableStateOf<JSONObject?>(null)
    private var managementRestricted by mutableStateOf(false)
    private lateinit var tokenStore: DeviceTokenStore
    private val executor = Executors.newSingleThreadExecutor()
    private val addDeviceAdminLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
            refreshDeviceAdminStatus()
            statusMessage = if (isDeviceAdmin) {
                "Device Administrator activation verified by Android."
            } else {
                "Device Administrator was not activated."
            }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tokenStore = DeviceTokenStore(this)
        val savedBaseUrl = getPreferences(MODE_PRIVATE)
            .getString("apiBaseUrl", DEFAULT_API_BASE_URL) ?: DEFAULT_API_BASE_URL
        apiBaseUrl = if (validatedBaseUrl(savedBaseUrl) == null) {
            DEFAULT_API_BASE_URL
        } else {
            savedBaseUrl
        }
        hasDeviceCredential = tokenStore.hasToken()
        customerSessionCookie = getPreferences(MODE_PRIVATE)
            .getString("customerSessionCookie", "")
            .orEmpty()
        managementRestricted = getPreferences(MODE_PRIVATE)
            .getBoolean("managementRestricted", false)
        refreshDeviceAdminStatus()

        setContent {
            FonLockTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background,
                ) {
                    if (hasDeviceCredential && managementRestricted && isDeviceOwner) {
                        RestrictionScreen(
                            accountData = accountData,
                            isWorking = isWorking,
                            paymentPhone = paymentPhone,
                            onPaymentPhoneChange = { paymentPhone = it },
                            paymentAmount = paymentAmount,
                            onPaymentAmountChange = { paymentAmount = it },
                            paymentMessage = paymentMessage,
                            statusMessage = statusMessage,
                            onRequestPayment = { requestPayment() },
                            onCheckRelease = {
                                loadAccount()
                                sendCheckIn()
                            },
                            onEmergencyCall = {
                                startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:112")))
                            },
                        )
                    } else if (hasDeviceCredential) {
                        CustomerDashboardScreen(
                            accountData = accountData,
                            isWorking = isWorking,
                            managementRestricted = managementRestricted,
                            isDeviceOwner = isDeviceOwner,
                            statusMessage = statusMessage,
                            paymentPhone = paymentPhone,
                            onPaymentPhoneChange = { paymentPhone = it },
                            paymentAmount = paymentAmount,
                            onPaymentAmountChange = { paymentAmount = it },
                            paymentMessage = paymentMessage,
                            onRefresh = {
                                loadAccount()
                                sendCheckIn()
                            },
                            onRequestPayment = { requestPayment() },
                            onDownloadAgreement = { downloadAgreement() },
                            onEmergencyCall = {
                                startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:112")))
                            },
                            onLogout = { logoutDevice() },
                        )
                    } else {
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
                        if (managementRestricted) {
                            Text(
                                "FonLock payment mode",
                                style = MaterialTheme.typography.headlineMedium,
                            )
                            Text(
                                "An authorised restriction is active. Complete a verified M-Pesa payment below to trigger automatic release. Emergency calling remains available.",
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            Button(
                                onClick = {
                                    val dialIntent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:112"))
                                    startActivity(dialIntent)
                                },
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text("Emergency call")
                            }
                            Spacer(modifier = Modifier.height(16.dp))
                        }
                        Text(
                            text = if (hasDeviceCredential) {
                                "Customer financing account"
                            } else {
                                "Set up device reporting"
                            },
                            style = MaterialTheme.typography.titleLarge,
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = if (isDeviceOwner) {
                                "This device locally reports FonLock as its device owner."
                            } else {
                                "This device locally reports FonLock is not its device owner."
                            },
                            style = MaterialTheme.typography.bodyLarge,
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = if (isDeviceOwner) {
                                "FonLock management mode: Device Owner verified locally. Authorised, signed RESTRICT and RELEASE commands are supported."
                            } else {
                                "FonLock management mode: reporting only (not Device Owner). Device restrictions require supported Android Enterprise Device Owner provisioning."
                            },
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Spacer(modifier = Modifier.height(24.dp))
                        Text(
                            text = "Device Administrator",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        Text(
                            text = if (isDeviceAdmin) {
                                "DEVICE ADMINISTRATOR ACTIVE"
                            } else {
                                "DEVICE ADMINISTRATOR INACTIVE"
                            },
                        )
                        if (isDeviceAdmin) {
                            Text("Allowed policy: force-lock")
                            deviceAdminActivatedAt?.let { Text("Activated: $it") }
                            Text("Android can require deactivation before uninstall. FonLock does not hide uninstall or Android settings.")
                        } else {
                            Text("Activate only if you understand and approve the FonLock administration request.")
                        }
                        Button(
                            onClick = { requestDeviceAdministrator() },
                            enabled = !isWorking,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(if (isDeviceAdmin) "View Device Administrator status" else "ACTIVATE DEVICE ADMINISTRATOR")
                        }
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
                        if (customerSessionCookie.isBlank()) {
                            Text("Customer account", style = MaterialTheme.typography.titleMedium)
                            OutlinedTextField(
                                value = customerEmail,
                                onValueChange = { customerEmail = it },
                                modifier = Modifier.fillMaxWidth(),
                                label = { Text("Customer email") },
                                singleLine = true,
                            )
                            OutlinedTextField(
                                value = customerPassword,
                                onValueChange = { customerPassword = it },
                                modifier = Modifier.fillMaxWidth(),
                                label = { Text("Customer password") },
                                visualTransformation = PasswordVisualTransformation(),
                                singleLine = true,
                            )
                            Button(
                                onClick = { loginCustomer() },
                                enabled = !isWorking && customerEmail.isNotBlank() && customerPassword.isNotBlank(),
                                modifier = Modifier.fillMaxWidth(),
                            ) { Text(if (isWorking) "Working…" else "Sign in customer account") }
                            Spacer(modifier = Modifier.height(18.dp))
                        } else {
                            Text("Customer account", style = MaterialTheme.typography.titleMedium)
                            val customer = customerAccountData?.optJSONObject("customer")
                            if (customer != null) {
                                Text("Customer: ${customer.optString("fullName")}")
                                Text("Phone: ${customer.optString("phone")}")
                                customer.optString("email").takeIf { it.isNotBlank() && it != "null" }?.let {
                                    Text("Email: $it")
                                }
                            } else {
                                Text("Loading customer account…")
                            }
                            val agreements = customerAccountData?.optJSONArray("agreements")
                            if (agreements != null) {
                                for (index in 0 until agreements.length()) {
                                    val agreement = agreements.optJSONObject(index) ?: continue
                                    Text(
                                        "${agreement.optString("agreementNumber")} · ${agreement.optString("status")} · " +
                                            "KES ${agreement.optString("originalPrice")} original",
                                    )
                                    Text("Deposit: KES ${agreement.optString("deposit")}")
                                    Text("Financed: KES ${agreement.optString("financedAmount")}")
                                }
                            }
                            Button(
                                onClick = { loadCustomerAccount() },
                                enabled = !isWorking,
                                modifier = Modifier.fillMaxWidth(),
                            ) { Text("Refresh customer account") }
                            Button(
                                onClick = { logoutCustomer() },
                                enabled = !isWorking,
                                modifier = Modifier.fillMaxWidth(),
                            ) { Text("Log out customer") }
                            Spacer(modifier = Modifier.height(18.dp))
                        }
                        if (!hasDeviceCredential) {
                            OutlinedTextField(
                                value = activationCode,
                                onValueChange = { activationCode = it },
                                modifier = Modifier.fillMaxWidth(),
                                label = { Text("One-time activation code") },
                                singleLine = true,
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            androidx.compose.foundation.layout.Row(
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Checkbox(
                                    checked = consentChecked,
                                    onCheckedChange = { consentChecked = it },
                                )
                                Text(
                                    text = "I consent to sharing the device model, Android/app versions, device-owner status, screen-lock and storage-encryption state, network connectivity, and FonLock app features. These diagnostics are self-reported, not independently verified.",
                                    modifier = Modifier.weight(1f),
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                            }
                            Button(
                                onClick = { enrollDevice() },
                                enabled = !isWorking && consentChecked && activationCode.isNotBlank(),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(if (isWorking) "Working…" else "Activate reporting")
                            }
                        } else {
                            val account = accountData
                            if (account === null) {
                                Text("Loading the account for this enrolled device…")
                            } else {
                                val customer = account.optJSONObject("customer")
                                val business = account.optJSONObject("business")
                                val agreement = account.optJSONObject("agreement")
                                val balance = account.optJSONObject("balance")
                                val nextInstalment = account.optJSONObject("nextInstalment")
                                val device = account.optJSONObject("device")
                                val latestReport = device?.optJSONObject("latestReport")

                                Text("Customer: ${customer?.optString("fullName").orEmpty()}")
                                Text("Business: ${business?.optString("name").orEmpty()}")
                                Text("Agreement: ${agreement?.optString("agreementNumber").orEmpty()}")
                                Text("Status: ${agreement?.optString("status").orEmpty()}")
                                Text("Original price: KES ${agreement?.optString("originalPrice").orEmpty()}")
                                Text("Deposit: KES ${agreement?.optString("deposit").orEmpty()}")
                                Text("Financed amount: KES ${agreement?.optString("financedAmount").orEmpty()}")
                                Spacer(modifier = Modifier.height(8.dp))
                                Text(
                                    "Outstanding: KES ${balance?.optString("outstanding").orEmpty()}",
                                    style = MaterialTheme.typography.titleMedium,
                                )
                                Text("Paid toward financing: KES ${balance?.optString("paid").orEmpty()}")
                                Text("Progress: ${balance?.optInt("progressPercent") ?: 0}%")
                                if (nextInstalment !== null) {
                                    Text(
                                        "Next instalment: KES ${nextInstalment.optString("remainingAmount")} " +
                                            "due ${nextInstalment.optString("dueAt").take(10)} " +
                                            "(${nextInstalment.optString("status")})",
                                    )
                                } else {
                                    Text("No instalment balance is currently outstanding.")
                                }
                                Spacer(modifier = Modifier.height(12.dp))
                                Text("M-Pesa payment", style = MaterialTheme.typography.titleMedium)
                                if (
                                    agreement?.optString("status") == "ACTIVE" &&
                                    balance?.optString("outstanding")?.let { it != "0.00" } == true
                                ) {
                                    OutlinedTextField(
                                        value = paymentPhone,
                                        onValueChange = { paymentPhone = it },
                                        modifier = Modifier.fillMaxWidth(),
                                        label = { Text("Kenyan M-Pesa number") },
                                        singleLine = true,
                                    )
                                    OutlinedTextField(
                                        value = paymentAmount,
                                        onValueChange = { paymentAmount = it },
                                        modifier = Modifier.fillMaxWidth(),
                                        label = { Text("Amount in whole KES") },
                                        singleLine = true,
                                    )
                                    Button(
                                        onClick = { requestPayment() },
                                        enabled = !isWorking &&
                                            agreement.optString("id").isNotBlank() &&
                                            paymentPhone.isNotBlank() &&
                                            paymentAmount.isNotBlank(),
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Text("Request M-Pesa prompt")
                                    }
                                } else {
                                    Text("No payment request is available for this agreement.")
                                }
                                if (paymentMessage.isNotBlank()) {
                                    Text(paymentMessage, style = MaterialTheme.typography.bodyMedium)
                                }
                                Spacer(modifier = Modifier.height(12.dp))
                                Text("Instalment schedule", style = MaterialTheme.typography.titleMedium)
                                val instalments = account.optJSONArray("instalments")
                                if (instalments != null) {
                                    for (index in 0 until instalments.length()) {
                                        val item = instalments.optJSONObject(index) ?: continue
                                        Text(
                                            "#${item.optInt("sequence")} · " +
                                                "KES ${item.optString("remainingAmount")} · " +
                                                "${item.optString("status")} · " +
                                                item.optString("dueAt").take(10),
                                        )
                                    }
                                }
                                Spacer(modifier = Modifier.height(12.dp))
                                Text("Recent payments", style = MaterialTheme.typography.titleMedium)
                                val payments = account.optJSONArray("payments")
                                if (payments == null || payments.length() == 0) {
                                    Text("No payments recorded.")
                                } else {
                                    for (index in 0 until payments.length()) {
                                        val payment = payments.optJSONObject(index) ?: continue
                                        Text(
                                            "KES ${payment.optString("amount")} · " +
                                                "${payment.optString("status")} · " +
                                                payment.optString("createdAt").take(10),
                                        )
                                    }
                                }
                                Spacer(modifier = Modifier.height(12.dp))
                                Text("Device report", style = MaterialTheme.typography.titleMedium)
                                if (latestReport === null) {
                                    Text("No diagnostic report recorded yet.")
                                } else {
                                    Text(
                                        "Reported model: ${latestReport.optString("manufacturer")} " +
                                            latestReport.optString("model"),
                                    )
                                    Text("Reported Android: ${latestReport.optString("androidVersion")}")
                                    Text("Device owner: ${latestReport.opt("deviceOwnerReported") ?: "Unknown"}")
                                    Text("Secure screen lock: ${latestReport.opt("secureLockScreenReported") ?: "Unknown"}")
                                    Text("Storage encryption: ${latestReport.optString("storageEncryptionStatusReported", "Unknown")}")
                                    Text("These device diagnostics are not independently verified.")
                                }
                                val supportPhone = business?.optString("phone").orEmpty()
                                if (supportPhone.isNotBlank() && supportPhone != "null") {
                                    Text("Business support: $supportPhone")
                                }
                            }
                            Button(
                                onClick = { loadAccount() },
                                enabled = !isWorking,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text("Refresh account")
                            }
                            Button(
                                onClick = { sendCheckIn() },
                                enabled = !isWorking,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text("Send device status report")
                            }
                            Button(
                                onClick = { logoutDevice() },
                                enabled = !isWorking && !managementRestricted,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    if (managementRestricted) {
                                        "Logout unavailable while restricted"
                                    } else {
                                        "Log out and remove device access"
                                    },
                                )
                            }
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
                            text = "Activation requires a code issued for a customer-accepted agreement. Ordinary APK installation does not grant Device Owner privileges. Emergency calling remains available under Android. FonLock does not collect location, contacts, app usage, IMEI, or serial number.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    }
                }
            }
        }
        if (hasDeviceCredential) {
            loadAccount()
        }
        if (customerSessionCookie.isNotBlank()) {
            loadCustomerAccount()
        }
    }

    override fun onResume() {
        super.onResume()
        val policyManager = getSystemService(DEVICE_POLICY_SERVICE) as DevicePolicyManager
        val owner = policyManager.isDeviceOwnerApp(packageName)
        isDeviceOwner = owner
        refreshDeviceAdminStatus()
        if (!owner && managementRestricted) {
            managementRestricted = false
            getPreferences(MODE_PRIVATE).edit()
                .putBoolean("managementRestricted", false)
                .apply()
        } else if (owner && managementRestricted) {
            val admin = ComponentName(this, FonLockAdminReceiver::class.java)
            try {
                policyManager.setLockTaskPackages(admin, arrayOf(packageName))
                startLockTask()
            } catch (_: Exception) {
                // Keep app usable and avoid crashing if OS rejects lock task transition.
            }
        }
    }

    private fun refreshDeviceAdminStatus() {
        val admin = ComponentName(this, FonLockAdminReceiver::class.java)
        val policyManager = getSystemService(DEVICE_POLICY_SERVICE) as DevicePolicyManager
        isDeviceAdmin = policyManager.isAdminActive(admin)
        val prefs = getSharedPreferences("fonlock_dpc", MODE_PRIVATE)
        val activatedAt = prefs.getLong("deviceAdminActivatedAt", 0L)
        if (isDeviceAdmin && activatedAt <= 0L) {
            prefs.edit().putLong("deviceAdminActivatedAt", System.currentTimeMillis()).apply()
        }
        val effectiveActivatedAt = if (isDeviceAdmin) {
            val stamp = if (activatedAt > 0L) activatedAt else prefs.getLong("deviceAdminActivatedAt", System.currentTimeMillis())
            java.time.Instant.ofEpochMilli(stamp).toString()
        } else {
            null
        }
        deviceAdminActivatedAt = effectiveActivatedAt
        isDeviceOwner = policyManager.isDeviceOwnerApp(packageName)
    }

    private fun requestDeviceAdministrator() {
        val admin = ComponentName(this, FonLockAdminReceiver::class.java)
        val policyManager = getSystemService(DEVICE_POLICY_SERVICE) as DevicePolicyManager
        refreshDeviceAdminStatus()
        if (policyManager.isAdminActive(admin)) {
            statusMessage = "Device Administrator is already active."
            return
        }
        val intent = Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
            putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, admin)
            putExtra(
                DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                "FonLock requests Device Administrator permission for force-lock payment enforcement on properly authorised financed devices. This is not Device Owner and does not grant hidden persistent control.",
            )
        }
        addDeviceAdminLauncher.launch(intent)
    }

    override fun onDestroy() {
        executor.shutdown()
        super.onDestroy()
    }

    private fun loginCustomer() {
        val baseUrl = validatedBaseUrl(apiBaseUrl)
        if (baseUrl == null) {
            statusMessage = "Enter the production FonLock HTTPS URL."
            return
        }
        isWorking = true
        statusMessage = ""
        executor.execute {
            var connection: HttpURLConnection? = null
            try {
                connection = URL("$baseUrl/api/customer/auth/login").openConnection() as HttpURLConnection
                connection.requestMethod = "POST"
                connection.connectTimeout = 15_000
                connection.readTimeout = 30_000
                connection.instanceFollowRedirects = false
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.setRequestProperty("Accept", "application/json")
                connection.setRequestProperty("Origin", baseUrl)
                connection.setRequestProperty("User-Agent", userAgent())
                val payload = JSONObject()
                    .put("email", customerEmail.trim())
                    .put("password", customerPassword)
                connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
                val status = connection.responseCode
                val stream = if (status in 200..299) connection.inputStream else connection.errorStream
                val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val response = parseJsonObject(body, status)
                if (status !in 200..299) {
                    throw IOException(response.optString("error", "Sign-in failed (HTTP $status)."))
                }
                val cookie = connection.headerFields
                    ?.entries
                    ?.flatMap { entry -> if (entry.key.equals("set-cookie", ignoreCase = true)) entry.value else emptyList() }
                    ?.firstNotNullOfOrNull { setCookie ->
                        Regex("""(?:^|;\s*)fonlock_customer_session=([^;]+)""")
                            .find(setCookie)
                            ?.groupValues
                            ?.getOrNull(1)
                    }
                    ?: throw IOException("FonLock did not return a customer session.")
                getPreferences(MODE_PRIVATE).edit()
                    .putString("customerSessionCookie", "fonlock_customer_session=$cookie")
                    .apply()
                runOnUiThread {
                    customerSessionCookie = "fonlock_customer_session=$cookie"
                    customerPassword = ""
                    statusMessage = "Signed in."
                    loadCustomerAccount()
                }
            } catch (failure: Exception) {
                val friendly = friendlyNetworkError(failure)
                runOnUiThread { statusMessage = friendly }
            } finally {
                connection?.disconnect()
                runOnUiThread { isWorking = false }
            }
        }
    }

    private fun loadCustomerAccount() {
        val baseUrl = validatedBaseUrl(apiBaseUrl)
        if (baseUrl == null || customerSessionCookie.isBlank()) return
        isWorking = true
        executor.execute {
            var connection: HttpURLConnection? = null
            try {
                connection = URL("$baseUrl/api/customer/account").openConnection() as HttpURLConnection
                connection.requestMethod = "GET"
                connection.connectTimeout = 15_000
                connection.readTimeout = 30_000
                connection.setRequestProperty("Accept", "application/json")
                connection.setRequestProperty("Cookie", customerSessionCookie)
                connection.setRequestProperty("User-Agent", userAgent())
                val status = connection.responseCode
                val stream = if (status in 200..299) connection.inputStream else connection.errorStream
                val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val response = parseJsonObject(body, status)
                if (status !in 200..299) {
                    throw IOException(response.optString("error", "Unable to load account (HTTP $status)."))
                }
                runOnUiThread {
                    customerAccountData = response
                    statusMessage = ""
                }
            } catch (failure: Exception) {
                val friendly = friendlyNetworkError(failure)
                runOnUiThread { statusMessage = friendly }
            } finally {
                connection?.disconnect()
                runOnUiThread { isWorking = false }
            }
        }
    }

    private fun logoutCustomer() {
        val baseUrl = validatedBaseUrl(apiBaseUrl)
        if (baseUrl == null) return
        isWorking = true
        executor.execute {
            var connection: HttpURLConnection? = null
            try {
                connection = URL("$baseUrl/api/customer/auth/logout").openConnection() as HttpURLConnection
                connection.requestMethod = "POST"
                connection.connectTimeout = 15_000
                connection.readTimeout = 30_000
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.setRequestProperty("Origin", baseUrl)
                connection.setRequestProperty("Cookie", customerSessionCookie)
                connection.setRequestProperty("User-Agent", userAgent())
                connection.outputStream.use { it.write("{}".toByteArray(Charsets.UTF_8)) }
                val status = connection.responseCode
                if (status !in 200..299) throw IOException("Logout failed (HTTP $status).")
                getPreferences(MODE_PRIVATE).edit()
                    .remove("customerSessionCookie")
                    .apply()
                runOnUiThread {
                    customerSessionCookie = ""
                    customerAccountData = null
                    statusMessage = "Signed out."
                }
            } catch (failure: Exception) {
                val friendly = friendlyNetworkError(failure)
                runOnUiThread { statusMessage = friendly }
            } finally {
                connection?.disconnect()
                runOnUiThread { isWorking = false }
            }
        }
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
            var credential: String? = null
            try {
                val response = postJson(
                    "$baseUrl/api/device/enroll",
                    JSONObject()
                        .put("code", code)
                        .put("consent", true)
                        .put("consentVersion", "fonlock-device-reporting-v2"),
                )
                val newCredential = response.optString("deviceCredential")
                if (newCredential.length != 43) {
                    throw IOException("The server returned an invalid device credential.")
                }
                credential = newCredential
                tokenStore.saveToken(newCredential)
                runOnUiThread {
                    hasDeviceCredential = true
                    activationCode = ""
                    consentChecked = false
                    statusMessage = "Activation succeeded. Loading your financing account…"
                }
            } catch (error: Exception) {
                runOnUiThread {
                    statusMessage = "Activation failed: ${error.message ?: "Unexpected error"}"
                }
                runOnUiThread { isWorking = false }
                return@execute
            }

            try {
                val activeCredential = credential
                    ?: throw IOException("The device credential is unavailable.")
                postJson(
                    "$baseUrl/api/device/check-in",
                    buildDeviceReport(),
                    activeCredential,
                )
                val account = getJson(
                    "$baseUrl/api/device/account",
                    activeCredential,
                )
                runOnUiThread {
                    accountData = account
                    statusMessage = "Reporting-only device access is active. No restrictions were applied."
                }
            } catch (error: Exception) {
                runOnUiThread {
                    statusMessage =
                        "Activation succeeded, but the account could not load: ${error.message ?: "Try refresh."}"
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
                    buildDeviceReport(),
                    credential,
                )
                val account = getJson("$baseUrl/api/device/account", credential)
                reconcileCommands(baseUrl, credential)
                runOnUiThread {
                    accountData = account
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

    private fun loadAccount() {
        val baseUrl = validatedBaseUrl(apiBaseUrl)
        if (baseUrl == null) {
            statusMessage = "Use the FonLock production server URL."
            return
        }
        val credential = try {
            tokenStore.readToken()
        } catch (error: Exception) {
            statusMessage = "Stored device credential could not be opened. Ask the business for a new activation code."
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
                val account = getJson("$baseUrl/api/device/account", credential)
                runOnUiThread {
                    accountData = account
                    statusMessage = ""
                }
                try {
                    reconcileCommands(baseUrl, credential)
                } catch (_: Exception) {
                    // Command polling failure should not hide the loaded financing account.
                }
            } catch (error: Exception) {
                runOnUiThread {
                    statusMessage = "Account could not be loaded: ${friendlyNetworkError(error)}"
                }
            } finally {
                runOnUiThread { isWorking = false }
            }
        }
    }

    private fun requestPayment() {
        val baseUrl = validatedBaseUrl(apiBaseUrl)
        if (baseUrl == null) {
            paymentMessage = "Use the FonLock production server URL."
            return
        }
        val credential = try {
            tokenStore.readToken()
        } catch (error: Exception) {
            paymentMessage = "Stored device credential could not be opened."
            return
        }
        if (credential == null) {
            hasDeviceCredential = false
            paymentMessage = "No device credential is stored. Ask the business for a new activation code."
            return
        }
        val agreementId = accountData
            ?.optJSONObject("agreement")
            ?.optString("id")
            .orEmpty()
        if (agreementId.isBlank()) {
            paymentMessage = "Load the financing account before requesting a payment."
            return
        }

        val phone = paymentPhone.trim()
        val amount = paymentAmount.trim()
        val idempotencyKey = paymentRequestKey ?: UUID.randomUUID().toString()
        paymentRequestKey = idempotencyKey
        isWorking = true
        paymentMessage = ""
        executor.execute {
            try {
                val response = postJson(
                    "$baseUrl/api/business/agreements/$agreementId/payments/mpesa",
                    JSONObject().put("phone", phone).put("amount", amount),
                    credential,
                    idempotencyKey,
                )
                val account = getJson("$baseUrl/api/device/account", credential)
                runOnUiThread {
                    accountData = account
                    paymentRequestKey = null
                    paymentAmount = ""
                    paymentMessage = if (response.optString("status") == "PENDING") {
                        "M-Pesa prompt requested. Pending is not proof of payment; wait for confirmation."
                    } else {
                        "Payment status: ${response.optString("status")}."
                    }
                }
            } catch (error: Exception) {
                runOnUiThread {
                    paymentMessage =
                        "${error.message ?: "Payment request outcome is unknown."} Retry using the same request."
                }
            } finally {
                runOnUiThread { isWorking = false }
            }
        }
    }

    private fun downloadAgreement() {
        val baseUrl = validatedBaseUrl(apiBaseUrl) ?: return
        val credential = try {
            tokenStore.readToken()
        } catch (_: Exception) {
            null
        } ?: return
        isWorking = true
        statusMessage = ""
        executor.execute {
            var connection: HttpURLConnection? = null
            try {
                connection = URL("$baseUrl/api/device/agreement-document").openConnection() as HttpURLConnection
                connection.requestMethod = "GET"
                connection.connectTimeout = 15_000
                connection.readTimeout = 30_000
                connection.setRequestProperty("Authorization", "Bearer $credential")
                connection.setRequestProperty("User-Agent", userAgent())
                val status = connection.responseCode
                val stream = if (status in 200..299) connection.inputStream else connection.errorStream
                val text = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
                if (status !in 200..299) {
                    throw IOException("Agreement could not be downloaded (HTTP $status).")
                }
                runOnUiThread {
                    val shareIntent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_SUBJECT, "FonLock Financing Agreement")
                        putExtra(Intent.EXTRA_TEXT, text)
                    }
                    startActivity(Intent.createChooser(shareIntent, "Save or share loan agreement"))
                    statusMessage = "Loan agreement ready."
                }
            } catch (error: Exception) {
                runOnUiThread {
                    statusMessage = friendlyNetworkError(error)
                }
            } finally {
                connection?.disconnect()
                runOnUiThread { isWorking = false }
            }
        }
    }

    private fun logoutDevice() {
        if (managementRestricted) {
            statusMessage = "Device access cannot be removed while an authorised restriction is active."
            return
        }
        val baseUrl = validatedBaseUrl(apiBaseUrl)
        if (baseUrl == null) {
            statusMessage = "Use the FonLock production server URL."
            return
        }
        val credential = try {
            tokenStore.readToken()
        } catch (error: Exception) {
            statusMessage = "Stored device credential could not be opened."
            return
        }
        if (credential == null) {
            hasDeviceCredential = false
            return
        }

        isWorking = true
        statusMessage = ""
        executor.execute {
            try {
                postJson("$baseUrl/api/device/logout", JSONObject(), credential)
                tokenStore.clear()
                runOnUiThread {
                    hasDeviceCredential = false
                    accountData = null
                    paymentRequestKey = null
                    paymentAmount = ""
                    paymentMessage = ""
                    statusMessage =
                        "Device access removed. Ask the business for a new activation code to reconnect."
                }
            } catch (error: Exception) {
                runOnUiThread {
                    statusMessage = "Device access could not be removed: ${error.message ?: "Try again."}"
                }
            } finally {
                runOnUiThread { isWorking = false }
            }
        }
    }

    private fun isCommandAlreadyHandled(commandId: String, nonce: String): Boolean {
        val prefs = getPreferences(MODE_PRIVATE)
        val seen = prefs.getStringSet("handledCommands", emptySet()).orEmpty()
        return "$commandId:$nonce" in seen
    }

    private fun markCommandHandled(commandId: String, nonce: String) {
        val prefs = getPreferences(MODE_PRIVATE)
        val existing = prefs.getStringSet("handledCommands", emptySet()).orEmpty().toMutableList()
        val entry = "$commandId:$nonce"
        if (entry !in existing) {
            existing.add(entry)
            while (existing.size > 200) {
                existing.removeAt(0)
            }
            prefs.edit().putStringSet("handledCommands", existing.toSet()).apply()
        }
    }

    private fun reconcileCommands(baseUrl: String, credential: String) {
        val response = getJson("$baseUrl/api/device/commands", credential)
        val commands = response.optJSONArray("commands") ?: JSONArray()
        for (index in 0 until commands.length()) {
            val command = commands.optJSONObject(index) ?: continue
            val id = command.optString("id")
            val type = command.optString("type")
            val nonce = command.optString("nonce")
            val agreementId = if (command.isNull("agreementId")) "" else command.optString("agreementId", "")
            val expiresAt = command.optString("expiresAt")
            val signature = command.optString("signature")
            if (id.isBlank() || nonce.isBlank()) {
                continue
            }
            if (isCommandAlreadyHandled(id, nonce)) {
                continue
            }
            val isExpired = try {
                !Instant.parse(expiresAt).isAfter(Instant.now())
            } catch (_: Exception) {
                true
            }
            if (isExpired) {
                postJson(
                    "$baseUrl/api/device/commands",
                    JSONObject()
                        .put("commandId", id)
                        .put("outcome", "FAILED: command expired"),
                    credential,
                )
                markCommandHandled(id, nonce)
                continue
            }
            val payload = listOf(id, type, nonce, agreementId, expiresAt).joinToString(".")
            val credentialHash = MessageDigest.getInstance("SHA-256")
                .digest(credential.toByteArray(Charsets.UTF_8))
                .joinToString("") { "%02x".format(it) }
            val expectedSignature = hmacBase64Url(credentialHash, payload)
            if (signature.isBlank() || signature != expectedSignature) {
                postJson(
                    "$baseUrl/api/device/commands",
                    JSONObject()
                        .put("commandId", id)
                        .put("outcome", "FAILED: signature verification failed"),
                    credential,
                )
                continue
            }

            val policyManager = getSystemService(DEVICE_POLICY_SERVICE) as DevicePolicyManager
            val deviceOwner = policyManager.isDeviceOwnerApp(packageName)
            val admin = ComponentName(this, FonLockAdminReceiver::class.java)
            val outcome = if (!deviceOwner) {
                "FAILED: app is not Device Owner"
            } else {
                val failureRef = AtomicReference<Throwable?>(null)
                val latch = CountDownLatch(1)
                runOnUiThread {
                    try {
                        if (type == "RESTRICT") {
                            policyManager.setLockTaskPackages(admin, arrayOf(packageName))
                            managementRestricted = true
                            getPreferences(MODE_PRIVATE).edit()
                                .putBoolean("managementRestricted", true)
                                .apply()
                            statusMessage = "Authorised management restriction received. FonLock payment mode is active."
                            startLockTask()
                        } else if (type == "RELEASE") {
                            try {
                                stopLockTask()
                            } catch (_: IllegalArgumentException) {
                                // Activity was not currently in lock task mode.
                            }
                            managementRestricted = false
                            getPreferences(MODE_PRIVATE).edit()
                                .putBoolean("managementRestricted", false)
                                .apply()
                            policyManager.setLockTaskPackages(admin, emptyArray())
                            statusMessage = "Authorised FonLock restriction has been released."
                        } else {
                            throw IllegalArgumentException("Unsupported command type: $type")
                        }
                    } catch (error: Throwable) {
                        failureRef.set(error)
                    } finally {
                        latch.countDown()
                    }
                }
                val completed = latch.await(10, TimeUnit.SECONDS)
                val uiError = failureRef.get()
                when {
                    !completed -> "FAILED: timed out applying command"
                    uiError != null -> "FAILED: ${(uiError.message ?: uiError.javaClass.simpleName).take(160)}"
                    else -> "SUCCEEDED"
                }
            }
            if (outcome == "SUCCEEDED") {
                markCommandHandled(id, nonce)
            }
            postJson(
                "$baseUrl/api/device/commands",
                JSONObject()
                    .put("commandId", id)
                    .put("outcome", outcome)
                    .put("deviceOwnerReported", deviceOwner),
                credential,
            )
        }
    }

    private fun hmacBase64Url(key: String, payload: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(key.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        return android.util.Base64.encodeToString(
            mac.doFinal(payload.toByteArray(Charsets.UTF_8)),
            android.util.Base64.URL_SAFE or android.util.Base64.NO_PADDING or android.util.Base64.NO_WRAP,
        )
    }

    private fun buildDeviceReport(): JSONObject {
        val policyManager = getSystemService(DEVICE_POLICY_SERVICE) as DevicePolicyManager
        val keyguardManager = getSystemService(KEYGUARD_SERVICE) as KeyguardManager
        val connectivityManager =
            getSystemService(CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = connectivityManager.activeNetwork
        val capabilities = network?.let(connectivityManager::getNetworkCapabilities)
        val encryptionStatus = try {
            val status = policyManager.getStorageEncryptionStatus()
            when {
                status >= DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE -> "ACTIVE"
                status == DevicePolicyManager.ENCRYPTION_STATUS_INACTIVE -> "INACTIVE"
                status == DevicePolicyManager.ENCRYPTION_STATUS_UNSUPPORTED -> "UNSUPPORTED"
                else -> "UNKNOWN"
            }
        } catch (_: SecurityException) {
            "UNKNOWN"
        }
        val appVersion = packageManager.getPackageInfo(packageName, 0).versionName
        val appCapabilities = JSONArray()
            .put("REPORTING_ONLY")
            .put("CUSTOMER_ACCOUNT")
            .put("MPESA_STK_REQUEST")
            .put("DEVICE_OWNER_COMMAND_ACK")
            .put("DEVICE_ADMINISTRATOR")
        val dpcPrefs = getSharedPreferences("fonlock_dpc", MODE_PRIVATE)
        val adminActivatedAt = dpcPrefs.getLong("deviceAdminActivatedAt", 0L)
        val adminPolicies = JSONArray().put("force-lock")
        val adminLastEvent = dpcPrefs.getString("deviceAdminLastEvent", null)

        return JSONObject()
            .put("manufacturer", Build.MANUFACTURER.take(80))
            .put("model", Build.MODEL.take(120))
            .put("androidVersion", Build.VERSION.RELEASE.take(32))
            .put("androidApiLevel", Build.VERSION.SDK_INT)
            .put("appVersion", (appVersion ?: "unknown").take(40))
            .put("deviceOwnerReported", policyManager.isDeviceOwnerApp(packageName))
            .put("secureLockScreenReported", keyguardManager.isDeviceSecure)
            .put("storageEncryptionStatusReported", encryptionStatus)
            .put(
                "networkConnectedReported",
                capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    == true,
            )
            .put("appCapabilities", appCapabilities)
            .put("deviceAdminActive", isDeviceAdmin)
            .put("deviceAdminActivatedAt", if (adminActivatedAt > 0L) Instant.ofEpochMilli(adminActivatedAt).toString() else JSONObject.NULL)
            .put("deviceAdminPolicies", adminPolicies)
            .put("deviceAdminLastEvent", adminLastEvent ?: JSONObject.NULL)
    }

    private fun validatedBaseUrl(value: String): String? {
        val parsed = Uri.parse(value.trim())
        val host = parsed.host?.lowercase() ?: return null
        if (
            parsed.scheme != "https" ||
            host.isBlank() ||
            host !in ALLOWED_API_HOSTS ||
            parsed.port != -1 ||
            parsed.userInfo != null ||
            parsed.query != null ||
            parsed.fragment != null ||
            (parsed.path.orEmpty().isNotBlank() && parsed.path != "/")
        ) {
            return null
        }
        return "https://$host"
    }

    private fun userAgent(): String {
        val version = try {
            packageManager.getPackageInfo(packageName, 0).versionName
        } catch (_: Exception) {
            null
        } ?: "unknown"
        return "FonLock-Android/$version"
    }

    private fun parseJsonObject(body: String, status: Int): JSONObject {
        if (body.isBlank()) return JSONObject()
        return try {
            JSONObject(body)
        } catch (_: JSONException) {
            JSONObject().put("error", "FonLock returned an unexpected response (HTTP $status).")
        }
    }

    private fun friendlyNetworkError(error: Exception): String = when (error) {
        is UnknownHostException -> "FonLock server DNS/network lookup failed. Check internet connection."
        is SocketTimeoutException -> "FonLock server timed out. Try again."
        is SSLException -> "FonLock HTTPS certificate/TLS validation failed."
        is java.io.FileNotFoundException -> "FonLock API endpoint was not found."
        else -> error.message ?: "Unexpected network error."
    }

    private fun postJson(
        endpoint: String,
        payload: JSONObject,
        bearerToken: String? = null,
        idempotencyKey: String? = null,
    ): JSONObject {
        var connection: HttpURLConnection? = null
        try {
            connection = URL(endpoint).openConnection() as HttpURLConnection
            connection!!.requestMethod = "POST"
            connection!!.connectTimeout = 15_000
            connection!!.readTimeout = 30_000
            connection!!.instanceFollowRedirects = false
            connection!!.doOutput = true
            connection!!.setRequestProperty("Content-Type", "application/json")
            connection!!.setRequestProperty("Accept", "application/json")
            connection!!.setRequestProperty("User-Agent", userAgent())
            if (bearerToken != null) {
                connection!!.setRequestProperty("Authorization", "Bearer $bearerToken")
            }
            if (idempotencyKey != null) {
                connection!!.setRequestProperty("Idempotency-Key", idempotencyKey)
            }
            connection!!.outputStream.use { output ->
                output.write(payload.toString().toByteArray(Charsets.UTF_8))
            }
            val status = connection!!.responseCode
            val stream = if (status in 200..299) {
                connection!!.inputStream
            } else {
                connection!!.errorStream
            }
            val responseBody = stream?.bufferedReader()?.use { it.readText() } ?: ""
            val response = parseJsonObject(responseBody, status)
            if (status !in 200..299) {
                throw IOException(response.optString("error", "Request failed with HTTP $status."))
            }
            return response
        } catch (error: UnknownHostException) {
            throw IOException(friendlyNetworkError(error), error)
        } catch (error: SocketTimeoutException) {
            throw IOException(friendlyNetworkError(error), error)
        } catch (error: SSLException) {
            throw IOException(friendlyNetworkError(error), error)
        } catch (error: java.io.FileNotFoundException) {
            throw IOException(friendlyNetworkError(error), error)
        } finally {
            connection?.disconnect()
        }
    }

    private fun getJson(endpoint: String, bearerToken: String): JSONObject {
        var connection: HttpURLConnection? = null
        try {
            connection = URL(endpoint).openConnection() as HttpURLConnection
            connection!!.requestMethod = "GET"
            connection!!.connectTimeout = 15_000
            connection!!.readTimeout = 30_000
            connection!!.instanceFollowRedirects = false
            connection!!.setRequestProperty("Accept", "application/json")
            connection!!.setRequestProperty("User-Agent", userAgent())
            connection!!.setRequestProperty("Authorization", "Bearer $bearerToken")
            val status = connection!!.responseCode
            val stream = if (status in 200..299) {
                connection!!.inputStream
            } else {
                connection!!.errorStream
            }
            val responseBody = stream?.bufferedReader()?.use { it.readText() } ?: ""
            val response = parseJsonObject(responseBody, status)
            if (status !in 200..299) {
                throw IOException(response.optString("error", "Request failed with HTTP $status."))
            }
            return response
        } catch (error: UnknownHostException) {
            throw IOException(friendlyNetworkError(error), error)
        } catch (error: SocketTimeoutException) {
            throw IOException(friendlyNetworkError(error), error)
        } catch (error: SSLException) {
            throw IOException(friendlyNetworkError(error), error)
        } catch (error: java.io.FileNotFoundException) {
            throw IOException(friendlyNetworkError(error), error)
        } finally {
            connection?.disconnect()
        }
    }

    private companion object {
        const val DEFAULT_API_BASE_URL = "https://fonlock.ispflow.co.ke"
        val ALLOWED_API_HOSTS =
            setOf("fonlock.ispflow.co.ke", "fonlock.vercel.app")
    }
}
