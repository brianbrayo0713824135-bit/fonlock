ALTER TABLE "Payment"
ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'MPESA',
ADD COLUMN "idempotencyKey" TEXT,
ADD COLUMN "payerPhone" TEXT,
ADD COLUMN "providerRequestId" TEXT,
ADD COLUMN "checkoutRequestId" TEXT,
ADD COLUMN "callbackSecretHash" TEXT;

CREATE UNIQUE INDEX "Payment_businessId_idempotencyKey_key" ON "Payment"("businessId", "idempotencyKey");
CREATE UNIQUE INDEX "Payment_checkoutRequestId_key" ON "Payment"("checkoutRequestId");
CREATE UNIQUE INDEX "Payment_callbackSecretHash_key" ON "Payment"("callbackSecretHash");
