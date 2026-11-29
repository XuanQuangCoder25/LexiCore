import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../../config/mysql';
import { generateSequentialId } from '../../utils/generateSequentialId';
import {
    VOUCHER_TYPES,
    hasVoucherSchema,
    normalizeDiscountPercent,
    normalizeDurationDays,
} from '../economy/voucher-service';

const db = pool as any;

export interface GamificationMetricDefinition {
    key: string;
    label: string;
    group: string;
    scopes: Array<'GOAL' | 'ACHIEVEMENT'>;
}

const SYSTEM_METRIC_DEFINITIONS: GamificationMetricDefinition[] = [
    { key: 'pvp_match_played', label: 'Số trận PvP hoàn thành (Arena)', group: 'Hoạt động học & thi đấu', scopes: ['GOAL', 'ACHIEVEMENT'] },
    { key: 'pvp_win', label: 'Số trận thắng PvP (Arena)', group: 'Hoạt động học & thi đấu', scopes: ['GOAL', 'ACHIEVEMENT'] },
    { key: 'vocab_studied', label: 'Lượt ôn tập từ vựng (SRS)', group: 'Hoạt động học & thi đấu', scopes: ['GOAL', 'ACHIEVEMENT'] },
    { key: 'shadowing_sentences', label: 'Số câu luyện nói Shadowing', group: 'Hoạt động học & thi đấu', scopes: ['GOAL', 'ACHIEVEMENT'] },
    { key: 'shadowing_high_score', label: 'Số câu Shadowing đạt từ 90% trở lên', group: 'Hoạt động học & thi đấu', scopes: ['GOAL', 'ACHIEVEMENT'] },
    { key: 'shadowing_minutes_studied', label: 'Thời lượng luyện Shadowing (giây)', group: 'Hoạt động học & thi đấu', scopes: ['GOAL', 'ACHIEVEMENT'] },
    { key: 'lessons_completed', label: 'Số bài học khóa học hoàn thành', group: 'Hoạt động học & thi đấu', scopes: ['GOAL', 'ACHIEVEMENT'] },
    { key: 'total_coin_spent', label: 'Tổng LexiCoin chi tiêu trong cửa hàng', group: 'Hoạt động học & thi đấu', scopes: ['GOAL', 'ACHIEVEMENT'] },
    // Các cột mốc dài hạn dành riêng cho Thành Tựu
    { key: 'current_streak', label: 'Chuỗi ngày học liên tiếp (Streak)', group: 'Cột mốc dài hạn (Chỉ Thành tựu)', scopes: ['ACHIEVEMENT'] },
    { key: 'total_active_days', label: 'Tổng số ngày có hoạt động học tập', group: 'Cột mốc dài hạn (Chỉ Thành tựu)', scopes: ['ACHIEVEMENT'] },
    { key: 'user_level', label: 'Đạt cấp độ học viên (Level)', group: 'Cột mốc dài hạn (Chỉ Thành tựu)', scopes: ['ACHIEVEMENT'] },
    { key: 'pvp_win_streak', label: 'Chuỗi thắng PvP dài nhất (Win Streak)', group: 'Cột mốc dài hạn (Chỉ Thành tựu)', scopes: ['ACHIEVEMENT'] },
    { key: 'collection_completed', label: 'Tổng số Bộ sưu tập hoàn thiện', group: 'Cột mốc dài hạn (Chỉ Thành tựu)', scopes: ['ACHIEVEMENT'] },
];

export const getGamificationMetrics = async (_req: Request, res: Response): Promise<void> => {
    const goalMetrics = SYSTEM_METRIC_DEFINITIONS.filter((m) => m.scopes.includes('GOAL'));
    const achievementMetrics = SYSTEM_METRIC_DEFINITIONS.filter((m) => m.scopes.includes('ACHIEVEMENT'));
    res.json({
        success: true,
        data: {
            goalMetrics,
            achievementMetrics,
        },
    });
};

// DAILY / WEEKLY GOALS

const MAX_ACTIVE_GOALS_PER_TYPE = 3;

