-- Nâng cấp hệ thống Gamification: Claim Thành Tựu + Fix Collection Tracking + Seed Dữ Liệu Nhiệm Vụ & Thành Tựu
-- Chạy file này trực tiếp trên DataGrip (Aiven MySQL)

-- 1. Thêm cột is_claimed & claimed_at vào bảng user_achievements nếu chưa có
SET @col_claimed_exists := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'user_achievements'
      AND COLUMN_NAME = 'is_claimed'
);
SET @sql_claimed := IF(
    @col_claimed_exists = 0,
    'ALTER TABLE user_achievements ADD COLUMN is_claimed BOOLEAN NOT NULL DEFAULT FALSE AFTER unlocked_at',
    'SELECT 1'
);
PREPARE stmt_claimed FROM @sql_claimed;
EXECUTE stmt_claimed;
DEALLOCATE PREPARE stmt_claimed;

SET @col_claimed_at_exists := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'user_achievements'
      AND COLUMN_NAME = 'claimed_at'
);
SET @sql_claimed_at := IF(
    @col_claimed_at_exists = 0,
    'ALTER TABLE user_achievements ADD COLUMN claimed_at TIMESTAMP NULL AFTER is_claimed',
    'SELECT 1'
);
PREPARE stmt_claimed_at FROM @sql_claimed_at;
EXECUTE stmt_claimed_at;
DEALLOCATE PREPARE stmt_claimed_at;

-- 2. Sửa metric_key, target_value và phần thưởng Kim cương (>= 10) cho các thành tựu Collection hiện có
DROP TEMPORARY TABLE IF EXISTS tmp_collection_ranks;
CREATE TEMPORARY TABLE tmp_collection_ranks (
    collection_id VARCHAR(36) PRIMARY KEY,
    collection_name VARCHAR(100) NOT NULL,
    col_num INT NOT NULL,
    item_count INT NOT NULL
);

INSERT INTO tmp_collection_ranks (collection_id, collection_name, col_num, item_count)
SELECT
    id AS collection_id,
    name AS collection_name,
    ROW_NUMBER() OVER (ORDER BY unlock_level ASC, id ASC) AS col_num,
    GREATEST(1, (SELECT COUNT(*) FROM items i WHERE i.collection_id = collections.id AND i.is_active = TRUE)) AS item_count
FROM collections
WHERE is_deleted = FALSE;

DROP TEMPORARY TABLE IF EXISTS tmp_collection_ach_map;
CREATE TEMPORARY TABLE tmp_collection_ach_map (
    ach_id VARCHAR(36) PRIMARY KEY,
    collection_id VARCHAR(36) NOT NULL,
    collection_name VARCHAR(100) NOT NULL,
    col_num INT NOT NULL,
    item_count INT NOT NULL
);

INSERT INTO tmp_collection_ach_map (ach_id, collection_id, collection_name, col_num, item_count)
SELECT
    a.id AS ach_id,
    c.collection_id,
    c.collection_name,
    c.col_num,
    c.item_count
FROM (
    SELECT
        id,
        title,
        ROW_NUMBER() OVER (ORDER BY id ASC) AS fallback_num,
        CAST(NULLIF(REGEXP_SUBSTR(title, '[0-9]+$'), '') AS UNSIGNED) AS title_num
    FROM achievement_definitions
    WHERE category = 'COLLECTION'
      AND is_deleted = FALSE
      AND id <> 'ach_collection_master'
      AND (metric_key = 'collection_completed' OR metric_key LIKE 'collection_items:%' OR LOWER(title) LIKE '%collection%')
) a
JOIN tmp_collection_ranks c
  ON c.col_num = COALESCE(a.title_num, a.fallback_num);

