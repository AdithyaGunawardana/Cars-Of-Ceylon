-- Hardening: a Follow row inserted without an explicit status must wait for approval instead of skipping it.
-- Existing rows keep their current status; every code path in the app sets status explicitly.

-- AlterTable
ALTER TABLE "Follow" ALTER COLUMN "status" SET DEFAULT 'PENDING';