export const getAllGoals = async (req: Request, res: Response): Promise<void> => {
    const [rows] = await db.execute(
        `SELECT id, title, description, icon, metric_key, target_value, reward_coin, reward_exp, type, is_active
         FROM daily_goal_definitions
         ORDER BY type, is_active DESC, title`
    );
    res.json({ success: true, data: rows });
};

export const toggleGoalActive = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const [rows] = await db.execute(
        `SELECT id, is_active, type FROM daily_goal_definitions WHERE id = ?`, [id]
    );
    const goal = rows[0];

    if (!goal) { res.status(404).json({ success: false, message: 'Không tìm thấy Goal.' }); return; }

    if (!goal.is_active) {
        const [activeRows] = await db.execute(
            `SELECT COUNT(*) as cnt FROM daily_goal_definitions WHERE type = ? AND is_active = TRUE`, [goal.type]
        );
        const activeCount = Number(activeRows[0]?.cnt || 0);
        if (activeCount >= MAX_ACTIVE_GOALS_PER_TYPE) {
            const typeLabel = goal.type === 'WEEKLY' ? 'hàng tuần' : 'hàng ngày';
            res.status(400).json({
                success: false,
                message: `Đã đạt tối đa ${MAX_ACTIVE_GOALS_PER_TYPE} nhiệm vụ ${typeLabel} đang hoạt động. Vui lòng gỡ 1 nhiệm vụ đang bật xuống trước.`,
            });
            return;
        }
    }

    await db.execute(`UPDATE daily_goal_definitions SET is_active = NOT is_active WHERE id = ?`, [id]);
    res.json({ success: true, message: `Đã ${goal.is_active ? 'tắt' : 'bật'} nhiệm vụ.` });
};

