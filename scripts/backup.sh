#!/bin/sh

set -u
umask 077

BACKUP_DIR="/backups/automated"
BACKUP_INTERVAL=86400
RETRY_INTERVAL=300

log() {
    echo "[$(date -u '+%Y-%m-%d %H:%M:%S UTC')] $*"
}

backup() {
    timestamp=$(date -u '+%Y-%m-%d_%H-%M-%S')
    file="$BACKUP_DIR/backup_$timestamp.dump"
    temporary="$file.partial"

    log "Starting PostgreSQL backup"

    mkdir -p "$BACKUP_DIR" || return 1

    if ! pg_dump -Fc -f "$temporary"; then
        log "ERROR: pg_dump failed"
        rm -f "$temporary"
        return 1
    fi

    if ! pg_restore --file=/dev/null "$temporary"; then
        log "ERROR: archive validation failed"
        rm -f "$temporary"
        return 1
    fi

    if ! mv "$temporary" "$file"; then
        log "ERROR: could not publish backup"
        rm -f "$temporary"
        return 1
    fi

    log "Backup completed: $file"

    if ! find "$BACKUP_DIR" -maxdepth 1 -type f \
        -name 'backup_*.dump' -mtime +7 -delete; then
        log "WARNING: retention cleanup failed"
    fi

    return 0
}

while true; do
    if backup; then
        log "Next backup in 24 hours"
        sleep "$BACKUP_INTERVAL"
    else
        log "Backup failed. Retrying in 5 minutes"
        sleep "$RETRY_INTERVAL"
    fi
done