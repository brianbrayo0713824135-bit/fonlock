CREATE TYPE "InstalmentFrequency" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY');

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "FinancingAgreement"
        WHERE "frequency" NOT IN ('DAILY', 'WEEKLY', 'MONTHLY')
    ) THEN
        RAISE EXCEPTION 'FinancingAgreement contains an unsupported frequency';
    END IF;
END $$;

ALTER TABLE "FinancingAgreement"
ALTER COLUMN "frequency" TYPE "InstalmentFrequency"
USING "frequency"::"InstalmentFrequency";
