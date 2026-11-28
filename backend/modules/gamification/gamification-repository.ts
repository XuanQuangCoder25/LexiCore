import { pool } from '../../config/mysql';
import { v4 as uuidv4 } from 'uuid';
import { calculateNewLevel } from '../../utils/level';

let cachedHasAchievementClaimCols: boolean | null = null;

async function hasAchievementClaimColumns(): Promise<boolean> {
    if (cachedHasAchievementClaimCols === true) return true;
    try {
        const [rows] = await pool.execute(
            `SELECT COUNT(*) AS cnt
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME = 'user_achievements'
               AND COLUMN_NAME = 'is_claimed'`
        );
        const exists = Number((rows as any[])[0]?.cnt || 0) > 0;
        if (exists) cachedHasAchievementClaimCols = true;
        return exists;
    } catch {
        return false;
    }
}

export const getDailyGoals = async (userId: string) => {
    const now = new Date();
    // Ngày hôm nay (YYYY-MM-DD)
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    // Đầu tuần (Thứ 2) để scope weekly goals
    const dayOfWeek = now.getDay(); // 0=Sun, 1=Mon, ...
    const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - daysSinceMonday);
    const weekStartStr = `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(2, '0')}-${String(weekStart.getDate()).padStart(2, '0')}`;

    const [activeDefsRows] = await pool.execute(
        `SELECT id, type FROM daily_goal_definitions WHERE is_active = TRUE ORDER BY id ASC`
    );
    const activeDefs = activeDefsRows as Array<{ id: string; type: 'DAILY' | 'WEEKLY' }>;
    const activeDailyIds = activeDefs.filter((d) => d.type === 'DAILY').slice(0, 3).map((d) => d.id);
    const activeWeeklyIds = activeDefs.filter((d) => d.type === 'WEEKLY').slice(0, 3).map((d) => d.id);

    const fetchScopedGoals = async (type: 'DAILY' | 'WEEKLY', dateStr: string) => {
        const [rows] = await pool.execute(
            `SELECT udg.id as user_goal_id, udg.goal_id, d.title, d.description, d.icon, d.target_value, d.reward_coin, d.reward_exp, d.type,
                    udg.current_progress, udg.is_completed, udg.is_claimed
             FROM user_daily_goals udg
             JOIN daily_goal_definitions d ON udg.goal_id = d.id
             WHERE udg.user_id = ? AND udg.date = ? AND d.type = ? AND d.is_active = TRUE
             ORDER BY d.id ASC
             LIMIT 3`,
            [userId, dateStr, type]
        );
        return rows as any[];
    };

    let dailyGoals = await fetchScopedGoals('DAILY', today);
    const existingDailySet = new Set(dailyGoals.map((g) => g.goal_id));
    const missingDaily = activeDailyIds.filter((id) => !existingDailySet.has(id));
    if (missingDaily.length > 0) {
        for (const goalId of missingDaily) {
            await pool.execute(
                `INSERT IGNORE INTO user_daily_goals (id, user_id, goal_id, date) VALUES (?, ?, ?, ?)`,
                [uuidv4(), userId, goalId, today]
            );
        }
        dailyGoals = await fetchScopedGoals('DAILY', today);
    }

    let weeklyGoals = await fetchScopedGoals('WEEKLY', weekStartStr);
    const existingWeeklySet = new Set(weeklyGoals.map((g) => g.goal_id));
    const missingWeekly = activeWeeklyIds.filter((id) => !existingWeeklySet.has(id));
    if (missingWeekly.length > 0) {
        for (const goalId of missingWeekly) {
            await pool.execute(
                `INSERT IGNORE INTO user_daily_goals (id, user_id, goal_id, date) VALUES (?, ?, ?, ?)`,
                [uuidv4(), userId, goalId, weekStartStr]
            );
        }
        weeklyGoals = await fetchScopedGoals('WEEKLY', weekStartStr);
    }

    return [...dailyGoals, ...weeklyGoals];
};

