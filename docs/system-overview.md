# LEXICORE — SYSTEM OVERVIEW (Tài Liệu Hệ Thống Tổng Quan)

> Tài liệu tổng hợp kiến trúc, phân quyền, danh sách module, luồng nghiệp vụ chính và cấu trúc mã nguồn.
> Đây là điểm tra cứu nhanh đầu tiên trước khi đi sâu vào tài liệu chuyên biệt.

**Tài liệu chuyên biệt liên quan:**
- [database-architecture.md](./database-architecture.md) — Schema MySQL, MongoDB, Redis chi tiết
- [payment-subscription.md](./payment-subscription.md) — Nghiệp vụ thanh toán, bảng giá, Prorated Upgrade, Sale %, Reward Campaign, Maintenance, Email Blast
- [gamification.md](./gamification.md) — Huy hiệu Rank, danh mục Bộ Sưu Tập
- [design-system.md](./design-system.md) — Màu sắc, Dark/Light mode
- [deployment.md](./deployment.md) — Hướng dẫn triển khai Vercel + Render + Hostinger
- [dev-conventions.md](./dev-conventions.md) — Quy tắc code bắt buộc

---

## 1. TỔNG QUAN KIẾN TRÚC

- **Monorepo** với 2 thư mục chính: `backend/` và `frontend/`
- **Backend:** Node.js + Express.js + TypeScript, chạy port 5000
- **Frontend:** React + Vite + TypeScript + TailwindCSS v4, chạy port 5173
- **Database chính (quan hệ):** MySQL (Aiven Cloud) — users, wallets, gamification, payment
- **Database phụ (document):** MongoDB (Atlas) — nội dung khóa học, Creator Studio
- **Cache & Queue:** Redis (Upstash) — hàng đợi ghép trận Arena, session cache
- **File storage:** Cloudinary — ảnh vật phẩm, avatar, cover photo
- **AI:** OpenAI Whisper (speech-to-text phát âm), Google Gemini (giải thích ngữ cảnh, tóm tắt video)
- **Real-time:** Socket.IO (Arena PvP 1v1 Đấu Rank & Đấu Giao Hữu, Social/Chat namespace)
- **Email:** Resend API - Hệ thống email thông báo, biên lai, xác thực và quản trị (Module Email phân tầng Master Layout, Domain Templates và Service điều phối)
- **Payment:** SePay VietQR — cổng thanh toán cá nhân, miễn phí, webhook tự động
- **CI/CD:** Vercel (frontend, auto-deploy từ GitHub `main`) + Render (backend, auto-deploy từ GitHub `main`)

---

## 2. ROUTE PREFIX — API ENDPOINTS

```text
/api/auth                    -> Đăng ký, đăng nhập, OTP, JWT refresh, hồ sơ
/api/store                   -> Cửa hàng (Store) và Kho đồ (Inventory)
/api/gamification            -> Goals, Achievements, Collections, Leaderboard
/api/shadowing               -> Thư viện video, phân tích giọng nói AI, AI summary
/api/arena                   -> Từ vựng Arena (CRUD), Rank utilities, Hồ sơ Năng lực 6 chiều Radar (/radar-stats)
/api/payment                 -> Gói hội viên, SePay VietQR, Ví LexiCore, Webhook
/api/courses                 -> Creator/Admin quản lý khóa học
/api/v1/student/courses      -> Student học khóa học
/api/exams                   -> Module kiểm tra (Exam Builder)
/api/v1/srs                  -> Spaced Repetition System (Flashcard)
/api/admin                   -> Admin HR (Users, Creator Applications)
/api/admin/gamification      -> Admin Economy (Items, Collections, Goals, Achievements)
/api/admin/arena             -> Admin Arena (Từ vựng, Cấu hình rank)
/api/admin/packages          -> Admin Sale % (xem 21 gói kèm trạng thái sale, set/xóa sale%)
/api/admin/campaigns/reward  -> Admin Reward Campaign (tạo/bật-tắt/xóa chiến dịch quà tặng)
/api/admin/system-announcements -> Admin xem lịch sử thông báo bảo trì
/api/admin/maintenance       -> Admin bật/tắt chế độ bảo trì hệ thống
/api/admin/email-blast       -> Admin gửi email diện rộng và xem nhật ký gửi
/api/system                  -> Trạng thái bảo trì hệ thống (public, 30s cache)
/api/payment/reward-campaigns/active -> Danh sách chiến dịch quà đang hoạt động (public)
/api/payment/reward-campaign/claim   -> Nhận quà sự kiện (Coin/Diamond/Item, idempotent)
/api/upload                  -> Upload ảnh lên Cloudinary
/api/notifications           -> Thông báo in-app
/api/social                  -> Kết bạn, nhắn tin trực tiếp (DM)
/api/community               -> Bài đăng cộng đồng
/api/v1/creator              -> Creator Studio (xuất bản nội dung)
```