export const createGoal = async (req: Request, res: Response): Promise<void> => {
    const { title, description, icon, metric_key, target_value, reward_coin, reward_exp, type } = req.body;

    if (!title || !metric_key || target_value === undefined) {
        res.status(400).json({ success: false, message: 'Thiếu thông tin bắt buộc (title, metric_key, target_value).' });
        return;
    }

    const goalType = type === 'WEEKLY' ? 'WEEKLY' : 'DAILY';
    const [activeRows] = await db.execute(
        `SELECT COUNT(*) as cnt FROM daily_goal_definitions WHERE type = ? AND is_active = TRUE`,
        [goalType]
    );
    const activeCount = Number(activeRows[0]?.cnt || 0);
    const initialActive = activeCount < MAX_ACTIVE_GOALS_PER_TYPE;

    const id = uuidv4();
    await db.execute(
        `INSERT INTO daily_goal_definitions (id, title, description, icon, metric_key, target_value, reward_coin, reward_exp, type, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, title, description || null, icon || 'Target', metric_key, target_value, reward_coin || 0, reward_exp || 0, goalType, initialActive]
    );
    res.status(201).json({
        success: true,
        is_active: initialActive,
        message: initialActive
            ? 'Tạo nhiệm vụ thành công.'
            : `Đã tạo nhiệm vụ ở trạng thái Đã tắt vì đã đủ ${MAX_ACTIVE_GOALS_PER_TYPE} nhiệm vụ ${goalType === 'WEEKLY' ? 'hàng tuần' : 'hàng ngày'} đang bật.`,
        id,
    });
};

export const updateGoal = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const { title, description, icon, metric_key, target_value, reward_coin, reward_exp, type } = req.body;

    const [existingRows] = await db.execute(
        `SELECT id, type, is_active FROM daily_goal_definitions WHERE id = ?`,
        [id]
    );
    const existing = existingRows[0];
    if (!existing) {
        res.status(404).json({ success: false, message: 'Không tìm thấy nhiệm vụ.' });
        return;
    }

    const nextType = type === 'WEEKLY' ? 'WEEKLY' : 'DAILY';
    if (existing.is_active && nextType !== existing.type) {
        const [activeRows] = await db.execute(
            `SELECT COUNT(*) as cnt FROM daily_goal_definitions WHERE type = ? AND is_active = TRUE AND id != ?`,
            [nextType, id]
        );
        if (Number(activeRows[0]?.cnt || 0) >= MAX_ACTIVE_GOALS_PER_TYPE) {
            const typeLabel = nextType === 'WEEKLY' ? 'hàng tuần' : 'hàng ngày';
            res.status(400).json({
                success: false,
                message: `Không thể chuyển sang loại ${typeLabel} vì đã đủ ${MAX_ACTIVE_GOALS_PER_TYPE} nhiệm vụ đang hoạt động. Hãy gỡ bớt trước.`,
            });
            return;
        }
    }

    await db.execute(
        `UPDATE daily_goal_definitions SET title=?, description=?, icon=?, metric_key=?, target_value=?, reward_coin=?, reward_exp=?, type=? WHERE id=?`,
        [title, description ?? null, icon || 'Target', metric_key, target_value ?? 1, reward_coin ?? 0, reward_exp ?? 0, nextType, id]
    );
    res.json({ success: true, message: 'Đã cập nhật Nhiệm vụ.' });
};

export const deleteGoal = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const [result] = await db.execute(`DELETE FROM daily_goal_definitions WHERE id = ?`, [id]);
    if (!result || result.affectedRows === 0) {
        res.status(404).json({ success: false, message: 'Không tìm thấy nhiệm vụ để xóa.' });
        return;
    }
    res.json({ success: true, message: 'Đã xóa nhiệm vụ.' });
};

// ACHIEVEMENTS CRUD

export const getAllAchievements = async (req: Request, res: Response): Promise<void> => {
    const [rows] = await db.execute(
        `SELECT id, title, description, icon, category, target_value, metric_key,
                reward_coin, reward_diamond, reward_exp, is_deleted
         FROM achievement_definitions
         ORDER BY is_deleted ASC, category, target_value`
    );
    res.json({ success: true, data: rows });
};

export const createAchievement = async (req: Request, res: Response): Promise<void> => {
    const { title, description, icon, category, target_value, metric_key, reward_coin, reward_diamond, reward_exp } = req.body;

    if (!title || !category || !target_value || !metric_key) {
        res.status(400).json({ success: false, message: 'Thiếu thông tin bắt buộc: title, category, target_value, metric_key.' });
        return;
    }

    const id = await generateSequentialId('achievement', 'achievement_definitions');

    await db.execute(
        `INSERT INTO achievement_definitions (id, title, description, icon, category, target_value, metric_key, reward_coin, reward_diamond, reward_exp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, title, description || null, icon || 'Trophy', category, target_value, metric_key,
            reward_coin || 0, reward_diamond || 0, reward_exp || 0]
    );
    res.status(201).json({ success: true, message: 'Tạo Thành Tựu thành công.', id });
};

export const updateAchievement = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const { title, description, icon, category, target_value, metric_key, reward_coin, reward_diamond, reward_exp } = req.body;

    await db.execute(
        `UPDATE achievement_definitions SET title=?, description=?, icon=?, category=?, target_value=?, metric_key=?,
         reward_coin=?, reward_diamond=?, reward_exp=? WHERE id=?`,
        [
            title,
            description ?? null,
            icon || 'Trophy',
            category,
            target_value ?? 1,
            metric_key,
            reward_coin ?? 0,
            reward_diamond ?? 0,
            reward_exp ?? 0,
            id,
        ]
    );
    res.json({ success: true, message: 'Đã cập nhật Thành Tựu.' });
};

export const toggleAchievementActive = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    await db.execute(`UPDATE achievement_definitions SET is_deleted = NOT is_deleted WHERE id = ?`, [id]);
    res.json({ success: true, message: 'Đã cập nhật trạng thái Thành Tựu.' });
};

export const deleteAchievement = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const [result] = await db.execute(`DELETE FROM achievement_definitions WHERE id = ?`, [id]);
    if (!result || result.affectedRows === 0) {
        res.status(404).json({ success: false, message: 'Không tìm thấy thành tựu để xóa.' });
        return;
    }
    res.json({ success: true, message: 'Đã xóa Thành Tựu.' });
};

