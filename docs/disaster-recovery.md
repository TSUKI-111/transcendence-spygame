# Disaster Recovery and Backup Procedures

## 1. Overview

The Spy Game application uses PostgreSQL 17 with persistent
Docker volumes and automated database backups.

The recovery strategy aims to restore database structure,
application records, constraints and migration history following
data loss or database failure.

## 2. Persistent Storage

| Storage | Purpose |
|---|---|
| postgres_data | PostgreSQL database |
| avatars_data | Uploaded avatar files |
| backups/automated/ | Automated PostgreSQL archives |

Database and avatar volumes survive normal container removal.

WARNING: `make fclean` removes both persistent volumes.

PostgreSQL archives are stored in a host bind mount and survive
Docker volume deletion.

Database backups do not include uploaded avatars, TLS certificates,
environment configuration or PostgreSQL cluster-wide roles.
These require separate protection.

## 3. Health Monitoring

The system status page is available at:

https://localhost:8443/status/

| Endpoint | Purpose |
|---|---|
| /api/health | Backend liveness |
| /api/ready | Backend and database readiness |

Check the running services:

```bash
make status
```

Check application health and database connectivity:

```bash
curl -k https://localhost:8443/api/health
curl -k https://localhost:8443/api/ready
```

The `-k` option is used for the local self-signed certificate.

A failed readiness check indicates that the application cannot
currently confirm database connectivity.

An unavailable backend does not necessarily mean PostgreSQL
itself is unavailable.

## 4. Automated Backups

The dedicated `db-backup` service executes `scripts/backup.sh`.

During normal Docker Compose startup, the service waits for
PostgreSQL and backend readiness. This ensures that Prisma
migrations finish before the initial backup is created.

### Backup workflow

1. Generate a UTC timestamp.
2. Create a temporary custom-format archive using `pg_dump`.
3. Validate archive readability using `pg_restore`.
4. Rename the temporary file to its final `.dump` filename.
5. Remove expired automated archives.
6. Wait 24 hours before the next backup.

If a backup fails, the service skips retention cleanup and
retries after five minutes.

The retention rule uses `-mtime +7`, meaning matching archives
become eligible for deletion after eight full days.

An existing backup worker operates independently of the backend.
However, an unhealthy backend can prevent the worker from starting
during normal Compose initialization.

### Inspect backups

```bash
docker compose logs --tail=20 db-backup
docker compose exec db-backup ls -lht /backups/automated/
```

A running backup container does not guarantee that backups are
being created successfully.

### Inspect an archive

Replace the example filename with an existing archive.

```bash
docker compose exec db-backup pg_restore -l \
  /backups/automated/backup_2026-12-18_19-38-28.dump
```

Archive validation confirms readability, but a restoration drill
is required to verify that useful database content can be recovered.

Do not select incomplete `.partial` archives.

## 5. Database Recovery Drill

Perform the following commands from the project root.

The recovery database must remain isolated from the running
application to avoid modifying existing application data.

### Step 1 — Select a backup

List available archives:

```bash
docker compose exec db-backup ls -lht /backups/automated/
```

Select a known-good archive containing the required database
structure and records.

### Step 2 — Create an isolated PostgreSQL instance

Ensure that the container name `spy-recovery-test` is available.

```bash
docker run -d \
  --name spy-recovery-test \
  --network none \
  -e POSTGRES_DB=recovery_test \
  -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" \
  -v "$PWD/backups/automated:/backups:ro" \
  postgres:17
```

This instance uses independent database storage.

The backup directory is mounted read-only, and no network ports
are published.

### Step 3 — Check database readiness

```bash
docker exec spy-recovery-test \
  pg_isready -U postgres -d recovery_test
```

Wait until PostgreSQL accepts connections and initialization
has completed.

### Step 4 — Restore the selected archive

Replace the example filename if necessary.

```bash
docker exec spy-recovery-test pg_restore \
  -U postgres \
  -d recovery_test \
  --no-owner \
  --no-privileges \
  --single-transaction \
  --exit-on-error \
  /backups/backup_2026-12-18_19-38-28.dump
```

Check the exit status immediately:

```bash
echo $?
```

Expected result:

```text
0
```

The restoration uses a single transaction so that failures
do not leave a partially restored database.

Original ownership and privileges are skipped because the
isolated recovery instance uses its own PostgreSQL role.

