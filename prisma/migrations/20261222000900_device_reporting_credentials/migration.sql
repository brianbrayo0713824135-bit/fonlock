CREATE TABLE "DeviceCredential" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeviceCredential_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DeviceCredential_tokenHash_key"
ON "DeviceCredential"("tokenHash");

CREATE INDEX "DeviceCredential_businessId_deviceId_revokedAt_idx"
ON "DeviceCredential"("businessId", "deviceId", "revokedAt");

ALTER TABLE "DeviceCredential"
ADD CONSTRAINT "DeviceCredential_businessId_fkey"
FOREIGN KEY ("businessId") REFERENCES "Business"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "DeviceCredential"
ADD CONSTRAINT "DeviceCredential_businessId_deviceId_fkey"
FOREIGN KEY ("businessId", "deviceId")
REFERENCES "Device"("businessId", "id")
ON DELETE RESTRICT ON UPDATE CASCADE;