// COLLECTIONS CRUD

export const getAllCollections = async (req: Request, res: Response): Promise<void> => {
    const [rows] = await db.execute(
        `SELECT c.id, c.name, c.description, c.unlock_level, c.theme_color, c.is_deleted,
                COUNT(i.id) as total_items,
                (SELECT image_url FROM items WHERE collection_id = c.id AND image_url IS NOT NULL ORDER BY (type = 'COVER_PHOTO') DESC, id ASC LIMIT 1) as image_url
         FROM collections c
         LEFT JOIN items i ON i.collection_id = c.id
         GROUP BY c.id
         ORDER BY c.is_deleted ASC, c.unlock_level`
    );
    res.json({ success: true, data: rows });
};

export const createCollection = async (req: Request, res: Response): Promise<void> => {
    const { name, description, unlock_level, theme_color } = req.body;

    if (!name || unlock_level === undefined) {
        res.status(400).json({ success: false, message: 'Thiếu thông tin bắt buộc: name, unlock_level.' });
        return;
    }

    const id = await generateSequentialId('collection', 'collections');
    await db.execute(
        `INSERT INTO collections (id, name, description, unlock_level, theme_color) VALUES (?, ?, ?, ?, ?)`,
        [id, name, description || null, unlock_level, theme_color || '#3b82f6']
    );
    res.status(201).json({ success: true, message: 'Tạo Collection thành công.', id });
};

export const updateCollection = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const { name, description, unlock_level, theme_color, is_deleted } = req.body;

    let query = `UPDATE collections SET name=?, description=?, unlock_level=?, theme_color=?`;
    const params: any[] = [name, description, unlock_level, theme_color];
    
    if (is_deleted !== undefined) {
        query += `, is_deleted=?`;
        params.push(is_deleted);
    }
    
    query += ` WHERE id=?`;
    params.push(id);

    await db.execute(query, params);
    res.json({ success: true, message: 'Đã cập nhật Collection.' });
};

export const deleteCollection = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    await db.execute(`UPDATE collections SET is_deleted = TRUE WHERE id = ?`, [id]);
    res.json({ success: true, message: 'Đã xóa mềm Collection.' });
};

export const toggleCollectionActive = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    await db.execute(`UPDATE collections SET is_deleted = NOT is_deleted WHERE id = ?`, [id]);
    res.json({ success: true, message: 'Đã thay đổi trạng thái Collection.' });
};

// ITEMS CRUD

export const getAllItems = async (req: Request, res: Response): Promise<void> => {
    const voucherReady = await hasVoucherSchema();
    const sql = voucherReady
        ? `SELECT i.id, i.name, i.type, i.price, i.price_type, i.description, i.image_url,
                  i.required_level, i.discount_percent, i.duration_days, i.is_active, i.collection_id, c.name as collection_name
           FROM items i
           LEFT JOIN collections c ON i.collection_id = c.id
           ORDER BY i.is_active DESC, i.collection_id, i.type`
        : `SELECT i.id, i.name, i.type, i.price, i.price_type, i.description, i.image_url,
                  i.required_level, 0 AS discount_percent, 14 AS duration_days, i.is_active, i.collection_id, c.name as collection_name
           FROM items i
           LEFT JOIN collections c ON i.collection_id = c.id
           ORDER BY i.is_active DESC, i.collection_id, i.type`;

    const [rows] = await db.execute(sql);
    res.json({ success: true, data: rows });
};

