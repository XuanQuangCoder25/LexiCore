import { pool } from '../../config/mysql';
import redis from '../../config/redis';
import { v4 as uuidv4 } from 'uuid';
import {
    updateAchievementProgress,
    setAchievementProgress,
    updateGoalProgress,
} from '../gamification/gamification-repository';
import { getTierLimit, getUserTier, getVNDateKey, getVNDateString, isVNWeekend } from '../../utils/tierLimits';
import {
    computeBrokenAtMs,
    getStreakStatus,
    parseIsoDateToUtcMs,
    parseUtcTimestampMs,
    STREAK_RESTORE_WINDOW_MS,
} from '../../utils/streak';

import {
    VOUCHER_TYPES,
    VoucherType,
    hasVoucherSchema,
    expireStaleUserVouchers,
    grantUserVoucher,
    getActiveUserVouchers,
    lockAndValidateUserVoucher,
    markUserVoucherUsed,
    computeDiscountedStorePrice,
} from './voucher-service';

const PERMANENT_ITEM_TYPES = new Set(['AVATAR', 'COVER_PHOTO', 'THEME']);
const TOGGLEABLE_BOOSTER_TYPES = new Set([
    'STREAK_FREEZE',
    'EXP_BOOSTER',
    'COIN_BOOSTER',
    'RANK_BOOST',
    'RANK_SHIELD',
]);
const MYSTERY_REWARD_POOL_TYPES = [
    'EXP_BOOSTER',
    'COIN_BOOSTER',
    'RANK_BOOST',
    'RANK_SHIELD',
    'STREAK_FREEZE',
    'STREAK_RESTORE',
    'SHOP_VOUCHER',
    'PAYMENT_VOUCHER',
] as const;
const RARE_REWARD_TYPES = new Set(['STREAK_FREEZE', 'STREAK_RESTORE', 'PAYMENT_VOUCHER']);

const MYSTERY_BOX_DAILY_TTL_SEC = 90000;

function getMysteryBoxRedisKey(userId: string): string {
    return `store:mystery_box:daily:${userId}:${getVNDateKey()}`;
}

async function hasOpenedMysteryBoxToday(userId: string): Promise<boolean> {
    try {
        const cached = await redis.get(getMysteryBoxRedisKey(userId));
        if (cached) return true;
    } catch {
        // Fallback xuống MySQL nếu Redis tạm thời gián đoạn
    }

    const todayStr = getVNDateString();
    const [rows] = await pool.execute(
        `SELECT 1 FROM billing_transactions
         WHERE user_id = ?
           AND transaction_type = 'BUY_ITEM'
           AND JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.item_type')) = 'MYSTERY_BOX'
           AND DATE(CONVERT_TZ(created_at, '+00:00', '+07:00')) = ?
         LIMIT 1`,
        [userId, todayStr]
    );
    return (rows as any[]).length > 0;
}

export const getActiveItems = async (userId: string) => {
    const voucherReady = await hasVoucherSchema();
    if (voucherReady) {
        await expireStaleUserVouchers(pool, userId);
    }

    const selectItemsQuery = voucherReady
        ? `SELECT i.id, i.name, i.type, i.price, i.price_type, i.description, i.image_url,
                  i.required_level, i.collection_id, i.discount_percent, i.duration_days,
                  CASE WHEN ui.item_id IS NOT NULL THEN TRUE ELSE FALSE END AS is_owned,
                  CASE
                    WHEN i.type IN ('SHOP_VOUCHER', 'PAYMENT_VOUCHER') THEN COALESCE((
                        SELECT COUNT(*) FROM user_vouchers uv
                        WHERE uv.item_id = i.id AND uv.user_id = ? AND uv.status = 'ACTIVE' AND uv.expires_at > NOW()
                    ), 0)
                    ELSE COALESCE(ui.quantity, 0)
                  END AS owned_quantity,
                  COALESCE(ui.is_active, FALSE) AS is_item_active
           FROM items i
           LEFT JOIN user_items ui ON i.id = ui.item_id AND ui.user_id = ?
           WHERE i.is_active = TRUE
           ORDER BY
              CASE WHEN i.type IN ('AVATAR', 'COVER_PHOTO') AND ui.item_id IS NOT NULL THEN 1 ELSE 0 END ASC,
              i.price ASC`
        : `SELECT i.id, i.name, i.type, i.price, i.price_type, i.description, i.image_url, i.required_level, i.collection_id,
                  0 AS discount_percent, 14 AS duration_days,
                  CASE WHEN ui.item_id IS NOT NULL THEN TRUE ELSE FALSE END AS is_owned,
                  COALESCE(ui.quantity, 0) AS owned_quantity,
                  COALESCE(ui.is_active, FALSE) AS is_item_active
           FROM items i
           LEFT JOIN user_items ui ON i.id = ui.item_id AND ui.user_id = ?
           WHERE i.is_active = TRUE
           ORDER BY
              CASE WHEN i.type IN ('AVATAR', 'COVER_PHOTO') AND ui.item_id IS NOT NULL THEN 1 ELSE 0 END ASC,
              i.price ASC`;

    const queryParams = voucherReady ? [userId, userId] : [userId];

    const [rows, openedMysteryToday] = await Promise.all([
        pool.execute(selectItemsQuery, queryParams).then(([r]) => r as any[]),
        hasOpenedMysteryBoxToday(userId),
    ]);

    const weekend = isVNWeekend();
    return rows.map((row) => ({
        ...row,
        ...(row.type === 'MYSTERY_BOX'
            ? { purchased_today: openedMysteryToday, is_weekend: weekend }
            : {}),
    }));
};

