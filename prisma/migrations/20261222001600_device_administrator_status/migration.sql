ALTER TABLE "DeviceReport"
ADD COLUMN "deviceAdminActive" BOOLEAN,
ADD COLUMN "deviceAdminActivatedAt" TIMESTAMP(3),
ADD COLUMN "deviceAdminPolicies" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "deviceAdminLastEvent" TEXT;