---

## 3. PHÂN QUYỀN (RBAC)

| Role | Quyền |
|---|---|
| `USER` | Học tập, mua/trang bị vật phẩm, PvP Arena, kết bạn, đăng bài cộng đồng |
| `CONTENT_CREATOR` | Tất cả quyền USER + tạo và xuất bản khóa học ra cộng đồng (phải được Admin duyệt) |
| `ADMIN` | Toàn quyền: duyệt Creator, khoá user, quản lý Economy, tạo chiến dịch khuyến mãi |

**Middleware bảo vệ:**
- `requireAuth` — Xác thực JWT cookie, gán `req.user`. Áp dụng cho hầu hết routes.
- `requireRole(['ADMIN'])` — Chặn nếu không phải Admin. Áp dụng cho `/api/admin/*`.
- `optionalAuth` — Gán user nếu có token, không bắt buộc (dùng cho Leaderboard, public pages).
- `checkMaintenance` — Middleware bảo trì toàn hệ thống (`backend/middlewares/checkMaintenance.ts`). Áp dụng cho toàn bộ `/api/*`. Khi hệ thống đang bảo trì (`is_maintenance = TRUE`), trả về HTTP 503 kèm thông tin thời gian kết thúc dự kiến cho tất cả client không phải Admin. Admin có thể bypass bằng JWT cookie hợp lệ. Trạng thái bảo trì được cache 30 giây trong bộ nhớ để tránh truy vấn DB ở mỗi request.

**Cơ chế Shadow Ban Creator:** Creator bị đình chỉ mất quyền tạo nội dung mới, nhưng nội dung cũ vẫn giữ nguyên để học viên đang học không bị gián đoạn.

---

## 4. MODULE ECONOMY & CỬA HÀNG

**File chính:**
- `backend/modules/economy/economy-repository.ts` — Logic mua (kèm áp `SHOP_VOUCHER`), mở Rương Bí Ẩn (rơi Booster/Voucher), trang bị, bật/tắt Booster & khôi phục chuỗi 48h
- `backend/modules/economy/voucher-service.ts` — Quản lý phát hành, khóa hàng (`FOR UPDATE`), áp dụng giảm giá (`SHOP_VOUCHER`/`PAYMENT_VOUCHER`), tự động áp Voucher khi Auto-Renew, hết hạn & tách metadata giảm giá hóa đơn
- `backend/modules/admin/gamification-admin.controller.ts` — CRUD admin
- `frontend/src/app/components/dashboard/StoreView.tsx` + `frontend/src/app/utils/itemTypeMeta.ts` + `frontend/src/app/components/shared/ItemVisual.tsx`

**API (User):**
```text
GET  /api/store/items          -> Danh sách vật phẩm (kèm is_owned, owned_quantity, discount_percent, duration_days, purchased_today)
GET  /api/store/inventory      -> Kho đồ của user (kèm trạng thái is_active cho Boosters và từng voucher ACTIVE còn hạn trong user_vouchers)
POST /api/store/buy/:itemId    -> Mua vật phẩm (hỗ trợ body { voucherId? }) hoặc mở MYSTERY_BOX (1 lần/ngày UTC+7, Transaction + Row-level Locking)
POST /api/store/equip/:itemId  -> Trang bị Avatar/Cover
POST /api/store/use/:itemId    -> Bật/tắt Boosters (STREAK_FREEZE, EXP_BOOSTER, COIN_BOOSTER, RANK_BOOST, RANK_SHIELD) hoặc dùng STREAK_RESTORE trong 48h
GET  /api/payment/my-vouchers  -> Lấy danh sách PAYMENT_VOUCHER còn hạn để áp dụng khi thanh toán VNĐ (SePay / Ví LexiCore)
```

**API (Admin — `/api/admin/gamification`):**
```text
GET/POST  /items              -> Danh sách / thêm vật phẩm
PUT       /items/:id          -> Sửa vật phẩm
PUT       /items/:id/toggle   -> Bật/Tắt is_active (Soft delete)
GET/POST  /collections        -> Danh sách / thêm bộ sưu tập
PUT/DEL   /collections/:id    -> Sửa / Xóa bộ sưu tập
GET/POST  /goals              -> Danh sách / thêm nhiệm vụ
PUT       /goals/:id/toggle   -> Bật/Tắt nhiệm vụ
GET/POST  /achievements       -> Danh sách / thêm thành tựu
PUT       /achievements/:id/toggle -> Bật/Tắt thành tựu
```

