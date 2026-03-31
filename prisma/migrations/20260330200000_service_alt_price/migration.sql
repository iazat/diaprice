-- Explicit alternative price from source (e.g. permanent-client column), not derived from official by coefficient.
ALTER TABLE "Service" ADD COLUMN IF NOT EXISTS "altPrice" DOUBLE PRECISION;
