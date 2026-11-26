import { pool } from '../config/mysql';
import { updateAchievementProgress, setAchievementProgress, updateGoalProgress } from '../modules/gamification/gamification-repository';
import { getTierLimit, getUserTier, getVNDateString } from './tierLimits';

export const STREAK_RESTORE_WINDOW_MS = 48 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export type StreakFlameState = 'LIT' | 'UNLIT' | 'FROZEN' | 'BROKEN' | 'PROTECTED';

export interface StreakStatusInfo {
    displayStreak: number;
    rawStreak: number;
    flameState: StreakFlameState;
    canRestore: boolean;
    restorableStreak: number;
    projectedRestoredStreak: number;
    restoreExpiresAt: string | null;
    hasRestoreItem: boolean;
    restoreItemId: string | null;
}

export function parseIsoDateToUtcMs(dateStr: string): number {
    const [year, month, day] = dateStr.split('-').map(Number);
    return Date.UTC(year || 1970, (month || 1) - 1, day || 1);
}

export function parseUtcTimestampMs(value: unknown): number | null {
    if (!value) return null;
    if (value instanceof Date) {
        const ms = value.getTime();
        return Number.isFinite(ms) ? ms : null;
    }
    const raw = String(value).trim();
    if (!raw) return null;
    const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)
        ? raw
        : `${raw.replace(' ', 'T')}Z`;
    const ms = new Date(normalized).getTime();
    return Number.isFinite(ms) ? ms : null;
}

/**
 * Mốc 00:00 (UTC+7) của ngày đầu tiên user bỏ lỡ mà không có Freeze bảo vệ.
 * VD: Học T2 (23/11), nghỉ T3 (24/11), không có Freeze => đứt lúc 00:00 T4 (25/11 UTC+7).
 * Nếu có 2 Freeze bật => Freeze đỡ T3 & T4, hết Freeze ở T5 => đứt lúc 00:00 T6 (27/11 UTC+7).
 */
export function computeBrokenAtMs(lastStudyStr: string, freezesUsed: number): number {
    return parseIsoDateToUtcMs(lastStudyStr) + (freezesUsed + 2) * DAY_MS - VN_OFFSET_MS;
}