**Logic mua hàng (`purchaseItem`):**
1. Kiểm tra đã sở hữu chưa (AVATAR và COVER_PHOTO chỉ mua 1 lần)
2. `SELECT ... FOR UPDATE` chống spam click đồng thời
3. Trừ `coin_balance` hoặc `diamond_balance` trong `wallets`
4. Insert vào `user_items` (`ON DUPLICATE KEY UPDATE quantity = quantity + 1`)
5. Ghi log vào `billing_transactions`
6. Kích hoạt Gamification Events: `total_coin_spent`, `collection_completed`

---

## 5. MODULE GAMIFICATION

**File chính:**
- `backend/modules/gamification/gamification-repository.ts`
- `frontend/src/app/components/dashboard/AchievementsView.tsx` — Tab: Nhiệm vụ / Thành tựu / Bộ Sưu Tập / Bảng XH

**API (User):**
```text
GET  /api/gamification/daily-goals                      -> Nhiệm vụ hôm nay (tự tạo nếu chưa có)
POST /api/gamification/daily-goals/claim/:goalId        -> Nhận thưởng nhiệm vụ
GET  /api/gamification/achievements                     -> Toàn bộ thành tựu kèm tiến độ
GET  /api/gamification/collections                      -> Danh sách bộ sưu tập + tiến độ sở hữu
GET  /api/gamification/collections/:id/items            -> Vật phẩm trong collection (kèm is_owned, is_equipped)
GET  /api/gamification/leaderboard                      -> Top 50 theo leaderboard_point (public)
```

**Hàm cập nhật tiến độ (gọi từ các module khác):**
```ts
updateAchievementProgress(userId, metricKey, incrementValue)  // Cộng dồn
updateGoalProgress(userId, metricKey, incrementValue)          // Cộng dồn
setAchievementProgress(userId, metricKey, absoluteValue)       // Đặt tuyệt đối (chỉ tăng)
```

| Sự kiện | Metric key | Nơi gọi |
|---|---|---|
| Phân tích audio Shadowing | `shadowing_minutes_studied` | `shadowing-service.ts` |
| Mua vật phẩm | `total_coin_spent` | `economy-repository.ts` |
| Hoàn thành bộ sưu tập | `collection_completed` | `economy-repository.ts` |
| Học ngày mới | `total_active_days`, `current_streak` | `utils/streak.ts` |
| Thắng trận Arena | `arena_wins` | `arena-socket.ts` |

**Streak & Cửa sổ 48h (`backend/utils/streak.ts`):**

| Tình huống | Kết quả |
|---|---|
| Đã học hôm nay rồi (theo UTC+7) | Giữ nguyên (idempotent), `flameState = 'LIT'` |
| Hôm qua học, hôm nay chưa/vừa học tiếp | Nếu vừa học -> `current_streak += 1` (vẫn bảo toàn cửa sổ 48h `previous_streak` nếu đang chạy) |
| Bỏ 1+ ngày và có gói `ELITE` còn hạn | `current_streak += 1`, không trừ `STREAK_FREEZE` (`autoStreakImmunity`) |
| Bỏ 1+ ngày, không có `ELITE`, bật `STREAK_FREEZE` đủ bù | Trừ đúng `daysMissed` bình `STREAK_FREEZE`, giữ chuỗi và tăng tiếp |
| Bỏ 1+ ngày, không đủ Freeze (dù `is_active = TRUE` hay tắt) | Nếu `is_active = TRUE` thì trừ sạch số Freeze đang bật; sau đó lưu `previous_streak` + mốc `streak_broken_at` (hạn **48 giờ** để dùng `STREAK_RESTORE` nối tiếp), đặt `current_streak = 1` |

`longest_streak` chỉ tăng hoặc giữ nguyên, không bao giờ giảm. API `/api/auth/me` và `/api/v1/dashboard/stats` trả kèm `streak_info` (`flameState`, `canRestore`, `restorableStreak`, `projectedRestoredStreak`, `restoreExpiresAt`) để Header và Profile hiển thị đồng bộ.

**Level & EXP (`backend/utils/level.ts`):**

Công thức: EXP cần lên từ Level `n` lên `n+1` = `100 + (n - 1) * 20`

