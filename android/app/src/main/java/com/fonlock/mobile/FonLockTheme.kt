package com.fonlock.mobile

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

object FonLockColors {
    val Background = Color(0xFF0B0F14)
    val SurfaceCard = Color(0xFF141A22)
    val SurfaceElevated = Color(0xFF1B232E)
    val BorderSubtle = Color(0xFF27313F)
    val LimeAccent = Color(0xFFA3E635)
    val LimeDark = Color(0xFF365314)
    val TealAccent = Color(0xFF14B8A6)
    val TextPrimary = Color(0xFFF8FAFC)
    val TextSecondary = Color(0xFF94A3B8)
    val Danger = Color(0xFFEF4444)
    val Warning = Color(0xFFF59E0B)
    val Success = Color(0xFF22C55E)
}

private val FonLockDarkScheme = darkColorScheme(
    primary = FonLockColors.TealAccent,
    onPrimary = Color(0xFF042F2E),
    secondary = FonLockColors.LimeAccent,
    onSecondary = Color(0xFF1A2E05),
    background = FonLockColors.Background,
    onBackground = FonLockColors.TextPrimary,
    surface = FonLockColors.SurfaceCard,
    onSurface = FonLockColors.TextPrimary,
    surfaceVariant = FonLockColors.SurfaceElevated,
    onSurfaceVariant = FonLockColors.TextSecondary,
    error = FonLockColors.Danger,
    onError = Color.White,
)

@Composable
fun FonLockTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = FonLockDarkScheme,
        content = content,
    )
}
