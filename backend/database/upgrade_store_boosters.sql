-- Nâng cấp danh mục vật phẩm Boosters & Rương Bí Ẩn cho Store LexiCore
-- Chạy file này trực tiếp trên DataGrip (Aiven MySQL)

-- 1. Mở rộng ENUM type cho bảng items & thêm cột mốc thời điểm đứt chuỗi (hạn 48h khôi phục) cho wallets
SET @col_exists := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'wallets'
      AND COLUMN_NAME = 'streak_broken_at'
);
SET @sql := IF(
    @col_exists = 0,
    'ALTER TABLE wallets ADD COLUMN streak_broken_at DATETIME NULL AFTER previous_streak',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

ALTER TABLE items
MODIFY COLUMN type ENUM(
    'STREAK_FREEZE',
    'STREAK_RESTORE',
    'EXP_BOOSTER',
    'COIN_BOOSTER',
    'RANK_BOOST',
    'RANK_SHIELD',
    'MYSTERY_BOX',
    'AVATAR',
    'COVER_PHOTO'
) NOT NULL;

-- 2. Mở bán lại STREAK_FREEZE nếu đang bị ẩn (is_active = FALSE)
UPDATE items SET is_active = TRUE WHERE type = 'STREAK_FREEZE';

-- 3. Khởi tạo các vật phẩm Booster & Rương Bí Ẩn nếu chưa tồn tại trong cửa hàng
-- (Admin có thể chỉnh lại giá, mô tả và dán link ảnh PNG nền trong suốt trong Admin -> Kinh tế)

INSERT INTO
    items (
        id,
        name,
        type,
        price,
        price_type,
        description,
        is_active,
        required_level
    )
SELECT 'item_streak_freeze', 'Đóng Băng Chuỗi', 'STREAK_FREEZE', 15, 'DIAMOND', 'Vật phẩm hiếm: Khi bật sẵn, tự động đóng băng để không bị đứt chuỗi ngày học nếu bạn nghỉ 1 ngày.', TRUE, 1
FROM DUAL
WHERE
    NOT EXISTS (
        SELECT 1
        FROM items
        WHERE
            type = 'STREAK_FREEZE'
    );

INSERT INTO
    items (
        id,
        name,
        type,
        price,
        price_type,
        description,
        is_active,
        required_level
    )
SELECT 'item_streak_restore', 'Bình Khôi Phục Chuỗi', 'STREAK_RESTORE', 25, 'DIAMOND', 'Vật phẩm hiếm: Sử dụng trong 48 giờ sau khi đứt chuỗi để khôi phục và nối tiếp chuỗi ngày học cũ.', TRUE, 1
FROM DUAL
WHERE
    NOT EXISTS (
        SELECT 1
        FROM items
        WHERE
            type = 'STREAK_RESTORE'
    );

INSERT INTO
    items (
        id,
        name,
        type,
        price,
        price_type,
        description,
        is_active,
        required_level
    )
SELECT 'item_exp_booster', 'Bình Nhân Đôi EXP', 'EXP_BOOSTER', 150, 'COIN', 'Bật trước khi vào trận Đấu trường Arena để nhận x2 EXP cho trận đấu tiếp theo.', TRUE, 1
FROM DUAL
WHERE
    NOT EXISTS (
        SELECT 1
        FROM items
        WHERE
            type = 'EXP_BOOSTER'
    );

INSERT INTO
    items (
        id,
        name,
        type,
        price,
        price_type,
        description,
        is_active,
        required_level
    )
SELECT 'item_rank_boost', 'Huy Hiệu Tăng Tốc Rank', 'RANK_BOOST', 250, 'COIN', 'Bật trước trận Rank Arena: Nếu thắng sẽ nhân đôi cả điểm Rank (RP) và điểm Bảng xếp hạng (LP).', TRUE, 1
FROM DUAL
WHERE
    NOT EXISTS (
        SELECT 1
        FROM items
        WHERE
            type = 'RANK_BOOST'
    );

INSERT INTO
    items (
        id,
        name,
        type,
        price,
        price_type,
        description,
        is_active,
        required_level
    )
SELECT 'item_rank_shield', 'Khiên Bảo Vệ Rank', 'RANK_SHIELD', 220, 'COIN', 'Bật trước trận Rank Arena: Chặn mất điểm RP/LP và tránh tụt bậc nếu không may thua trận.', TRUE, 1
FROM DUAL
WHERE
    NOT EXISTS (
        SELECT 1
        FROM items
        WHERE
            type = 'RANK_SHIELD'
    );

INSERT INTO
    items (
        id,
        name,
        type,
        price,
        price_type,
        description,
        is_active,
        required_level
    )
SELECT 'item_mystery_box', 'Rương Bí Ẩn Hàng Ngày', 'MYSTERY_BOX', 180, 'COIN', 'Mở tối đa 1 lần/ngày: Ngẫu nhiên nhận 1 Booster; tỉ lệ rơi Đóng Băng & Khôi Phục tăng mạnh vào cuối tuần.', TRUE, 1
FROM DUAL
WHERE
    NOT EXISTS (
        SELECT 1
        FROM items
        WHERE
            type = 'MYSTERY_BOX'
    );

-- 4. Mẫu sẵn cho Bình x2 Coin (có thể tạo trực tiếp trong Admin -> Kinh tế khi đã có ảnh PNG, hoặc bỏ comment để chạy SQL)
INSERT INTO
    items (
        id,
        name,
        type,
        price,
        price_type,
        description,
        is_active,
        required_level
    )
SELECT 'item_coin_booster', 'Bình Nhân Đôi Coin', 'COIN_BOOSTER', 150, 'COIN', 'Bật trước khi vào trận Đấu trường Arena để nhận x2 LexiCoin cho trận đấu tiếp theo.', TRUE, 1
FROM DUAL
WHERE
    NOT EXISTS (
        SELECT 1
        FROM items
        WHERE
            type = 'COIN_BOOSTER'
    );