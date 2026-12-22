ALTER TABLE "Customer"
ADD COLUMN "passwordHash" TEXT;

CREATE TABLE "CustomerSession" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomerSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerSession_tokenHash_key"
ON "CustomerSession"("tokenHash");

CREATE INDEX "CustomerSession_businessId_customerId_expiresAt_idx"
ON "CustomerSession"("businessId", "customerId", "expiresAt");

ALTER TABLE "CustomerSession"
ADD CONSTRAINT "CustomerSession_businessId_fkey"
FOREIGN KEY ("businessId") REFERENCES "Business"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CustomerSession"
ADD CONSTRAINT "CustomerSession_business_customer_customerId_fkey"
FOREIGN KEY ("businessId", "customerId") REFERENCES "Customer"("businessId", "id")
ON DELETE CASCADE ON UPDATE CASCADE;
