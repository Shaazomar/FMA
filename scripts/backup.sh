#!/usr/bin/env bash
# Read-only: dumps the database and uploads it. Requires pg_dump and the AWS CLI.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${BACKUP_S3_URI:?BACKUP_S3_URI is required, for example s3://bucket/backups}"

file="sams-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --file="$file" "$DATABASE_URL"
aws s3 cp "$file" "$BACKUP_S3_URI/$file" --sse AES256
rm -f "$file"
echo "Uploaded $file"
