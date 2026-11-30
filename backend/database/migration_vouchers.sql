-- Nâng cấp hệ thống Voucher (Voucher Cửa Hàng & Voucher Thanh Toán VNĐ có hạn sử dụng + Auto-Renew)
-- Chạy file này trực tiếp trên DataGrip (Aiven MySQL)

-- 1. Thêm cột discount_percent và duration_days vào bảng items nếu chưa có
SET
    @col_discount_exists := (
        SELECT COUNT(*)
        FROM information_schema.COLUMNS
        WHERE
            TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'items'
            AND COLUMN_NAME = 'discount_percent'
    );

SET
    @sql_discount := IF(
        @col_discount_exists = 0,
        'ALTER TABLE items ADD COLUMN discount_percent TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER required_level',
        'SELECT 1'
    );

PREPARE stmt_discount FROM @sql_discount;

EXECUTE stmt_discount;

DEALLOCATE PREPARE stmt_discount;

SET
    @col_duration_exists := (
        SELECT COUNT(*)
        FROM information_schema.COLUMNS
        WHERE
            TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'items'
            AND COLUMN_NAME = 'duration_days'
    );

SET
    @sql_duration := IF(
        @col_duration_exists = 0,
        'ALTER TABLE items ADD COLUMN duration_days INT UNSIGNED NOT NULL DEFAULT 14 AFTER discount_percent',
        'SELECT 1'
    );

PREPARE stmt_duration FROM @sql_duration;

EXECUTE stmt_duration;

DEALLOCATE PREPARE stmt_duration;

-- 2. Mở rộng ENUM type cho bảng items để hỗ trợ SHOP_VOUCHER và PAYMENT_VOUCHER
ALTER TABLE items
MODIFY COLUMN type ENUM(
    'STREAK_FREEZE',
    'STREAK_RESTORE',
    'EXP_BOOSTER',
    'COIN_BOOSTER',
    'RANK_BOOST',
    'RANK_SHIELD',
    'MYSTERY_BOX',
    'SHOP_VOUCHER',
    'PAYMENT_VOUCHER',
    'AVATAR',
    'COVER_PHOTO'
) NOT NULL;

-- 3. Tạo bảng user_vouchers để quản lý từng voucher sở hữu và thời hạn sử dụng riêng
CREATE TABLE IF NOT EXISTS user_vouchers (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    item_id VARCHAR(36) NOT NULL,
    voucher_type ENUM(
        'SHOP_VOUCHER',
        'PAYMENT_VOUCHER'
    ) NOT NULL,
    discount_percent TINYINT UNSIGNED NOT NULL,
    source ENUM(
        'STORE',
        'MYSTERY_BOX',
        'EVENT_CAMPAIGN',
        'RANK_REWARD',
        'ADMIN_GIFT'
    ) NOT NULL DEFAULT 'STORE',
    status ENUM('ACTIVE', 'USED', 'EXPIRED') NOT NULL DEFAULT 'ACTIVE',
    expires_at DATETIME NOT NULL,
    used_at DATETIME NULL,
    used_reference_id VARCHAR(64) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_user_vouchers_lookup (
        user_id,
        voucher_type,
        status,
        expires_at
    ),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE CASCADE
);

-- 4. Khởi tạo bộ Voucher mẫu trong Cửa hàng (Admin có thể chỉnh giá, %, HSD, ảnh Cloudinary hoặc bật/tắt trong Admin -> Kinh tế)
INSERT IGNORE INTO
    items (
        id,
        name,
        type,
        price,
        price_type,
        description,
        image_url,
        is_active,
        required_level,
        discount_percent,
        duration_days
    )
