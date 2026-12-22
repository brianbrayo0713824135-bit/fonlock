CREATE TABLE "DeviceReport" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "manufacturer" TEXT,
    "model" TEXT,
    "androidVersion" TEXT,
    "androidApiLevel" INTEGER,
    "appVersion" TEXT,
    "deviceOwnerReported" BOOLEAN,
    "secureLockScreenReported" BOOLEAN,
    "storageEncryptionStatusReported" TEXT,
    "networkConnectedReported" BOOLEAN,
    "appCapabilities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeviceReport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DeviceReport_businessId_deviceId_checkedAt_idx"
ON "DeviceReport"("businessId", "deviceId", "checkedAt");

ALTER TABLE "DeviceReport"
ADD CONSTRAINT "DeviceReport_businessId_fkey"
FOREIGN KEY ("businessId") REFERENCES "Business"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "DeviceReport"
ADD CONSTRAINT "DeviceReport_businessId_deviceId_fkey"
FOREIGN KEY ("businessId", "deviceId")
REFERENCES "Device"("businessId", "id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "DeviceEnrolment"
ALTER COLUMN "consentVersion"
SET DEFAULT 'fonlock-device-reporting-v2';
