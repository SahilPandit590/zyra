-- Add nullable unique & indexed employeeId column
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "employeeId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "User_employeeId_key" ON "User"("employeeId");
CREATE INDEX IF NOT EXISTS "User_employeeId_idx" ON "User"("employeeId");

-- Safe non-destructive backfill for any existing EMPLOYEE accounts missing employeeId
DO $$
DECLARE
  rec RECORD;
  cleaned TEXT;
  tokens TEXT[];
  prefix TEXT;
  seq INT;
  candidate TEXT;
BEGIN
  FOR rec IN
    SELECT "id", "name"
    FROM "User"
    WHERE "role" = 'EMPLOYEE' AND "employeeId" IS NULL
    ORDER BY "createdAt" ASC, "id" ASC
  LOOP
    cleaned := UPPER(
      TRIM(
        REGEXP_REPLACE(
          REGEXP_REPLACE(COALESCE(rec."name", ''), '[''’`]', '', 'g'),
          '[^A-Za-z0-9]+',
          ' ',
          'g'
        )
      )
    );

    tokens := CASE
      WHEN cleaned = '' THEN ARRAY[]::TEXT[]
      ELSE REGEXP_SPLIT_TO_ARRAY(cleaned, '\s+')
    END;

    IF array_length(tokens, 1) IS NULL THEN
      prefix := 'EMPLOYEE-USER';
    ELSIF array_length(tokens, 1) = 1 THEN
      prefix := LEFT(tokens[1], 24) || '-USER';
    ELSE
      prefix := LEFT(tokens[1], 24) || '-' || LEFT(tokens[array_length(tokens, 1)], 24);
    END IF;

    SELECT COALESCE(
      MAX(
        (
          substring(
            "employeeId"
            FROM ('^' || regexp_replace(prefix, '([.*+?^${}()|[\]\\])', '\\\1', 'g') || '-([0-9]+)$')
          )
        )::INT
      ),
      0
    )
    INTO seq
    FROM "User"
    WHERE "employeeId" LIKE (prefix || '-%');

    LOOP
      seq := seq + 1;
      candidate := prefix || '-' || LPAD(seq::TEXT, 4, '0');
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM "User" WHERE "employeeId" = candidate
      );
    END LOOP;

    UPDATE "User"
    SET "employeeId" = candidate
    WHERE "id" = rec."id";
  END LOOP;
END $$;

-- Enforce database-level invariant: every EMPLOYEE account has an employeeId
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'User_employee_requires_employee_id_chk'
  ) THEN
    ALTER TABLE "User"
      ADD CONSTRAINT "User_employee_requires_employee_id_chk"
      CHECK (("role" <> 'EMPLOYEE') OR ("employeeId" IS NOT NULL));
  END IF;
END $$;
