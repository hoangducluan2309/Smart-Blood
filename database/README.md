# Database setup

Use SQL Server Management Studio (or `sqlcmd`) to run the scripts against the same SQL Server instance configured for the backend.

1. Run `ddl/01-init-schema.sql`. It creates the schema and safely adds any missing donor check-in approval columns to an existing `HienMauDB`; existing check-ins default to `DA_DUYET`.
2. Run the scripts in `stored-procedures` in numeric order (`01` through `04`).
3. Optionally run `ddl/02-seed-dev.sql` to add development seed data. Do not use development seed data in production.

When updating an existing database, run `ddl/01-init-schema.sql` first, then rerun the stored-procedure scripts so the procedures are compiled against the updated schema. The schema script does not delete or recreate existing tables.
