import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      packageName: "com.fonlock.mobile",
      adminReceiverComponent: "com.fonlock.mobile/.FonLockAdminReceiver",
      minAndroidApiLevel: 26,
      targetAndroidApiLevel: 35,
      supportedProvisioningModes: [
        "ANDROID_ENTERPRISE_DEVICE_OWNER_QR",
        "ANDROID_ENTERPRISE_DPC_POLICY_COMPLIANCE",
        "ADB_DPC_TEST_PROVISIONING",
      ],
      ordinaryApkGrantsDeviceOwner: false,
      emergencyCallingPreserved: true,
      notes:
        "Ordinary APK installation provides reporting-only mode. Full Device Owner management requires legitimate Android Enterprise provisioning on a compatible, factory-reset or supported test device.",
    },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
