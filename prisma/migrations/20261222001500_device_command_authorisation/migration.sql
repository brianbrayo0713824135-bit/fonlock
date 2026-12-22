ALTER TABLE "DeviceCommand"
ADD COLUMN "agreementId" UUID,
ADD COLUMN "nonce" TEXT,
ADD COLUMN "reason" TEXT,
ADD COLUMN "signature" TEXT;

UPDATE "DeviceCommand"
SET "nonce" = md5(random()::text || clock_timestamp()::text || "id"::text)
WHERE "nonce" IS NULL;

ALTER TABLE "DeviceCommand"
ALTER COLUMN "nonce" SET NOT NULL;

ALTER TABLE "DeviceCommandResult"
ADD COLUMN "deviceOwnerReported" BOOLEAN;
