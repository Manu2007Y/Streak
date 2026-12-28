#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"

if [[ -z "${DATABASE_URL:-}" && -f "$ROOT_DIR/backend/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/backend/.env"
  set +a
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "Error: DATABASE_URL is not set." >&2
  exit 1
fi

# Strip Prisma-specific ?schema= query param for pg_dump
CLEAN_URL="${DATABASE_URL%%\?*}"

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%d_%H%M%S)"
OUT_FILE="$BACKUP_DIR/streak_${STAMP}.sql.gz"

pg_dump "$CLEAN_URL" --no-owner --no-acl | gzip > "$OUT_FILE"
echo "Backup written to $OUT_FILE"