export const createItem = async (req: Request, res: Response): Promise<void> => {
    const {
        name, type, price, price_type, description, image_url,
        required_level, collection_id, discount_percent, duration_days,
    } = req.body;

    if (!name || !type || price === undefined) {
        res.status(400).json({ success: false, message: 'Thiếu thông tin bắt buộc: name, type, price.' });
        return;
    }

    const voucherReady = await hasVoucherSchema();
    const isVoucher = VOUCHER_TYPES.has(String(type));
    if (isVoucher && !voucherReady) {
        res.status(400).json({
            success: false,
            message: 'Chưa chạy migration_vouchers.sql trên DataGrip nên chưa thể tạo Voucher.',
        });
        return;
    }

    let id: string;
    if (collection_id) {
        const [colRows] = await db.execute(`SELECT id FROM collections WHERE id = ?`, [collection_id]);
        if (colRows.length === 0) {
            res.status(400).json({ success: false, message: 'Collection không tồn tại.' });
            return;
        }
        const prefix = `${type.toLowerCase()}_${collection_id}`;
        id = await generateSequentialId(prefix, 'items');
    } else if (isVoucher) {
        const pct = normalizeDiscountPercent(discount_percent);
        const prefix = type === 'PAYMENT_VOUCHER' ? `item_voucher_pay_${pct}` : `item_voucher_shop_${pct}`;
        id = await generateSequentialId(prefix, 'items');
    } else {
        id = uuidv4();
    }

    const defaultVoucherImage =
        type === 'PAYMENT_VOUCHER'
            ? '/assets/items/item_payment_voucher.jpg'
            : type === 'SHOP_VOUCHER'
                ? '/assets/items/item_shop_voucher.jpg'
                : null;
    const resolvedImageUrl = image_url || defaultVoucherImage;

    if (voucherReady) {
        const safeDiscount = isVoucher ? normalizeDiscountPercent(discount_percent) : 0;
        const safeDuration = isVoucher ? normalizeDurationDays(duration_days) : 14;
        await db.execute(
            `INSERT INTO items (id, name, type, price, price_type, description, image_url, required_level, discount_percent, duration_days, collection_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                id,
                name,
                type,
                price,
                price_type || 'COIN',
                description || null,
                resolvedImageUrl,
                required_level || 1,
                safeDiscount,
                safeDuration,
                collection_id || null,
            ]
        );
    } else {
        await db.execute(
            `INSERT INTO items (id, name, type, price, price_type, description, image_url, required_level, collection_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [id, name, type, price, price_type || 'COIN', description || null,
                resolvedImageUrl, required_level || 1, collection_id || null]
        );
    }
    res.status(201).json({ success: true, message: 'Tạo Item thành công.', id });
};

export const updateItem = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const {
        name, type, price, price_type, description, image_url,
        required_level, collection_id, is_active, discount_percent, duration_days,
    } = req.body;

    const voucherReady = await hasVoucherSchema();
    const isVoucher = VOUCHER_TYPES.has(String(type));

    if (voucherReady) {
        const safeDiscount = isVoucher ? normalizeDiscountPercent(discount_percent) : 0;
        const safeDuration = isVoucher ? normalizeDurationDays(duration_days) : 14;
        await db.execute(
            `UPDATE items
             SET name=?, type=?, price=?, price_type=?, description=?, image_url=?,
                 required_level=?, discount_percent=?, duration_days=?, collection_id=?, is_active=?
             WHERE id=?`,
            [
                name,
                type,
                price,
                price_type,
                description ?? null,
                image_url ?? null,
                required_level ?? 1,
                safeDiscount,
                safeDuration,
                collection_id || null,
                is_active,
                id,
            ]
        );
    } else {
        await db.execute(
            `UPDATE items SET name=?, type=?, price=?, price_type=?, description=?, image_url=?,
             required_level=?, collection_id=?, is_active=? WHERE id=?`,
            [name, type, price, price_type, description ?? null, image_url ?? null, required_level ?? 1, collection_id || null, is_active, id]
        );
    }
    res.json({ success: true, message: 'Đã cập nhật Item.' });
};

export const toggleItemActive = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const [rows] = await db.execute(`SELECT is_active FROM items WHERE id = ?`, [id]);
    const item = rows[0];

    if (!item) {
        res.status(404).json({ success: false, message: 'Không tìm thấy Item.' });
        return;
    }

    await db.execute(`UPDATE items SET is_active = NOT is_active WHERE id = ?`, [id]);
    res.json({ success: true, message: `Đã ${item.is_active ? 'ẩn' : 'hiện'} Item trong cửa hàng.` });
};
