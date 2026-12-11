#!/bin/sh
set -eu

# Bind mounts hide ownership set in the image. Repair only HomeLedger's known
# storage paths, then drop privileges before starting any application command.
# An explicit docker --user is respected (the host must grant that UID access).
if [ "$(id -u)" = 0 ]; then
  storage="${DATA_DIR:-/data}"
  case "$storage" in /*) ;; *) storage="/app/$storage" ;; esac
  if [ -L "$storage" ] || [ -L "$storage/backups" ]; then
    echo "HomeLedger: DATA_DIR and its backups directory must not be symlinks for automatic permission repair. Use --user with host-managed permissions instead." >&2
    exit 1
  fi
  mkdir -p "$storage"
  storage="$(cd "$storage" && pwd -P)"
  case "$storage" in /|/app|/etc|/usr|/var|/home|/root)
    echo "HomeLedger: DATA_DIR must be a dedicated application data directory." >&2; exit 1 ;;
  esac
  mkdir -p "$storage/backups"
  if ! chown node:node "$storage" "$storage/backups" || ! chmod u+rwx "$storage" "$storage/backups"; then
    echo "HomeLedger: grant UID/GID 1000 write access to DATA_DIR and DATA_DIR/backups on the host, then run with --user 1000:1000." >&2
    exit 1
  fi
  # Do not recursively chown the host mount or follow symbolic links.
  for file in "$storage"/homeledger.db* "$storage"/smart-finance.db* "$storage"/backups/homeledger-*.db.gz; do
    if [ -f "$file" ] && [ ! -L "$file" ]; then
      chown node:node "$file"
      chmod u+rw "$file"
    fi
  done
  exec su-exec node:node "$@"
fi
exec "$@"
