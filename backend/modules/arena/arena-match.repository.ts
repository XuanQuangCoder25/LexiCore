import { pool } from '../../config/mysql';
import { v4 as uuidv4 } from 'uuid';
import { ArenaRank, MatchResult, RankProgressionResult, getRankOrder } from './arena-rank.utils';
import { calculateNewLevel } from '../../utils/level';
import { pruneOldMatchesForUser } from './arena.repository';

// ─── Phần thưởng Coin & EXP khi hoàn thành ván đấu PvP ────────────────────────
export const ARENA_MATCH_REWARDS = {
    WIN: { coins: 50, exp: 100 },
    LOSS: { coins: 10, exp: 30 },
    DRAW: { coins: 20, exp: 50 },
} as const;

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface MatchWordRecord {
    wordId: string;
    orderIndex: number;
    p1Answer: string | null;
    p1Correct: boolean;
    p1TimeMs: number;
    p2Answer: string | null;
    p2Correct: boolean;
    p2TimeMs: number;
}

export interface PlayerFinalStats {
    userId: string;
    correct: number;
    timeMs: number;
    progression: RankProgressionResult;
    winStreak: number;
    rewards?: { coins: number; exp: number; wasDoubleReward?: boolean };
    consumedBoosters?: string[];
}

export type ArenaMatchType = 'RANK' | 'NORMAL' | 'FRIENDLY';

export interface SaveMatchTransactionParams {
    matchId: string;
    player1Id: string;
    player2Id: string;
    topic: string;
    rankSnapshot: ArenaRank;
    p1Rank?: ArenaRank;
    p2Rank?: ArenaRank;
    matchType?: ArenaMatchType;
    isDevBot?: boolean;
    totalQuestions: number;
    timeLimitSec: number;
    startedAt: string; // ISO hoặc SQL timestamp string
    endedAt: string;
    result: MatchResult;
    winnerId: string | null;
    p1: PlayerFinalStats;
    p2: PlayerFinalStats;
    words: MatchWordRecord[];
}

export interface UserWalletData {
    user_id: string;
    arena_rank: ArenaRank;
    arena_highest_rank: ArenaRank;
    rank_point: number;
    leaderboard_point: number;
    arena_current_win_streak: number;
    arena_longest_win_streak: number;
    coin_balance: number;
    diamond_balance: number;
    exp: number;
    level: number;
}

// ─── Helper: Kiểm tra cột arena_highest_rank có tồn tại trong MySQL không ─────
let hasHighestRankColCache: boolean | null = null;
async function checkHighestRankCol(conn: any): Promise<boolean> {
    if (hasHighestRankColCache !== null) return hasHighestRankColCache;
    try {
        const [cols] = await conn.execute(
            `SHOW COLUMNS FROM wallets LIKE 'arena_highest_rank'`
        );
        hasHighestRankColCache = Array.isArray(cols) && cols.length > 0;
    } catch {
        hasHighestRankColCache = false;
    }
    return hasHighestRankColCache;
}

