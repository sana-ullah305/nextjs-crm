# Data Backup & Disaster Recovery

This document describes the backup, restore, and disaster-recovery procedures
for the Odoo-inspired Next.js CRM. The CRM stores its data in PostgreSQL
(see `docs/database-postgresql.md`) and persists application files under
`uploads/` plus runtime configuration in `.env`.

## 1. Database backup

### 1.1 Full backup (schema + data)

```bash
pg_dump \
  --format=custom \
  --file=/backups/crm_$(date +%F_%H%M%S).dump \
  --dbname="$DATABASE_URL"
```

The custom format (`--format=custom`) is recommended because it supports
parallel restore and selective object restore.

### 1.2 Schema-only backup

```bash
pg_dump \
  --schema-only \
  --file=/backups/crm_schema_$(date +%F).sql \
  --dbname="$DATABASE_URL"
```

### 1.3 Automated daily backup (cron)

Add to the database host's crontab (`crontab -e`):

```cron
# Daily full backup at 02:00 UTC
0 2 * * * /usr/bin/pg_dump --format=custom --file=/backups/crm_$(date +\%F_\%H\%M\%S).dump "$DATABASE_URL" >> /var/log/crm-backup.log 2>&1
```

Ensure `/backups` exists and is writable by the cron user, and that logs are
rotated.

### 1.4 Retention policy

- Keep **30 daily** backups (rolling 30 days).
- Keep **12 monthly** backups (one per month, first of month).
- Keep **7 yearly** backups (one per year, January 1st).

A cleanup script (run weekly) removes files older than the retention window:

```bash
find /backups -name 'crm_*.dump' -mtime +30 -delete
```

Monthly/yearly snapshots should be copied to a separate `monthly/` and
`yearly/` prefix and excluded from the daily cleanup.

### 1.5 Offsite storage (S3 / GCS)

Upload each backup after creation:

```bash
# AWS S3
aws s3 cp /backups/crm_$(date +%F).dump \
  s3://crm-backups/database/$(date +%F).dump \
  --storage-class STANDARD_IA

# Google Cloud Storage
gsutil cp /backups/crm_$(date +%F).dump \
  gs://crm-backups/database/$(date +%F).dump
```

Enable bucket versioning and lifecycle rules to enforce the retention policy
at the storage layer as well.

## 2. Database restore

### 2.1 Full restore

```bash
pg_restore \
  --clean --if-exists \
  --dbname="$DATABASE_URL" \
  /backups/crm_YYYY-MM-DD_HHMMSS.dump
```

`--clean` drops existing objects before recreating them; use only on a
target database that can be overwritten.

### 2.2 Point-in-time recovery (PITR) with WAL archiving

1. Enable WAL archiving in `postgresql.conf`:

   ```conf
   wal_level = replica
   archive_mode = on
   archive_command = 'cp %p /wal_archive/%f'
   ```

2. Restart PostgreSQL and verify archiving:

   ```bash
   SELECT * FROM pg_stat_archiver;
   ```

3. Take a base backup:

   ```bash
   pg_basebackup -D /backups/base -Ft -z -P
   ```

4. To recover to a point in time, create a `recovery.conf` (or
   `postgresql.auto.conf` on PG 12+) with:

   ```conf
   restore_command = 'cp /wal_archive/%f %p'
   recovery_target_time = '2026-01-15 12:30:00 UTC'
   recovery_target_action = 'promote'
   ```

5. Start PostgreSQL; it replays WAL up to the target time, then promotes.

### 2.3 Restore integrity checklist

- [ ] Restore completed without errors.
- [ ] Row counts match the backup's recorded counts for key tables
  (`User`, `Organization`, `Contact`, `Deal`, `Activity`).
- [ ] Prisma migrations table (`_prisma_migrations`) is intact.
- [ ] Application starts and `/api/health` returns 200.
- [ ] Login with a known test account succeeds.
- [ ] Sample records render correctly in the UI.

## 3. Application backup

### 3.1 `.env` file backup

`.env` is excluded from git. Back it up manually to a secure vault (never
commit it):

```bash
cp .env /secure-vault/crm.env.$(date +%F)
```

Rotate secrets on any suspected exposure.

### 3.2 Uploaded files directory (`uploads/`)

```bash
tar -czf /backups/uploads_$(date +%F).tar.gz uploads/
```

Sync offsite:

```bash
aws s3 sync uploads/ s3://crm-backups/uploads/ --delete
```

### 3.3 Prisma migration history

Back up the `prisma/migrations/` directory alongside application code (it
is tracked in git, but also archive it with releases):

```bash
tar -czf /backups/migrations_$(date +%F).tar.gz prisma/migrations/
```

## 4. Disaster recovery runbook

### 4.1 RTO / RPO targets

- **RTO (Recovery Time Objective):** 4 hours for database, 2 hours for
  application server.
- **RPO (Recovery Point Objective):** 24 hours (daily backups); 15 minutes
  when PITR is enabled.

### 4.2 Database server failure

1. Provision a new PostgreSQL instance.
2. Restore the latest backup (`pg_restore`).
3. If PITR is enabled, replay WAL to the desired point.
4. Update `DATABASE_URL` in `.env` if the host changed.
5. Restart the application and run the integrity checklist (2.3).

### 4.3 Application server failure

1. Provision a new host with Node.js and dependencies.
2. Clone the repository and checkout the deployed commit.
3. Restore `.env` from the secure vault.
4. Restore `uploads/` from backup.
5. Run `npm ci && npm run build && npm start`.
6. Verify health endpoint and login.

### 4.4 Complete datacenter failure

1. Stand up infrastructure in the secondary region.
2. Restore the latest offsite database backup (S3/GCS).
3. Restore `uploads/` from offsite storage.
4. Restore `.env` from the secure vault.
5. Update DNS to point at the new region.
6. Run the full integrity checklist and notify stakeholders.

### 4.5 Contact escalation list (template)

| Role | Name | Contact | Escalation order |
|------|------|---------|------------------|
| On-call engineer | _TBD_ | _phone/email_ | 1 |
| Database admin | _TBD_ | _phone/email_ | 2 |
| Engineering lead | _TBD_ | _phone/email_ | 3 |
| Product owner | _TBD_ | _phone/email_ | 4 |

## 5. Testing

### 5.1 Monthly restore test procedure

1. Provision an isolated test database.
2. Restore the latest backup into it.
3. Run the integrity checklist (2.3).
4. Record results and time taken in the runbook log.
5. Destroy the test database.

### 5.2 Backup verification checksums

Generate a checksum for each backup and verify on restore:

```bash
sha256sum /backups/crm_$(date +%F).dump > /backups/crm_$(date +%F).dump.sha256
# verify
sha256sum -c /backups/crm_YYYY-MM-DD.dump.sha256
```

Store checksums alongside backups in offsite storage.
