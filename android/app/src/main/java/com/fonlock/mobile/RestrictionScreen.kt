package com.fonlock.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject

@Composable
fun RestrictionScreen(
    accountData: JSONObject?,
    isWorking: Boolean,
    paymentPhone: String,
    onPaymentPhoneChange: (String) -> Unit,
    paymentAmount: String,
    onPaymentAmountChange: (String) -> Unit,
    paymentMessage: String,
    statusMessage: String,
    onRequestPayment: () -> Unit,
    onCheckRelease: () -> Unit,
    onEmergencyCall: () -> Unit,
) {
    var showPayDialog by remember { mutableStateOf(false) }
    var showSupportDialog by remember { mutableStateOf(false) }

    val customer = accountData?.optJSONObject("customer")
    val business = accountData?.optJSONObject("business")
    val agreement = accountData?.optJSONObject("agreement")
    val balance = accountData?.optJSONObject("balance")
    val nextInstalment = accountData?.optJSONObject("nextInstalment")

    val customerName = customer?.optString("fullName").orEmpty().ifBlank { "Customer" }
    val agreementNumber = agreement?.optString("agreementNumber").orEmpty().ifBlank { "—" }
    val outstanding = balance?.optString("outstanding").orEmpty().ifBlank { "0.00" }
    val overdue = balance?.optString("overdue").orEmpty().ifBlank { "0.00" }
    val dueDate = nextInstalment?.optString("dueAt")?.take(10).orEmpty().ifBlank { "Overdue" }
    val supportPhone = business?.optString("phone").orEmpty().ifBlank { "Contact your financing branch" }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FonLockColors.Background)
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Column {
            Text(
                text = "FONLOCK",
                color = FonLockColors.LimeAccent,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 2.sp,
            )
            Spacer(modifier = Modifier.height(8.dp))
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(Color(0xFF3B1219))
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            ) {
                Text(
                    text = "DEVICE RESTRICTED",
                    color = FonLockColors.Danger,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 13.sp,
                    letterSpacing = 1.sp,
                )
            }
            Spacer(modifier = Modifier.height(14.dp))
            Text(
                text = "Your device has been temporarily restricted because your financing payment is overdue.",
                color = FonLockColors.TextPrimary,
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
                lineHeight = 24.sp,
            )
            Spacer(modifier = Modifier.height(18.dp))

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(FonLockColors.SurfaceCard)
                    .border(1.dp, FonLockColors.BorderSubtle, RoundedCornerShape(16.dp))
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                RestrictionDetailRow("Customer", customerName)
                RestrictionDetailRow("Agreement", agreementNumber)
                RestrictionDetailRow("Outstanding balance", "KSh $outstanding")
                RestrictionDetailRow("Next payment due", dueDate)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("Payment status", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                    Text(
                        text = "OVERDUE",
                        color = FonLockColors.Danger,
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 13.sp,
                    )
                }
            }

            Spacer(modifier = Modifier.height(14.dp))
            Text(
                text = "Complete an M-Pesa payment below to clear your overdue balance. Normal device access is restored automatically once payment is verified.",
                color = FonLockColors.TextSecondary,
                fontSize = 13.sp,
            )
            if (statusMessage.isNotBlank()) {
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    text = statusMessage,
                    color = FonLockColors.LimeAccent,
                    fontSize = 12.sp,
                )
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Spacer(modifier = Modifier.height(16.dp))
            Button(
                onClick = {
                    if (paymentAmount.isBlank()) {
                        val defaultAmt = if (overdue != "0.00") overdue else outstanding
                        onPaymentAmountChange(defaultAmt.substringBefore("."))
                    }
                    if (paymentPhone.isBlank()) {
                        onPaymentPhoneChange(customer?.optString("phone").orEmpty())
                    }
                    showPayDialog = true
                },
                colors = ButtonDefaults.buttonColors(
                    containerColor = FonLockColors.LimeAccent,
                    contentColor = Color(0xFF0B0F14),
                ),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp),
            ) {
                Text("PAY NOW", fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
            }
            OutlinedButton(
                onClick = onCheckRelease,
                enabled = !isWorking,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = if (isWorking) "Checking release status…" else "Check Release Status",
                    color = FonLockColors.TealAccent,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            OutlinedButton(
                onClick = { showSupportDialog = true },
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("CONTACT SUPPORT", color = FonLockColors.TextPrimary, fontWeight = FontWeight.SemiBold)
            }
            Button(
                onClick = onEmergencyCall,
                colors = ButtonDefaults.buttonColors(containerColor = FonLockColors.Danger),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("EMERGENCY CALL", color = Color.White, fontWeight = FontWeight.Bold)
            }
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
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 12.dp),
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

    if (showSupportDialog) {
        AlertDialog(
            onDismissRequest = { showSupportDialog = false },
            containerColor = FonLockColors.SurfaceCard,
            title = { Text("Customer Support", color = FonLockColors.TextPrimary) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Business: ${business?.optString("name").orEmpty()}", color = FonLockColors.TextPrimary, fontSize = 13.sp)
                    Text("Support Phone: $supportPhone", color = FonLockColors.LimeAccent, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text("Agreement: $agreementNumber", color = FonLockColors.TextSecondary, fontSize = 13.sp)
                    Text(
                        "If you have already paid or believe this restriction is in error, contact support or tap Check Release Status after payment confirmation.",
                        color = FonLockColors.TextSecondary,
                        fontSize = 12.sp,
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { showSupportDialog = false }) {
                    Text("Close", color = FonLockColors.LimeAccent)
                }
            },
        )
    }
}

@Composable
private fun RestrictionDetailRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, color = FonLockColors.TextSecondary, fontSize = 13.sp)
        Text(value, color = FonLockColors.TextPrimary, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
    }
}
