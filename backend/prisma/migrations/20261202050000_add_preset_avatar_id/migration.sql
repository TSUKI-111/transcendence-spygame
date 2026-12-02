-- Additive M3 preset-avatar storage. Existing users intentionally remain NULL.
ALTER TABLE "users"
ADD COLUMN "avatarId" INTEGER;

ALTER TABLE "users"
ADD CONSTRAINT "users_avatarId_check"
CHECK ("avatarId" IS NULL OR ("avatarId" >= 1 AND "avatarId" <= 8));
