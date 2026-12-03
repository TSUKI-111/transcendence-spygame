#!/bin/sh
set -eu

docker compose exec -T db sh -c '
if [ "$(psql -U "$POSTGRES_USER" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '\''transcendence_test'\''")" != "1" ]; then
    createdb -U "$POSTGRES_USER" transcendence_test
fi
'

docker compose exec -T backend sh -c '
export DATABASE_URL="${TEST_DATABASE_URL:?Missing TEST_DATABASE_URL}"

node -e "if (new URL(process.env.DATABASE_URL).pathname !== \"/transcendence_test\") process.exit(1)"

npx prisma migrate deploy --config prisma7.config.ts
npx vitest run
'