```
Level 1 -> 2: 100 EXP    Level 2 -> 3: 120 EXP    Level 5 -> 6: 180 EXP
```

`addExp(userId, expToAdd)` tự động xử lý lên cấp nhiều lần nếu EXP vượt ngưỡng.

---

## 6. MODULE SHADOWING

**File chính:**
- `backend/modules/shadowing/shadowing-service.ts`
- `frontend/src/app/components/dashboard/ShadowingView.tsx`

**API:**
```text
GET    /api/shadowing/videos              -> Thư viện video cá nhân + hệ thống kèm quota theo tier
GET    /api/shadowing/videos/:id          -> Chi tiết + danh sách segments (kiểm tra quyền sở hữu/hệ thống)
POST   /api/shadowing/check-sub           -> Kiểm tra phụ đề thủ công, cache có sẵn và hạn mức gói
POST   /api/shadowing/videos              -> Thêm video vào thư viện cá nhân (tái sử dụng cache nếu đã có)
DELETE /api/shadowing/videos/:videoId     -> Gỡ video khỏi thư viện cá nhân của user
GET    /api/shadowing/pronunciation-quota -> Lấy hạn mức số câu luyện phát âm AI còn lại trong ngày
POST   /api/shadowing/analyze/:segmentId  -> Kiểm tra quota Redis -> gửi audio -> Whisper -> chấm điểm
GET    /api/shadowing/videos/:id/summary  -> Gemini AI Summary song ngữ Anh-Việt + 10 từ cốt lõi (lazy cache)
GET/PUT /api/shadowing/notes/:videoId     -> Ghi chú cá nhân của user
POST   /api/shadowing/dictionary/explain  -> Gemini giải thích từ theo ngữ cảnh câu
```

**Flow thêm video (Personal Library + Shared Cache):**
1. `POST /check-sub` với URL YouTube (kèm `userId`): kiểm tra `youtube_id` đã có trong `shadowing_videos` chưa.
   - Nếu đã có trong kho cache: kiểm tra trùng trong `user_shadowing_videos`, hạn mức số lượng (`shadowingVideos`) và thời lượng (`shadowingVideoDurationMinutes`) theo tier (`tierLimits.ts`).
   - Nếu là video mới: kiểm tra slot trước, rồi gọi InnerTube API + oEmbed, lọc track tiếng Anh, xác nhận `kind !== 'asr'` và đối chiếu thời lượng theo tier.
2. Nếu hợp lệ, frontend tự động gọi `POST /videos`:
   - Nếu đã có cache trong `shadowing_videos`: chỉ liên kết vào `user_shadowing_videos` (0 gọi YouTube, 0 nhân bản segments, tái sử dụng `ai_summary`).
   - Nếu video mới: tải XML từ `track.baseUrl`, parse và bulk-insert vào `shadowing_videos`, `shadowing_segments` và `user_shadowing_videos` trong một transaction.

**Flow phân tích giọng nói:**
1. Frontend: `getUserMedia` + `MediaRecorder` → ghi âm → Blob → `FormData`
2. Backend: Kiểm tra quyền truy cập video + kiểm tra quota ngày trên Redis (`pronunciation:daily_count:{userId}:{YYYYMMDD}`, UTC+7; FREE: 5, STARTER: 25, PRO: 60, ELITE: 120; quá ngưỡng trả HTTP 429)
3. `multer.memoryStorage()` → buffer → Whisper API (`whisper-1`, `language: 'en'`)
4. `compareWords(referenceText, spokenText)` → `[{ text, status: 'correct'|'wrong' }]`
5. `accuracy = (correct / total) * 100` → tăng biến đếm Redis (TTL 25h) → lưu history → `updateStreak()` → cập nhật Achievement/Goal → trả về kết quả kèm `quota` mới nhất

**Quy tắc màu kết quả:**
- `accuracy >= 80%` → Xanh lá
- `50% ≤ accuracy < 80%` → Vàng
- `accuracy < 50%` → Đỏ

**Giao diện layout 60/40:**
- **60% trái:** Player YouTube (react-youtube + custom controls), khu vực thu âm
- **40% phải:** Tab Transcript tương tác (click từ → Dictionary Popup kéo thả), Tab Từ vựng Gemini, Tab Sổ tay
- Dictionary Popup: tra Wiktionary REST API + phát âm Web Speech API + giải thích ngữ cảnh Gemini

---

## 7. MODULE ARENA PvP

