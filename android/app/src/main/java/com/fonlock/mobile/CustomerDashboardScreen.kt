package com.fonlock.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

@Composable
fun CustomerDashboardScreen(
    accountData: JSONObject?,
    isWorking: Boolean,
    managementRestricted: Boolean,
    isDeviceOwner: Boolean,
    statusMessage: String,
    paymentPhone: String,
    onPaymentPhoneChange: (String) -> Unit,
    paymentAmount: String,
    onPaymentAmountChange: (String) -> Unit,
    paymentMessage: String,
    onRefresh: () -> Unit,
    onRequestPayment: () -> Unit,
    onDownloadAgreement: () -> Unit,
    onEmergencyCall: () -> Unit,
    onLogout: () -> Unit,
) {
    var showPayDialog by mutableStateOf(false).let { remember { it } }
    var showProfileDialog by remember { mutableStateOf(false) }
    var showFaqDialog by remember { mutableStateOf(false) }
    var selectedPayment by remember { mutableStateOf<JSONObject?>(null) }

    val customer = accountData?.optJSONObject("customer")
    val business = accountData?.optJSONObject("business")
    val agreement = accountData?.optJSONObject("agreement")
    val balance = accountData?.optJSONObject("balance")
    val nextInstalment = accountData?.optJSONObject("nextInstalment")
    val lastPayment = accountData?.optJSONObject("lastPayment")
    val device = accountData?.optJSONObject("device")
    val payments = accountData?.optJSONArray("payments") ?: JSONArray()

    val fullName = customer?.optString("fullName").orEmpty().ifBlank { "Customer" }
    val firstName = fullName.split(" ").firstOrNull().orEmpty().ifBlank { "Customer" }
    val overdueAmount = balance?.optString("overdue").orEmpty().ifBlank { "0.00" }
    val overdueCount = balance?.optInt("overdueCount") ?: 0
    val hasPendingPayment = balance?.optBoolean("hasPendingPayment") ?: false
    val outstanding = balance?.optString("outstanding").orEmpty().ifBlank { "0.00" }
    val paid = balance?.optString("paid").orEmpty().ifBlank { "0.00" }
    val financed = agreement?.optString("financedAmount").orEmpty().ifBlank { "0.00" }
    val progressPercent = (balance?.optInt("progressPercent") ?: 0).coerceIn(0, 100)
    val dailyOrInstalment = agreement?.optString("instalmentAmount").orEmpty()
        .ifBlank { nextInstalment?.optString("remainingAmount").orEmpty() }
        .ifBlank { "0" }
        .substringBefore(".")

    val deviceStatusLabel = when {
        managementRestricted -> "Restricted"
        hasPendingPayment -> "Payment Processing"
        overdueCount > 0 -> "Payment Overdue"
        nextInstalment != null -> "Payment Due"
        else -> "Active"
    }
    val deviceStatusColor = when (deviceStatusLabel) {
        "Restricted", "Payment Overdue" -> FonLockColors.Danger
        "Payment Processing", "Payment Due" -> FonLockColors.Warning
        else -> FonLockColors.Success
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FonLockColors.Background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 20.dp),
    ) {
        // Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(FonLockColors.TealAccent),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = firstName.take(1).uppercase(),
                        color = Color(0xFF042F2E),
                        fontWeight = FontWeight.Bold,
                        fontSize = 18.sp,
                    )
                }
                Spacer(modifier = Modifier.width(12.dp))
                Column {
                    Text(
                        text = "FONLOCK",
                        color = FonLockColors.LimeAccent,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.5.sp,
                    )
                    Text(
                        text = "Welcome, $firstName",
                        color = FonLockColors.TextPrimary,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = onRefresh,
                    enabled = !isWorking,
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Text(if (isWorking) "…" else "Refresh", fontSize = 12.sp)
                }
                OutlinedButton(
                    onClick = { showProfileDialog = true },
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Text("Account", fontSize = 12.sp)
                }
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        // Status pill & restriction banner
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(FonLockColors.SurfaceCard)
                .border(1.dp, FonLockColors.BorderSubtle, RoundedCornerShape(12.dp))
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .clip(CircleShape)
                        .background(deviceStatusColor),
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Device Status: $deviceStatusLabel",
                    color = FonLockColors.TextPrimary,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 13.sp,
                )
            }
            Text(
                text = agreement?.optString("agreementNumber").orEmpty(),
                color = FonLockColors.TextSecondary,
                fontSize = 12.sp,
            )
        }

        if (managementRestricted) {
            Spacer(modifier = Modifier.height(12.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color(0xFF2B1215))
                    .border(1.dp, FonLockColors.Danger, RoundedCornerShape(14.dp))
                    .padding(14.dp),
            ) {
                Text(
                    text = "Device Restricted — Payment Required",
                    color = FonLockColors.Danger,
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp,
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "An authorised financing restriction is active. Complete an M-Pesa payment below to restore normal device operation. Emergency calling remains available.",
                    color = FonLockColors.TextPrimary,
                    fontSize = 13.sp,
                )
                Spacer(modifier = Modifier.height(10.dp))
                Button(
                    onClick = onEmergencyCall,
                    colors = ButtonDefaults.buttonColors(containerColor = FonLockColors.Danger),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Emergency Call (112)", color = Color.White, fontWeight = FontWeight.Bold)
                }
            }
        }

        if (accountData == null) {
            Spacer(modifier = Modifier.height(24.dp))
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(FonLockColors.SurfaceCard)
                    .padding(32.dp),
                contentAlignment = Alignment.Center,
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator(color = FonLockColors.LimeAccent)
                    Spacer(modifier = Modifier.height(12.dp))
                    Text("Loading your financing dashboard…", color = FonLockColors.TextSecondary)
                }
            }
            return@Column
        }

        Spacer(modifier = Modifier.height(14.dp))

        // Countdown card
        CountdownCard(endsAtIso = agreement?.optString("endsAt").orEmpty())

        Spacer(modifier = Modifier.height(14.dp))

        // Prominent Daily Amount + Pay Now card
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(18.dp))
                .background(
                    Brush.horizontalGradient(
                        colors = listOf(Color(0xFFB7EB34), Color(0xFF14B8A6)),
                    ),
                )
                .padding(18.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "${agreement?.optString("frequency")?.lowercase()?.replaceFirstChar { it.uppercase() } ?: "Daily"} Amount",
                        color = Color(0xFF0B0F14),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = "KSh $dailyOrInstalment",
                        color = Color(0xFF0B0F14),
                        fontSize = 30.sp,
                        fontWeight = FontWeight.ExtraBold,
                    )
                    if (overdueCount > 0) {
                        Text(
                            text = "Overdue: KES $overdueAmount",
                            color = Color(0xFF7F1D1D),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    } else if (nextInstalment != null) {
                        Text(
                            text = "Due ${nextInstalment.optString("dueAt").take(10)}",
                            color = Color(0xFF134E4A),
                            fontSize = 12.sp,
                        )
                    }
                }
                Button(
                    onClick = {
                        if (paymentAmount.isBlank()) {
                            onPaymentAmountChange(
                                if (overdueCount > 0) overdueAmount.substringBefore(".") else dailyOrInstalment,
                            )
                        }
                        if (paymentPhone.isBlank()) {
                            onPaymentPhoneChange(customer?.optString("phone").orEmpty())
                        }
                        showPayDialog = true
                    },
                    enabled = agreement?.optString("status") == "ACTIVE" && outstanding != "0.00",
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFF0B0F14),
                        contentColor = FonLockColors.LimeAccent,
                    ),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Text("PAY NOW", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        // Payment Progress
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(FonLockColors.SurfaceCard)
                .border(1.dp, FonLockColors.BorderSubtle, RoundedCornerShape(16.dp))
                .padding(16.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Payment Progress",
                    color = FonLockColors.TextPrimary,
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp,
                )
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(FonLockColors.LimeDark)
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                ) {
                    Text(
                        text = "$progressPercent%",
                        color = FonLockColors.LimeAccent,
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp,
                    )
                }
            }
            Spacer(modifier = Modifier.height(10.dp))
            LinearProgressIndicator(
                progress = { progressPercent / 100f },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(10.dp)
                    .clip(RoundedCornerShape(6.dp)),
                color = FonLockColors.TealAccent,
                trackColor = FonLockColors.SurfaceElevated,
            )
            Spacer(modifier = Modifier.height(10.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Paid: KES $paid", color = FonLockColors.TextSecondary, fontSize = 12.sp)
                Text("Remaining: KES $outstanding", color = FonLockColors.TextPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
            Text("Total Financed: KES $financed", color = FonLockColors.TextSecondary, fontSize = 12.sp)
        }

        Spacer(modifier = Modifier.height(14.dp))

        // Last payment, Device acquired & Download Agreement
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(FonLockColors.SurfaceCard)
                .border(1.dp, FonLockColors.BorderSubtle, RoundedCornerShape(16.dp))
                .padding(16.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Last Payment:", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                Text(
                    text = if (lastPayment != null) {
                        "KES ${lastPayment.optString("amount")} (${lastPayment.optString("confirmedAt").take(10)})"
                    } else {
                        "No payments yet"
                    },
                    color = FonLockColors.TextPrimary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            Spacer(modifier = Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Device Acquired:", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                Text(
                    text = agreement?.optString("startsAt")?.take(10).orEmpty().ifBlank { "—" },
                    color = FonLockColors.TextPrimary,
                    fontSize = 13.sp,
                )
            }
            Spacer(modifier = Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Device:", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                Text(
                    text = "${device?.optString("manufacturer").orEmpty()} ${device?.optString("model").orEmpty()}",
                    color = FonLockColors.TextPrimary,
                    fontSize = 13.sp,
                )
            }
            Spacer(modifier = Modifier.height(14.dp))
            OutlinedButton(
                onClick = onDownloadAgreement,
                enabled = !isWorking,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(10.dp),
            ) {
                Text("DOWNLOAD LOAN AGREEMENT", color = FonLockColors.TextPrimary, fontWeight = FontWeight.SemiBold)
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        // Payment History
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(FonLockColors.SurfaceCard)
                .border(1.dp, FonLockColors.BorderSubtle, RoundedCornerShape(16.dp))
                .padding(16.dp),
        ) {
            Text(
                text = "Payment History",
                color = FonLockColors.TextPrimary,
                fontWeight = FontWeight.Bold,
                fontSize = 15.sp,
            )
            Spacer(modifier = Modifier.height(8.dp))
            if (payments.length() == 0) {
                Text(
                    text = "No payments recorded yet. Tap PAY NOW above to make your first M-Pesa payment.",
                    color = FonLockColors.TextSecondary,
                    fontSize = 13.sp,
                )
            } else {
                for (i in 0 until minOf(payments.length(), 10)) {
                    val item = payments.optJSONObject(i) ?: continue
                    val pStatus = item.optString("status")
                    val pColor = when (pStatus) {
                        "CONFIRMED" -> FonLockColors.Success
                        "PENDING" -> FonLockColors.Warning
                        else -> FonLockColors.Danger
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { selectedPayment = item }
                            .padding(vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text(
                                text = "KES ${item.optString("amount")}",
                                color = FonLockColors.TextPrimary,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 14.sp,
                            )
                            Text(
                                text = "${item.optString("createdAt").take(10)} • ${item.optString("receipt").takeIf { it.isNotBlank() && it != "null" } ?: "M-Pesa"}",
                                color = FonLockColors.TextSecondary,
                                fontSize = 12.sp,
                            )
                        }
                        Text(
                            text = pStatus,
                            color = pColor,
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        // Support & FAQ
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            OutlinedButton(
                onClick = { showFaqDialog = true },
                modifier = Modifier.weight(1f),
                shape = RoundedCornerShape(10.dp),
            ) {
                Text("Support & FAQ", color = FonLockColors.TextPrimary)
            }
            if (!managementRestricted) {
                OutlinedButton(
                    onClick = onLogout,
                    enabled = !isWorking,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Text("Sign out", color = FonLockColors.TextSecondary)
                }
            }
        }

        if (statusMessage.isNotBlank()) {
            Spacer(modifier = Modifier.height(12.dp))
            Text(
                text = statusMessage,
                color = FonLockColors.TextSecondary,
                fontSize = 12.sp,
            )
        }
    }

    if (showPayDialog) {
        AlertDialog(
            onDismissRequest = { if (!isWorking) showPayDialog = false },
            containerColor = FonLockColors.SurfaceCard,
            title = {
                Text("Pay with M-Pesa", color = FonLockColors.TextPrimary, fontWeight = FontWeight.Bold)
            },
            text = {
                Column {
                    if (isWorking) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            CircularProgressIndicator(color = FonLockColors.LimeAccent)
                            Spacer(modifier = Modifier.height(12.dp))
                            Text(
                                "Waiting for M-Pesa confirmation",
                                color = FonLockColors.TextPrimary,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                "Please enter your M-Pesa PIN on your phone.",
                                color = FonLockColors.TextSecondary,
                                fontSize = 13.sp,
                            )
                        }
                    } else {
                        OutlinedTextField(
                            value = paymentPhone,
                            onValueChange = onPaymentPhoneChange,
                            label = { Text("M-Pesa phone (+254...)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        OutlinedTextField(
                            value = paymentAmount,
                            onValueChange = onPaymentAmountChange,
                            label = { Text("Amount (whole KES)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    if (paymentMessage.isNotBlank()) {
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(paymentMessage, color = FonLockColors.LimeAccent, fontSize = 12.sp)
                    }
                }
            },
            confirmButton = {
                if (!isWorking) {
                    Button(
                        onClick = onRequestPayment,
                        enabled = paymentPhone.isNotBlank() && paymentAmount.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = FonLockColors.LimeAccent,
                            contentColor = Color(0xFF0B0F14),
                        ),
                    ) {
                        Text("Send STK Push", fontWeight = FontWeight.Bold)
                    }
                }
            },
            dismissButton = {
                TextButton(onClick = { showPayDialog = false }) {
                    Text("Close", color = FonLockColors.TextSecondary)
                }
            },
        )
    }

    if (showProfileDialog) {
        AlertDialog(
            onDismissRequest = { showProfileDialog = false },
            containerColor = FonLockColors.SurfaceCard,
            title = { Text("Account & Device", color = FonLockColors.TextPrimary) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Customer: $fullName", color = FonLockColors.TextPrimary, fontSize = 13.sp)
                    Text("Phone: ${customer?.optString("phone").orEmpty()}", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                    Text("Business: ${business?.optString("name").orEmpty()}", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                    Text("Agreement: ${agreement?.optString("agreementNumber").orEmpty()}", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                    Text("Device: ${device?.optString("manufacturer").orEmpty()} ${device?.optString("model").orEmpty()}", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                    device?.optString("maskedImei")?.takeIf { it.isNotBlank() && it != "null" }?.let {
                        Text("IMEI: $it", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                    }
                    Text(
                        text = if (isDeviceOwner) "Management: Android Device Owner" else "Management: Reporting mode",
                        color = FonLockColors.TealAccent,
                        fontSize = 13.sp,
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { showProfileDialog = false }) {
                    Text("Done", color = FonLockColors.LimeAccent)
                }
            },
        )
    }

    if (showFaqDialog) {
        val supportPhone = business?.optString("phone").orEmpty().ifBlank { "Contact your financing branch" }
        AlertDialog(
            onDismissRequest = { showFaqDialog = false },
            containerColor = FonLockColors.SurfaceCard,
            title = { Text("Support & FAQ", color = FonLockColors.TextPrimary) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Business Support: $supportPhone", color = FonLockColors.LimeAccent, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                    Text("How to pay: Tap PAY NOW, confirm your M-Pesa number and amount, then enter your M-Pesa PIN.", color = FonLockColors.TextSecondary, fontSize = 12.sp)
                    Text("When does restriction lift? Automatically after Safaricom confirms your payment and clears overdue instalments.", color = FonLockColors.TextSecondary, fontSize = 12.sp)
                    Text("Emergency calls: Always available via your phone dialer or the Emergency Call button.", color = FonLockColors.TextSecondary, fontSize = 12.sp)
                }
            },
            confirmButton = {
                TextButton(onClick = { showFaqDialog = false }) {
                    Text("Close", color = FonLockColors.LimeAccent)
                }
            },
        )
    }

    selectedPayment?.let { payment ->
        AlertDialog(
            onDismissRequest = { selectedPayment = null },
            containerColor = FonLockColors.SurfaceCard,
            title = { Text("Payment Details", color = FonLockColors.TextPrimary) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Amount: KES ${payment.optString("amount")}", color = FonLockColors.TextPrimary, fontWeight = FontWeight.Bold)
                    Text("Status: ${payment.optString("status")}", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                    Text("Method: ${payment.optString("provider", "MPESA")}", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                    Text("Reference: ${payment.optString("receipt").takeIf { it.isNotBlank() && it != "null" } ?: "Pending"}", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                    Text("Date: ${payment.optString("createdAt").take(19).replace("T", " ")}", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                }
            },
            confirmButton = {
                TextButton(onClick = { selectedPayment = null }) {
                    Text("Close", color = FonLockColors.LimeAccent)
                }
            },
        )
    }
}

@Composable
private fun CountdownCard(endsAtIso: String) {
    var remainingSeconds by remember(endsAtIso) { mutableLongStateOf(0L) }
    val hasValidEnd = remember(endsAtIso) {
        if (endsAtIso.isBlank() || endsAtIso == "null") {
            false
        } else {
            try {
                Instant.parse(endsAtIso)
                true
            } catch (_: Exception) {
                false
            }
        }
    }

    LaunchedEffect(endsAtIso, hasValidEnd) {
        if (!hasValidEnd) return@LaunchedEffect
        val target = Instant.parse(endsAtIso).epochSecond
        while (true) {
            val now = Instant.now().epochSecond
            remainingSeconds = maxOf(0L, target - now)
            delay(1_000L)
        }
    }

    val days = remainingSeconds / 86_400
    val hours = (remainingSeconds % 86_400) / 3_600
    val minutes = (remainingSeconds % 3_600) / 60
    val seconds = remainingSeconds % 60

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(FonLockColors.SurfaceCard)
            .border(1.dp, FonLockColors.BorderSubtle, RoundedCornerShape(16.dp))
            .padding(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = "Your device financing period",
            color = FonLockColors.TextSecondary,
            fontSize = 13.sp,
        )
        Spacer(modifier = Modifier.height(8.dp))
        if (hasValidEnd) {
            Text(
                text = "%02d : %02d : %02d : %02d".format(days, hours, minutes, seconds),
                color = FonLockColors.LimeAccent,
                fontSize = 28.sp,
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = 2.sp,
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = "DAYS    HOURS    MINUTES    SECONDS",
                color = FonLockColors.TextSecondary,
                fontSize = 10.sp,
                letterSpacing = 1.sp,
            )
        } else {
            Text(
                text = "Active Financing Plan",
                color = FonLockColors.LimeAccent,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
            )
        }
    }
}