UPDATE achievement_definitions a
JOIN tmp_collection_ach_map m ON a.id = m.ach_id
SET
    a.metric_key = CONCAT('collection_items:', m.collection_id),
    a.target_value = m.item_count,
    a.description = CONCAT('Sở hữu toàn bộ ', m.item_count, ' vật phẩm trong bộ sưu tập ', m.collection_name),
    a.reward_coin = CASE WHEN COALESCE(a.reward_coin, 0) <= 0 THEN 200 + (m.col_num - 1) * 100 ELSE a.reward_coin END,
    a.reward_diamond = CASE WHEN COALESCE(a.reward_diamond, 0) < 10 THEN 10 + (m.col_num - 1) * 5 ELSE a.reward_diamond END,
    a.reward_exp = CASE WHEN COALESCE(a.reward_exp, 0) <= 0 THEN 150 + (m.col_num - 1) * 50 ELSE a.reward_exp END;

DROP TEMPORARY TABLE IF EXISTS tmp_collection_ach_map;
DROP TEMPORARY TABLE IF EXISTS tmp_collection_ranks;

-- 3. Bổ sung nhiệm vụ Hàng Ngày & Hàng Tuần (3 DAILY bật sẵn + 3 WEEKLY bật sẵn + mẫu dự phòng trong Admin)
UPDATE daily_goal_definitions
SET title = 'Đấu trường PvP', description = 'Hoàn thành 1 trận PvP bất kỳ'
WHERE id = 'goal_1' AND title = 'PvP';

UPDATE daily_goal_definitions
SET title = 'Chiến binh Tuần', description = 'Hoàn thành 10 trận PvP trong tuần'
WHERE id = 'goal_4' AND title = 'PvP';

INSERT IGNORE INTO daily_goal_definitions (
    id, title, description, icon, metric_key, target_value, reward_coin, reward_exp, type, is_active
) VALUES
    ('goal_1', 'Đấu trường PvP', 'Hoàn thành 1 trận PvP bất kỳ', 'Swords', 'pvp_match_played', 1, 50, 50, 'DAILY', TRUE),
    ('goal_daily_vocab', 'Ôn tập Từ vựng', 'Ôn tập 10 lượt thẻ từ vựng qua hệ thống SRS', 'BookOpen', 'vocab_studied', 10, 60, 50, 'DAILY', TRUE),
    ('goal_daily_shadowing', 'Luyện nói Shadowing', 'Hoàn thành luyện phát âm 5 câu Shadowing', 'Mic', 'shadowing_sentences', 5, 70, 60, 'DAILY', TRUE),
    ('goal_daily_lesson', 'Tiến độ Khóa học', 'Hoàn thành 1 bài học trong lộ trình khóa học', 'PenTool', 'lessons_completed', 1, 80, 70, 'DAILY', FALSE),
    ('goal_daily_pvp_win', 'Chiến thắng Arena', 'Giành chiến thắng 1 trận PvP', 'Trophy', 'pvp_win', 1, 100, 80, 'DAILY', FALSE),
    ('goal_4', 'Chiến binh Tuần', 'Hoàn thành 10 trận PvP trong tuần', 'Swords', 'pvp_match_played', 10, 600, 600, 'WEEKLY', TRUE),
    ('goal_weekly_vocab', 'Kho Tàng Từ Vựng', 'Ôn tập 80 lượt thẻ từ vựng trong tuần', 'BookOpen', 'vocab_studied', 80, 500, 450, 'WEEKLY', TRUE),
    ('goal_weekly_shadowing', 'Giọng Đọc Bản Xứ', 'Hoàn thành luyện phát âm 30 câu Shadowing trong tuần', 'Mic', 'shadowing_sentences', 30, 550, 500, 'WEEKLY', TRUE),
    ('goal_weekly_pvp_win', 'Bá Chủ Tuần', 'Giành chiến thắng 5 trận PvP trong tuần', 'Crown', 'pvp_win', 5, 750, 700, 'WEEKLY', FALSE),
    ('goal_weekly_lessons', 'Chăm Chỉ Học Tập', 'Hoàn thành 5 bài học khóa học trong tuần', 'PenTool', 'lessons_completed', 5, 650, 600, 'WEEKLY', FALSE);

