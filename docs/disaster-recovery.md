# Spy Game operations and PostgreSQL recovery

Run commands from the repository root on the Docker host. Use trusted archives only. Keep dumps, credentials and private keys out of Git.

## Check service health

Open [system status](https://localhost:8443/status/). The browser checks both endpoints every ten seconds while the page is open and skips overlapping checks. Use Refresh status to check immediately.

| Observation | Interpretation |
| --- | --- |
| GET /api/health returns 200 and ok | NestJS responds |
| GET /api/ready returns 200 and connected | Prisma executed SELECT 1 |
| Readiness returns the application's 503 with database unavailable | The database query failed |
| Nginx returns 502 or 504 | The upstream request failed. Database state may be unknown |
| Browser timeout or network error | The client cannot verify that check |

Docker checks PostgreSQL with pg_isready and backend readiness through the internal /ready route. Inspect services with `docker compose ps -a`. A running backup container alone proves nothing about the last dump. The page covers API and database connectivity only. Nginx must be available to serve it. Compose waits for backend health during normal startup, so an initial outage can prevent the page from starting.

## Inspect automated backups

```sh
docker compose logs --tail=30 db-backup
docker compose exec db-backup ls -lht /backups/automated/
```

The PostgreSQL 17 backup service runs scripts/backup.sh at startup. It writes a custom-format pg_dump archive under ./backups/automated using UTC filenames and restrictive permissions. It reads the archive with pg_restore into /dev/null before renaming the partial file to .dump in the same directory. Ignore any leftover .partial files.

After success it runs retention and waits 24 hours. On failure it skips retention and retries after five minutes. Check logs for cleanup warnings. The find rule -mtime +7 selects matching automated dumps at least eight full days old. Older manual archives outside this directory remain untouched.

Check the latest successful timestamp daily. Investigate missing or stale backups, DNS, credentials, permissions and disk space. Use the last verified archive if a newer one fails. A daily schedule can lose roughly a day of writes under normal conditions. Failures or downtime extend that window.

The bind mount survives container replacement but shares the host's failure risk. Keep a protected encrypted copy on separate storage, verify transfers and periodically rehearse restoration. Provision PostgreSQL roles, application secrets, TLS material and any separate file storage independently. A single database dump excludes cluster-wide roles.

## Rehearse recovery without touching the application

Choose a trusted completed dump. Substitute its actual filename below. If recovering from host loss, first retrieve the separate copy onto the replacement host. The example uses the December 9 drill archive, which will eventually expire.

Start a fresh PostgreSQL 17 instance with independent storage, no external network, no published port and a read-only backup mount. If the name already exists, stop here and identify that container before proceeding.

```sh
DUMP=backup_2026-12-09_22-10-19.dump
docker run -d --name spy-recovery-test --network none \
  -e POSTGRES_DB=recovery_test \
  -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" \
  -v "$PWD/backups/automated:/backups:ro" postgres:17
docker exec spy-recovery-test pg_isready -U postgres -d recovery_test
```

Wait for initialization to finish. Repeat the readiness check if needed. Run the restore in the same shell. Stop on any error. The transaction rolls back if restoration fails. Skipping ownership and grants allows this isolated drill to use its local postgres role.

```sh
docker exec spy-recovery-test pg_restore -U postgres -d recovery_test \
  --no-owner --no-privileges --single-transaction --exit-on-error "/backups/$DUMP"
```

Verify the exit status is zero. Inspect tables, completed migrations, constraints and representative counts. Compare with records from backup time where available. Later writes can change live counts.

```sh
docker exec -i spy-recovery-test psql -X -v ON_ERROR_STOP=1 -U postgres -d recovery_test <<'SQL'
\dt
\d room_players
SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY started_at;
SELECT (SELECT count(*) FROM users) AS users,
       (SELECT count(*) FROM rooms) AS rooms,
       (SELECT count(*) FROM sessions) AS sessions,
       (SELECT count(*) FROM chat_messages) AS messages;
SQL
```

After recording results, remove only the disposable drill container and its anonymous volume. The read-only host archive remains intact.

```sh
docker stop spy-recovery-test && docker rm -v spy-recovery-test
```

## Recover service after a real incident

1. Record incident time, stop application writes and pause retention. Preserve the original volume, remaining dumps and logs. Never run docker compose down -v during recovery.
2. Select a verified archive from before the incident. Record its timestamp and likely lost writes. If restoration fails, try an earlier copy in another empty target.
3. Provision a new persistent PostgreSQL 17 target reachable by the application. Recreate required roles and grants. Repeat the transactional restore against the explicitly selected empty replacement database. Restore as the intended owner when skipping ownership. Reapply permissions before serving traffic.
4. Repeat the checks above. Compare migration history with the intended application release. Review and apply only required pending migrations through the normal deployment process. Preserve migration history. Review restored sessions and invalidate them if necessary.
5. Point both backend and backup service at the replacement. The current Compose configuration uses db for both. Update the service mapping or both connection configurations consistently. Preserve the previous target for rollback. Start the backend and check readiness, login and a room operation before reopening writes.
6. If checks fail, keep writes paused and investigate. Revert routing only to a verified safe target. Reconcile divergent writes before any later rollback. Resume backups, confirm a fresh archive, and record recovery duration and data loss.

## Drill evidence, December 9, 2026

The backup service retried five minutes after a DNS failure and published backup_2026-12-09_22-10-19.dump at 22:10:19 UTC. The isolated restore contained 13 public tables and 10 migration records with completion timestamps. Source and restored counts matched for users (5), rooms (5), sessions (10) and chat messages (0).

room_players retained its composite primary key (roomId, userId), unique userId and cascading foreign keys to rooms and users. These checks demonstrate a usable restore for the inspected data. Full application cutover, off-host recovery and timed retention expiry were outside this drill.
