#!/usr/bin/env bash
set -euo pipefail
BASE=${VITASIM_BASE:-/opt/vitasim}; DATA="$BASE/data"; DEST="$DATA/backups/full"
mkdir -p "$DEST"; TS=$(date +%Y%m%d-%H%M%S); OUT="$DEST/vitasim-data-$TS.tar.gz"
tar --exclude='./backups/full' -C "$DATA" -czf "$OUT" .
find "$DEST" -type f -name 'vitasim-data-*.tar.gz' -printf '%T@ %p\n' | sort -nr | tail -n +11 | cut -d' ' -f2- | xargs -r rm -f
echo "$OUT"
