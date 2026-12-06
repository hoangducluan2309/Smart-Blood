# Database setup (HienMauDB - SQL Server 2019+)

Use SQL Server Management Studio (SSMS) or `sqlcmd` to initialize or restore `HienMauDB`.

## Cách 1: Cài đặt mới từ Script SQL (Khuyên dùng - tương thích mọi phiên bản SQL Server)
Chạy lần lượt các tệp theo đúng thứ tự (mỗi tệp thực thi toàn bộ bằng `Ctrl+A` -> `F5` trong SSMS):

1. `ddl/01-init-schema.sql` — Tạo CSDL `HienMauDB`, 15 bảng, Sequence và View `vw_BloodInventorySummary`.
2. `stored-procedures/01-audit-and-events.sql`, `02-checkin-and-medical.sql`, `03-inventory-and-vault.sql`, `04-hospital-and-donor.sql` — Tạo toàn bộ Stored Procedures (`usp_*`).
3. `ddl/04-seed-live-snapshot.sql` — Nạp đầy đủ toàn bộ dữ liệu mẫu/vận hành mới nhất (`Hospitals`, `Users`, `Donors`, `RareBloodVault`, `VaultUnlockRequests`, `DonationEvents`, `DonorCheckIns`, `ClinicalExams`, `ScreeningTests`, `BloodBags`, `DonationHistory`, `EmergencyRequests`, `HospitalDispatches`, `HospitalDispatchBags`, `AuditLogs`).
   *(Hoặc dùng `ddl/02-seed-dev.sql` / `node database/seed-master-data.cjs` nếu chỉ muốn khởi tạo bộ dữ liệu dev cơ bản.)*
4. `ddl/03-least-privilege-user.sql` — Cấp quyền tối thiểu cho tài khoản ứng dụng (`EXECUTE` trên Stored Procedures và `INSERT`-only trên `AuditLogs`).

## Cách 2: Phục hồi nhanh từ bản sao lưu `.bak`
- Dùng file **`HienMauDB_live_latest.bak`** (bản sao lưu SQL Server 2019 đầy đủ dữ liệu mới nhất) qua tính năng *Restore Database* trong SSMS hoặc lệnh `RESTORE DATABASE`.
- *(Bản cũ `HienMauDB_backup_before_clean.bak` được giữ lại để đối chiếu khi cần).*
