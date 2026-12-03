#!/bin/sh
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  echo "[TrackWise] ERROR: DATABASE_URL is not set." >&2
  exit 1
fi

echo "[TrackWise] Applying Prisma database migrations..."
npx --no-install prisma migrate deploy

echo "[TrackWise] Starting TrackWise backend server..."
exec node dist/main.js
