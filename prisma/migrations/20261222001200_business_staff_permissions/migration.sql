ALTER TABLE "User"
  ADD COLUMN "fullName" TEXT,
  ADD COLUMN "jobTitle" TEXT,
  ADD COLUMN "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD CONSTRAINT "User_permissions_allowed" CHECK (
    "permissions" <@ ARRAY[
      'dashboard.view',
      'customers.read',
      'customers.write',
      'devices.read',
      'devices.write',
      'agreements.read',
      'agreements.write',
      'payments.read',
      'payments.write',
      'reports.export',
      'business.settings'
    ]::TEXT[]
  );

UPDATE "User"
SET "permissions" = ARRAY[
  'dashboard.view',
  'customers.read',
  'customers.write',
  'devices.read',
  'devices.write',
  'agreements.read',
  'agreements.write',
  'payments.read',
  'payments.write',
  'reports.export'
]::TEXT[]
WHERE "role" = 'BUSINESS_STAFF';
