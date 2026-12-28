#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <backup-file.sql.gz> [target-database-url]" >&2
  exit 1
fi

BACKUP_FILE="$1"
if [[ ! -f "$BACKUP_FILE" ]]; then
  echo "Error: Backup file not found: $BACKUP_FILE" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"

if [[ $# -ge 2 ]]; then
  TARGET_URL="$2"
else
  if [[ -z "${DATABASE_URL:-}" && -f "$ROOT_DIR/backend/.env" ]]; then
    set -a
    # shellcheck disable=SC1091
    source "$ROOT_DIR/backend/.env"
    set +a
  fi
  TARGET_URL="${DATABASE_URL:-}"
fi

if [[ -z "$TARGET_URL" ]]; then
  echo "Error: Target database URL is not set." >&2
  exit 1
fi

CLEAN_URL="${TARGET_URL%%\?*}"

gunzip -c "$BACKUP_FILE" | psql "$CLEAN_URL" -v ON_ERROR_STOP=1 >/dev/null
echo "Restored $BACKUP_FILE into target database."
