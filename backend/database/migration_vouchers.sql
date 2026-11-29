-- Nâng cấp hệ thống Voucher (Voucher Cửa Hàng & Voucher Thanh Toán VNĐ có hạn sử dụng + Auto-Renew)
-- Chạy file này trực tiếp trên DataGrip (Aiven MySQL)

-- 1. Thêm cột discount_percent và duration_days vào bảng items nếu chưa có
SET @col_discount_exists := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'items'
      AND COLUMN_NAME = 'discount_percent'
);
SET @sql_discount := IF(
    @col_discount_exists = 0,
    'ALTER TABLE items ADD COLUMN discount_percent TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER required_level',
    'SELECT 1'
);
PREPARE stmt_discount FROM @sql_discount;
EXECUTE stmt_discount;
DEALLOCATE PREPARE stmt_discount;

SET @col_duration_exists := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'items'
      AND COLUMN_NAME = 'duration_days'
);
SET @sql_duration := IF(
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
    voucher_type ENUM('SHOP_VOUCHER', 'PAYMENT_VOUCHER') NOT NULL,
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

-- 4. Khởi tạo bộ Voucher mẫu trong Cửa hàng (Admin có thể chỉnh giá, %, HSD hoặc bật/tắt trong Admin -> Kinh tế)
INSERT IGNORE INTO items (
    id, name, type, price, price_type, description, image_url, is_active, required_level, discount_percent, duration_days
) VALUES
    (
        'item_voucher_shop_10',
        'Voucher Giảm 10% Cửa Hàng',
        'SHOP_VOUCHER',
        120,
        'COIN',
        'Giảm 10% giá Coin hoặc Kim cương khi mua Avatar, Ảnh bìa hoặc Booster trong Store. Có hiệu lực 14 ngày kể từ lúc nhận.',
        '/assets/items/item_shop_voucher.jpg',
        TRUE,
        1,
        10,
        14
    ),
    (
        'item_voucher_shop_20',
        'Voucher Giảm 20% Cửa Hàng',
        'SHOP_VOUCHER',
        260,
        'COIN',
        'Giảm 20% giá Coin hoặc Kim cương khi mua vật phẩm trong Store. Có hiệu lực 14 ngày kể từ lúc nhận.',
        '/assets/items/item_shop_voucher.jpg',
        TRUE,
        1,
        20,
        14
    ),
    (
        'item_voucher_shop_30',
        'Voucher Giảm 30% Cửa Hàng',
        'SHOP_VOUCHER',
        15,
        'DIAMOND',
        'Ưu đãi đặc biệt: Giảm 30% giá Coin hoặc Kim cương cho 1 lượt mua vật phẩm trong Store. Có hiệu lực 7 ngày kể từ lúc nhận.',
        '/assets/items/item_shop_voucher.jpg',
        TRUE,
        1,
        30,
        7
    ),
    (
        'item_voucher_pay_10',
        'Voucher Giảm 10% Thanh Toán',
        'PAYMENT_VOUCHER',
        25,
        'DIAMOND',
        'Giảm 10% hóa đơn VNĐ khi đăng ký/nâng cấp gói Hội viên hoặc nạp gói Coin/Diamond (tự động áp dụng khi Auto-Renew). HSD 14 ngày.',
        '/assets/items/item_payment_voucher.jpg',
        TRUE,
        1,
        10,
        14
    ),
    (
        'item_voucher_pay_20',
        'Voucher Giảm 20% Thanh Toán',
        'PAYMENT_VOUCHER',
        55,
        'DIAMOND',
        'Giảm 20% hóa đơn VNĐ khi đăng ký/nâng cấp gói Hội viên hoặc nạp gói Coin/Diamond (tự động áp dụng khi Auto-Renew). HSD 14 ngày.',
        '/assets/items/item_payment_voucher.jpg',
        TRUE,
        1,
        20,
        14
    ),
    (
        'item_voucher_pay_30',
        'Voucher Giảm 30% Hội Viên VIP',
        'PAYMENT_VOUCHER',
        90,
        'DIAMOND',
        'Voucher cực hiếm: Giảm 30% giá trị đơn hàng gói Hội viên hoặc gói nạp VNĐ (tự động áp dụng khi Auto-Renew). HSD 7 ngày.',
        '/assets/items/item_payment_voucher.jpg',
        TRUE,
        1,
        30,
        7
    );