**File chính:**
- `backend/modules/arena/arena-socket.ts` — Engine ghép trận, xử lý real-time
- `backend/modules/arena/arena-rank.utils.ts` — 15 bậc rank, phân phối từ vựng CEFR
- `backend/modules/arena/arena-word.repository.ts` — Ngân hàng từ vựng

**Cơ chế ghép trận:**
- Hàng đợi lưu trên Redis theo cấp rank
- Ghép hai người cùng cấp hoặc gần nhau nhất
- 25 câu/trận, giới hạn 360 giây (6 phút)
- Từ vựng chọn theo `getLowerRank()` giữa hai người chơi (cân bằng độ khó)

**Điểm sau mỗi trận:**
```
Thắng: rank_point +25, leaderboard_point +25
Thua:  rank_point -20, leaderboard_point -20
Hòa:   rank_point ±0,  leaderboard_point ±0
```

Thăng bậc khi `rank_point` vượt `RANK_THRESHOLDS[currentRank]`. Giáng bậc khi về 0.
Chi tiết 15 bậc và huy hiệu → xem [gamification.md](./gamification.md)

**Nhận diện VIP Styling (PRO / ELITE):**
- Frontend sử dụng helper `frontend/src/app/utils/vipStyling.ts`: `getNameGradientClass` (Ocean Blue cho `PRO`, Royal Gold cho `ELITE`), `getVipAvatarFrameClass` (khung Avatar Lam Ngọc Sapphire cho `PRO` và Vàng Kim Hoàng Gia cho `ELITE`) và `getEliteRowHighlightClass` (làm nổi bật dòng bảng xếp hạng cho `ELITE`).
- Backend truy vấn `LEFT JOIN user_subscription` (`status = 'ACTIVE' AND expires_at > NOW()`) tại `gamification-repository.ts`, `arena.repository.ts`, `arena-socket.ts` và `community.repository.ts` để đồng bộ hiển thị trên Bảng xếp hạng toàn cầu/Arena, Matchmaking, In-Game HUD, Match Result, Hồ sơ cá nhân và Cộng đồng.

---

## 8. MODULE PAYMENT & SUBSCRIPTION

**File chính:**
- `backend/modules/payment/payment.service.ts`
- `backend/modules/payment/subscription-cron.ts`

**Luồng SePay VietQR:**
1. `POST /api/payment/sepay/init` → tạo đơn PENDING → sinh `orderCode = LC{n}` → trả QR URL
2. Frontend polling `GET /api/payment/order-status/:orderId` mỗi 4 giây
3. SePay gửi webhook POST → xác thực API Key → tìm mã `LC{n}` trong `content` → SUCCESS → kích hoạt subscription

**Luồng Ví LexiCore (nội bộ):**
- Thanh toán tức thì, không qua bên thứ ba
- Transaction ACID: trừ ví → tạo đơn SUCCESS → kích hoạt subscription

Chính sách mua/nâng cấp, bảng giá, Prorated → xem [payment-subscription.md](./payment-subscription.md)

**Đồng bộ hiển thị đặc quyền Gói Hội viên:**
- Mặt sau thẻ gói (`frontend/src/app/components/global/subscription-cards.tsx`) hiển thị tóm tắt chính xác hạn mức từng hạng (Whisper AI, Shadowing video, Rank & x2 Arena, Radar 6D, Streak Immunity, VIP Styling).
- Tab "Thông tin và chính sách" trong `SubscriptionModal.tsx` (có thể mở nhanh từ nút "So sánh quyền lợi" trên `SubscriptionView.tsx` hoặc link ở mặt sau mỗi thẻ gói) cung cấp **Bảng so sánh đặc quyền chi tiết giữa 4 hạng gói (Free / Starter / Pro / Elite)**.
- `ProfileView.tsx` tích hợp thẻ "Hồ sơ năng lực (Pro Analytics)" cho phép nhảy thẳng tới Tab "Năng lực" (`analytics`) trong `ArenaView.tsx`.

---

## 9. MODULE ADMIN PANEL

**File chính:**
- `backend/modules/admin/admin.route.ts` + `admin.controller.ts` - HR
- `backend/modules/admin/gamification-admin.route.ts` - Economy
- `backend/modules/admin/arena-admin.route.ts` - Arena
- `frontend/.../AdminHRView.tsx` + `AdminEconomyView.tsx`