export const findItemById = async (id: string) => {
    const voucherReady = await hasVoucherSchema();
    const sql = voucherReady
        ? `SELECT id, name, type, price, price_type, description, is_active, collection_id, image_url, required_level, discount_percent, duration_days
           FROM items
           WHERE id = ? LIMIT 1`
        : `SELECT id, name, type, price, price_type, description, is_active, collection_id, image_url, required_level, 0 AS discount_percent, 14 AS duration_days
           FROM items
           WHERE id = ? LIMIT 1`;

    const [rows] = await pool.execute(sql, [id]);
    const items = rows as any[];
    return items.length > 0 ? items[0] : null;
};

export const getUserInventory = async (userId: string) => {
    const [rows] = await pool.execute(
        `SELECT i.id, ui.quantity, ui.is_active, i.name, i.type, i.description, i.image_url, i.price_type
         FROM user_items ui
         JOIN items i ON i.id = ui.item_id
         WHERE ui.user_id = ? AND ui.quantity > 0
           AND i.type NOT IN ('SHOP_VOUCHER', 'PAYMENT_VOUCHER')
         ORDER BY ui.is_active DESC, i.type ASC, i.name ASC`,
        [userId]
    );

    const activeVouchers = await getActiveUserVouchers(userId);
    const mappedVouchers = activeVouchers.map((v) => ({
        id: v.item_id,
        voucher_id: v.id,
        quantity: 1,
        is_active: 0,
        name: v.name,
        type: v.voucher_type,
        description: v.description,
        image_url: v.image_url,
        price_type: 'COIN',
        discount_percent: v.discount_percent,
        duration_days: v.duration_days,
        expires_at: v.expires_at,
        source: v.source,
    }));

    return [...mappedVouchers, ...(rows as any[])];
};

function pickMysteryRewardCandidate(candidates: any[], weekend: boolean) {
    // Trọng số theo ngày thường vs cuối tuần:
    // - Voucher Cửa hàng: 15%
    // - Voucher Thanh toán VNĐ (hiếm hơn): 5% ngày thường / 7% cuối tuần
    // - Streak Freeze & Restore tăng mạnh cuối tuần
    const typeWeights: Record<string, number> = weekend
        ? {
              EXP_BOOSTER: 14.5,
              COIN_BOOSTER: 14.5,
              RANK_BOOST: 14.5,
              RANK_SHIELD: 14.5,
              STREAK_FREEZE: 10,
              STREAK_RESTORE: 10,
              SHOP_VOUCHER: 15,
              PAYMENT_VOUCHER: 7,
          }
        : {
              EXP_BOOSTER: 18.5,
              COIN_BOOSTER: 18.5,
              RANK_BOOST: 18.5,
              RANK_SHIELD: 18.5,
              STREAK_FREEZE: 3,
              STREAK_RESTORE: 3,
              SHOP_VOUCHER: 15,
              PAYMENT_VOUCHER: 5,
          };

    // Tính tổng trọng số nội bộ theo từng type (với Voucher: % giảm càng cao tỉ lệ rơi càng thấp)
    const rawSubWeightsByType: Record<string, number> = {};
    const subWeights = candidates.map((c) => {
        const subWeight = VOUCHER_TYPES.has(c.type)
            ? 1 / Math.max(10, Number(c.discount_percent || 10))
            : 1;
        rawSubWeightsByType[c.type] = (rawSubWeightsByType[c.type] || 0) + subWeight;
        return subWeight;
    });

    const weighted = candidates.map((c, idx) => ({
        item: c,
        weight: ((typeWeights[c.type] ?? 10) * subWeights[idx]!) / Math.max(1e-6, rawSubWeightsByType[c.type] || 1),
    }));

    const totalWeight = weighted.reduce((sum, entry) => sum + entry.weight, 0);
    let roll = Math.random() * totalWeight;
    for (const entry of weighted) {
        roll -= entry.weight;
        if (roll <= 0) return entry.item;
    }
    return weighted[weighted.length - 1]!.item;
}