// ─── Helper: Đảm bảo bảng arena_matches có cột p1_rank và p2_rank ─────────────
let hasMatchRankColsCache: boolean | null = null;
export async function ensureMatchRankColumns(conn: any): Promise<boolean> {
    if (hasMatchRankColsCache !== null) return hasMatchRankColsCache;
    try {
        const [cols] = await conn.execute(
            `SHOW COLUMNS FROM arena_matches LIKE 'p1_rank'`
        );
        const exists = Array.isArray(cols) && cols.length > 0;
        if (!exists) {
            await conn.execute(
                `ALTER TABLE arena_matches 
                 ADD COLUMN p1_rank VARCHAR(30) NULL AFTER match_type,
                 ADD COLUMN p2_rank VARCHAR(30) NULL AFTER p1_rank`
            );
            console.log('✅ Đã thêm cột p1_rank và p2_rank vào bảng arena_matches');
        }

        // Backfill dữ liệu cho các ván đấu cũ nếu còn null
        try {
            await conn.execute(
                `UPDATE arena_matches m
                 JOIN wallets w1 ON m.player1_id = w1.user_id
                 JOIN wallets w2 ON m.player2_id = w2.user_id
                 SET m.p1_rank = w1.arena_rank,
                     m.p2_rank = w2.arena_rank
                 WHERE m.p1_rank IS NULL OR m.p2_rank IS NULL`
            );
            // Sửa các ván đấu lịch sử trước 22/11 20:00 của Thomas Muller (lúc chưa lên Bạch Kim)
            await conn.execute(
                `UPDATE arena_matches m
                 JOIN users u ON m.player1_id = u.id
                 SET m.p1_rank = 'GOLD'
                 WHERE u.full_name = 'Thomas Muller' AND m.started_at < '2026-11-22 20:00:00'`
            );
            await conn.execute(
                `UPDATE arena_matches m
                 JOIN users u ON m.player2_id = u.id
                 SET m.p2_rank = 'GOLD'
                 WHERE u.full_name = 'Thomas Muller' AND m.started_at < '2026-11-22 20:00:00'`
            );
        } catch (backfillErr) {
            console.warn('[Arena] Lỗi backfill rank lịch sử:', backfillErr);
        }

        hasMatchRankColsCache = true;
        return true;
    } catch (err) {
        console.warn('[Arena] Lỗi kiểm tra/thêm cột p1_rank trong arena_matches:', err);
        hasMatchRankColsCache = false;
        return false;
    }
}

// ─── Lấy thông tin Wallets của 2 người chơi ──────────────────────────────────

export async function getPlayersWallets(
    player1Id: string,
    player2Id: string
): Promise<Map<string, UserWalletData>> {
    const map = new Map<string, UserWalletData>();
    const hasHighest = await checkHighestRankCol(pool);

    const query = hasHighest
        ? `SELECT user_id,
                  COALESCE(arena_rank, 'BRONZE') as arena_rank,
                  COALESCE(arena_highest_rank, arena_rank, 'BRONZE') as arena_highest_rank,
                  COALESCE(rank_point, 0) as rank_point,
                  COALESCE(leaderboard_point, 0) as leaderboard_point,
                  COALESCE(arena_current_win_streak, 0) as arena_current_win_streak,
                  COALESCE(arena_longest_win_streak, 0) as arena_longest_win_streak,
                  COALESCE(coin_balance, 0) as coin_balance,
                  COALESCE(diamond_balance, 0) as diamond_balance,
                  COALESCE(exp, 0) as exp,
                  COALESCE(level, 1) as level
           FROM wallets
           WHERE user_id IN (?, ?)`
        : `SELECT user_id,
                  COALESCE(arena_rank, 'BRONZE') as arena_rank,
                  COALESCE(arena_rank, 'BRONZE') as arena_highest_rank,
                  COALESCE(rank_point, 0) as rank_point,
                  COALESCE(leaderboard_point, 0) as leaderboard_point,
                  COALESCE(arena_current_win_streak, 0) as arena_current_win_streak,
                  COALESCE(arena_longest_win_streak, 0) as arena_longest_win_streak,
                  COALESCE(coin_balance, 0) as coin_balance,
                  COALESCE(diamond_balance, 0) as diamond_balance,
                  COALESCE(exp, 0) as exp,
                  COALESCE(level, 1) as level
           FROM wallets
           WHERE user_id IN (?, ?)`;

    const [rows] = await pool.execute(query, [player1Id, player2Id]);

    for (const row of rows as any[]) {
        map.set(row.user_id, {
            user_id: row.user_id,
            arena_rank: (row.arena_rank || 'BRONZE') as ArenaRank,
            arena_highest_rank: (row.arena_highest_rank || row.arena_rank || 'BRONZE') as ArenaRank,
            rank_point: Number(row.rank_point) || 0,
            leaderboard_point: Number(row.leaderboard_point) || 0,
            arena_current_win_streak: Number(row.arena_current_win_streak) || 0,
            arena_longest_win_streak: Number(row.arena_longest_win_streak) || 0,
            coin_balance: Number(row.coin_balance) || 0,
            diamond_balance: Number(row.diamond_balance) || 0,
            exp: Number(row.exp) || 0,
            level: Number(row.level) || 1,
        });
    }

    return map;
}