VALUES (
        'item_voucher_shop_10',
        'Voucher 10% Cửa Hàng',
        'SHOP_VOUCHER',
        120,
        'COIN',
        'Giảm 10% giá Coin hoặc Kim cương khi mua vật phẩm trong Store (trừ Voucher & Rương).',
        NULL,
        TRUE,
        1,
        10,
        14
    ),
    (
        'item_voucher_shop_20',
        'Voucher 20% Cửa Hàng',
        'SHOP_VOUCHER',
        260,
        'COIN',
        'Giảm 20% giá Coin hoặc Kim cương khi mua vật phẩm trong Store (trừ Voucher & Rương).',
        NULL,
        TRUE,
        1,
        20,
        14
    ),
    (
        'item_voucher_shop_30',
        'Voucher 30% Cửa Hàng',
        'SHOP_VOUCHER',
        15,
        'DIAMOND',
        'Giảm 30% giá Coin hoặc Kim cương cho 1 lượt mua vật phẩm trong Store.',
        NULL,
        TRUE,
        1,
        30,
        7
    ),
    (
        'item_voucher_pay_10',
        'Voucher 10% Thanh Toán',
        'PAYMENT_VOUCHER',
        25,
        'DIAMOND',
        'Giảm 10% đơn gói Hội viên hoặc gói nạp VNĐ (tự động áp dụng khi Auto-Renew).',
        NULL,
        TRUE,
        1,
        10,
        14
    ),
    (
        'item_voucher_pay_20',
        'Voucher 20% Thanh Toán',
        'PAYMENT_VOUCHER',
        55,
        'DIAMOND',
        'Giảm 20% đơn gói Hội viên hoặc gói nạp VNĐ (tự động áp dụng khi Auto-Renew).',
        NULL,
        TRUE,
        1,
        20,
        14
    ),
    (
        'item_voucher_pay_30',
        'Voucher 30% Thanh Toán',
        'PAYMENT_VOUCHER',
        90,
        'DIAMOND',
        'Voucher hiếm: Giảm 30% đơn gói Hội viên hoặc gói nạp VNĐ (tự áp dụng khi Auto-Renew).',
        NULL,
        TRUE,
        1,
        30,
        7
    );

-- Dọn đường dẫn ảnh local cũ nếu đã dời ảnh lên Cloudinary (không ảnh hưởng URL Cloudinary https://)
UPDATE items
SET
    image_url = NULL
WHERE
    image_url IN (
        '/assets/items/item_shop_voucher.jpg',
        '/assets/items/item_payment_voucher.jpg'
    );

-- Đồng bộ tên ngắn gọn cho Voucher (bỏ chữ "Giảm") và tên Tiếng Việt game hóa cho vật phẩm tiện ích (giữ nguyên Avatar & Ảnh bìa)
UPDATE items
SET
    name = CASE id
        WHEN 'item_voucher_shop_10' THEN 'Voucher 10% Cửa Hàng'
        WHEN 'item_voucher_shop_20' THEN 'Voucher 20% Cửa Hàng'
        WHEN 'item_voucher_shop_30' THEN 'Voucher 30% Cửa Hàng'
        WHEN 'item_voucher_pay_10' THEN 'Voucher 10% Thanh Toán'
        WHEN 'item_voucher_pay_20' THEN 'Voucher 20% Thanh Toán'
        WHEN 'item_voucher_pay_30' THEN 'Voucher 30% Thanh Toán'
        ELSE name
    END
WHERE
    id IN (
        'item_voucher_shop_10',
        'item_voucher_shop_20',
        'item_voucher_shop_30',
        'item_voucher_pay_10',
        'item_voucher_pay_20',
        'item_voucher_pay_30'
    );

UPDATE items
SET
    name = 'Đóng Băng Chuỗi',
    description = 'Tự động đóng băng 1 ngày lỡ học khi đang bật.'
WHERE
    type = 'STREAK_FREEZE'
    AND name = 'Streak Freeze';

UPDATE items
SET
    name = 'Bùa Tăng Tốc Rank'
WHERE
    type = 'RANK_BOOST'
    AND name IN ('Rank Boost', 'Booster Rank');

UPDATE items
SET
    name = 'Khiên Bảo Vệ Rank'
WHERE
    type = 'RANK_SHIELD'
    AND name IN ('Rank Shield');

UPDATE items
SET
    name = 'Rương Bí Ẩn'
WHERE
    type = 'MYSTERY_BOX'
    AND name IN ('Mystery Box');