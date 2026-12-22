ALTER TABLE "FinancingAgreement"
ADD COLUMN "customerAcceptedAt" TIMESTAMP(3),
ADD COLUMN "customerConsentVersion" TEXT;

CREATE TABLE "AgreementInvitation" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "agreementId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgreementInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AgreementInvitation_tokenHash_key"
ON "AgreementInvitation"("tokenHash");

CREATE INDEX "AgreementInvitation_businessId_agreementId_expiresAt_idx"
ON "AgreementInvitation"("businessId", "agreementId", "expiresAt");

ALTER TABLE "AgreementInvitation"
ADD CONSTRAINT "AgreementInvitation_businessId_fkey"
FOREIGN KEY ("businessId") REFERENCES "Business"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AgreementInvitation"
ADD CONSTRAINT "AgreementInvitation_businessId_agreementId_fkey"
FOREIGN KEY ("businessId", "agreementId")
REFERENCES "FinancingAgreement"("businessId", "id")
ON DELETE RESTRICT ON UPDATE CASCADE;