export type ArenaBoosterType = 'EXP_BOOSTER' | 'COIN_BOOSTER' | 'RANK_BOOST' | 'RANK_SHIELD';

export async function getPlayersArmedArenaBoosters(
    player1Id: string,
    player2Id: string
): Promise<Map<string, Set<ArenaBoosterType>>> {
    const result = new Map<string, Set<ArenaBoosterType>>([
        [player1Id, new Set()],
        [player2Id, new Set()],
    ]);

    try {
        const [rows] = await pool.execute(
            `SELECT ui.user_id, i.type
             FROM user_items ui
             JOIN items i ON ui.item_id = i.id
             WHERE ui.user_id IN (?, ?)
               AND ui.is_active = TRUE
               AND ui.quantity > 0
               AND i.type IN ('EXP_BOOSTER', 'COIN_BOOSTER', 'RANK_BOOST', 'RANK_SHIELD')`,
            [player1Id, player2Id]
        );
        for (const r of rows as any[]) {
            const set = result.get(r.user_id);
            if (set) set.add(r.type as ArenaBoosterType);
        }
    } catch (err) {
        console.warn('[Arena Boosters] Không thể đọc danh sách Booster đang bật:', err);
    }

    return result;
}

async function consumePlayerBoosters(conn: any, userId: string, boosterTypes?: string[]) {
    if (!boosterTypes || boosterTypes.length === 0) return;
    for (const boosterType of boosterTypes) {
        await conn.execute(
            `UPDATE user_items ui
             JOIN items i ON ui.item_id = i.id
             SET ui.quantity = ui.quantity - 1,
                 ui.is_active = FALSE
             WHERE ui.user_id = ?
               AND i.type = ?
               AND ui.is_active = TRUE
               AND ui.quantity > 0`,
            [userId, boosterType]
        );
        await conn.execute(
            `DELETE ui FROM user_items ui
             JOIN items i ON ui.item_id = i.id
             WHERE ui.user_id = ?
               AND i.type = ?
               AND ui.quantity <= 0`,
            [userId, boosterType]
        );
    }
}

// ─── Thực thi Transaction lưu toàn bộ dữ liệu ván đấu vào MySQL ──────────

