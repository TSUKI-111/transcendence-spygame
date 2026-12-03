BEGIN;

-- Case-insensitive uniqueness using the database's
-- default collation (expected: en_US.utf8, libc).
CREATE UNIQUE INDEX "users_display_name_normalized_key"
ON "users" (LOWER("displayName"));

-- Require between 3 and 20 Unicode code points.
ALTER TABLE "users"
ADD CONSTRAINT "users_display_name_length_check"
CHECK (
    CHAR_LENGTH("displayName") BETWEEN 3 AND 20
);

-- Require Unicode NFC-normalized storage.
ALTER TABLE "users"
ADD CONSTRAINT "users_display_name_nfc_check"
CHECK (
    "displayName" IS NFC NORMALIZED
);

-- Require trimmed storage matching JavaScript .trim().
ALTER TABLE "users"
ADD CONSTRAINT "users_display_name_trimmed_check"
CHECK (
    "displayName" = BTRIM(
        "displayName",
        U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'
    )
);

COMMIT;