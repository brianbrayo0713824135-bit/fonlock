ALTER TABLE "DeviceEnrolment"
ADD COLUMN "consentVersion" TEXT NOT NULL
DEFAULT 'fonlock-device-reporting-v1';