### Step 5 — Verify restored tables

```bash
docker exec spy-recovery-test psql \
  -U postgres -d recovery_test -c "\dt"
```

Verify that the expected application tables are present.

### Step 6 — Verify migration history

```bash
docker exec spy-recovery-test psql \
  -U postgres -d recovery_test \
  -c 'SELECT migration_name, finished_at, rolled_back_at
      FROM _prisma_migrations ORDER BY started_at;'
```

Verify that the expected migrations completed successfully
and were not rolled back.

### Step 7 — Verify application records

```bash
docker exec spy-recovery-test psql \
  -U postgres -d recovery_test \
  -c 'SELECT
    (SELECT COUNT(*) FROM users) AS users,
    (SELECT COUNT(*) FROM sessions) AS sessions,
    (SELECT COUNT(*) FROM rooms) AS rooms,
    (SELECT COUNT(*) FROM games) AS games,
    (SELECT COUNT(*) FROM friendships) AS friendships,
    (SELECT COUNT(*) FROM chat_messages) AS messages;'
```

Compare recovered records with known data from the backup time,
when such information is available.

### Step 8 — Verify database integrity

```bash
docker exec spy-recovery-test psql \
  -U postgres -d recovery_test -c "\d room_players"
```

Verify that primary keys, unique constraints and foreign keys
are preserved.

### Step 9 — Remove the recovery environment

After completing validation:

```bash
docker stop spy-recovery-test
docker rm -v spy-recovery-test
```

This removes the disposable recovery container and its anonymous
database volume without deleting the original backup archive.

## 6. Real Incident Recovery Procedure

In case of database loss or corruption:

1. Identify the incident and stop application writes.
2. Pause automated backups and retention cleanup.
3. Preserve existing database volumes, archives and logs.
4. Select the latest verified archive from before the incident.
5. Provision a clean PostgreSQL 17 instance with persistent storage.
6. Recreate the required database roles and credentials.
7. Restore and validate the archive using the recovery procedure.
8. Restore separate application files and configuration as required.
9. Configure the backend and backup worker to use the recovered database.
10. Review migration compatibility with the application version.
11. Review restored sessions and invalidate them when necessary.
12. Start the application and verify readiness and functionality.
13. Resume traffic and automated backups after successful validation.

If recovery fails, keep application writes paused and investigate
or restore another verified archive into a clean database.

Do not overwrite the original database volume before validating
the replacement.

## 7. Recovery Objectives

### Recovery Point Objective (RPO)

The normal daily backup schedule provides an approximate
24-hour recovery point objective.

Database changes made after the last successful backup may be lost.

Backup failures or prolonged downtime can increase this period.

### Recovery Time Objective (RTO)

RTO represents the target duration required to restore data,
validate integrity and return the application to service.

No guaranteed recovery time has been established.

### Limitations

- Local archives remain vulnerable to physical host failure.
- Database backups do not protect uploaded avatar files.
- Off-host backups require separate protected storage.
- Backup readability does not guarantee complete application recovery.
- Production cutover has not been tested as part of the isolated drill.

## 8. Recovery Drill Results — December 18, 2026

### Startup Ordering Verification

A fresh installation initially produced a valid but incomplete
918-byte archive because the backup worker started before
Prisma migrations finished.

The Docker Compose dependencies were corrected to require
backend readiness before starting the backup worker.

A subsequent isolated fresh installation successfully
produced a 44 KB archive containing all 13 expected tables.

### Restoration Verification

The following populated archive was restored:

```text
backup_2026-12-18_19-38-28.dump
```

| Verification | Result |
|---|---|
| Transactional restoration | Successful |
| Restore exit status | 0 |
| Recovered public tables | 13 |
| Completed Prisma migrations | 12 |
| Users | 6 |
| Sessions | 3 |
| Rooms | 5 |
| Games | 5 |
| Friendships | 0 |
| Chat messages | 0 |
| Inspected primary and foreign keys | Preserved |
| Inspected unique constraints | Preserved |
| Inspected cascading deletion rules | Preserved |

The recovery was performed in an isolated PostgreSQL 17
container without modifying the running application database.

This drill confirms successful PostgreSQL restoration and
preservation of the inspected database structure and records.

Full application cutover, avatar recovery and off-host recovery
were outside the scope of this drill.