export const DEVICE_APP_CAPABILITIES = [
  "REPORTING_ONLY",
  "CUSTOMER_ACCOUNT",
  "MPESA_STK_REQUEST",
  "DEVICE_OWNER_COMMAND_ACK",
  "DEVICE_ADMINISTRATOR",
] as const;

export type DeviceAppCapability = (typeof DEVICE_APP_CAPABILITIES)[number];
export type StorageEncryptionStatus =
  | "ACTIVE"
  | "INACTIVE"
  | "UNSUPPORTED"
  | "UNKNOWN";

export type DeviceReportInput = {
  manufacturer: string | null;
  model: string | null;
  androidVersion: string | null;
  androidApiLevel: number | null;
  appVersion: string | null;
  deviceOwnerReported: boolean | null;
  secureLockScreenReported: boolean | null;
  storageEncryptionStatusReported: StorageEncryptionStatus | null;
  networkConnectedReported: boolean | null;
  appCapabilities: DeviceAppCapability[];
  deviceAdminActive: boolean | null;
  deviceAdminActivatedAt: string | null;
  deviceAdminPolicies: string[];
  deviceAdminLastEvent: string | null;
};

type OptionalText = { valid: true; value: string | null } | { valid: false };

function isDeviceAppCapability(value: unknown): value is DeviceAppCapability {
  return (
    typeof value === "string" &&
    DEVICE_APP_CAPABILITIES.some((capability) => capability === value)
  );
}

function optionalText(value: unknown, maximumLength: number): OptionalText {
  if (value === undefined || value === null) {
    return { valid: true, value: null };
  }
  if (typeof value !== "string" || value.length > maximumLength) {
    return { valid: false };
  }
  const trimmed = value.trim();
  return { valid: true, value: trimmed.length > 0 ? trimmed : null };
}

function optionalBoolean(
  value: unknown,
): { valid: true; value: boolean | null } | { valid: false } {
  if (value === undefined || value === null) {
    return { valid: true, value: null };
  }
  return typeof value === "boolean"
    ? { valid: true, value }
    : { valid: false };
}

export function parseDeviceReport(
  value: unknown,
):
  | { valid: true; report: DeviceReportInput }
  | { valid: false; error: string } {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return { valid: false, error: "Device report must be an object." };
  }

  const input = value as Record<string, unknown>;
  const manufacturer = optionalText(input.manufacturer, 80);
  const model = optionalText(input.model, 120);
  const androidVersion = optionalText(input.androidVersion, 32);
  const appVersion = optionalText(input.appVersion, 40);
  const deviceOwnerReported = optionalBoolean(input.deviceOwnerReported);
  const secureLockScreenReported = optionalBoolean(
    input.secureLockScreenReported,
  );
  const networkConnectedReported = optionalBoolean(
    input.networkConnectedReported,
  );
  const androidApiLevel =
    input.androidApiLevel === undefined || input.androidApiLevel === null
      ? null
      : input.androidApiLevel;
  const storageEncryptionStatusReported =
    input.storageEncryptionStatusReported === undefined ||
    input.storageEncryptionStatusReported === null
      ? null
      : input.storageEncryptionStatusReported;
  const appCapabilities =
    input.appCapabilities === undefined ? [] : input.appCapabilities;
  const deviceAdminActive = optionalBoolean(input.deviceAdminActive);
  const deviceAdminActivatedAt = optionalText(
    input.deviceAdminActivatedAt,
    64,
  );
  const deviceAdminPolicies =
    input.deviceAdminPolicies === undefined ? [] : input.deviceAdminPolicies;
  const deviceAdminLastEvent = optionalText(input.deviceAdminLastEvent, 64);

  if (
    !manufacturer.valid ||
    !model.valid ||
    !androidVersion.valid ||
    !appVersion.valid ||
    !deviceOwnerReported.valid ||
    !secureLockScreenReported.valid ||
    !networkConnectedReported.valid ||
    (androidApiLevel !== null &&
      (typeof androidApiLevel !== "number" ||
        !Number.isInteger(androidApiLevel) ||
        androidApiLevel < 1 ||
        androidApiLevel > 100)) ||
    (storageEncryptionStatusReported !== null &&
      storageEncryptionStatusReported !== "ACTIVE" &&
      storageEncryptionStatusReported !== "INACTIVE" &&
      storageEncryptionStatusReported !== "UNSUPPORTED" &&
      storageEncryptionStatusReported !== "UNKNOWN") ||
    !Array.isArray(appCapabilities) ||
    appCapabilities.length > DEVICE_APP_CAPABILITIES.length ||
    appCapabilities.some((capability) => !isDeviceAppCapability(capability))
    || !deviceAdminActive.valid
    || !deviceAdminActivatedAt.valid
    || !deviceAdminLastEvent.valid
    || !Array.isArray(deviceAdminPolicies)
    || deviceAdminPolicies.length > 20
    || deviceAdminPolicies.some((policy) => typeof policy !== "string" || policy.length > 64)
    || (deviceAdminActivatedAt.value !== null &&
      Number.isNaN(Date.parse(deviceAdminActivatedAt.value)))
  ) {
    return { valid: false, error: "Device report fields are invalid." };
  }

  return {
    valid: true,
    report: {
      manufacturer: manufacturer.value,
      model: model.value,
      androidVersion: androidVersion.value,
      androidApiLevel,
      appVersion: appVersion.value,
      deviceOwnerReported: deviceOwnerReported.value,
      secureLockScreenReported: secureLockScreenReported.value,
      storageEncryptionStatusReported,
      networkConnectedReported: networkConnectedReported.value,
      appCapabilities: [
        ...new Set(appCapabilities.filter(isDeviceAppCapability)),
      ],
      deviceAdminActive: deviceAdminActive.value,
      deviceAdminActivatedAt: deviceAdminActivatedAt.value,
      deviceAdminPolicies: [
        ...new Set(deviceAdminPolicies.filter((policy): policy is string => typeof policy === "string")),
      ],
      deviceAdminLastEvent: deviceAdminLastEvent.value,
    },
  };
}
