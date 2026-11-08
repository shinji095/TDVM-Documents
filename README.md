# Project Civilization

Game chiến thuật xây thành theo phong cách Ministry of War: chọn một trong bốn nền văn minh
(La Mã, Ai Cập, Ba Tư, Trung Hoa), xây thành qua bốn thời đại, luyện quân, chiêu mộ anh hùng,
đánh trại NPC, cướp thành người chơi khác, lập bang hội, buôn bán và truyền đạo trên bản đồ thế giới.

| App | Công nghệ | Thư mục |
|---|---|---|
| Client | Phaser 3 + TypeScript + Vite, giao diện HTML/CSS | `apps/web-game` |
| API | NestJS + Prisma + PostgreSQL | `apps/game-api` |
| Đồ hoạ | Blender (Cycles), render bằng script | `apps/web-game/tools/blender` |

## Chạy thử

```bash
# 1. Cơ sở dữ liệu
brew install postgresql@14 && brew services start postgresql@14
createdb civilization_dev

# 2. API (http://localhost:3000/api/v1)
cd apps/game-api
cp .env.example .env          # điền DATABASE_URL, JWT_SECRET
npm install
npx prisma migrate dev
npx prisma db seed
node scripts/sync-game-config.mjs
npm run start:dev

# 3. Client (http://localhost:5173)
cd apps/web-game
npm install
npm run dev
```

Công cụ cho QA, chạy trong `apps/game-api`:

| Lệnh | Việc |
|---|---|
| `node scripts/sync-game-config.mjs` | Chép `docs/GAME_CONFIG.*.json` vào DB sau khi sửa cấu hình |
| `node scripts/toggle-fast-test.mjs on\|off\|status` | Bật/tắt cấu hình test nhanh |
| `node scripts/give-resources.mjs <email> [số lượng]` | Cấp tài nguyên cho một tài khoản |
| `node scripts/make-admin.mjs <email>` | Cấp quyền admin (trang `admin.html`) |

## Kiểm tra

```bash
cd apps/game-api && npm test && npm run lint && npm run build
cd apps/web-game && npm run build
node apps/web-game/tools/audit-assets.mjs
```

## Tính năng chính

- **Thành phố**: lưới isometric 10×10, 20 loại công trình, tường thành và cổng, bốn thời đại (Bóng tối → Phong kiến → Lâu đài → Đế chế), dân số và lòng trung thành.
- **Quân đội**: bộ binh, giáo, cung, kỵ binh ở bốn bậc, quân đặc biệt và máy công thành; hành quân trên bản đồ thế giới, đánh trại NPC, cướp phá và công thành.
- **Anh hùng**: trang bị 10 ô, HP/MP, túi thuốc, 18 kỹ năng theo bốn nhóm có cấp độ, chân dung riêng cho từng người.
- **Thế giới**: bang hội, chiến tranh vùng, tiền đồn, thương nhân, tôn giáo và đền thờ, nghiên cứu, nhiệm vụ, vật phẩm.
- **Ngôn ngữ**: tiếng Việt và tiếng Anh, đổi ở màn hình đăng nhập hoặc Quản lý → Ngôn ngữ (cách thêm câu mới: `docs/DEVELOPMENT_GUIDE.md` mục 4.7).

## Tài liệu

| Tài liệu | Nội dung |
|---|---|
| [docs/GDD.md](docs/GDD.md) | Thiết kế game |
| [docs/PROGRESSION_RULES.md](docs/PROGRESSION_RULES.md) | Luật tiến trình, chiến đấu, anh hùng, kỹ năng (bản chuẩn của các con số) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Kiến trúc hệ thống |
| [docs/API_SPEC.md](docs/API_SPEC.md) | Đặc tả REST API |
| [docs/DATABASE.md](docs/DATABASE.md) | Mô hình dữ liệu |
| [docs/DEVELOPMENT_GUIDE.md](docs/DEVELOPMENT_GUIDE.md) | Hướng dẫn phát triển |
| [docs/ART_BIBLE.md](docs/ART_BIBLE.md) | Định hướng mỹ thuật |
| [docs/ASSET_PIPELINE.md](docs/ASSET_PIPELINE.md) | Quy trình tài nguyên đồ hoạ |
| [apps/web-game/tools/blender/README.md](apps/web-game/tools/blender/README.md) | Render đồ hoạ bằng Blender |
| [apps/game-api/SETUP.md](apps/game-api/SETUP.md) | Cài đặt API chi tiết |
| `docs/GAME_CONFIG.seed.json`, `docs/GAME_CONFIG.fasttest.json` | Cấu hình game (bản thường và bản test nhanh) |

## Giao diện mới và kiểm thử hình ảnh

- Game thật: `http://localhost:5173/`.
- Toàn bộ giao diện với dữ liệu mẫu, không cần tài khoản: `http://localhost:5173/interface-review.html`.
- Hero: `/hero-review.html`; binh lính: `/soldier-review.html`; công trình: `/art-review.html`.
- Bộ phong cách, nguồn hình và kiểm tra: [docs/UI_REDESIGN.md](docs/UI_REDESIGN.md).
- Tài nguyên cũ đã dọn: [docs/ART_CLEANUP_REPORT.json](docs/ART_CLEANUP_REPORT.json).
