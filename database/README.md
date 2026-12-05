# Database setup

Use SQL Server Management Studio (or `sqlcmd`) to run the scripts against the same SQL Server instance configured for the backend. In SSMS, connect to the intended SQL Server and execute each complete file (Ctrl+A, F5); do not execute only selected procedure batches.

1. Run `ddl/01-init-schema.sql` to create the schema and safely add any missing columns to an existing `HienMauDB`.
2. Run `stored-procedures/01-audit-and-events.sql`, then `02-checkin-and-medical.sql`, `03-inventory-and-vault.sql`, and `04-hospital-and-donor.sql`, in that order.
3. Optionally run `ddl/02-seed-dev.sql` for development data only. It adds users, hospitals, and events, but not donor check-ins.
4. Run `ddl/03-least-privilege-user.sql` last so the procedures and schema exist before the application permissions are granted.

The stored-procedure and permission scripts check that the active database is `HienMauDB` and stop with a clear error if it is not. Do not run `database/clean-and-seed-master.cjs` on a database whose existing data must be retained; it deletes existing rows before seeding.

When updating an existing database, run `ddl/01-init-schema.sql` first, then rerun the stored-procedure scripts and the permission script. The schema script does not delete or recreate existing tables.

The application uses `usp_` names for its custom stored procedures to avoid SQL Server's special lookup behavior for names prefixed with `sp_`. When upgrading a database that has the previous `sp_` procedures, run all four stored-procedure files in order using a SQL Server account with permission to create or alter procedures (for example, `db_owner`). The scripts create the new `usp_` procedures in `HienMauDB`; they do not delete procedures from `master` or remove the previous `dbo.sp_` procedures. The application account only needs the existing schema-level `EXECUTE` permission after deployment.