export async function getStreakStatus(userId: string): Promise<StreakStatusInfo> {
    const [walletRows, itemRows, tier] = await Promise.all([
        pool.execute(
            `SELECT current_streak, previous_streak, streak_broken_at,
                    DATE_FORMAT(last_study_date, '%Y-%m-%d') AS last_study_str
             FROM wallets
             WHERE user_id = ?
             LIMIT 1`,
            [userId]
        ).then(([r]) => r as any[]),
        pool.execute(
            `SELECT i.id AS item_id, i.type, ui.quantity, ui.is_active
             FROM user_items ui
             JOIN items i ON ui.item_id = i.id
             WHERE ui.user_id = ? AND i.type IN ('STREAK_FREEZE', 'STREAK_RESTORE') AND ui.quantity > 0`,
            [userId]
        ).then(([r]) => r as any[]),
        getUserTier(userId),
    ]);

    const wallet = walletRows[0];
    const hasElite = Boolean(getTierLimit('autoStreakImmunity', tier));

    let activeFreezeQty = 0;
    let restoreItemId: string | null = null;
    for (const row of itemRows) {
        if (row.type === 'STREAK_FREEZE' && Boolean(row.is_active)) {
            activeFreezeQty += Number(row.quantity || 0);
        } else if (row.type === 'STREAK_RESTORE' && Number(row.quantity || 0) > 0 && !restoreItemId) {
            restoreItemId = String(row.item_id);
        }
    }

    const base: StreakStatusInfo = {
        displayStreak: 0,
        rawStreak: Number(wallet?.current_streak || 0),
        flameState: 'UNLIT',
        canRestore: false,
        restorableStreak: 0,
        projectedRestoredStreak: 0,
        restoreExpiresAt: null,
        hasRestoreItem: Boolean(restoreItemId),
        restoreItemId,
    };

    if (!wallet) return base;

    const todayStr = getVNDateString();
    const nowMs = Date.now();
    const rawStreak = Number(wallet.current_streak || 0);
    const previousStreak = Number(wallet.previous_streak || 0);
    const storedBrokenAtMs = parseUtcTimestampMs(wallet.streak_broken_at);
    const lastStudyStr: string | null = wallet.last_study_str || null;

    const storedExpiresAtMs = storedBrokenAtMs !== null ? storedBrokenAtMs + STREAK_RESTORE_WINDOW_MS : null;
    const hasStoredWindow = previousStreak > 0 && storedExpiresAtMs !== null && storedExpiresAtMs > nowMs;

    if (!lastStudyStr) {
        return {
            ...base,
            displayStreak: rawStreak,
            flameState: hasElite && rawStreak > 0 ? 'PROTECTED' : 'UNLIT',
        };
    }

    if (lastStudyStr === todayStr) {
        return {
            ...base,
            displayStreak: rawStreak,
            flameState: rawStreak > 0 ? (hasElite ? 'PROTECTED' : 'LIT') : 'UNLIT',
            canRestore: hasStoredWindow,
            restorableStreak: hasStoredWindow ? previousStreak : 0,
            projectedRestoredStreak: hasStoredWindow ? previousStreak + rawStreak : 0,
            restoreExpiresAt: hasStoredWindow && storedExpiresAtMs ? new Date(storedExpiresAtMs).toISOString() : null,
        };
    }

    const diffDays = Math.round((parseIsoDateToUtcMs(todayStr) - parseIsoDateToUtcMs(lastStudyStr)) / DAY_MS);

    if (diffDays <= 0) {
        return {
            ...base,
            displayStreak: rawStreak,
            flameState: rawStreak > 0 ? (hasElite ? 'PROTECTED' : 'LIT') : 'UNLIT',
        };
    }

    if (diffDays === 1) {
        return {
            ...base,
            displayStreak: rawStreak,
            flameState: rawStreak > 0 ? (hasElite ? 'PROTECTED' : 'UNLIT') : 'UNLIT',
            canRestore: hasStoredWindow,
            restorableStreak: hasStoredWindow ? previousStreak : 0,
            projectedRestoredStreak: hasStoredWindow ? previousStreak + rawStreak + 1 : 0,
            restoreExpiresAt: hasStoredWindow && storedExpiresAtMs ? new Date(storedExpiresAtMs).toISOString() : null,
        };
    }

    // diffDays > 1 (nghỉ từ 1 ngày trọn vẹn trở lên và hôm nay chưa học)
    const daysMissed = diffDays - 1;

    if (hasElite) {
        return {
            ...base,
            displayStreak: rawStreak,
            flameState: rawStreak > 0 ? 'PROTECTED' : 'UNLIT',
        };
    }

    if (activeFreezeQty >= daysMissed && rawStreak > 0) {
        return {
            ...base,
            displayStreak: rawStreak,
            flameState: 'FROZEN',
        };
    }

    // Đã đứt chuỗi (không đủ Freeze bảo vệ)
    if (rawStreak > 0) {
        const brokenAtMs = computeBrokenAtMs(lastStudyStr, activeFreezeQty);
        const expiresAtMs = brokenAtMs + STREAK_RESTORE_WINDOW_MS;
        const canRestoreNow = expiresAtMs > nowMs;

        return {
            ...base,
            displayStreak: 0,
            flameState: 'BROKEN',
            canRestore: canRestoreNow,
            restorableStreak: canRestoreNow ? rawStreak : 0,
            projectedRestoredStreak: canRestoreNow ? rawStreak + 1 : 0,
            restoreExpiresAt: canRestoreNow ? new Date(expiresAtMs).toISOString() : null,
        };
    }

    return {
        ...base,
        displayStreak: 0,
        flameState: 'BROKEN',
    };
}