**AdminHRView:**
- Duyệt / từ chối đơn xin Content Creator (tự động gửi email thông báo kết quả duyệt hoặc từ chối kèm lý do)
- Đình chỉ / kích hoạt lại Creator vi phạm (tự động gửi email thông báo đình chỉ quyền sáng tạo)
- Khoá / mở khoá tài khoản User (tự động gửi email thông báo lý do tài khoản bị vô hiệu hóa)
- Gửi thư trực tiếp: Modal gửi email trực tiếp tới người dùng theo 4 phân loại màu sắc và biểu tượng (Thông báo, Cảnh báo, Khẩn cấp, Khen thưởng) qua endpoint `POST /api/admin/users/:userId/send-email`
- Badge đơn chờ duyệt: `GET /api/admin/stats/pending`

**AdminEconomyView — Shop & Gamification (4 tab chính + tab con gạch chân):**
- Cửa hàng (Items): Lọc theo danh mục (`Tất cả`, `Avatar`, `Ảnh bìa`, `Boosters`, `Voucher`), badge màu & icon đồng bộ từ `ItemVisual.tsx`/`itemTypeMeta.ts` (có fallback icon khi URL ảnh trống hoặc lỗi), hiển thị tiền tệ `LexiCoin` / `Kim cương`, CRUD vật phẩm (11 loại `ENUM` gồm `discount_percent` và `duration_days` cho Voucher), upload ảnh Cloudinary, Modal chi tiết tự đổi khung preview theo loại (`1:1` tròn cho Avatar, `16:9` cho Ảnh bìa, `1:1` vuông cho Boosters/Voucher), Soft delete toggle
- Bộ sưu tập (Collections): CRUD collections + ẩn/hiện (`PUT /api/admin/gamification/collections/:id/toggle`)
- Nhiệm vụ (Goals): Lọc gạch chân `Hàng ngày` / `Hàng tuần`, giao diện card dùng Lucide icon động & `Zap` cho EXP, CRUD + Xóa (`DELETE`), đọc Metric Registry `GOAL` từ `GET /api/admin/gamification/metrics` và giới hạn cứng tối đa **3 nhiệm vụ `DAILY` + 3 nhiệm vụ `WEEKLY`** hoạt động đồng thời
- Thành tựu (Achievements): Lọc gạch chân 4 nhóm (`Học tập`, `Chuỗi ngày`, `Thách đấu`, `Bộ sưu tập`), CRUD + ẩn/hiện + Xóa (`DELETE`), hỗ trợ Metric Registry dài hạn (`ACHIEVEMENT`) và đồng bộ `collection_items:<collection_id>`

**AdminFinanceView — Tài chính & Hóa đơn (3 tab):**
- Đơn hàng (`GET /api/admin/finance/orders`): Bảng giao dịch VNĐ phân trang, tìm kiếm mã `LC{n}`/tên/email, lọc trạng thái & cổng thanh toán, hiển thị số tiền thực thu kèm giá gốc & giảm giá Voucher (nếu có), mở Popup hóa đơn (`GET /api/payment/invoice/:orderId`) & tải PDF/xuất CSV, duyệt kích hoạt thủ công (`POST /api/admin/finance/orders/:orderId/approve`, tự động tiêu thụ Voucher & gửi email hóa đơn PDF) hoặc hủy (`POST /api/admin/finance/orders/:orderId/cancel`) đơn `PENDING`
- Hội viên & Ví VNĐ (`GET /api/admin/finance/subscriptions`, `GET /api/admin/finance/wallets`): Theo dõi gói trả phí đang hoạt động và danh sách ví VNĐ giữ số dư; loại trừ `gateway = 'MOCK'` khỏi tổng doanh thu thật

**AdminDashboardView — Bảng điều khiển Phân tích (`GET /api/admin/dashboard?period=6m|12m`):**
- Tổng hợp số liệu đa nguồn từ MySQL và MongoDB (`Course`, `Exam`, `ExamResult`, `ExamReport`, `CardReview`, `CommunityPost`) với biểu đồ Recharts (doanh thu theo tháng tách `SEPAY`/`WALLET` và loại trừ `MOCK`, tăng trưởng user/creator, phân bổ hạng hội viên, hoạt động học tập 14 ngày đa kênh, top gói bán chạy & hàng đợi xử lý)

**Admin Campaign (Khuyến mãi) & Mock Sandbox Thanh toán:**
- Tạo chiến dịch giảm giá: chọn gói -> `sale_percent` + `sale_ends_at`
- Tạo gói trial đặc biệt: chọn tier (STARTER/PRO/ELITE) -> `duration_days` -> `available_from` -> `available_until`
- Giả lập Webhook SePay (`POST /api/payment/sepay/mock-webhook`): Chỉ hiển thị trên `QRModal` đối với tài khoản role `ADMIN` để kiểm thử toàn trình webhook IPN thật (`handleSepayWebhook`) với `gateway = 'MOCK'` mà không ảnh hưởng sổ sách doanh thu