export const claimDailyGoal = async (userId: string, userGoalId: string) => {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const [rows] = await connection.execute(
            `SELECT udg.is_completed, udg.is_claimed, d.reward_coin, d.reward_exp 
             FROM user_daily_goals udg
             JOIN daily_goal_definitions d ON udg.goal_id = d.id
             WHERE udg.id = ? AND udg.user_id = ?
             FOR UPDATE`,
            [userGoalId, userId]
        );
        const goal = (rows as any[])[0];

        if (!goal) throw new Error("Không tìm thấy nhiệm vụ");
        if (!goal.is_completed) throw new Error("Nhiệm vụ chưa hoàn thành");
        if (goal.is_claimed) throw new Error("Đã nhận thưởng rồi");

        await connection.execute(
            `UPDATE user_daily_goals SET is_claimed = TRUE WHERE id = ?`,
            [userGoalId]
        );

        const [walletRows] = await connection.execute(
            `SELECT coin_balance, diamond_balance, exp, level FROM wallets WHERE user_id = ? FOR UPDATE`,
            [userId]
        );
        const wallet = (walletRows as any[])[0];
        if (!wallet) throw new Error("Không tìm thấy ví người dùng");

        let newExp = Number(wallet.exp || 0);
        let newLevel = Number(wallet.level || 1);

        if (goal.reward_exp > 0) {
            const levelInfo = calculateNewLevel(newLevel, newExp, Number(goal.reward_exp));
            newExp = levelInfo.newExp;
            newLevel = levelInfo.newLevel;
        }

        const rewardCoin = Number(goal.reward_coin || 0);
        const rewardExp = Number(goal.reward_exp || 0);
        const newCoinBalance = Number(wallet.coin_balance || 0) + rewardCoin;
        const newDiamondBalance = Number(wallet.diamond_balance || 0);

        await connection.execute(
            `UPDATE wallets SET coin_balance = coin_balance + ?, exp = ?, level = ? WHERE user_id = ?`,
            [rewardCoin, newExp, newLevel, userId]
        );

        await connection.execute(
            `INSERT INTO billing_transactions (id, user_id, amount, transaction_type, metadata)
             VALUES (?, ?, ?, 'EARN_DAILY_GOAL', ?)`,
            [uuidv4(), userId, rewardCoin, JSON.stringify({ source: 'daily_goal', user_goal_id: userGoalId, reward_exp: rewardExp })]
        );

        await connection.commit();
        return {
            message: "Nhận thưởng thành công",
            reward_coin: rewardCoin,
            reward_exp: rewardExp,
            coin_balance: newCoinBalance,
            diamond_balance: newDiamondBalance,
            exp: newExp,
            level: newLevel,
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

/**
 * Đồng bộ tiến độ các thành tựu có nguồn dữ liệu snapshot trực tiếp trong DB
 * (sở hữu vật phẩm theo từng Collection, tổng Collection hoàn thiện, chuỗi ngày streak).
 */
export const syncUserAchievementSnapshots = async (userId: string) => {
    const [defRows] = await pool.execute(
        `SELECT id, target_value, metric_key
         FROM achievement_definitions
         WHERE is_deleted = FALSE
           AND (
               metric_key LIKE 'collection_items:%'
               OR metric_key IN ('collection_completed', 'current_streak', 'total_active_days', 'user_level', 'pvp_win_streak')
           )`
    );
    const defs = defRows as Array<{ id: string; target_value: number; metric_key: string }>;
    if (defs.length === 0) return;

    const [ownedByColRows] = await pool.execute(
        `SELECT i.collection_id, COUNT(DISTINCT ui.item_id) AS owned_items
         FROM user_items ui
         JOIN items i ON ui.item_id = i.id
         WHERE ui.user_id = ? AND ui.quantity > 0 AND i.collection_id IS NOT NULL AND i.is_active = TRUE
         GROUP BY i.collection_id`,
        [userId]
    );
    const ownedByCol = new Map<string, number>();
    for (const row of ownedByColRows as Array<{ collection_id: string; owned_items: number }>) {
        ownedByCol.set(String(row.collection_id), Number(row.owned_items || 0));
    }

    const [colTotalsRows] = await pool.execute(
        `SELECT c.id AS collection_id, COUNT(i.id) AS total_items
         FROM collections c
         LEFT JOIN items i ON i.collection_id = c.id AND i.is_active = TRUE
         WHERE c.is_deleted = FALSE
         GROUP BY c.id`
    );
    let completedCollections = 0;
    for (const row of colTotalsRows as Array<{ collection_id: string; total_items: number }>) {
        const total = Number(row.total_items || 0);
        const owned = ownedByCol.get(String(row.collection_id)) || 0;
        if (total > 0 && owned >= total) {
            completedCollections += 1;
        }
    }

    const [walletRows] = await pool.execute(
        `SELECT current_streak, longest_streak, level, arena_longest_win_streak FROM wallets WHERE user_id = ?`,
        [userId]
    );
    const wallet = (walletRows as any[])[0];
    const bestStreak = Math.max(Number(wallet?.current_streak || 0), Number(wallet?.longest_streak || 0));
    const currentLevel = Number(wallet?.level || 1);
    const bestPvpWinStreak = Number(wallet?.arena_longest_win_streak || 0);
    const hasClaimCols = await hasAchievementClaimColumns();

    for (const def of defs) {
        let liveValue: number | null = null;
        let allowExactOverwrite = false;

        if (def.metric_key.startsWith('collection_items:')) {
            const colId = def.metric_key.slice('collection_items:'.length);
            liveValue = ownedByCol.get(colId) || 0;
            allowExactOverwrite = true;
        } else if (def.metric_key === 'collection_completed') {
            liveValue = completedCollections;
            allowExactOverwrite = true;
        } else if (def.metric_key === 'current_streak') {
            liveValue = bestStreak;
        } else if (def.metric_key === 'user_level') {
            liveValue = currentLevel;
        } else if (def.metric_key === 'pvp_win_streak') {
            liveValue = bestPvpWinStreak;
        }

        if (liveValue === null || (liveValue <= 0 && !allowExactOverwrite)) continue;

        const targetVal = Math.max(1, Number(def.target_value || 1));
        const shouldUnlock = liveValue >= targetVal;

        if (allowExactOverwrite) {
            if (hasClaimCols) {
                await pool.execute(
                    `INSERT INTO user_achievements (id, user_id, achievement_id, current_progress, is_unlocked, unlocked_at)
                     VALUES (?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                        current_progress = CASE WHEN is_claimed = TRUE THEN GREATEST(current_progress, ?) ELSE ? END,
                        is_unlocked = CASE WHEN is_claimed = TRUE THEN TRUE ELSE (? >= ?) END,
                        unlocked_at = CASE
                            WHEN is_unlocked = TRUE THEN unlocked_at
                            WHEN ? >= ? THEN CURRENT_TIMESTAMP
                            ELSE NULL
                        END`,
                    [
                        uuidv4(),
                        userId,
                        def.id,
                        liveValue,
                        shouldUnlock ? 1 : 0,
                        shouldUnlock ? new Date() : null,
                        liveValue,
                        liveValue,
                        liveValue,
                        targetVal,
                        liveValue,
                        targetVal,
                    ]
                );
            } else {
                await pool.execute(
                    `INSERT INTO user_achievements (id, user_id, achievement_id, current_progress, is_unlocked, unlocked_at)
                     VALUES (?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                        current_progress = ?,
                        is_unlocked = (? >= ?),
                        unlocked_at = CASE
                            WHEN is_unlocked = TRUE THEN unlocked_at
                            WHEN ? >= ? THEN CURRENT_TIMESTAMP
                            ELSE NULL
                        END`,
                    [
                        uuidv4(),
                        userId,
                        def.id,
                        liveValue,
                        shouldUnlock ? 1 : 0,
                        shouldUnlock ? new Date() : null,
                        liveValue,
                        liveValue,
                        targetVal,
                        liveValue,
                        targetVal,
                    ]
                );
            }
        } else if (liveValue > 0) {
            await pool.execute(
                `INSERT INTO user_achievements (id, user_id, achievement_id, current_progress, is_unlocked, unlocked_at)
                 VALUES (?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    current_progress = GREATEST(current_progress, ?),
                    is_unlocked = CASE WHEN current_progress >= ? THEN TRUE ELSE is_unlocked END,
                    unlocked_at = CASE WHEN current_progress >= ? AND unlocked_at IS NULL THEN CURRENT_TIMESTAMP ELSE unlocked_at END`,
                [
                    uuidv4(),
                    userId,
                    def.id,
                    liveValue,
                    shouldUnlock ? 1 : 0,
                    shouldUnlock ? new Date() : null,
                    liveValue,
                    targetVal,
                    targetVal,
                ]
            );
        }
    }
};

export const getAchievements = async (userId: string) => {
    await syncUserAchievementSnapshots(userId);
    const hasClaimCols = await hasAchievementClaimColumns();

    const selectClaimCols = hasClaimCols
        ? `IFNULL(ua.is_claimed, 0) as is_claimed, ua.claimed_at`
        : `0 as is_claimed, NULL as claimed_at`;

    const [rows] = await pool.execute(
        `SELECT a.id as achievement_id, a.title, a.description, a.icon, a.category, a.target_value, a.metric_key,
                a.reward_coin, a.reward_diamond, a.reward_exp,
                IFNULL(ua.current_progress, 0) as current_progress,
                IFNULL(ua.is_unlocked, 0) as is_unlocked,
                ua.unlocked_at,
                ${selectClaimCols}
         FROM achievement_definitions a
         LEFT JOIN user_achievements ua ON a.id = ua.achievement_id AND ua.user_id = ?
         WHERE a.is_deleted = FALSE
         ORDER BY a.category, a.target_value, a.id`,
        [userId]
    );
    return rows;
};

export const claimAchievement = async (userId: string, achievementId: string) => {
    const hasClaimCols = await hasAchievementClaimColumns();
    if (!hasClaimCols) {
        throw new Error('Cơ sở dữ liệu chưa cập nhật cột is_claimed. Vui lòng chạy file migration_gamification_rewards.sql trên DataGrip.');
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const [rows] = await connection.execute(
            `SELECT a.id AS achievement_id, a.title, a.target_value, a.reward_coin, a.reward_diamond, a.reward_exp,
                    ua.id AS user_ach_id, IFNULL(ua.current_progress, 0) AS current_progress,
                    IFNULL(ua.is_unlocked, 0) AS is_unlocked, IFNULL(ua.is_claimed, 0) AS is_claimed
             FROM achievement_definitions a
             LEFT JOIN user_achievements ua ON a.id = ua.achievement_id AND ua.user_id = ?
             WHERE a.id = ? AND a.is_deleted = FALSE
             FOR UPDATE`,
            [userId, achievementId]
        );
        const row = (rows as any[])[0];

        if (!row) throw new Error('Không tìm thấy thành tựu.');

        const targetVal = Math.max(1, Number(row.target_value || 1));
        const reachedGoal = Boolean(row.is_unlocked) || Number(row.current_progress || 0) >= targetVal;
        if (!reachedGoal) throw new Error('Bạn chưa hoàn thành điều kiện của thành tựu này.');
        if (row.is_claimed) throw new Error('Bạn đã nhận thưởng thành tựu này rồi.');

        if (row.user_ach_id) {
            await connection.execute(
                `UPDATE user_achievements
                 SET is_unlocked = TRUE,
                     unlocked_at = COALESCE(unlocked_at, CURRENT_TIMESTAMP),
                     is_claimed = TRUE,
                     claimed_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [row.user_ach_id]
            );
        } else {
            await connection.execute(
                `INSERT INTO user_achievements (id, user_id, achievement_id, current_progress, is_unlocked, unlocked_at, is_claimed, claimed_at)
                 VALUES (?, ?, ?, ?, TRUE, CURRENT_TIMESTAMP, TRUE, CURRENT_TIMESTAMP)`,
                [uuidv4(), userId, achievementId, targetVal]
            );
        }

        const [walletRows] = await connection.execute(
            `SELECT coin_balance, diamond_balance, exp, level FROM wallets WHERE user_id = ? FOR UPDATE`,
            [userId]
        );
        const wallet = (walletRows as any[])[0];
        if (!wallet) throw new Error('Không tìm thấy ví người dùng.');

        const rewardCoin = Number(row.reward_coin || 0);
        const rewardDiamond = Number(row.reward_diamond || 0);
        const rewardExp = Number(row.reward_exp || 0);

        let newExp = Number(wallet.exp || 0);
        let newLevel = Number(wallet.level || 1);
        if (rewardExp > 0) {
            const levelInfo = calculateNewLevel(newLevel, newExp, rewardExp);
            newExp = levelInfo.newExp;
            newLevel = levelInfo.newLevel;
        }

        const newCoinBalance = Number(wallet.coin_balance || 0) + rewardCoin;
        const newDiamondBalance = Number(wallet.diamond_balance || 0) + rewardDiamond;

        await connection.execute(
            `UPDATE wallets
             SET coin_balance = coin_balance + ?, diamond_balance = diamond_balance + ?, exp = ?, level = ?
             WHERE user_id = ?`,
            [rewardCoin, rewardDiamond, newExp, newLevel, userId]
        );

        await connection.execute(
            `INSERT INTO billing_transactions (id, user_id, amount, transaction_type, metadata)
             VALUES (?, ?, ?, 'EARN_ACHIEVEMENT', ?)`,
            [
                uuidv4(),
                userId,
                rewardCoin > 0 ? rewardCoin : rewardDiamond,
                JSON.stringify({
                    source: 'achievement',
                    achievement_id: achievementId,
                    title: row.title,
                    reward_coin: rewardCoin,
                    reward_diamond: rewardDiamond,
                    reward_exp: rewardExp,
                }),
            ]
        );

        await connection.commit();
        return {
            message: 'Nhận thưởng thành tựu thành công!',
            achievement_id: achievementId,
            title: row.title,
            reward_coin: rewardCoin,
            reward_diamond: rewardDiamond,
            reward_exp: rewardExp,
            coin_balance: newCoinBalance,
            diamond_balance: newDiamondBalance,
            exp: newExp,
            level: newLevel,
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

export const getLeaderboard = async () => {
    const [rows] = await pool.execute(
`SELECT u.id, u.full_name, u.avatar_url,
                COALESCE(w.leaderboard_point, 0) as leaderboard_point,
                COALESCE(w.leaderboard_point, 0) as rank_point,
                COALESCE(w.level, 1) as level,
                COALESCE(w.arena_rank, 'BRONZE') as arena_rank, CASE WHEN s.status = 'ACTIVE' AND s.expires_at > NOW() THEN s.tier ELSE 'FREE' END AS tier
         FROM wallets w
         JOIN users u ON w.user_id = u.id LEFT JOIN user_subscription s ON s.user_id = u.id
         WHERE u.status = 'ACTIVE'
         ORDER BY w.leaderboard_point DESC, w.level DESC
         LIMIT 50`,
        []
    );
    return rows;
};

export const getCollections = async (userId: string) => {
    const [rows] = await pool.execute(
        `SELECT 
            c.id, c.name, c.description, c.unlock_level, c.theme_color,
            (w.level >= c.unlock_level) as is_unlocked,
            (SELECT COUNT(*) FROM items WHERE collection_id = c.id) as total_items,
            (SELECT COUNT(DISTINCT ui.item_id) 
             FROM user_items ui 
             JOIN items i ON ui.item_id = i.id 
             WHERE i.collection_id = c.id AND ui.user_id = ?) as current_items,
            (SELECT image_url FROM items WHERE collection_id = c.id AND type = 'COVER_PHOTO' LIMIT 1) as image_url
         FROM collections c
         CROSS JOIN (SELECT level FROM wallets WHERE user_id = ?) w
         ORDER BY c.unlock_level ASC`,
        [userId, userId]
    );

    return rows;
};

export const getCollectionItems = async (collectionId: string, userId: string) => {
    const [rows] = await pool.execute(
        `SELECT 
            i.id, i.name, i.type, i.price, i.price_type, i.description, i.image_url, i.required_level, i.collection_id,
            CASE WHEN ui.item_id IS NOT NULL THEN 1 ELSE 0 END as is_owned,
            CASE 
                WHEN i.type = 'AVATAR' AND u.avatar_url = i.image_url THEN 1
                WHEN i.type = 'COVER_PHOTO' AND u.cover_url = i.image_url THEN 1
                ELSE 0 
            END as is_equipped
         FROM items i
         LEFT JOIN user_items ui ON ui.item_id = i.id AND ui.user_id = ?
         LEFT JOIN users u ON u.id = ?
         WHERE i.collection_id = ? AND i.is_active = 1
         ORDER BY i.type DESC, i.name ASC`,
        [userId, userId, collectionId]
    );

    return rows as any[];
};

export const updateAchievementProgress = async (userId: string, metricKey: string, incrementValue: number = 1) => {
    const [achievements] = await pool.execute(
        `SELECT id, target_value FROM achievement_definitions WHERE metric_key = ? AND is_deleted = FALSE`,
        [metricKey]
    );

    const defs = achievements as any[];
    if (defs.length === 0) return;

    for (const def of defs) {
        await pool.execute(
            `INSERT INTO user_achievements (id, user_id, achievement_id, current_progress)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE current_progress = current_progress + ?`,
            [uuidv4(), userId, def.id, incrementValue, incrementValue]
        );

        await pool.execute(
            `UPDATE user_achievements 
             SET is_unlocked = TRUE, unlocked_at = COALESCE(unlocked_at, CURRENT_TIMESTAMP)
             WHERE user_id = ? AND achievement_id = ? AND current_progress >= ? AND is_unlocked = FALSE`,
            [userId, def.id, def.target_value]
        );
    }
};

/**
 * Đặt giá trị tuyệt đối cho một metric (chỉ tăng, không giảm).
 * Dùng cho các chỉ số như current_streak (giá trị thực tế không phải tổng cộng dồn).
 */
export const setAchievementProgress = async (userId: string, metricKey: string, absoluteValue: number) => {
    const [achievements] = await pool.execute(
        `SELECT id, target_value FROM achievement_definitions WHERE metric_key = ? AND is_deleted = FALSE`,
        [metricKey]
    );
    const defs = achievements as any[];
    if (defs.length === 0) return;

    for (const def of defs) {
        // Dùng GREATEST để chỉ cập nhật nếu giá trị mới LỚN HƠN giá trị cũ (tránh bị giảm)
        await pool.execute(
            `INSERT INTO user_achievements (id, user_id, achievement_id, current_progress)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE current_progress = GREATEST(current_progress, ?)`,
            [uuidv4(), userId, def.id, absoluteValue, absoluteValue]
        );
        await pool.execute(
            `UPDATE user_achievements 
             SET is_unlocked = TRUE, unlocked_at = COALESCE(unlocked_at, CURRENT_TIMESTAMP)
             WHERE user_id = ? AND achievement_id = ? AND current_progress >= ? AND is_unlocked = FALSE`,
            [userId, def.id, def.target_value]
        );
    }
};

export const updateGoalProgress = async (userId: string, metricKey: string, incrementValue: number = 1) => {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const dayOfWeek = now.getDay();
    const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - daysSinceMonday);
    const weekStartStr = `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(2, '0')}-${String(weekStart.getDate()).padStart(2, '0')}`;

    const [achievements] = await pool.execute(
        `SELECT id, target_value, type FROM daily_goal_definitions WHERE metric_key = ? AND is_active = TRUE`,
        [metricKey]
    );

    const defs = achievements as any[];
    if (defs.length === 0) return;

    for (const def of defs) {
        const dateStr = def.type === 'WEEKLY' ? weekStartStr : today;
        await pool.execute(
            `INSERT IGNORE INTO user_daily_goals (id, user_id, goal_id, date) VALUES (?, ?, ?, ?)`,
            [uuidv4(), userId, def.id, dateStr]
        );

        await pool.execute(
            `UPDATE user_daily_goals 
             SET current_progress = current_progress + ? 
             WHERE user_id = ? AND goal_id = ? AND date = ?`,
            [incrementValue, userId, def.id, dateStr]
        );

        await pool.execute(
            `UPDATE user_daily_goals 
             SET is_completed = TRUE 
             WHERE user_id = ? AND goal_id = ? AND date = ? AND current_progress >= ? AND is_completed = FALSE`,
            [userId, def.id, dateStr, def.target_value]
        );
    }
};