-- 4. Bổ sung Thành Tựu phong phú cho cả 4 nhóm (mỗi thành tựu tặng >= 10 Kim cương)
INSERT IGNORE INTO achievement_definitions (
    id, title, description, icon, category, target_value, metric_key, reward_coin, reward_diamond, reward_exp, is_deleted
) VALUES
    -- LEARNING
    ('ach_learn_vocab_50', 'Khởi Đầu Từ Vựng', 'Ôn tập 50 lượt thẻ từ vựng qua hệ thống SRS', 'BookOpen', 'LEARNING', 50, 'vocab_studied', 150, 10, 120, FALSE),
    ('ach_learn_vocab_300', 'Bậc Thầy Ngôn Từ', 'Ôn tập 300 lượt thẻ từ vựng qua hệ thống SRS', 'BookOpen', 'LEARNING', 300, 'vocab_studied', 500, 20, 400, FALSE),
    ('ach_learn_shadow_20', 'Giọng Nói Tự Tin', 'Hoàn thành luyện phát âm 20 câu Shadowing', 'Mic', 'LEARNING', 20, 'shadowing_sentences', 200, 10, 150, FALSE),
    ('ach_learn_shadow_100', 'Nghệ Sĩ Lồng Tiếng', 'Hoàn thành luyện phát âm 100 câu Shadowing', 'Mic', 'LEARNING', 100, 'shadowing_sentences', 600, 25, 500, FALSE),
    ('ach_learn_lesson_10', 'Học Viên Gương Mẫu', 'Hoàn thành 10 bài học trong các khóa học', 'PenTool', 'LEARNING', 10, 'lessons_completed', 300, 15, 300, FALSE),

    -- STREAK
    ('ach_streak_3', 'Bước Chân Đầu Tiên', 'Duy trì chuỗi học tập 3 ngày liên tiếp', 'Flame', 'STREAK', 3, 'current_streak', 100, 10, 100, FALSE),
    ('ach_streak_7', 'Một Tuần Bền Bỉ', 'Duy trì chuỗi học tập 7 ngày liên tiếp', 'Flame', 'STREAK', 7, 'current_streak', 300, 15, 250, FALSE),
    ('ach_streak_30', 'Ngọn Lửa Bất Diệt', 'Duy trì chuỗi học tập 30 ngày liên tiếp', 'Flame', 'STREAK', 30, 'current_streak', 1000, 35, 800, FALSE),
    ('ach_active_days_14', 'Thói Quen Vàng', 'Tích lũy 14 ngày hoạt động học tập trên hệ thống', 'CalendarDays', 'STREAK', 14, 'total_active_days', 400, 15, 350, FALSE),

    -- PVP
    ('ach_pvp_play_5', 'Tân Binh Đấu Trường', 'Tham gia hoàn thành 5 trận đấu PvP', 'Swords', 'PVP', 5, 'pvp_match_played', 150, 10, 150, FALSE),
    ('ach_pvp_win_5', 'Chiến Binh Quả Cảm', 'Giành chiến thắng 5 trận đấu PvP', 'Medal', 'PVP', 5, 'pvp_win', 300, 15, 250, FALSE),
    ('ach_pvp_win_25', 'Đấu Sĩ Bất Bại', 'Giành chiến thắng 25 trận đấu PvP', 'Trophy', 'PVP', 25, 'pvp_win', 800, 25, 600, FALSE),
    ('ach_pvp_win_50', 'Huyền Thoại Arena', 'Giành chiến thắng 50 trận đấu PvP', 'Crown', 'PVP', 50, 'pvp_win', 1500, 50, 1200, FALSE),

    -- COLLECTION
    ('ach_collection_master', 'Nhà Sưu Tầm Đại Tài', 'Hoàn thiện trọn vẹn 3 bộ sưu tập khác nhau', 'BookImage', 'COLLECTION', 3, 'collection_completed', 1000, 30, 800, FALSE),
    ('ach_shopaholic_2000', 'Tín Đồ Mua Sắm', 'Chi tiêu tích lũy 2.000 LexiCoin trong cửa hàng', 'Gem', 'COLLECTION', 2000, 'total_coin_spent', 350, 12, 250, FALSE);