---

## 10. MODULE EMAIL (THÔNG BÁO, BIÊN LAI & QUẢN TRỊ)

Áp dụng nguyên lý tách biệt trách nhiệm (**Separation of Concerns**) giữa Master Layout khung chuẩn, Giao diện HTML theo domain (Templates) và Hàm thực thi (Service).

**File chính:**
- `backend/modules/email/email.service.ts`: Đầu mối gửi thư duy nhất, quản lý Resend client và danh sách địa chỉ người gửi (SENDERS).
- `backend/modules/email/invoice-pdf.service.ts`: Bộ sinh file Hóa đơn PDF (`PDFKit` + font Unicode `dejavu-fonts-ttf`) đính kèm trực tiếp vào email xác nhận mọi giao dịch tiền thật thành công.
- `backend/modules/email/templates/layout.template.ts`: Master Layout bao bọc khung chuẩn cho toàn bộ email (Header logo thương hiệu LexiCore, vùng nội dung động, Footer bản quyền và liên hệ hỗ trợ).
- `backend/modules/email/templates/auth.template.ts`: Mẫu mã xác thực OTP, thông báo kích hoạt tài khoản thành công, thông báo khóa tài khoản (Banned), và mẫu thư quản trị gửi trực tiếp (Direct Message).
- `backend/modules/email/templates/billing.template.ts`: Thông báo giao dịch thành công (không đưa chi tiết tiền thật vào nội dung HTML mà đính kèm file Hóa đơn PDF + nhắc tải tại Lịch sử giao dịch), thông báo gói sắp hết hạn (3 ngày), cảnh báo tự động gia hạn thất bại do số dư ví không đủ.
- `backend/modules/email/templates/reminder.template.ts`: Thông báo nhắc học tập hàng ngày theo giờ cài đặt, cảnh báo duy trì chuỗi Streak.
- `backend/modules/email/templates/creator.template.ts`: Thông báo phê duyệt đơn Creator, thông báo từ chối đơn Creator (kèm lý do), thông báo đình chỉ quyền sáng tạo Creator.

**Danh sách Senders (Địa chỉ người gửi):**
- `AUTH`: `auth@lexicore.site` (OTP, kích hoạt tài khoản, thông báo bảo mật và khóa tài khoản)
- `BILLING`: `billing@lexicore.site` (Biên lai thanh toán SePay, thông báo gia hạn, cảnh báo số dư ví)
- `REMINDER`: `reminder@lexicore.site` (Nhắc nhở học tập hàng ngày, duy trì chuỗi Streak)
- `NO_REPLY`: `no-reply@lexicore.site` (Thông báo Creator, thông báo hệ thống, thư trực tiếp do Admin gửi)

**Bảng tổng hợp các kịch bản gửi Email:**

| Kịch bản | Người gửi | Mẫu Template | Kích hoạt bởi |
|---|---|---|---|
| Mã OTP xác minh | `AUTH` | `otpTemplate` | Đăng ký tài khoản / Quên mật khẩu |
| Kích hoạt tài khoản | `AUTH` | `accountActivatedTemplate` | Xác minh mã OTP thành công |
| Khóa tài khoản User | `AUTH` | `userBannedTemplate` | Admin khóa tài khoản tại HR View |
| Thư trực tiếp từ Admin | `NO_REPLY` | `customDirectMessageTemplate` | Admin gửi thư trực tiếp tại HR View |
| Biên lai giao dịch (+PDF) | `BILLING` | `subscriptionSuccessTemplate` | Mọi đơn tiền thật `SUCCESS` (SePay, Ví LexiCore, Auto-Renew, Duyệt tay Admin) — đính kèm `Invoice_<orderCode>.pdf` |
| Nhắc gói sắp hết hạn | `BILLING` | `subscriptionExpiryTemplate` | Cronjob 09:00 sáng (trước 72 giờ) |
| Cảnh báo gia hạn lỗi | `BILLING` | `autoRenewFailedTemplate` | Cronjob 00:05 gia hạn thất bại vì ví thiếu tiền |
| Nhắc học duy trì Streak | `REMINDER` | `studyReminderTemplate` | Notification Cronjob quét theo giờ user cài đặt |
| Duyệt đơn Creator | `NO_REPLY` | `creatorApprovedTemplate` | Admin duyệt đơn đăng ký Creator |
| Từ chối đơn Creator | `NO_REPLY` | `creatorRejectedTemplate` | Admin từ chối đơn Creator kèm lý do |
| Đình chỉ quyền Creator | `NO_REPLY` | `creatorSuspendedTemplate` | Admin đình chỉ quyền sáng tạo tại HR View |

