#!/usr/bin/env bash
set -euo pipefail

LABEL="${1:-snapshot}"
SAFE_LABEL="$(printf '%s' "$LABEL" | tr -cs 'A-Za-z0-9._-' '-' | sed 's/^-//;s/-$//')"
if [[ -z "$SAFE_LABEL" ]]; then
  SAFE_LABEL="snapshot"
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_DIR="${SRC_DIR:-$(cd "$SCRIPT_DIR/.." && pwd)}"
BACKUP_ROOT="${BACKUP_ROOT:-$HOME/Backups/x5-prazdnik-na-stol-backup}"
TS="$(date +%Y%m%d-%H%M%S)"
DEST_DIR="$BACKUP_ROOT/${SAFE_LABEL}-${TS}"

mkdir -p "$BACKUP_ROOT" "$DEST_DIR"

rsync -a \
  --exclude='node_modules' \
  --exclude='dist' \
  --exclude='.playwright-verify' \
  "$SRC_DIR/" "$DEST_DIR/"

FILE_COUNT="$(find "$DEST_DIR" -maxdepth 3 -type f | wc -l | tr -d ' ')"
if [[ "${FILE_COUNT:-0}" -lt 5 ]]; then
  echo "Backup verification failed: too few files ($FILE_COUNT) in $DEST_DIR" >&2
  exit 1
fi

SIZE_HR="$(du -sh "$DEST_DIR" | awk '{print $1}')"
echo "BACKUP_OK path=\"$DEST_DIR\" size=$SIZE_HR top_files=$FILE_COUNT"
