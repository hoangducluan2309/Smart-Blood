# 🩸 Smart-Blood — Nền Tảng Hiến Máu Thông Minh

[![Production](https://img.shields.io/badge/Production-smartblood.click-crimson.svg)](https://smartblood.click/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Build Status](https://img.shields.io/badge/build-passing-brightgreen.svg)]()
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)]()

> Nền tảng kết nối người hiến máu, Hội Chữ Thập Đỏ, bệnh viện và ngân hàng máu theo thời gian thực nhằm tối ưu hóa quy trình tiếp nhận, xét nghiệm, lưu trữ, điều phối máu khẩn cấp (SOS) và quản lý kho máu hiếm.

---

## 📌 Tổng Quan (Overview)

**Smart-Blood** được thiết kế để giải quyết bài toán mất cân đối cung – cầu trong tiếp nhận, lưu trữ và điều phối máu. Bằng việc số hóa quy trình quản lý, hệ thống giúp:
- Theo dõi tồn kho máu theo nhóm (A, B, AB, O, Rh+, Rh-) và cảnh báo ngưỡng nguy hiểm theo thời gian thực.
- Điều phối và phát tín hiệu khẩn cấp (SOS) khi bệnh viện cần máu gấp.
- Quản lý quy trình y tế khép kín: check-in sự kiện, khám sàng lọc, lấy máu, xét nghiệm, nhập kho và xác nhận túi máu.
- Bảo mật thông tin kho máu hiếm (Zero-Trust Rare Blood Vault) và lịch sử hiến máu minh bạch.

---

## ✨ Tính Năng Nổi Bật (Key Features)

### 1. Dành cho Người hiến máu (`REGISTERED_DONOR`)
- **Đặt lịch & Check-in:** Đăng ký tham gia sự kiện hiến máu và check-in nhanh tại điểm hiến máu.
- **Cổng thông tin cá nhân:** Theo dõi lịch sử hiến máu, lượng máu đã hiến và chu kỳ hiến máu tiếp theo.

### 2. Dành cho Bệnh viện (`HOSPITAL_STAFF`)
- **Quản lý kho máu:** Theo dõi số lượng đơn vị máu, hạn dùng và xuất/nhập kho theo thời gian thực.
- **Yêu cầu khẩn cấp (SOS) & Xác nhận túi máu:** Tạo yêu cầu tiếp máu khẩn cấp và quét mã xác nhận nhận túi máu (`/app/confirm-bag`).
- **Kho máu hiếm (Vault):** Truy cập dữ liệu máu hiếm được mã hóa bảo mật.

### 3. Dành cho Hội Chữ Thập Đỏ & Quản trị viên (`RED_CROSS_STAFF`, `ADMIN`)
- **Bảng điều phối (Dispatch Dashboard):** Giám sát tồn kho, sự kiện và điều phối xe/túi máu giữa các điểm.
- **Quản lý sự kiện & Phê duyệt lịch:** Tổ chức điểm hiến máu lưu động và phê duyệt lịch hiến máu.
- **Quy trình y tế:** Quản lý sàng lọc, lấy máu và cập nhật kết quả xét nghiệm.
- **Quản trị người dùng:** Phân quyền tài khoản hệ thống (`/app/admin/users`).

---

## 🛠 Công Nghệ Sử Dụng (Tech Stack)

- **Monorepo:** `pnpm` workspaces (`@smartblood/backend`, `@smartblood/frontend`)
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router, Socket.IO Client
- **Backend:** Node.js, TypeScript (`tsx`), Express, Socket.IO, Zod, Nodemailer
- **Database:** Microsoft SQL Server (`HienMauDB`) qua `mssql`
- **DevOps & Proxy:** Docker, Docker Compose, Nginx

---

## 📂 Cấu Trúc Thư Mục (Project Structure)

```text
Smart-Blood/
├── backend/                # Backend API & Socket.IO server (cổng 4000)
│   └── src/
│       ├── config/         # Cấu hình env, SQL Server pool
│       ├── modules/        # Nghiệp vụ (auth, donor, hospital, inventory, vault, ...)
│       ├── shared/         # Logger, memory store, utilities
│       ├── sockets/        # Real-time Socket.IO handlers
│       ├── app.ts
│       └── server.ts
├── frontend/               # Web client React + Vite (cổng 5173)
│   └── src/
│       ├── components/     # UI components & layouts
│       ├── contexts/       # AuthContext
│       ├── lib/            # API client, socket, auth-routing, formatters
│       ├── pages/          # Các trang giao diện theo vai trò
│       └── types/          # TypeScript types
├── database/               # Script & bản sao lưu/seed cơ sở dữ liệu HienMauDB
├── docs/                   # Tài liệu thiết kế hệ thống
├── nginx/                  # Cấu hình Nginx reverse proxy
├── tests/                  # Kiểm thử hệ thống
├── docker-compose.yml      # Thiết lập môi trường Docker
├── .env.example            # Mẫu biến môi trường
├── pnpm-workspace.yaml
└── package.json
```

---

## 🚀 Hướng Dẫn Cài Đặt & Chạy Dự Án

### 1. Yêu cầu môi trường
- **Node.js** >= 20
- **pnpm** >= 10
- **SQL Server** (đang chạy trên cổng `1433` và đã có database `HienMauDB`)

### 2. Cài đặt dependencies
```bash
pnpm install
```

### 3. Cấu hình biến môi trường
Sao chép `.env.example` thành `.env` ở thư mục gốc và cập nhật thông tin kết nối SQL Server (`DB_SERVER`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`), JWT và SMTP:
```bash
cp .env.example .env
```

### 4. Chạy môi trường phát triển (Development)
Chạy đồng thời cả Frontend (`http://localhost:5173`) và Backend (`http://localhost:4000`):
```bash
pnpm dev
```

Hoặc chạy riêng từng phần:
```bash
pnpm dev:backend
pnpm dev:frontend
```

### 5. Các lệnh hữu ích khác
```bash
pnpm typecheck          # Kiểm tra kiểu TypeScript cho backend
pnpm build:backend      # Build backend
pnpm test               # Chạy toàn bộ test backend
pnpm test:unit          # Chạy unit test
pnpm test:integration   # Chạy integration test
pnpm test:e2e           # Chạy e2e test
```