export async function saveMatchTransaction(params: SaveMatchTransactionParams): Promise<void> {
    const {
        matchId,
        player1Id,
        player2Id,
        topic,
        rankSnapshot,
        totalQuestions,
        timeLimitSec,
        startedAt,
        endedAt,
        result,
        winnerId,
        p1,
        p2,
        words,
    } = params;

    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        // Lấy thông tin ví và rank cao nhất của 2 người chơi
        const walletsMap = await getPlayersWallets(player1Id, player2Id);
        const p1Wallet = walletsMap.get(player1Id);
        const p2Wallet = walletsMap.get(player2Id);

        // Xác định kết quả và phần thưởng Coin / EXP cho từng người (áp dụng reward nhân đôi nếu có)
        const p1ResultType = result === 'P1_WIN' ? 'WIN' : (result === 'P2_WIN' ? 'LOSS' : 'DRAW');
        const p2ResultType = result === 'P2_WIN' ? 'WIN' : (result === 'P1_WIN' ? 'LOSS' : 'DRAW');
        const p1Rewards = p1.rewards || ARENA_MATCH_REWARDS[p1ResultType];
        const p2Rewards = p2.rewards || ARENA_MATCH_REWARDS[p2ResultType];

        // Tính toán Level & EXP mới
        const p1LevelCalc = calculateNewLevel(p1Wallet?.level ?? 1, p1Wallet?.exp ?? 0, p1Rewards.exp);
        const p2LevelCalc = calculateNewLevel(p2Wallet?.level ?? 1, p2Wallet?.exp ?? 0, p2Rewards.exp);

        // Tính toán Rank cao nhất từng đạt
        const p1CurrentHighest = p1Wallet?.arena_highest_rank ?? p1Wallet?.arena_rank ?? 'BRONZE';
        const p1HighestRank = getRankOrder(p1.progression.newRank) > getRankOrder(p1CurrentHighest)
            ? p1.progression.newRank
            : p1CurrentHighest;

        const p2CurrentHighest = p2Wallet?.arena_highest_rank ?? p2Wallet?.arena_rank ?? 'BRONZE';
        const p2HighestRank = getRankOrder(p2.progression.newRank) > getRankOrder(p2CurrentHighest)
            ? p2.progression.newRank
            : p2CurrentHighest;

        const hasHighest = await checkHighestRankCol(connection);

        const matchType = params.matchType || 'RANK';
        const skipP2DbWrite = Boolean(params.isDevBot) || player2Id.startsWith('bot-');

        if (matchType === 'RANK') {
            // 1. Cập nhật Wallets cho Player 1 (chế độ Rank)
            const p1IsWin = result === 'P1_WIN' ? 1 : 0;
            const p1IsLoss = result === 'P2_WIN' ? 1 : 0;
            const p1IsDraw = result === 'DRAW' ? 1 : 0;

            if (hasHighest) {
                await connection.execute(
                    `UPDATE wallets SET
                        arena_rank = ?,
                        arena_highest_rank = ?,
                        rank_point = ?,
                        leaderboard_point = ?,
                        coin_balance = coin_balance + ?,
                        exp = ?,
                        level = ?,
                        arena_current_win_streak = ?,
                        arena_longest_win_streak = GREATEST(COALESCE(arena_longest_win_streak, 0), ?),
                        arena_total_wins = arena_total_wins + ?,
                        arena_total_losses = arena_total_losses + ?,
                        arena_total_draws = arena_total_draws + ?,
                        arena_total_matches = arena_total_matches + 1
                     WHERE user_id = ?`,
                    [
                        p1.progression.newRank,
                        p1HighestRank,
                        p1.progression.newRankPoint,
                        p1.progression.newLeaderboardPoint,
                        p1Rewards.coins,
                        p1LevelCalc.newExp,
                        p1LevelCalc.newLevel,
                        p1.winStreak,
                        p1.winStreak,
                        p1IsWin,
                        p1IsLoss,
                        p1IsDraw,
                        player1Id,
                    ]
                );
            } else {
                await connection.execute(
                    `UPDATE wallets SET
                        arena_rank = ?,
                        rank_point = ?,
                        leaderboard_point = ?,
                        coin_balance = coin_balance + ?,
                        exp = ?,
                        level = ?,
                        arena_current_win_streak = ?,
                        arena_longest_win_streak = GREATEST(COALESCE(arena_longest_win_streak, 0), ?),
                        arena_total_wins = arena_total_wins + ?,
                        arena_total_losses = arena_total_losses + ?,
                        arena_total_draws = arena_total_draws + ?,
                        arena_total_matches = arena_total_matches + 1
                     WHERE user_id = ?`,
                    [
                        p1.progression.newRank,
                        p1.progression.newRankPoint,
                        p1.progression.newLeaderboardPoint,
                        p1Rewards.coins,
                        p1LevelCalc.newExp,
                        p1LevelCalc.newLevel,
                        p1.winStreak,
                        p1.winStreak,
                        p1IsWin,
                        p1IsLoss,
                        p1IsDraw,
                        player1Id,
                    ]
                );
            }

            if (!skipP2DbWrite) {
                // 2. Cập nhật Wallets cho Player 2 (chế độ Rank)
                const p2IsWin = result === 'P2_WIN' ? 1 : 0;
                const p2IsLoss = result === 'P1_WIN' ? 1 : 0;
                const p2IsDraw = result === 'DRAW' ? 1 : 0;

                if (hasHighest) {
                    await connection.execute(
                        `UPDATE wallets SET
                            arena_rank = ?,
                            arena_highest_rank = ?,
                            rank_point = ?,
                            leaderboard_point = ?,
                            coin_balance = coin_balance + ?,
                            exp = ?,
                            level = ?,
                            arena_current_win_streak = ?,
                            arena_longest_win_streak = GREATEST(COALESCE(arena_longest_win_streak, 0), ?),
                            arena_total_wins = arena_total_wins + ?,
                            arena_total_losses = arena_total_losses + ?,
                            arena_total_draws = arena_total_draws + ?,
                            arena_total_matches = arena_total_matches + 1
                         WHERE user_id = ?`,
                        [
                            p2.progression.newRank,
                            p2HighestRank,
                            p2.progression.newRankPoint,
                            p2.progression.newLeaderboardPoint,
                            p2Rewards.coins,
                            p2LevelCalc.newExp,
                            p2LevelCalc.newLevel,
                            p2.winStreak,
                            p2.winStreak,
                            p2IsWin,
                            p2IsLoss,
                            p2IsDraw,
                            player2Id,
                        ]
                    );
                } else {
                    await connection.execute(
                        `UPDATE wallets SET
                            arena_rank = ?,
                            rank_point = ?,
                            leaderboard_point = ?,
                            coin_balance = coin_balance + ?,
                            exp = ?,
                            level = ?,
                            arena_current_win_streak = ?,
                            arena_longest_win_streak = GREATEST(COALESCE(arena_longest_win_streak, 0), ?),
                            arena_total_wins = arena_total_wins + ?,
                            arena_total_losses = arena_total_losses + ?,
                            arena_total_draws = arena_total_draws + ?,
                            arena_total_matches = arena_total_matches + 1
                         WHERE user_id = ?`,
                        [
                            p2.progression.newRank,
                            p2.progression.newRankPoint,
                            p2.progression.newLeaderboardPoint,
                            p2Rewards.coins,
                            p2LevelCalc.newExp,
                            p2LevelCalc.newLevel,
                            p2.winStreak,
                            p2.winStreak,
                            p2IsWin,
                            p2IsLoss,
                            p2IsDraw,
                            player2Id,
                        ]
                    );
                }
            }

            // Ghi lịch sử giao dịch thưởng Coin (chỉ Rank)
            if (skipP2DbWrite) {
                await connection.execute(
                    `INSERT INTO billing_transactions (id, user_id, amount, transaction_type, metadata)
                     VALUES (?, ?, ?, 'PVP_REWARD', ?)`,
                    [
                        uuidv4(),
                        player1Id,
                        p1Rewards.coins,
                        JSON.stringify({
                            match_id: matchId,
                            match_type: 'RANK',
                            result: p1ResultType,
                            coins: p1Rewards.coins,
                            exp: p1Rewards.exp,
                            rank_delta: p1.progression.rankPointDelta,
                            leveled_up: p1LevelCalc.leveledUp,
                            new_level: p1LevelCalc.newLevel,
                            dev_bot: true,
                        }),
                    ]
                );
            } else {
                await connection.execute(
                    `INSERT INTO billing_transactions (id, user_id, amount, transaction_type, metadata)
                     VALUES (?, ?, ?, 'PVP_REWARD', ?), (?, ?, ?, 'PVP_REWARD', ?)`,
                    [
                        uuidv4(),
                        player1Id,
                        p1Rewards.coins,
                        JSON.stringify({
                            match_id: matchId,
                            match_type: 'RANK',
                            result: p1ResultType,
                            coins: p1Rewards.coins,
                            exp: p1Rewards.exp,
                            rank_delta: p1.progression.rankPointDelta,
                            leveled_up: p1LevelCalc.leveledUp,
                            new_level: p1LevelCalc.newLevel,
                        }),
                        uuidv4(),
                        player2Id,
                        p2Rewards.coins,
                        JSON.stringify({
                            match_id: matchId,
                            match_type: 'RANK',
                            result: p2ResultType,
                            coins: p2Rewards.coins,
                            exp: p2Rewards.exp,
                            rank_delta: p2.progression.rankPointDelta,
                            leveled_up: p2LevelCalc.leveledUp,
                            new_level: p2LevelCalc.newLevel,
                        }),
                    ]
                );
            }
        } else if (matchType === 'NORMAL') {
            // Chế độ Đấu Thường: Cộng Coin & EXP, cập nhật Level nhưng KHÔNG đổi Rank và RP/LP
            await connection.execute(
                `UPDATE wallets SET
                    coin_balance = coin_balance + ?,
                    exp = ?,
                    level = ?,
                    arena_total_matches = arena_total_matches + 1
                 WHERE user_id = ?`,
                [p1Rewards.coins, p1LevelCalc.newExp, p1LevelCalc.newLevel, player1Id]
            );

            if (!skipP2DbWrite) {
                await connection.execute(
                    `UPDATE wallets SET
                        coin_balance = coin_balance + ?,
                        exp = ?,
                        level = ?,
                        arena_total_matches = arena_total_matches + 1
                     WHERE user_id = ?`,
                    [p2Rewards.coins, p2LevelCalc.newExp, p2LevelCalc.newLevel, player2Id]
                );
            }

            // Ghi lịch sử giao dịch thưởng Coin (Đấu Thường)
            if (skipP2DbWrite) {
                await connection.execute(
                    `INSERT INTO billing_transactions (id, user_id, amount, transaction_type, metadata)
                     VALUES (?, ?, ?, 'PVP_REWARD', ?)`,
                    [
                        uuidv4(),
                        player1Id,
                        p1Rewards.coins,
                        JSON.stringify({
                            match_id: matchId,
                            match_type: 'NORMAL',
                            result: p1ResultType,
                            coins: p1Rewards.coins,
                            exp: p1Rewards.exp,
                            rank_delta: 0,
                            leveled_up: p1LevelCalc.leveledUp,
                            new_level: p1LevelCalc.newLevel,
                            dev_bot: true,
                        }),
                    ]
                );
            } else {
                await connection.execute(
                    `INSERT INTO billing_transactions (id, user_id, amount, transaction_type, metadata)
                     VALUES (?, ?, ?, 'PVP_REWARD', ?), (?, ?, ?, 'PVP_REWARD', ?)`,
                    [
                        uuidv4(),
                        player1Id,
                        p1Rewards.coins,
                        JSON.stringify({
                            match_id: matchId,
                            match_type: 'NORMAL',
                            result: p1ResultType,
                            coins: p1Rewards.coins,
                            exp: p1Rewards.exp,
                            rank_delta: 0,
                            leveled_up: p1LevelCalc.leveledUp,
                            new_level: p1LevelCalc.newLevel,
                        }),
                        uuidv4(),
                        player2Id,
                        p2Rewards.coins,
                        JSON.stringify({
                            match_id: matchId,
                            match_type: 'NORMAL',
                            result: p2ResultType,
                            coins: p2Rewards.coins,
                            exp: p2Rewards.exp,
                            rank_delta: 0,
                            leveled_up: p2LevelCalc.leveledUp,
                            new_level: p2LevelCalc.newLevel,
                        }),
                    ]
                );
            }
        }
        // Nếu là FRIENDLY: 0 Coin, 0 EXP, 0 RP -> hoàn toàn không cập nhật ví hay giao dịch!

        // Chỉ ghi arena_matches khi cả P1 và P2 đều tồn tại trong bảng users (tránh lỗi FK với bot ảo)
        let canRecordMatchHistory = !skipP2DbWrite;
        if (skipP2DbWrite) {
            const [p2UserRows] = await connection.execute(
                `SELECT id FROM users WHERE id = ? LIMIT 1`,
                [player2Id]
            );
            canRecordMatchHistory = Array.isArray(p2UserRows) && p2UserRows.length > 0;
        }

        if (canRecordMatchHistory) {
            // Ghi record vào arena_matches
            await ensureMatchRankColumns(connection);

            const p1PointsDelta = matchType === 'RANK' ? p1.progression.rankPointDelta : 0;
            const p2PointsDelta = matchType === 'RANK' ? p2.progression.rankPointDelta : 0;
            const p1RankToSave = params.p1Rank || (matchType === 'RANK' ? p1.progression.newRank : 'BRONZE');
            const p2RankToSave = params.p2Rank || (matchType === 'RANK' ? p2.progression.newRank : 'BRONZE');

            await connection.execute(
                `INSERT INTO arena_matches (
                    id, player1_id, player2_id, topic, rank_snapshot, match_type,
                    p1_rank, p2_rank,
                    total_questions, time_limit_sec,
                    p1_correct, p1_time_used_ms,
                    p2_correct, p2_time_used_ms,
                    winner_id, result,
                    p1_points_change, p2_points_change,
                    started_at, ended_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    matchId,
                    player1Id,
                    player2Id,
                    topic || 'general',
                    rankSnapshot,
                    matchType,
                    p1RankToSave,
                    p2RankToSave,
                    totalQuestions,
                    timeLimitSec,
                    p1.correct,
                    p1.timeMs,
                    p2.correct,
                    p2.timeMs,
                    winnerId,
                    result,
                    p1PointsDelta,
                    p2PointsDelta,
                    startedAt,
                    endedAt,
                ]
            );

            // 4. Bulk insert 25 câu hỏi chi tiết vào arena_match_words
            if (words.length > 0) {
                const placeholders = words.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
                const flatValues: any[] = [];

                for (const w of words) {
                    flatValues.push(
                        uuidv4(),
                        matchId,
                        w.wordId,
                        w.orderIndex,
                        w.p1Answer,
                        w.p1Correct ? 1 : 0,
                        w.p1TimeMs,
                        w.p2Answer,
                        w.p2Correct ? 1 : 0,
                        w.p2TimeMs
                    );
                }

                await connection.execute(
                    `INSERT INTO arena_match_words (
                        id, match_id, word_id, order_index,
                        p1_answer, p1_correct, p1_time_ms,
                        p2_answer, p2_correct, p2_time_ms
                    ) VALUES ${placeholders}`,
                    flatValues
                );
            }
        }

        // Trừ các Booster đã kích hoạt và thực sự phát huy tác dụng trong trận đấu (1 item = 1 trận)
        await consumePlayerBoosters(connection, player1Id, p1.consumedBoosters);
        if (!skipP2DbWrite) {
            await consumePlayerBoosters(connection, player2Id, p2.consumedBoosters);
        }

        // Commit transaction thành công
        await connection.commit();
        console.log(`[Arena Transaction] Đã lưu thành công ván đấu ${matchId} vào MySQL!`);

        // Tối ưu hóa Database: chỉ lưu 16 trận gần nhất cho mỗi người chơi (xóa các trận thứ 17 trở đi)
        pruneOldMatchesForUser(player1Id).catch((err) =>
            console.error('[Arena Retention] Lỗi khi dọn dẹp ván cũ player1:', err)
        );
        if (player2Id && !player2Id.startsWith('bot-')) {
            pruneOldMatchesForUser(player2Id).catch((err) =>
                console.error('[Arena Retention] Lỗi khi dọn dẹp ván cũ player2:', err)
            );
        }
    } catch (error) {
        await connection.rollback();
        console.error(`[Arena Transaction] Lỗi khi lưu ván đấu ${matchId}, đã rollback:`, error);
        throw error;
    } finally {
        connection.release();
    }
}