---

## 11. TÁC VỤ NỀN ĐỊNH KỲ (CRON JOBS)

| Lịch | Tác vụ | File |
|---|---|---|
| `0 0 * * *` (00:00 ICT) | Dọn dẹp `sale_percent` hết hạn và đánh dấu `EXPIRED` cho Voucher quá hạn (`expireStaleUserVouchers`) | `subscription-cron.ts` |
| `5 0 * * *` (00:05 ICT) | Auto-renew gói hội viên qua Ví (tự chọn Voucher tốt nhất + gửi mail hóa đơn PDF), đánh dấu EXPIRED | `subscription-cron.ts` |
| `0 9 * * *` (09:00 ICT) | Gửi email + in-app nhắc gói sắp hết hạn trong 72h | `subscription-cron.ts` |
| `*/10 * * * *` (mỗi 10 phút) | Ping `/health` để tránh Render cold start | `utils/keep-alive.ts` |
| `*/10 * * * *` (mỗi 10 phút) | GitHub Actions ping từ bên ngoài (lớp dự phòng) | `.github/workflows/keep-alive.yml` |
| `* * * * *` (mỗi phút) | Kiểm tra và gửi thông báo học tập | `notification-cron.ts` |

---

## 12. CẤU TRÚC THƯ MỤC MÃ NGUỒN

```text
LexiCore/
├── backend/
│   ├── config/            # Kết nối MySQL, MongoDB, Redis
│   ├── database/          # schema.sql, upgrade_store_boosters.sql, migration_gamification_rewards.sql & migration_vouchers.sql
│   ├── errors/            # AppError class
│   ├── middlewares/       # requireAuth, requireRole, errorHandler, multer
│   ├── modules/
│   │   ├── admin/         # Dashboard Analytics, Finance (VNĐ), Shop & Gamification Admin, HR, Marketing, Campaign
│   │   ├── arena/         # Socket engine, rank utils, word repository
│   │   ├── auth/          # JWT, OTP, bcrypt, profile
│   │   ├── community/     # Bài đăng cộng đồng
│   │   ├── course/        # Khóa học (Creator + Student routes)
│   │   ├── creator/       # Creator Studio, đơn đăng ký
│   │   ├── dashboard/     # Tổng quan trang chủ
│   │   ├── economy/       # Cửa hàng, kho đồ, Voucher (voucher-service.ts), Rương bí ẩn
│   │   ├── email/         # Resend service, invoice-pdf.service.ts, Master Layout và templates (auth, creator, billing, reminder)
│   │   ├── exam/          # Exam Builder, bài kiểm tra
│   │   ├── gamification/  # Goals, Achievements, Collections, Leaderboard
│   │   ├── notification/  # In-app + email notifications
│   │   ├── payment/       # SePay, Ví LexiCore, Subscription, Campaign
│   │   ├── shadowing/     # Video library, Whisper, Gemini, notes
│   │   ├── social/        # Kết bạn, nhắn tin DM (Socket /chat)
│   │   ├── srs/           # Spaced Repetition (Flashcard)
│   │   └── upload/        # Cloudinary upload
│   ├── utils/
│   │   ├── streak.ts      # updateStreak(), getStreakStatus() (Freeze + Restore 48h)
│   │   ├── level.ts       # addExp(), calculateNewLevel()
│   │   ├── gemini.ts      # callGeminiWithRetry()
│   │   └── keep-alive.ts  # initKeepAliveCron()
│   └── server.ts          # Entry point, đăng ký routes, Socket.IO, cron init
│
├── frontend/src/app/
│   ├── components/        # Views chức năng (AdminDashboardView, AdminFinanceView, AdminEconomyView, AchievementsView...)
│   ├── features/          # Tính năng theo domain (auth, community, social)
│   ├── services/          # Axios instances, optimizeImageUrl(), getRankBadgeUrl()
│   └── utils/             # Helpers frontend (itemTypeMeta.ts, streakHelper.ts, vipStyling.ts)
│
├── report/                # Báo cáo đồ án tốt nghiệp (Chuong1..Chuong7)
└── docs/                  # Tài liệu kỹ thuật (file này đang ở đây)
```