export interface PurchaseResult {
    mysteryReward: {
        id: string;
        name: string;
        type: string;
        description: string | null;
        image_url: string | null;
        rarity: 'RARE' | 'COMMON';
        isWeekend: boolean;
        discountPercent?: number;
        durationDays?: number;
        expiresAt?: string;
    } | null;
    grantedVoucher?: {
        voucherId: string;
        discountPercent: number;
        durationDays: number;
        expiresAt: string;
    } | null;
    chargedPrice: number;
    originalPrice: number;
    voucherApplied?: {
        id: string;
        name: string;
        discountPercent: number;
        discountAmount: number;
    } | null;
}

export const purchaseItem = async (
    userId: string,
    item: {
        id: string;
        name: string;
        price: number;
        type: string;
        price_type: string;
        required_level?: number;
        collection_id?: string | null;
        discount_percent?: number;
        duration_days?: number;
    },
    voucherId?: string
): Promise<PurchaseResult> => {
    const connection = await pool.getConnection();
    const todayStr = getVNDateString();
    const weekend = isVNWeekend();
    const voucherReady = await hasVoucherSchema();
    let mysteryReward: PurchaseResult['mysteryReward'] = null;
    let grantedVoucher: PurchaseResult['grantedVoucher'] = null;
    let voucherApplied: PurchaseResult['voucherApplied'] = null;
    let chargePrice = Math.max(0, Number(item.price || 0));

    try {
        await connection.beginTransaction();

        if (VOUCHER_TYPES.has(item.type) && !voucherReady) {
            throw new Error('VOUCHER_SCHEMA_MISSING');
        }

        if (PERMANENT_ITEM_TYPES.has(item.type)) {
            const [ownedRows] = await connection.execute(
                `SELECT id FROM user_items WHERE user_id = ? AND item_id = ?`,
                [userId, item.id]
            );
            if ((ownedRows as any[]).length > 0) {
                throw new Error('ALREADY_OWNED');
            }
        }

        const [walletRows] = await connection.execute(
            `SELECT coin_balance, diamond_balance, level FROM wallets WHERE user_id = ? FOR UPDATE`,
            [userId]
        );
        const wallet = (walletRows as any[])[0];

        if (!wallet) {
            throw new Error('INSUFFICIENT_BALANCE');
        }

        const requiredLevel = Number(item.required_level || 1);
        if (Number(wallet.level || 1) < requiredLevel) {
            throw new Error('LEVEL_TOO_LOW');
        }

        // Kiểm tra & khóa Voucher Cửa hàng nếu học viên có chọn áp dụng
        if (voucherId) {
            if (item.type === 'MYSTERY_BOX' || VOUCHER_TYPES.has(item.type)) {
                throw new Error('VOUCHER_NOT_APPLICABLE');
            }
            const lockedVoucher = await lockAndValidateUserVoucher(connection, userId, voucherId, 'SHOP_VOUCHER');
            const discounted = computeDiscountedStorePrice(item.price, lockedVoucher.discountPercent);
            chargePrice = discounted.finalPrice;
            voucherApplied = {
                id: lockedVoucher.id,
                name: lockedVoucher.itemName,
                discountPercent: lockedVoucher.discountPercent,
                discountAmount: discounted.discountAmount,
            };
        }

        // Kiểm tra giới hạn 1 lần/ngày cho Mystery Box ngay trong Transaction sau khi khóa ví
        if (item.type === 'MYSTERY_BOX') {
            const [dailyCheck] = await connection.execute(
                `SELECT COUNT(*) AS cnt FROM billing_transactions
                 WHERE user_id = ?
                   AND transaction_type = 'BUY_ITEM'
                   AND JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.item_type')) = 'MYSTERY_BOX'
                   AND DATE(CONVERT_TZ(created_at, '+00:00', '+07:00')) = ?`,
                [userId, todayStr]
            );
            if (Number((dailyCheck as any[])[0]?.cnt || 0) > 0) {
                throw new Error('MYSTERY_BOX_DAILY_LIMIT');
            }
        }

        if (item.price_type === 'DIAMOND') {
            if (wallet.diamond_balance < chargePrice) throw new Error('INSUFFICIENT_BALANCE');
            await connection.execute(
                `UPDATE wallets SET diamond_balance = diamond_balance - ? WHERE user_id = ?`,
                [chargePrice, userId]
            );
        } else {
            if (wallet.coin_balance < chargePrice) throw new Error('INSUFFICIENT_BALANCE');
            await connection.execute(
                `UPDATE wallets SET coin_balance = coin_balance - ? WHERE user_id = ?`,
                [chargePrice, userId]
            );
        }

        if (voucherApplied) {
            await markUserVoucherUsed(connection, voucherApplied.id, item.id);
        }

        if (item.type === 'MYSTERY_BOX') {
            const poolCols = voucherReady
                ? `id, name, type, description, image_url, discount_percent, duration_days`
                : `id, name, type, description, image_url, 0 AS discount_percent, 14 AS duration_days`;
            const placeholders = MYSTERY_REWARD_POOL_TYPES.map(() => '?').join(', ');
            const [poolRows] = await connection.execute(
                `SELECT ${poolCols}
                 FROM items
                 WHERE type IN (${placeholders}) AND is_active = TRUE`,
                [...MYSTERY_REWARD_POOL_TYPES]
            );
            const candidates = poolRows as any[];
            if (candidates.length === 0) {
                throw new Error('MYSTERY_BOX_EMPTY_POOL');
            }

            const picked = pickMysteryRewardCandidate(candidates, weekend);
            let voucherMeta: { voucherId: string; expiresAt: string; discountPercent: number; durationDays: number } | null = null;

            if (VOUCHER_TYPES.has(picked.type) && voucherReady) {
                voucherMeta = await grantUserVoucher(connection, {
                    userId,
                    itemId: picked.id,
                    voucherType: picked.type as VoucherType,
                    discountPercent: picked.discount_percent,
                    durationDays: picked.duration_days,
                    source: 'MYSTERY_BOX',
                });
            } else {
                await connection.execute(
                    `INSERT INTO user_items (id, user_id, item_id, quantity, is_active)
                     VALUES (?, ?, ?, 1, FALSE)
                     ON DUPLICATE KEY UPDATE quantity = quantity + 1`,
                    [uuidv4(), userId, picked.id]
                );
            }

            await connection.execute(
                `INSERT INTO billing_transactions (id, user_id, amount, transaction_type, metadata)
                 VALUES (?, ?, ?, 'BUY_ITEM', ?)`,
                [
                    uuidv4(),
                    userId,
                    -chargePrice,
                    JSON.stringify({
                        item_id: item.id,
                        item_name: item.name,
                        item_type: 'MYSTERY_BOX',
                        price_type: item.price_type || 'COIN',
                        reward_item_id: picked.id,
                        reward_item_type: picked.type,
                        reward_item_name: picked.name,
                        ...(voucherMeta ? { reward_voucher_id: voucherMeta.voucherId, expires_at: voucherMeta.expiresAt } : {}),
                        is_weekend: weekend,
                    }),
                ]
            );

            const isRareVoucher =
                picked.type === 'PAYMENT_VOUCHER' ||
                (picked.type === 'SHOP_VOUCHER' && Number(picked.discount_percent || 0) >= 25);

            mysteryReward = {
                id: picked.id,
                name: picked.name,
                type: picked.type,
                description: picked.description || null,
                image_url: picked.image_url || null,
                rarity: RARE_REWARD_TYPES.has(picked.type) || isRareVoucher ? 'RARE' : 'COMMON',
                isWeekend: weekend,
                ...(voucherMeta
                    ? {
                          discountPercent: voucherMeta.discountPercent,
                          durationDays: voucherMeta.durationDays,
                          expiresAt: voucherMeta.expiresAt,
                      }
                    : {}),
            };
        } else if (VOUCHER_TYPES.has(item.type)) {
            grantedVoucher = await grantUserVoucher(connection, {
                userId,
                itemId: item.id,
                voucherType: item.type as VoucherType,
                discountPercent: item.discount_percent,
                durationDays: item.duration_days,
                source: 'STORE',
            });

            await connection.execute(
                `INSERT INTO billing_transactions (id, user_id, amount, transaction_type, metadata)
                 VALUES (?, ?, ?, 'BUY_ITEM', ?)`,
                [
                    uuidv4(),
                    userId,
                    -chargePrice,
                    JSON.stringify({
                        item_id: item.id,
                        item_name: item.name,
                        item_type: item.type,
                        price_type: item.price_type || 'COIN',
                        voucher_id: grantedVoucher.voucherId,
                        discount_percent: grantedVoucher.discountPercent,
                        duration_days: grantedVoucher.durationDays,
                        expires_at: grantedVoucher.expiresAt,
                    }),
                ]
            );
        } else {
            await connection.execute(
                `INSERT INTO user_items (id, user_id, item_id, quantity, is_active)
                 VALUES (?, ?, ?, 1, FALSE)
                 ON DUPLICATE KEY UPDATE quantity = quantity + 1`,
                [uuidv4(), userId, item.id]
            );

            await connection.execute(
                `INSERT INTO billing_transactions (id, user_id, amount, transaction_type, metadata)
                 VALUES (?, ?, ?, 'BUY_ITEM', ?)`,
                [
                    uuidv4(),
                    userId,
                    -chargePrice,
                    JSON.stringify({
                        item_id: item.id,
                        item_name: item.name,
                        item_type: item.type,
                        price_type: item.price_type || 'COIN',
                        original_price: item.price,
                        charged_price: chargePrice,
                        ...(voucherApplied
                            ? {
                                  voucher_id: voucherApplied.id,
                                  voucher_name: voucherApplied.name,
                                  voucher_discount_percent: voucherApplied.discountPercent,
                              }
                            : {}),
                    }),
                ]
            );
        }

        await connection.commit();

        if (item.type === 'MYSTERY_BOX') {
            try {
                await redis.set(getMysteryBoxRedisKey(userId), '1', 'EX', MYSTERY_BOX_DAILY_TTL_SEC);
            } catch {
                // Không làm lỗi giao dịch đã commit nếu Redis cache ghi thất bại
            }
        }

        // --- Achievement Events (chạy sau commit) ---
        if (item.price_type !== 'DIAMOND' && chargePrice > 0) {
            await updateAchievementProgress(userId, 'total_coin_spent', chargePrice);
            await updateGoalProgress(userId, 'total_coin_spent', chargePrice);
        }

        if (item.collection_id) {
            const collectionId = item.collection_id;
            const [countRows] = await pool.execute(
                `SELECT
                   (SELECT COUNT(*) FROM items WHERE collection_id = ? AND is_active = TRUE) AS total_items,
                   (SELECT COUNT(DISTINCT ui.item_id) FROM user_items ui
                    JOIN items i ON ui.item_id = i.id
                    WHERE i.collection_id = ? AND ui.user_id = ? AND ui.quantity > 0 AND i.is_active = TRUE) AS owned_items`,
                [collectionId, collectionId, userId]
            );
            const { total_items, owned_items } = (countRows as any[])[0];
            const ownedNum = Number(owned_items || 0);
            const totalNum = Number(total_items || 0);

            // Đồng bộ tiến độ sở hữu riêng cho bộ sưu tập vừa mua vật phẩm
            await setAchievementProgress(userId, `collection_items:${collectionId}`, ownedNum);
            await updateGoalProgress(userId, `collection_items:${collectionId}`, 1);

            if (totalNum > 0 && ownedNum >= totalNum) {
                const [completedColsRows] = await pool.execute(
                    `SELECT COUNT(*) AS completed_cnt FROM (
                        SELECT c.id,
                               COUNT(DISTINCT i.id) AS total_cnt,
                               COUNT(DISTINCT ui.item_id) AS owned_cnt
                        FROM collections c
                        JOIN items i ON i.collection_id = c.id AND i.is_active = TRUE
                        LEFT JOIN user_items ui ON ui.item_id = i.id AND ui.user_id = ? AND ui.quantity > 0
                        WHERE c.is_deleted = FALSE
                        GROUP BY c.id
                        HAVING total_cnt > 0 AND owned_cnt >= total_cnt
                    ) sub`,
                    [userId]
                );
                const completedCnt = Number((completedColsRows as any[])[0]?.completed_cnt || 1);
                await setAchievementProgress(userId, 'collection_completed', completedCnt);
                await updateGoalProgress(userId, 'collection_completed', 1);
            }
        }

        return { mysteryReward, grantedVoucher, chargedPrice: chargePrice, originalPrice: item.price, voucherApplied };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

export const equipItemInDb = async (userId: string, itemId: string) => {
    const [ownedRows] = await pool.execute(
        `SELECT id FROM user_items WHERE user_id = ? AND item_id = ? AND quantity > 0`,
        [userId, itemId]
    );
    if ((ownedRows as any[]).length === 0) {
        throw new Error('NOT_OWNED');
    }

    const item = await findItemById(itemId);
    if (!item) throw new Error('NOT_FOUND');

    if (item.type === 'AVATAR') {
        await pool.execute(`UPDATE users SET avatar_url = ? WHERE id = ?`, [item.image_url, userId]);
    } else if (item.type === 'COVER_PHOTO') {
        await pool.execute(`UPDATE users SET cover_url = ? WHERE id = ?`, [item.image_url, userId]);
    } else {
        throw new Error('NOT_EQUIPPABLE');
    }
};

export const useOrToggleItemInDb = async (userId: string, itemId: string) => {
    const item = await findItemById(itemId);
    if (!item) throw new Error('NOT_FOUND');

    if (TOGGLEABLE_BOOSTER_TYPES.has(item.type)) {
        const [ownedRows] = await pool.execute(
            `SELECT id, quantity, is_active FROM user_items WHERE user_id = ? AND item_id = ? AND quantity > 0 LIMIT 1`,
            [userId, itemId]
        );
        const owned = (ownedRows as any[])[0];
        if (!owned) throw new Error('NOT_OWNED');

        const nextActive = !Boolean(owned.is_active);
        await pool.execute(`UPDATE user_items SET is_active = ? WHERE id = ?`, [nextActive, owned.id]);

        const actionLabel = item.type === 'STREAK_FREEZE'
            ? (nextActive ? 'Đã bật chế độ tự động Đóng băng chuỗi!' : 'Đã tắt chế độ tự động Đóng băng chuỗi.')
            : (nextActive ? `Đã kích hoạt "${item.name}" cho trận Arena tiếp theo!` : `Đã tạm tắt "${item.name}".`);

        const streakInfo = item.type === 'STREAK_FREEZE'
            ? await getStreakStatus(userId)
            : undefined;

        return {
            action: 'toggled' as const,
            itemType: item.type,
            isActive: nextActive,
            ...(streakInfo ? { streakInfo } : {}),
            message: actionLabel,
        };
    }

    if (item.type === 'STREAK_RESTORE') {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();

            const [ownedRows] = await connection.execute(
                `SELECT id, quantity FROM user_items WHERE user_id = ? AND item_id = ? AND quantity > 0 FOR UPDATE`,
                [userId, itemId]
            );
            const owned = (ownedRows as any[])[0];
            if (!owned) throw new Error('NOT_OWNED');

            const [walletRows] = await connection.execute(
                `SELECT current_streak, longest_streak, previous_streak, streak_broken_at,
                        DATE_FORMAT(last_study_date, '%Y-%m-%d') AS last_study_str
                 FROM wallets WHERE user_id = ? FOR UPDATE`,
                [userId]
            );
            const wallet = (walletRows as any[])[0];
            if (!wallet) throw new Error('NO_LOST_STREAK');

            const todayStr = getVNDateString();
            const nowMs = Date.now();
            const lastStudyStr: string | null = wallet.last_study_str || null;
            const currentStreak = Number(wallet.current_streak || 0);
            const previousStreak = Number(wallet.previous_streak || 0);
            const storedBrokenAtMs = parseUtcTimestampMs(wallet.streak_broken_at);
            const hasStoredWindow =
                previousStreak > 0 &&
                storedBrokenAtMs !== null &&
                storedBrokenAtMs + STREAK_RESTORE_WINDOW_MS > nowMs;

            let restoredStreak = 0;

            if (lastStudyStr === todayStr) {
                if (previousStreak > 0 && storedBrokenAtMs !== null) {
                    if (!hasStoredWindow) throw new Error('RESTORE_WINDOW_EXPIRED');
                    restoredStreak = previousStreak + currentStreak;
                }
            } else if (lastStudyStr) {
                const diffDays = Math.round(
                    (parseIsoDateToUtcMs(todayStr) - parseIsoDateToUtcMs(lastStudyStr)) / (1000 * 60 * 60 * 24)
                );

                if (diffDays === 1) {
                    if (previousStreak > 0 && storedBrokenAtMs !== null) {
                        if (!hasStoredWindow) throw new Error('RESTORE_WINDOW_EXPIRED');
                        restoredStreak = previousStreak + currentStreak + 1;
                    }
                } else if (diffDays > 1 && currentStreak > 0) {
                    const tier = await getUserTier(userId);
                    const hasElite = Boolean(getTierLimit('autoStreakImmunity', tier));
                    if (hasElite) throw new Error('STREAK_STILL_PROTECTED');

                    const daysMissed = diffDays - 1;
                    const [freezeItemRows] = await connection.execute(
                        `SELECT ui.id, ui.quantity
                         FROM user_items ui
                         JOIN items i ON ui.item_id = i.id
                         WHERE ui.user_id = ? AND i.type = 'STREAK_FREEZE' AND ui.is_active = TRUE AND ui.quantity > 0
                         FOR UPDATE`,
                        [userId]
                    );
                    const freezeRows = freezeItemRows as Array<{ id: string; quantity: number }>;
                    const totalActiveFreeze = freezeRows.reduce((sum, r) => sum + Number(r.quantity || 0), 0);

                    if (totalActiveFreeze >= daysMissed) {
                        throw new Error('STREAK_STILL_PROTECTED');
                    }

                    const brokenAtMs = computeBrokenAtMs(lastStudyStr, totalActiveFreeze);
                    if (brokenAtMs + STREAK_RESTORE_WINDOW_MS <= nowMs) {
                        throw new Error('RESTORE_WINDOW_EXPIRED');
                    }

                    // Nếu user đang bật Freeze nhưng không đủ cho kỳ nghỉ, trừ phần Freeze đã đỡ các ngày đầu
                    for (const fRow of freezeRows) {
                        if (Number(fRow.quantity || 0) > 0) {
                            await connection.execute(`DELETE FROM user_items WHERE id = ?`, [fRow.id]);
                        }
                    }

                    restoredStreak = currentStreak + 1;
                }
            }

            if (restoredStreak <= 0) {
                throw new Error('NO_LOST_STREAK');
            }

            const nextQty = Number(owned.quantity) - 1;
            if (nextQty > 0) {
                await connection.execute(`UPDATE user_items SET quantity = ? WHERE id = ?`, [nextQty, owned.id]);
            } else {
                await connection.execute(`DELETE FROM user_items WHERE id = ?`, [owned.id]);
            }

            const newLongest = Math.max(Number(wallet.longest_streak || 0), restoredStreak);
            await connection.execute(
                `UPDATE wallets
                 SET current_streak = ?, longest_streak = ?, previous_streak = 0, streak_broken_at = NULL, last_study_date = ?
                 WHERE user_id = ?`,
                [restoredStreak, newLongest, todayStr, userId]
            );

            await connection.commit();

            await setAchievementProgress(userId, 'current_streak', restoredStreak);
            const streakInfo = await getStreakStatus(userId);

            return {
                action: 'restored' as const,
                itemType: 'STREAK_RESTORE',
                restoredStreak,
                streakInfo,
                message: `Khôi phục thành công! Chuỗi ngày học của bạn đã trở lại ${restoredStreak} ngày.`,
            };
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    throw new Error('NOT_USABLE');
};