export const updateStreak = async (userId: string): Promise<StreakStatusInfo | null> => {
    const connection = await pool.getConnection();
    let newStreak = 1;

    try {
        await connection.beginTransaction();

        const [rows] = await connection.execute(
            `SELECT current_streak, longest_streak, previous_streak, streak_broken_at,
                    DATE_FORMAT(last_study_date, '%Y-%m-%d') AS last_study_str
             FROM wallets
             WHERE user_id = ? FOR UPDATE`,
            [userId]
        );
        const wallet = (rows as any[])[0];
        if (!wallet) {
            await connection.rollback();
            return null;
        }

        const todayStr = getVNDateString();
        const nowMs = Date.now();
        const lastStudyStr: string | null = wallet.last_study_str || null;

        if (lastStudyStr === todayStr) {
            await connection.rollback();
            return await getStreakStatus(userId);
        }

        const currentStreak = Number(wallet.current_streak || 0);
        const existingPreviousStreak = Number(wallet.previous_streak || 0);
        const existingBrokenAtMs = parseUtcTimestampMs(wallet.streak_broken_at);
        const hasValidExistingWindow =
            existingPreviousStreak > 0 &&
            existingBrokenAtMs !== null &&
            existingBrokenAtMs + STREAK_RESTORE_WINDOW_MS > nowMs;

        let newPreviousStreak = hasValidExistingWindow ? existingPreviousStreak : 0;
        let newBrokenAt: Date | null =
            hasValidExistingWindow && existingBrokenAtMs !== null
                ? new Date(existingBrokenAtMs)
                : null;

        if (lastStudyStr) {
            const diffDays = Math.round(
                (parseIsoDateToUtcMs(todayStr) - parseIsoDateToUtcMs(lastStudyStr)) / DAY_MS
            );

            // Tránh xử lý nếu ngày học gần nhất lớn hơn hoặc bằng hôm nay do lệch múi giờ cũ
            if (diffDays <= 0) {
                await connection.rollback();
                return await getStreakStatus(userId);
            }

            if (diffDays === 1) {
                newStreak = currentStreak + 1;
            } else {
                // Kiểm tra đặc quyền tự động bảo vệ chuỗi Streak cho gói ELITE trước
                const tier = await getUserTier(userId);
                const hasStreakImmunity = getTierLimit('autoStreakImmunity', tier);

                if (hasStreakImmunity) {
                    newStreak = currentStreak > 0 ? currentStreak + 1 : 1;
                } else {
                    const daysMissed = diffDays - 1;

                    const [itemRows] = await connection.execute(
                        `SELECT ui.id, ui.quantity
                         FROM user_items ui
                         JOIN items i ON ui.item_id = i.id
                         WHERE ui.user_id = ? AND i.type = 'STREAK_FREEZE' AND ui.is_active = TRUE AND ui.quantity > 0
                         ORDER BY ui.quantity DESC
                         FOR UPDATE`,
                        [userId]
                    );
                    const freezeRows = itemRows as Array<{ id: string; quantity: number }>;
                    const totalActiveFreeze = freezeRows.reduce((sum, r) => sum + Number(r.quantity || 0), 0);

                    if (totalActiveFreeze >= daysMissed) {
                        let remainingToDeduct = daysMissed;
                        for (const fRow of freezeRows) {
                            if (remainingToDeduct <= 0) break;
                            const rowQty = Number(fRow.quantity || 0);
                            const deductHere = Math.min(rowQty, remainingToDeduct);
                            const nextRowQty = rowQty - deductHere;
                            if (nextRowQty > 0) {
                                await connection.execute(`UPDATE user_items SET quantity = ? WHERE id = ?`, [nextRowQty, fRow.id]);
                            } else {
                                await connection.execute(`DELETE FROM user_items WHERE id = ?`, [fRow.id]);
                            }
                            remainingToDeduct -= deductHere;
                        }
                        newStreak = currentStreak > 0 ? currentStreak + 1 : 1;
                    } else {
                        // Nếu user đang bật STREAK_FREEZE (is_active = TRUE) nhưng không đủ cho toàn bộ kỳ nghỉ,
                        // trừ sạch toàn bộ Freeze đang bật để đỡ những ngày đầu trước khi chuỗi chính thức đứt.
                        let freezesConsumed = 0;
                        for (const fRow of freezeRows) {
                            const rowQty = Number(fRow.quantity || 0);
                            if (rowQty > 0) {
                                freezesConsumed += rowQty;
                                await connection.execute(`DELETE FROM user_items WHERE id = ?`, [fRow.id]);
                            }
                        }

                        newStreak = 1;
                        if (currentStreak > 0) {
                            const brokenAtMs = computeBrokenAtMs(lastStudyStr, freezesConsumed);
                            if (brokenAtMs + STREAK_RESTORE_WINDOW_MS > nowMs) {
                                newPreviousStreak = currentStreak;
                                newBrokenAt = new Date(brokenAtMs);
                            } else {
                                newPreviousStreak = 0;
                                newBrokenAt = null;
                            }
                        } else {
                            newPreviousStreak = 0;
                            newBrokenAt = null;
                        }
                    }
                }
            }
        } else {
            newStreak = 1;
            newPreviousStreak = 0;
            newBrokenAt = null;
        }

        const newLongest = Math.max(Number(wallet.longest_streak || 0), newStreak);

        // Cập nhật Database theo ngày Việt Nam (UTC+7)
        await connection.execute(
            `UPDATE wallets
             SET current_streak = ?, longest_streak = ?, last_study_date = ?, previous_streak = ?, streak_broken_at = ?
             WHERE user_id = ?`,
            [newStreak, newLongest, todayStr, newPreviousStreak, newBrokenAt, userId]
        );

        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }

    // Kích hoạt Gamification Events sau khi commit
    // current_streak dùng SET (giá trị tuyệt đối), không phải cộng dồn
    await setAchievementProgress(userId, 'current_streak', newStreak);
    // total_active_days cộng dồn 1 mỗi ngày học
    await updateAchievementProgress(userId, 'total_active_days', 1);
    await updateGoalProgress(userId, 'total_active_days', 1);

    return await getStreakStatus(userId);
};
