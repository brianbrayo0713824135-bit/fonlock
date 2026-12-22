DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM (
            SELECT
                payment."businessId",
                payment."agreementId",
                SUM(payment."amount") AS "confirmedAmount"
            FROM "Payment" payment
            WHERE payment."status" = 'CONFIRMED'
            GROUP BY payment."businessId", payment."agreementId"
        ) confirmed
        LEFT JOIN (
            SELECT
                instalment."businessId",
                instalment."agreementId",
                SUM(instalment."amount") AS "scheduledAmount"
            FROM "Instalment" instalment
            WHERE instalment."status" <> 'WAIVED'::"InstalmentStatus"
            GROUP BY instalment."businessId", instalment."agreementId"
        ) scheduled
          ON scheduled."businessId" = confirmed."businessId"
         AND scheduled."agreementId" = confirmed."agreementId"
        WHERE confirmed."confirmedAmount" > COALESCE(scheduled."scheduledAmount", 0)
    ) THEN
        RAISE EXCEPTION 'Confirmed payments exceed non-waived instalments; reconcile these agreements before applying payment allocations';
    END IF;
END $$;

CREATE TABLE "PaymentAllocation" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "instalmentId" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PaymentAllocation_businessId_paymentId_instalmentId_key"
ON "PaymentAllocation"("businessId", "paymentId", "instalmentId");

CREATE UNIQUE INDEX "Instalment_businessId_id_key"
ON "Instalment"("businessId", "id");

CREATE INDEX "PaymentAllocation_businessId_instalmentId_idx"
ON "PaymentAllocation"("businessId", "instalmentId");

ALTER TABLE "PaymentAllocation"
ADD CONSTRAINT "PaymentAllocation_businessId_fkey"
FOREIGN KEY ("businessId") REFERENCES "Business"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentAllocation"
ADD CONSTRAINT "PaymentAllocation_businessId_paymentId_fkey"
FOREIGN KEY ("businessId", "paymentId") REFERENCES "Payment"("businessId", "id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentAllocation"
ADD CONSTRAINT "PaymentAllocation_businessId_instalmentId_fkey"
FOREIGN KEY ("businessId", "instalmentId") REFERENCES "Instalment"("businessId", "id")
ON DELETE RESTRICT ON UPDATE CASCADE;

WITH payment_ranges AS (
    SELECT
        payment."businessId",
        payment."id" AS "paymentId",
        payment."agreementId",
        COALESCE(payment."confirmedAt", payment."createdAt") AS "allocatedAt",
        SUM(payment."amount") OVER (
            PARTITION BY payment."businessId", payment."agreementId"
            ORDER BY COALESCE(payment."confirmedAt", payment."createdAt"), payment."createdAt", payment."id"
            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) - payment."amount" AS "rangeStart",
        SUM(payment."amount") OVER (
            PARTITION BY payment."businessId", payment."agreementId"
            ORDER BY COALESCE(payment."confirmedAt", payment."createdAt"), payment."createdAt", payment."id"
            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS "rangeEnd"
    FROM "Payment" payment
    WHERE payment."status" = 'CONFIRMED'
),
instalment_ranges AS (
    SELECT
        instalment."businessId",
        instalment."agreementId",
        instalment."id" AS "instalmentId",
        SUM(instalment."amount") OVER (
            PARTITION BY instalment."businessId", instalment."agreementId"
            ORDER BY instalment."sequence", instalment."id"
            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) - instalment."amount" AS "rangeStart",
        SUM(instalment."amount") OVER (
            PARTITION BY instalment."businessId", instalment."agreementId"
            ORDER BY instalment."sequence", instalment."id"
            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS "rangeEnd"
    FROM "Instalment" instalment
    WHERE instalment."status" <> 'WAIVED'::"InstalmentStatus"
),
allocation_overlaps AS (
    SELECT
        payment."businessId",
        payment."paymentId",
        instalment."instalmentId",
        LEAST(payment."rangeEnd", instalment."rangeEnd")
            - GREATEST(payment."rangeStart", instalment."rangeStart") AS "amount",
        payment."allocatedAt"
    FROM payment_ranges payment
    JOIN instalment_ranges instalment
      ON instalment."businessId" = payment."businessId"
     AND instalment."agreementId" = payment."agreementId"
     AND payment."rangeEnd" > instalment."rangeStart"
     AND instalment."rangeEnd" > payment."rangeStart"
)
INSERT INTO "PaymentAllocation" (
    "id",
    "businessId",
    "paymentId",
    "instalmentId",
    "amount",
    "createdAt"
)
SELECT
    gen_random_uuid(),
    allocation_source."businessId",
    allocation_source."paymentId",
    allocation_source."instalmentId",
    allocation_source."amount",
    allocation_source."allocatedAt"
FROM allocation_overlaps allocation_source
WHERE allocation_source."amount" > 0;

WITH instalment_totals AS (
    SELECT
        allocation."businessId",
        allocation."instalmentId",
        SUM(allocation."amount") AS "allocatedAmount",
        MAX(allocation."createdAt") AS "lastPaidAt"
    FROM "PaymentAllocation" allocation
    GROUP BY allocation."businessId", allocation."instalmentId"
)
UPDATE "Instalment" instalment
SET
    "status" = CASE
        WHEN total."allocatedAmount" >= instalment."amount"
            THEN 'PAID'::"InstalmentStatus"
        ELSE 'PARTIALLY_PAID'::"InstalmentStatus"
    END,
    "paidAt" = CASE
        WHEN total."allocatedAmount" >= instalment."amount"
            THEN total."lastPaidAt"
        ELSE NULL
    END
FROM instalment_totals total
WHERE instalment."businessId" = total."businessId"
  AND instalment."id" = total."instalmentId"
  AND total."allocatedAmount" > 0;
