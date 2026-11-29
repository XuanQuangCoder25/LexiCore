import { Server as SocketIOServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import redis from '../../config/redis';
import { pool } from '../../config/mysql';
import {
    getLowerRank,
    fetchMatchQuestions,
    TOTAL_MATCH_QUESTIONS,
    MATCH_TIME_LIMIT_SEC,
    ArenaMatchQuestion,
    determineMatchResult,
    calculateRankProgression,
    ArenaRank,
    MatchResult,
} from './arena-rank.utils';
import {
    getPlayersWallets,
    getPlayersArmedArenaBoosters,
    saveMatchTransaction,
    MatchWordRecord,
    ARENA_MATCH_REWARDS,
} from './arena-match.repository';
import { getTopics } from './arena-word.repository';
import {
    getUserTier,
    getTierLimit,
    getVNDateKey,
} from '../../utils/tierLimits';
import { getMaintenanceStatus } from '../../middlewares/checkMaintenance';
import { registerMaintenanceAbortHandler } from '../../utils/socketRegistry';
import { updateAchievementProgress, updateGoalProgress } from '../gamification/gamification-repository';

export interface SubmitAnswerPayload {
    roomId: string;
    questionIndex: number;
    answer: string;
    timeMs: number;
}

export interface PlayerAnswerRecord {
    questionIndex: number;
    wordId: string;
    answer: string;
    isCorrect: boolean;
    timeMs: number;
}

export interface SocketUserPayload {
    id: string;
    role: string;
    creator_status?: string | null;
}

export interface AuthenticatedSocket extends Socket {
    data: {
        user?: SocketUserPayload;
    };
}

export interface PlayerProfile {
    id: string;
    full_name: string;
    avatar_url: string | null;
    tier?: 'FREE' | 'STARTER' | 'PRO' | 'ELITE';
    arena_rank: string;
    rank_point: number;
    leaderboard_point: number;
    arena_current_win_streak: number;
}

// Trích xuất token từ handshake theo thứ tự ưu tiên:
// 1. socket.handshake.auth.token (Client truyền qua auth option)
// 2. Cookie trong header (accessToken hoặc token từ httpOnly cookie)
// 3. Header Authorization (Bearer token)
// 4. Handshake query (fallback)
function extractTokenFromHandshake(socket: Socket): string | null {
    // 1. Kiểm tra handshake.auth
    const authToken = socket.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim().length > 0) {
        return authToken.startsWith('Bearer ') ? authToken.slice(7).trim() : authToken.trim();
    }

    // 2. Kiểm tra Cookie (hỗ trợ httpOnly cookie khi client bật withCredentials)
    const rawCookie = socket.handshake.headers.cookie;
    if (rawCookie) {
        const cookies: Record<string, string> = {};
        rawCookie.split(';').forEach((item) => {
            const parts = item.trim().split('=');
            const key = parts[0];
            const val = parts.slice(1).join('=');
            if (key) {
                cookies[key] = decodeURIComponent(val);
            }
        });

        const accessToken = cookies['accessToken'];
        if (accessToken) return accessToken;

        const token = cookies['token'];
        if (token) return token;
    }

    // 3. Kiểm tra Header Authorization
    const authHeader = socket.handshake.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.slice(7).trim();
        if (token.length > 0) return token;
    }

    // 4. Kiểm tra Handshake query
    const queryToken = socket.handshake.query?.token;
    if (typeof queryToken === 'string' && queryToken.trim().length > 0) {
        return queryToken.trim();
    }

    return null;
}

// Lấy thông tin profile & rank của danh sách người chơi từ MySQL
async function getPlayerProfiles(userIds: string[]): Promise<Map<string, PlayerProfile>> {
    const map = new Map<string, PlayerProfile>();
    if (userIds.length === 0) return map;

    const placeholders = userIds.map(() => '?').join(', ');
    const [rows] = await pool.execute(
        `SELECT u.id, u.full_name, u.avatar_url,
                CASE WHEN s.status = 'ACTIVE' AND s.expires_at > NOW() THEN s.tier ELSE 'FREE' END as tier,
                COALESCE(w.arena_rank, 'BRONZE') as arena_rank, 
                COALESCE(w.rank_point, 0) as rank_point, 
                COALESCE(w.leaderboard_point, 0) as leaderboard_point, 
                COALESCE(w.arena_current_win_streak, 0) as arena_current_win_streak
         FROM users u
         LEFT JOIN wallets w ON u.id = w.user_id
         LEFT JOIN user_subscription s ON u.id = s.user_id
         WHERE u.id IN (${placeholders})`,
        userIds
    );

    for (const row of rows as any[]) {
        map.set(row.id, {
            id: row.id,
            full_name: row.full_name || 'Người chơi',
            avatar_url: row.avatar_url || null,
            tier: row.tier || 'FREE',
            arena_rank: row.arena_rank || 'BRONZE',
            rank_point: Number(row.rank_point) || 0,
            leaderboard_point: Number(row.leaderboard_point) || 0,
            arena_current_win_streak: Number(row.arena_current_win_streak) || 0,
        });
    }

    return map;
}

const DEV_BOT_ID = 'bot-lexi-ai';

export interface DevBotRoomConfig {
    isDevBot: boolean;
    devSaveToDb: boolean;
    botSpeedMs: number;
    botAccuracy: number;
}

async function isAdminSocketUser(user?: SocketUserPayload): Promise<boolean> {
    if (!user?.id) return false;
    if (String(user.role || '').toUpperCase() === 'ADMIN') return true;
    try {
        const [rows] = await pool.execute(`SELECT role FROM users WHERE id = ? LIMIT 1`, [user.id]);
        const dbRole = (rows as any[])[0]?.role;
        return String(dbRole || '').toUpperCase() === 'ADMIN';
    } catch {
        return false;
    }
}

// Tạo phòng đấu trong Redis và gửi event arena:matched cho người chơi
async function createArenaRoom(
    io: SocketIOServer,
    p1Id: string,
    p2Id: string,
    matchType: 'RANK' | 'NORMAL' | 'FRIENDLY' = 'RANK',
    devConfig?: DevBotRoomConfig
): Promise<void> {
    const roomId = uuidv4();
    const isDevBot = Boolean(devConfig?.isDevBot);
    const profiles = await getPlayerProfiles(isDevBot ? [p1Id] : [p1Id, p2Id]);

    const p1 = profiles.get(p1Id) || {
        id: p1Id,
        full_name: 'Người chơi 1',
        avatar_url: null,
        arena_rank: 'BRONZE',
        rank_point: 0,
        leaderboard_point: 0,
        arena_current_win_streak: 0,
    };

    const p2: PlayerProfile = isDevBot
        ? {
              id: DEV_BOT_ID,
              full_name: 'LexiBot AI (Dev)',
              avatar_url: null,
              tier: 'PRO',
              arena_rank: p1.arena_rank,
              rank_point: p1.rank_point,
              leaderboard_point: p1.leaderboard_point,
              arena_current_win_streak: 0,
          }
        : profiles.get(p2Id) || {
              id: p2Id,
              full_name: 'Người chơi 2',
              avatar_url: null,
              arena_rank: 'BRONZE',
              rank_point: 0,
              leaderboard_point: 0,
              arena_current_win_streak: 0,
          };

    // Xác định rank thấp hơn giữa 2 người chơi để cân bằng tỉ lệ độ khó
    const rankSnapshot = getLowerRank(p1.arena_rank, p2.arena_rank);

    // Bốc ngẫu nhiên 1 chủ đề cố định cho toàn bộ ván đấu
    const allTopics = await getTopics();
    const matchTopic = allTopics.length > 0
        ? allTopics[Math.floor(Math.random() * allTopics.length)]
        : 'general';

    // Lấy 25 câu hỏi theo chủ đề đã chọn và tỉ lệ rank tương ứng
    const matchQuestions = await fetchMatchQuestions(rankSnapshot, TOTAL_MATCH_QUESTIONS, matchTopic);

    // Lưu thông tin phòng vào Redis (TTL 10 phút = 600 giây)
    const roomKey = `arena:room:${roomId}`;
    await redis.hset(roomKey, {
        roomId,
        player1Id: p1Id,
        player2Id: isDevBot ? DEV_BOT_ID : p2Id,
        topic: matchTopic,
        rankSnapshot,
        matchType,
        isDevBot: isDevBot ? '1' : '0',
        devSaveToDb: devConfig?.devSaveToDb ? '1' : '0',
        botSpeedMs: String(devConfig?.botSpeedMs ?? 6000),
        botAccuracy: String(devConfig?.botAccuracy ?? 75),
        botPaused: '0',
        status: 'MATCHED',
        createdAt: Date.now().toString(),
        totalQuestions: matchQuestions.length.toString(),
        timeLimitSec: MATCH_TIME_LIMIT_SEC.toString(),
        questions: JSON.stringify(matchQuestions), // Server giữ đáp án đầy đủ để chấm điểm
        p1_ready: '0',
        p2_ready: '0',
        p1_answers: '[]',
        p2_answers: '[]',
        p1_correct: '0',
        p1_current: '0',
        p1_finished: '0',
        p1_time_used_ms: '0',
        p2_correct: '0',
        p2_current: '0',
        p2_finished: '0',
        p2_time_used_ms: '0',
    });
    await redis.expire(roomKey, 600);

    // Gắn mapping người chơi -> roomId để kiểm tra trạng thái đang trong trận
    await redis.set(`arena:player:${p1Id}`, roomId, 'EX', 600);
    if (!isDevBot) {
        await redis.set(`arena:player:${p2Id}`, roomId, 'EX', 600);
    }
    activeArenaRoomIds.add(roomId);

    // Cho socket vào socket room chung của ván đấu
    io.in(`user:${p1Id}`).socketsJoin(`arena:room:${roomId}`);
    if (!isDevBot) {
        io.in(`user:${p2Id}`).socketsJoin(`arena:room:${roomId}`);
    }

    // Gửi thông báo tìm thấy trận đấu kèm thông tin đối thủ và bộ câu hỏi
    io.to(`user:${p1Id}`).emit('arena:matched', {
        roomId,
        matchType,
        topic: matchTopic,
        isDevBot,
        devSaveToDb: Boolean(devConfig?.devSaveToDb),
        botSpeedMs: devConfig?.botSpeedMs ?? 6000,
        botAccuracy: devConfig?.botAccuracy ?? 75,
        me: p1,
        opponent: p2,
        questions: matchQuestions,
        totalQuestions: matchQuestions.length,
        timeLimitSec: MATCH_TIME_LIMIT_SEC,
    });

    if (!isDevBot) {
        io.to(`user:${p2Id}`).emit('arena:matched', {
            roomId,
            matchType,
            topic: matchTopic,
            me: p2,
            opponent: p1,
            questions: matchQuestions,
            totalQuestions: matchQuestions.length,
            timeLimitSec: MATCH_TIME_LIMIT_SEC,
        });
    }

    console.log(`[Arena Matchmaking] Ghép trận thành công (${matchType}${isDevBot ? ' - DEV BOT' : ''} - Chủ đề: ${matchTopic}): ${p1.full_name} vs ${p2.full_name} (Phòng: ${roomId})`);

    // Thiết lập hẹn giờ 15 giây: Nếu sau 15s cả hai chưa sẵn sàng thì tự động hủy phòng
    const rTimer = setTimeout(async () => {
        const currentRoom = await redis.hgetall(roomKey);
        if (currentRoom && (currentRoom['status'] === 'MATCHED' || currentRoom['status'] === 'WAITING_READY')) {
            console.log(`[Arena Matchmaking] Hết thời gian chờ sẵn sàng (15s) cho phòng ${roomId}. Tự động hủy.`);
            await cancelUnreadyMatch(io, roomId);
        }
    }, 15000);
    readyTimers.set(roomId, rTimer);
}

// ─── Gameplay Real-time Handlers ──────────────────────────────────────

// Quản lý bộ đếm thời gian và phòng đấu đang hoạt động
const matchTimers = new Map<string, NodeJS.Timeout>();
const readyTimers = new Map<string, NodeJS.Timeout>();
const botTimers = new Map<string, NodeJS.Timeout>();
const activeArenaRoomIds = new Set<string>();

function clearBotTimer(roomId: string): void {
    const bTimer = botTimers.get(roomId);
    if (bTimer) {
        clearTimeout(bTimer);
        botTimers.delete(roomId);
    }
}

async function executeDevBotStep(
    io: SocketIOServer,
    roomId: string,
    forcedCorrect?: boolean
): Promise<boolean> {
    const roomKey = `arena:room:${roomId}`;
    const room = await redis.hgetall(roomKey);
    if (!room || room['status'] !== 'PLAYING' || room['isDevBot'] !== '1') return false;
    if (room['p2_finished'] === '1') return false;

    const questions: ArenaMatchQuestion[] = JSON.parse(room['questions'] || '[]');
    const totalQuestions = questions.length;
    const currentIndex = parseInt(room['p2_current'] || '0', 10);

    if (currentIndex >= totalQuestions) {
        await redis.hset(roomKey, 'p2_finished', '1');
        return false;
    }

    const q = questions[currentIndex];
    const botAccuracy = Number(room['botAccuracy'] || '75');
    const isCorrect = typeof forcedCorrect === 'boolean'
        ? forcedCorrect
        : Math.random() * 100 < botAccuracy;

    const p2Answers: PlayerAnswerRecord[] = JSON.parse(room['p2_answers'] || '[]');
    if (p2Answers.some((a) => a.questionIndex === currentIndex)) {
        return true;
    }

    const stepTimeMs = Math.max(1200, Math.min(Number(room['botSpeedMs'] || 6000), 12000));
    p2Answers.push({
        questionIndex: currentIndex,
        wordId: q.id,
        answer: isCorrect ? q.word.trim() : 'BOT_SKIP',
        isCorrect,
        timeMs: stepTimeMs,
    });

    const newCorrect = parseInt(room['p2_correct'] || '0', 10) + (isCorrect ? 1 : 0);
    const nextIndex = currentIndex + 1;
    const isFinished = nextIndex >= totalQuestions;
    const newTimeMs = parseInt(room['p2_time_used_ms'] || '0', 10) + stepTimeMs;

    await redis.hset(roomKey, {
        p2_answers: JSON.stringify(p2Answers),
        p2_correct: String(newCorrect),
        p2_current: String(nextIndex),
        p2_time_used_ms: String(newTimeMs),
        p2_finished: isFinished ? '1' : '0',
    });

    const player1Id = room['player1Id'];
    if (player1Id) {
        io.to(`user:${player1Id}`).emit('arena:opponent_progress', {
            opponentId: DEV_BOT_ID,
            questionIndex: nextIndex,
            opponentCorrectCount: newCorrect,
            opponentScore: newCorrect * 10,
            timeUsedMs: stepTimeMs,
            totalQuestions,
        });

        if (isFinished) {
            io.to(`user:${player1Id}`).emit('arena:opponent_finished', {
                opponentId: DEV_BOT_ID,
                opponentCorrect: newCorrect,
                opponentScore: newCorrect * 10,
            });
        }
    }

    const p1Finished = room['p1_finished'] === '1';
    const isPerfectWin = isFinished && newCorrect === totalQuestions;
    if ((isFinished && p1Finished) || isPerfectWin) {
        clearBotTimer(roomId);
        await finishMatch(io, roomId, 'ALL_COMPLETED');
        return false;
    }

    return !isFinished;
}

function scheduleBotTick(io: SocketIOServer, roomId: string, delayMs: number): void {
    clearBotTimer(roomId);
    const safeDelay = Math.max(1200, Math.min(delayMs, 20000));
    const timer = setTimeout(async () => {
        try {
            const roomKey = `arena:room:${roomId}`;
            const room = await redis.hgetall(roomKey);
            if (!room || room['status'] !== 'PLAYING' || room['isDevBot'] !== '1') {
                clearBotTimer(roomId);
                return;
            }
            if (room['p2_finished'] === '1') {
                clearBotTimer(roomId);
                return;
            }
            if (room['botPaused'] !== '1') {
                const shouldContinue = await executeDevBotStep(io, roomId);
                if (!shouldContinue) return;
            }
            const refreshedRoom = await redis.hgetall(roomKey);
            if (refreshedRoom && refreshedRoom['status'] === 'PLAYING' && refreshedRoom['p2_finished'] !== '1') {
                scheduleBotTick(io, roomId, Number(refreshedRoom['botSpeedMs'] || safeDelay));
            }
        } catch (err) {
            console.error(`[Arena Dev Bot] Lỗi tick bot phòng ${roomId}:`, err);
        }
    }, safeDelay);
    botTimers.set(roomId, timer);
}

async function forceDevMatchOutcome(
    io: SocketIOServer,
    roomId: string,
    outcome: 'WIN' | 'LOSS' | 'DRAW'
): Promise<void> {
    clearBotTimer(roomId);
    const roomKey = `arena:room:${roomId}`;
    const room = await redis.hgetall(roomKey);
    if (!room || room['status'] !== 'PLAYING' || room['isDevBot'] !== '1') return;

    const questions: ArenaMatchQuestion[] = JSON.parse(room['questions'] || '[]');
    const total = questions.length;
    if (total === 0) return;

    const existingP1: PlayerAnswerRecord[] = JSON.parse(room['p1_answers'] || '[]');
    const existingP2: PlayerAnswerRecord[] = JSON.parse(room['p2_answers'] || '[]');
    const p1Map = new Map<number, PlayerAnswerRecord>(existingP1.map((a) => [a.questionIndex, a]));
    const p2Map = new Map<number, PlayerAnswerRecord>(existingP2.map((a) => [a.questionIndex, a]));

    const fillMap = (map: Map<number, PlayerAnswerRecord>, fillCorrect: boolean) => {
        const list: PlayerAnswerRecord[] = [];
        for (let i = 0; i < total; i++) {
            const existing = map.get(i);
            if (existing) {
                list.push(existing);
            } else {
                const q = questions[i];
                list.push({
                    questionIndex: i,
                    wordId: q.id,
                    answer: fillCorrect ? q.word.trim() : '',
                    isCorrect: fillCorrect,
                    timeMs: 2200,
                });
            }
        }
        return list;
    };

    const setExactCorrectCount = (records: PlayerAnswerRecord[], targetCorrect: number) => {
        const clamped = Math.max(0, Math.min(total, targetCorrect));
        let current = records.filter((r) => r.isCorrect).length;
        // Bật từ cuối về đầu nếu đang thiếu
        for (let i = total - 1; i >= 0 && current < clamped; i--) {
            if (!records[i].isCorrect) {
                records[i] = {
                    ...records[i],
                    answer: questions[i].word.trim(),
                    isCorrect: true,
                    timeMs: records[i].timeMs || 2200,
                };
                current += 1;
            }
        }
        // Tắt từ cuối về đầu nếu đang thừa
        for (let i = total - 1; i >= 0 && current > clamped; i--) {
            if (records[i].isCorrect) {
                records[i] = {
                    ...records[i],
                    answer: 'SKIP',
                    isCorrect: false,
                    timeMs: records[i].timeMs || 2200,
                };
                current -= 1;
            }
        }
        return records;
    };

    let finalP1 = fillMap(p1Map, outcome === 'WIN');
    let finalP2 = fillMap(p2Map, outcome === 'LOSS');

    let p1Correct = finalP1.filter((r) => r.isCorrect).length;
    let p2Correct = finalP2.filter((r) => r.isCorrect).length;
    let p1TimeMs = finalP1.reduce((sum, r) => sum + (Number(r.timeMs) || 2000), 0);
    let p2TimeMs = finalP2.reduce((sum, r) => sum + (Number(r.timeMs) || 2500), 0);

    if (outcome === 'WIN') {
        if (p1Correct < 1) {
            finalP1 = setExactCorrectCount(finalP1, Math.min(total, 15));
            p1Correct = finalP1.filter((r) => r.isCorrect).length;
        }
        const maxBotAllowed = Math.max(0, p1Correct - 3);
        if (p2Correct > maxBotAllowed) {
            finalP2 = setExactCorrectCount(finalP2, maxBotAllowed);
            p2Correct = finalP2.filter((r) => r.isCorrect).length;
        }
        p1TimeMs = Math.min(p1TimeMs, Math.max(15000, p2TimeMs - 3000));
    } else if (outcome === 'LOSS') {
        const minBotTarget = Math.min(total, Math.max(16, p1Correct + 3));
        if (p1Correct >= total - 1) {
            finalP1 = setExactCorrectCount(finalP1, Math.max(0, total - 4));
            p1Correct = finalP1.filter((r) => r.isCorrect).length;
        }
        finalP2 = setExactCorrectCount(finalP2, Math.max(minBotTarget, p1Correct + 3));
        p2Correct = finalP2.filter((r) => r.isCorrect).length;
        p2TimeMs = Math.min(p2TimeMs, Math.max(15000, p1TimeMs - 2000));
    } else {
        const drawTarget = Math.min(total, Math.max(p1Correct, p2Correct, Math.ceil(total * 0.6)));
        finalP1 = setExactCorrectCount(finalP1, drawTarget);
        finalP2 = setExactCorrectCount(finalP2, drawTarget);
        p1Correct = drawTarget;
        p2Correct = drawTarget;
        const equalTimeMs = Math.max(p1TimeMs, p2TimeMs, 45000);
        p1TimeMs = equalTimeMs;
        p2TimeMs = equalTimeMs;
    }

    await redis.hset(roomKey, {
        p1_answers: JSON.stringify(finalP1),
        p2_answers: JSON.stringify(finalP2),
        p1_correct: String(p1Correct),
        p2_correct: String(p2Correct),
        p1_current: String(total),
        p2_current: String(total),
        p1_finished: '1',
        p2_finished: '1',
        p1_time_used_ms: String(p1TimeMs),
        p2_time_used_ms: String(p2TimeMs),
    });

    await finishMatch(io, roomId, 'ALL_COMPLETED');
}

async function scanRedisKeys(pattern: string): Promise<string[]> {
    const keys: string[] = [];
    let cursor = '0';
    do {
        const [nextCursor, batch] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        cursor = nextCursor;
        keys.push(...batch);
    } while (cursor !== '0');
    return keys;
}

/**
 * Kiểm tra trạng thái bảo trì trước khi cho phép vào hàng đợi hoặc mời đấu giao hữu.
 */
async function getArenaMaintenanceBlockMessage(): Promise<string | null> {
    const status = await getMaintenanceStatus();
    if (status.phase === 'SCHEDULED') {
        return 'Hệ thống chuẩn bị bảo trì nâng cấp sau ít phút, tạm ngừng ghép trận mới để đảm bảo quyền lợi của bạn.';
    }
    if (status.phase === 'ACTIVE') {
        return 'Hệ thống đang tạm bảo trì nâng cấp, Đấu trường tạm ngưng hoạt động.';
    }
    return null;
}

/**
 * Hủy hoàn toàn 1 phòng đấu do bảo trì hệ thống (Match Void):
 * không lưu lịch sử arena_matches, không cộng/trừ RP/LP, giữ nguyên Win Streak & lượt ngày.
 */
async function voidRoomForMaintenance(io: SocketIOServer, roomId: string): Promise<void> {
    clearBotTimer(roomId);
    const rTimer = readyTimers.get(roomId);
    if (rTimer) {
        clearTimeout(rTimer);
        readyTimers.delete(roomId);
    }
    const mTimer = matchTimers.get(roomId);
    if (mTimer) {
        clearTimeout(mTimer);
        matchTimers.delete(roomId);
    }
    activeArenaRoomIds.delete(roomId);

    const roomKey = `arena:room:${roomId}`;
    const room = await redis.hgetall(roomKey);
    if (!room || !room['roomId']) return;
    if (room['status'] === 'FINISHED' || room['status'] === 'CANCELLED') return;

    await redis.hset(roomKey, 'status', 'CANCELLED');

    const p1Id = room['player1Id'];
    const p2Id = room['player2Id'];
    if (p1Id) await redis.del(`arena:player:${p1Id}`);
    if (p2Id) await redis.del(`arena:player:${p2Id}`);
    await redis.expire(roomKey, 60);

    const cancelPayload = {
        roomId,
        reason: 'MAINTENANCE',
        message: 'Hệ thống bắt đầu bảo trì nâng cấp. Trận đấu được hủy an toàn (không tính kết quả, giữ nguyên điểm Rank và chuỗi thắng).',
    };

    io.to(`arena:room:${roomId}`).emit('arena:match_cancelled', cancelPayload);
    if (p1Id) io.to(`user:${p1Id}`).emit('arena:match_cancelled', cancelPayload);
    if (p2Id) io.to(`user:${p2Id}`).emit('arena:match_cancelled', cancelPayload);
    console.log(`[Arena Maintenance] Đã hủy an toàn phòng ${roomId} (Match Void).`);
}

/**
 * Hủy toàn bộ phòng đấu đang mở, làm sạch hàng đợi & lời mời giao hữu khi bảo trì chính thức bắt đầu.
 */
export async function abortAllArenaMatchesForMaintenance(io: SocketIOServer): Promise<void> {
    try {
        // 1. Hủy hàng đợi tìm trận Rank & Normal
        const [rankUsers, normalUsers] = await Promise.all([
            redis.lrange('arena:queue', 0, -1),
            redis.lrange('arena:queue:normal', 0, -1),
        ]);
        await redis.del('arena:queue', 'arena:queue:normal');

        const queuedIds = new Set<string>([...rankUsers, ...normalUsers]);
        for (const uid of queuedIds) {
            await redis.del(`arena:in_queue:${uid}`, `arena:in_queue_normal:${uid}`);
            io.to(`user:${uid}`).emit('arena:match_cancelled', {
                reason: 'MAINTENANCE',
                message: 'Hệ thống bắt đầu bảo trì nâng cấp, tạm dừng tìm trận.',
            });
        }

        // 2. Hủy lời mời giao hữu đang chờ
        const inviteKeys = await scanRedisKeys('arena:friendly_invite:*');
        for (const invKey of inviteKeys) {
            const inv = await redis.hgetall(invKey);
            await redis.del(invKey);
            if (inv['fromUserId'] && inv['toUserId']) {
                await redis.del(`arena:friendly_pair:${inv['fromUserId']}:${inv['toUserId']}`);
                io.to(`user:${inv['fromUserId']}`).emit('arena:friendly_cancelled', { inviteId: inv['inviteId'] });
                io.to(`user:${inv['toUserId']}`).emit('arena:friendly_cancelled', {
                    inviteId: inv['inviteId'],
                    message: 'Hệ thống bắt đầu bảo trì nâng cấp, lời mời thách đấu đã được hủy.',
                });
            }
        }

        // 3. Hủy an toàn mọi phòng đấu đang chờ Ready / Countdown / Playing (Match Void)
        const roomKeys = await scanRedisKeys('arena:room:*');
        const allRoomIds = new Set<string>(activeArenaRoomIds);
        for (const key of roomKeys) {
            allRoomIds.add(key.replace('arena:room:', ''));
        }
        for (const roomId of allRoomIds) {
            await voidRoomForMaintenance(io, roomId);
        }
    } catch (err) {
        console.error('[Arena Maintenance] Lỗi khi hủy các phòng đấu:', err);
    }
}

// Hủy phòng đấu khi người chơi không sẵn sàng, bấm hủy hoặc ngắt kết nối ở bước MATCHED
async function cancelUnreadyMatch(
    io: SocketIOServer,
    roomId: string,
    cancelledByUserId?: string
): Promise<void> {
    clearBotTimer(roomId);
    activeArenaRoomIds.delete(roomId);
    const readyTimer = readyTimers.get(roomId);
    if (readyTimer) {
        clearTimeout(readyTimer);
        readyTimers.delete(roomId);
    }

    const roomKey = `arena:room:${roomId}`;
    const room = await redis.hgetall(roomKey);
    if (!room || !room['roomId']) return;

    // Không hủy nếu ván đấu đã chính thức bắt đầu
    if (room['status'] === 'PLAYING' || room['status'] === 'FINISHED') return;

    await redis.hset(roomKey, 'status', 'CANCELLED');

    const p1Id = room['player1Id'];
    const p2Id = room['player2Id'];
    const p1Ready = room['p1_ready'] === '1';
    const p2Ready = room['p2_ready'] === '1';
    const isDevBot = room['isDevBot'] === '1';

    // Giải phóng mapping phòng cũ
    if (p1Id) await redis.del(`arena:player:${p1Id}`);
    if (p2Id && !isDevBot) await redis.del(`arena:player:${p2Id}`);
    await redis.expire(roomKey, 60);

    const roomMatchType = (room['matchType'] || 'RANK') as 'RANK' | 'NORMAL' | 'FRIENDLY';

    // Nếu là phòng Đấu Giao Hữu hoặc Dev Bot: hủy hẳn, không đẩy về hàng đợi công cộng
    if (roomMatchType === 'FRIENDLY' || isDevBot) {
        io.to(`arena:room:${roomId}`).emit('arena:match_cancelled', {
            roomId,
            cancelledByUserId,
            message: isDevBot
                ? 'Đã hủy phòng đấu giả lập Admin Dev Mode.'
                : 'Trận đấu giao hữu đã bị hủy do có người chơi không sẵn sàng hoặc đã thoát.',
        });
        console.log(`[Arena Matchmaking] Phòng ${isDevBot ? 'Dev Bot' : 'giao hữu'} ${roomId} đã bị hủy bởi ${cancelledByUserId || 'hệ thống timeout'}`);
        return;
    }

    const queueKey = roomMatchType === 'NORMAL' ? 'arena:queue:normal' : 'arena:queue';
    const getInQueueKey = (uid: string) =>
        roomMatchType === 'NORMAL' ? `arena:in_queue_normal:${uid}` : `arena:in_queue:${uid}`;

    // KỊCH BẢN NÂNG CAO (RANK / NORMAL):
    // Nếu có 1 người đã bấm sẵn sàng (ví dụ P1 ready, P2 không ready):
    // P2 bị phạt out về Hub.
    // P1 được giữ lại ở hàng đợi đúng chế độ, tiếp tục tìm đối thủ mới!
    if (p1Ready && !p2Ready && p1Id && p2Id) {
        // Thông báo cho P2 bị out
        io.to(`user:${p2Id}`).emit('arena:match_cancelled', {
            roomId,
            message: 'Bạn đã không sẵn sàng kịp thời gian quy định.',
        });

        // Đưa P1 trở lại hàng đợi ưu tiên
        await redis.set(getInQueueKey(p1Id), '1', 'EX', 300);
        await redis.lpush(queueKey, p1Id);
        io.to(`user:${p1Id}`).emit('arena:searching', {
            message: 'Đối thủ không sẵn sàng. Đang tự động tìm đối thủ mới cho bạn...',
            matchType: roomMatchType,
        });
        console.log(`[Arena Matchmaking] P1 (${p1Id}) đã sẵn sàng được giữ lại hàng đợi (${roomMatchType}). P2 (${p2Id}) bị out.`);
        await tryMatchmaking(io, roomMatchType);
        return;
    }

    if (p2Ready && !p1Ready && p1Id && p2Id) {
        // Thông báo cho P1 bị out
        io.to(`user:${p1Id}`).emit('arena:match_cancelled', {
            roomId,
            message: 'Bạn đã không sẵn sàng kịp thời gian quy định.',
        });

        // Đưa P2 trở lại hàng đợi ưu tiên
        await redis.set(getInQueueKey(p2Id), '1', 'EX', 300);
        await redis.lpush(queueKey, p2Id);
        io.to(`user:${p2Id}`).emit('arena:searching', {
            message: 'Đối thủ không sẵn sàng. Đang tự động tìm đối thủ mới cho bạn...',
            matchType: roomMatchType,
        });
        console.log(`[Arena Matchmaking] P2 (${p2Id}) đã sẵn sàng được giữ lại hàng đợi (${roomMatchType}). P1 (${p1Id}) bị out.`);
        await tryMatchmaking(io, roomMatchType);
        return;
    }

    // Trường hợp cả 2 đều không sẵn sàng hoặc 1 người bấm hủy/ngắt kết nối:
    io.to(`arena:room:${roomId}`).emit('arena:match_cancelled', {
        roomId,
        cancelledByUserId,
        message: 'Trận đấu đã bị hủy do có người chơi không sẵn sàng hoặc đã thoát.',
    });

    console.log(`[Arena Matchmaking] Phòng ${roomId} đã bị hủy bởi ${cancelledByUserId || 'hệ thống timeout'}`);
}

// Xử lý khi người chơi bấm Sẵn sàng
async function handlePlayerReady(
    io: SocketIOServer,
    socket: Socket,
    userId: string,
    roomId: string
): Promise<void> {
    const roomKey = `arena:room:${roomId}`;
    const room = await redis.hgetall(roomKey);

    if (!room || !room['roomId']) {
        socket.emit('arena:gameplay_error', { message: 'Phòng thi đấu không tồn tại.' });
        return;
    }

    if (room['status'] !== 'MATCHED' && room['status'] !== 'WAITING_READY') {
        return;
    }

    const isP1 = userId === room['player1Id'];
    const isP2 = userId === room['player2Id'];

    if (!isP1 && !isP2) {
        socket.emit('arena:gameplay_error', { message: 'Bạn không thuộc phòng đấu này.' });
        return;
    }

    const readyField = isP1 ? 'p1_ready' : 'p2_ready';
    await redis.hset(roomKey, readyField, '1');

    // Thông báo cho cả phòng biết người chơi đã sẵn sàng
    io.to(`arena:room:${roomId}`).emit('arena:player_ready', {
        roomId,
        userId,
    });

    // Kiểm tra xem cả 2 người chơi đã sẵn sàng chưa
    const updatedRoom = await redis.hgetall(roomKey);
    if (
        updatedRoom['isDevBot'] === '1' &&
        isP1 &&
        updatedRoom['p2_ready'] !== '1' &&
        (updatedRoom['status'] === 'MATCHED' || updatedRoom['status'] === 'WAITING_READY')
    ) {
        // Phòng Admin Dev Bot: Bot tự động bấm sẵn sàng ngay sau 450ms để vào ván đấu thật
        setTimeout(async () => {
            try {
                const latestRoom = await redis.hgetall(roomKey);
                if (!latestRoom || !['MATCHED', 'WAITING_READY'].includes(latestRoom['status'] || '')) return;
                await redis.hset(roomKey, 'p2_ready', '1');
                io.to(`arena:room:${roomId}`).emit('arena:player_ready', {
                    roomId,
                    userId: DEV_BOT_ID,
                });
                const rTimer = readyTimers.get(roomId);
                if (rTimer) {
                    clearTimeout(rTimer);
                    readyTimers.delete(roomId);
                }
                await redis.hset(roomKey, 'status', 'COUNTDOWN');
                startMatchCountdown(io, roomId);
            } catch (err) {
                console.error('[Arena Dev Bot] Lỗi auto-ready bot:', err);
            }
        }, 450);
        return;
    }

    if (
        updatedRoom['p1_ready'] === '1' &&
        updatedRoom['p2_ready'] === '1' &&
        (updatedRoom['status'] === 'MATCHED' || updatedRoom['status'] === 'WAITING_READY')
    ) {
        // Hủy ready timer vì cả 2 đã sẵn sàng
        const rTimer = readyTimers.get(roomId);
        if (rTimer) {
            clearTimeout(rTimer);
            readyTimers.delete(roomId);
        }
        await redis.hset(roomKey, 'status', 'COUNTDOWN');
        startMatchCountdown(io, roomId);
    }
}

// Bắt đầu đếm ngược 3-2-1 trước khi vào ván đấu
function startMatchCountdown(io: SocketIOServer, roomId: string): void {
    let count = 3;
    io.to(`arena:room:${roomId}`).emit('arena:countdown', { count: 3 });

    const interval = setInterval(async () => {
        count -= 1;
        if (count > 0) {
            io.to(`arena:room:${roomId}`).emit('arena:countdown', { count });
        } else {
            clearInterval(interval);
            const roomKey = `arena:room:${roomId}`;
            const startedAt = Date.now();
            await redis.hset(roomKey, {
                status: 'PLAYING',
                started_at: startedAt.toString(),
            });

            io.to(`arena:room:${roomId}`).emit('arena:start_match', {
                roomId,
                startedAt,
                timeLimitSec: MATCH_TIME_LIMIT_SEC,
            });

            console.log(`[Arena Gameplay] Ván đấu chính thức bắt đầu: ${roomId}`);

            const startedRoom = await redis.hgetall(roomKey);
            if (startedRoom['isDevBot'] === '1') {
                const botSpeedMs = Number(startedRoom['botSpeedMs'] || 6000);
                scheduleBotTick(io, roomId, botSpeedMs);
                if (startedRoom['player1Id']) {
                    io.to(`user:${startedRoom['player1Id']}`).emit('arena:dev_state', {
                        roomId,
                        botPaused: startedRoom['botPaused'] === '1',
                        botSpeedMs,
                        devSaveToDb: startedRoom['devSaveToDb'] === '1',
                    });
                }
            }

            // Thiết lập hẹn giờ kết thúc ván nếu hết thời gian giới hạn (360s)
            const timer = setTimeout(async () => {
                await handleMatchTimeout(io, roomId);
            }, MATCH_TIME_LIMIT_SEC * 1000);
            matchTimers.set(roomId, timer);
        }
    }, 1000);
}

// Xử lý khi ván đấu hết thời gian quy định
async function handleMatchTimeout(io: SocketIOServer, roomId: string): Promise<void> {
    const roomKey = `arena:room:${roomId}`;
    const room = await redis.hgetall(roomKey);
    if (!room || room['status'] !== 'PLAYING') return;

    console.log(`[Arena Gameplay] Ván đấu hết giờ: ${roomId}`);
    await finishMatch(io, roomId, 'TIMEOUT');
}

// Xử lý nộp đáp án của người chơi
async function handleSubmitAnswer(
    io: SocketIOServer,
    socket: Socket,
    userId: string,
    payload: SubmitAnswerPayload
): Promise<void> {
    const { roomId, questionIndex, answer, timeMs } = payload;
    const roomKey = `arena:room:${roomId}`;
    const room = await redis.hgetall(roomKey);

    if (!room || !room['roomId']) {
        socket.emit('arena:gameplay_error', { message: 'Phòng thi đấu không tồn tại.' });
        return;
    }

    if (room['status'] !== 'PLAYING') {
        socket.emit('arena:gameplay_error', { message: 'Ván đấu chưa bắt đầu hoặc đã kết thúc.' });
        return;
    }

    const isP1 = userId === room['player1Id'];
    const isP2 = userId === room['player2Id'];

    if (!isP1 && !isP2) {
        socket.emit('arena:gameplay_error', { message: 'Bạn không thuộc phòng đấu này.' });
        return;
    }

    const questions: ArenaMatchQuestion[] = JSON.parse(room['questions'] || '[]');
    const totalQuestions = questions.length;

    if (questionIndex < 0 || questionIndex >= totalQuestions) {
        socket.emit('arena:gameplay_error', { message: 'Chỉ số câu hỏi không hợp lệ.' });
        return;
    }

    const targetQuestion = questions[questionIndex];
    if (!targetQuestion) {
        socket.emit('arena:gameplay_error', { message: 'Không tìm thấy câu hỏi.' });
        return;
    }

    const answersField = isP1 ? 'p1_answers' : 'p2_answers';
    const userAnswers: PlayerAnswerRecord[] = JSON.parse(room[answersField] || '[]');

    // Kiểm tra xem câu này đã trả lời chưa (chống gian lận hoặc gửi trùng lặp)
    const alreadyAnswered = userAnswers.some((a) => a.questionIndex === questionIndex);
    if (alreadyAnswered) {
        return;
    }

    // So khớp đáp án (chuẩn hóa không phân biệt hoa thường và khoảng trắng thừa)
    const normalizedUserAnswer = (answer || '').trim().toLowerCase();
    const normalizedCorrectAnswer = targetQuestion.word.trim().toLowerCase();
    const isCorrect = normalizedUserAnswer === normalizedCorrectAnswer;

    userAnswers.push({
        questionIndex,
        wordId: targetQuestion.id,
        answer: (answer || '').trim(),
        isCorrect,
        timeMs: Number(timeMs) || 0,
    });

    const currentCorrectCount = parseInt(isP1 ? (room['p1_correct'] || '0') : (room['p2_correct'] || '0'), 10);
    const newCorrectCount = currentCorrectCount + (isCorrect ? 1 : 0);
    const nextQuestionIndex = questionIndex + 1;
    const isFinished = nextQuestionIndex >= totalQuestions;

    const prevTimeMs = parseInt(isP1 ? (room['p1_time_used_ms'] || '0') : (room['p2_time_used_ms'] || '0'), 10);
    const newTotalTimeMs = prevTimeMs + (Number(timeMs) || 0);

    const updates: Record<string, string> = {
        [answersField]: JSON.stringify(userAnswers),
        [isP1 ? 'p1_correct' : 'p2_correct']: newCorrectCount.toString(),
        [isP1 ? 'p1_current' : 'p2_current']: nextQuestionIndex.toString(),
        [isP1 ? 'p1_time_used_ms' : 'p2_time_used_ms']: newTotalTimeMs.toString(),
        [isP1 ? 'p1_finished' : 'p2_finished']: isFinished ? '1' : '0',
    };

    await redis.hset(roomKey, updates);

    // 1. Gửi kết quả riêng cho người nộp
    socket.emit('arena:answer_result', {
        questionIndex,
        isCorrect,
        correctAnswer: isCorrect ? targetQuestion.word : undefined,
        currentCorrect: newCorrectCount,
        nextQuestionIndex,
        totalQuestions,
    });

    // 2. Gửi tiến độ cho đối thủ
    const opponentId = isP1 ? room['player2Id'] : room['player1Id'];
    const oppProgressData = {
        opponentId: userId,
        questionIndex: nextQuestionIndex,
        opponentCorrectCount: newCorrectCount,
        opponentScore: newCorrectCount * 10,
        timeUsedMs: Number(timeMs) || 0,
        totalQuestions,
    };

    if (opponentId) {
        io.to(`user:${opponentId}`).emit('arena:opponent_progress', oppProgressData);
    }
    socket.to(`arena:room:${roomId}`).emit('arena:opponent_progress', oppProgressData);

    // Nếu người chơi này vừa hoàn thành hết 25 câu hỏi
    if (isFinished) {
        socket.emit('arena:waiting_opponent', {
            message: 'Bạn đã hoàn thành 25 câu hỏi! Đang chờ đối thủ hoàn thành...',
            myCorrect: newCorrectCount,
            myScore: newCorrectCount * 10,
        });

        if (opponentId) {
            io.to(`user:${opponentId}`).emit('arena:opponent_finished', {
                opponentId: userId,
                opponentCorrect: newCorrectCount,
                opponentScore: newCorrectCount * 10,
            });
        }
    }

    // 3. Kịch bản Thắng Tuyệt Đối hoặc Cả 2 đều đã hoàn thành hết số câu hỏi:
    const otherFinished = isP1 ? room['p2_finished'] === '1' : room['p1_finished'] === '1';
    // Thắng tuyệt đối: Đúng 25/25 câu và đã hoàn thành trước
    const isPerfectWin = isFinished && newCorrectCount === totalQuestions;

    if ((isFinished && otherFinished) || isPerfectWin) {
        await finishMatch(io, roomId, 'ALL_COMPLETED');
    }
}

// Xử lý đầu hàng
async function handleSurrender(
    io: SocketIOServer,
    socket: Socket,
    userId: string,
    roomId: string
): Promise<void> {
    const roomKey = `arena:room:${roomId}`;
    const room = await redis.hgetall(roomKey);

    if (!room || !room['roomId'] || room['status'] === 'FINISHED' || room['status'] === 'CANCELLED') {
        return;
    }

    const isP1 = userId === room['player1Id'];
    const isP2 = userId === room['player2Id'];
    if (!isP1 && !isP2) return;

    console.log(`[Arena Gameplay] Người chơi đầu hàng: ${userId} (Phòng: ${roomId})`);

    const opponentId = isP1 ? room['player2Id'] : room['player1Id'];
    if (opponentId) {
        io.to(`user:${opponentId}`).emit('arena:opponent_surrendered', {
            surrenderedUserId: userId,
            message: 'Đối thủ đã đầu hàng!',
        });
    }

    if (room['status'] === 'MATCHED' || room['status'] === 'WAITING_READY') {
        await cancelUnreadyMatch(io, roomId, userId);
    } else {
        await finishMatch(io, roomId, 'SURRENDER', userId);
    }
}

// Kết thúc ván đấu
export async function finishMatch(
    io: SocketIOServer,
    roomId: string,
    reason: 'ALL_COMPLETED' | 'TIMEOUT' | 'SURRENDER',
    surrenderedUserId?: string
): Promise<void> {
    clearBotTimer(roomId);
    const timer = matchTimers.get(roomId);
    if (timer) {
        clearTimeout(timer);
        matchTimers.delete(roomId);
    }

    const roomKey = `arena:room:${roomId}`;
    const room = await redis.hgetall(roomKey);
    if (!room || room['status'] === 'FINISHED' || room['status'] === 'CANCELLED') return;

    activeArenaRoomIds.delete(roomId);
    await redis.hset(roomKey, 'status', 'FINISHED');

    const isDevBot = room['isDevBot'] === '1';
    const devSaveToDb = room['devSaveToDb'] === '1';
    const shouldPersist = !isDevBot || devSaveToDb;

    const player1Id = room['player1Id'] || '';
    const player2Id = room['player2Id'] || '';
    const rankSnapshot = (room['rankSnapshot'] || 'BRONZE') as ArenaRank;
    const totalQuestions = parseInt(room['totalQuestions'] || '25', 10);
    const timeLimitSec = parseInt(room['timeLimitSec'] || '360', 10);
    const startedAt = room['started_at']
        ? new Date(Number(room['started_at'])).toISOString().slice(0, 19).replace('T', ' ')
        : new Date().toISOString().slice(0, 19).replace('T', ' ');
    const endedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const startedAtTimestamp = Number(room['started_at'] || room['createdAt'] || Date.now());
    const matchElapsedMs = Math.max(0, Date.now() - startedAtTimestamp);

    const p1Correct = parseInt(room['p1_correct'] || '0', 10);
    const p2Correct = parseInt(room['p2_correct'] || '0', 10);
    let p1TimeMs = parseInt(room['p1_time_used_ms'] || '0', 10);
    let p2TimeMs = parseInt(room['p2_time_used_ms'] || '0', 10);

    if (p1TimeMs === 0 && p1Correct > 0) p1TimeMs = matchElapsedMs;
    if (p2TimeMs === 0 && p2Correct > 0) p2TimeMs = matchElapsedMs;
    if (p1TimeMs === 0 && reason === 'TIMEOUT') p1TimeMs = timeLimitSec * 1000;
    if (p2TimeMs === 0 && reason === 'TIMEOUT') p2TimeMs = timeLimitSec * 1000;

    // 1. Xác định kết quả
    const result = determineMatchResult(
        p1Correct,
        p2Correct,
        p1TimeMs,
        p2TimeMs,
        surrenderedUserId,
        player1Id,
        player2Id
    );
    const winnerId = result === 'P1_WIN' ? player1Id : (result === 'P2_WIN' ? player2Id : null);

    // 2. Lấy thông tin ví, rank và các Booster đang bật của người chơi
    const [walletsMap, armedBoostersMap] = await Promise.all([
        getPlayersWallets(player1Id, isDevBot ? player1Id : player2Id),
        getPlayersArmedArenaBoosters(player1Id, isDevBot ? player1Id : player2Id),
    ]);
    const p1Wallet = walletsMap.get(player1Id) || {
        user_id: player1Id,
        arena_rank: rankSnapshot,
        rank_point: 0,
        leaderboard_point: 0,
        arena_current_win_streak: 0,
        arena_longest_win_streak: 0,
    };
    const p2Wallet = isDevBot
        ? {
              user_id: DEV_BOT_ID,
              arena_rank: p1Wallet.arena_rank,
              rank_point: p1Wallet.rank_point,
              leaderboard_point: p1Wallet.leaderboard_point,
              arena_current_win_streak: 0,
              arena_longest_win_streak: 0,
          }
        : walletsMap.get(player2Id) || {
              user_id: player2Id,
              arena_rank: rankSnapshot,
              rank_point: 0,
              leaderboard_point: 0,
              arena_current_win_streak: 0,
              arena_longest_win_streak: 0,
          };

    const matchType = room['matchType'] || 'RANK';

    // 3. Tính toán rank, điểm số, Booster & streak mới
    const p1MatchResult = result === 'P1_WIN' ? 'WIN' : (result === 'P2_WIN' ? 'LOSS' : 'DRAW');
    const p2MatchResult = result === 'P2_WIN' ? 'WIN' : (result === 'P1_WIN' ? 'LOSS' : 'DRAW');

    const p1Armed = armedBoostersMap.get(player1Id) || new Set();
    const p2Armed = isDevBot ? new Set() : (armedBoostersMap.get(player2Id) || new Set());

    const p1UsedRankBoost = shouldPersist && matchType === 'RANK' && p1MatchResult === 'WIN' && p1Armed.has('RANK_BOOST');
    const p1UsedRankShield = shouldPersist && matchType === 'RANK' && p1MatchResult === 'LOSS' && p1Armed.has('RANK_SHIELD');
    const p1UsedExpBooster = shouldPersist && matchType !== 'FRIENDLY' && p1Armed.has('EXP_BOOSTER');
    const p1UsedCoinBooster = shouldPersist && matchType !== 'FRIENDLY' && p1Armed.has('COIN_BOOSTER');

    const p2UsedRankBoost = !isDevBot && matchType === 'RANK' && p2MatchResult === 'WIN' && p2Armed.has('RANK_BOOST');
    const p2UsedRankShield = !isDevBot && matchType === 'RANK' && p2MatchResult === 'LOSS' && p2Armed.has('RANK_SHIELD');
    const p2UsedExpBooster = !isDevBot && matchType !== 'FRIENDLY' && p2Armed.has('EXP_BOOSTER');
    const p2UsedCoinBooster = !isDevBot && matchType !== 'FRIENDLY' && p2Armed.has('COIN_BOOSTER');

    const p1Progression = calculateRankProgression(
        p1Wallet.arena_rank,
        p1Wallet.rank_point,
        p1Wallet.leaderboard_point,
        p1MatchResult,
        { boostDoubleWin: p1UsedRankBoost, rankShield: p1UsedRankShield }
    );
    const p2Progression = calculateRankProgression(
        p2Wallet.arena_rank,
        p2Wallet.rank_point,
        p2Wallet.leaderboard_point,
        p2MatchResult,
        { boostDoubleWin: p2UsedRankBoost, rankShield: p2UsedRankShield }
    );

    const p1ConsumedBoosters: string[] = [
        ...(p1UsedExpBooster ? ['EXP_BOOSTER'] : []),
        ...(p1UsedCoinBooster ? ['COIN_BOOSTER'] : []),
        ...(p1UsedRankBoost ? ['RANK_BOOST'] : []),
        ...(p1UsedRankShield ? ['RANK_SHIELD'] : []),
    ];
    const p2ConsumedBoosters: string[] = [
        ...(p2UsedExpBooster ? ['EXP_BOOSTER'] : []),
        ...(p2UsedCoinBooster ? ['COIN_BOOSTER'] : []),
        ...(p2UsedRankBoost ? ['RANK_BOOST'] : []),
        ...(p2UsedRankShield ? ['RANK_SHIELD'] : []),
    ];

    const p1WinStreak = result === 'P1_WIN' ? p1Wallet.arena_current_win_streak + 1 : 0;
    const p2WinStreak = result === 'P2_WIN' ? p2Wallet.arena_current_win_streak + 1 : 0;

    // 4. Chuẩn bị danh sách 25 câu hỏi chi tiết và đáp án 2 bên
    const questions: ArenaMatchQuestion[] = JSON.parse(room['questions'] || '[]');
    const p1Answers: PlayerAnswerRecord[] = JSON.parse(room['p1_answers'] || '[]');
    const p2Answers: PlayerAnswerRecord[] = JSON.parse(room['p2_answers'] || '[]');

    const p1AnswersMap = new Map<number, PlayerAnswerRecord>();
    for (const a of p1Answers) p1AnswersMap.set(a.questionIndex, a);

    const p2AnswersMap = new Map<number, PlayerAnswerRecord>();
    for (const a of p2Answers) p2AnswersMap.set(a.questionIndex, a);

    const matchWordRecords: MatchWordRecord[] = [];
    const clientWords: any[] = [];

    questions.forEach((q, idx) => {
        const a1 = p1AnswersMap.get(idx);
        const a2 = p2AnswersMap.get(idx);

        const p1Ans = a1 ? a1.answer : null;
        const p1Corr = a1 ? a1.isCorrect : false;
        const p1T = a1 ? a1.timeMs : 0;

        const p2Ans = a2 ? a2.answer : null;
        const p2Corr = a2 ? a2.isCorrect : false;
        const p2T = a2 ? a2.timeMs : 0;

        matchWordRecords.push({
            wordId: q.id,
            orderIndex: idx + 1,
            p1Answer: p1Ans,
            p1Correct: p1Corr,
            p1TimeMs: p1T,
            p2Answer: p2Ans,
            p2Correct: p2Corr,
            p2TimeMs: p2T,
        });

        clientWords.push({
            orderIndex: idx + 1,
            wordId: q.id,
            word: q.word,
            meaning: q.meaning,
            topic: q.topic,
            level: q.level,
            wordType: q.word_type,
            example: q.example,
            p1Answer: p1Ans,
            p1Correct: p1Corr,
            p1TimeMs: p1T,
            p2Answer: p2Ans,
            p2Correct: p2Corr,
            p2TimeMs: p2T,
        });
    });

    // 5. Tính toán phần thưởng và số trận trong ngày theo hạng gói (Tier)
    const todayKey = getVNDateKey();

    // Tăng biến đếm số trận Rank trong ngày (chỉ khi ghi nhận DB thật)
    if (matchType === 'RANK' && shouldPersist) {
        const p1RankPlayed = await redis.incr(`arena:daily_rank:${player1Id}:${todayKey}`);
        if (p1RankPlayed === 1) {
            await redis.expire(`arena:daily_rank:${player1Id}:${todayKey}`, 90000);
        }
        if (!isDevBot) {
            const p2RankPlayed = await redis.incr(`arena:daily_rank:${player2Id}:${todayKey}`);
            if (p2RankPlayed === 1) {
                await redis.expire(`arena:daily_rank:${player2Id}:${todayKey}`, 90000);
            }
        }
    }

    // Cơ chế x2 Coin và EXP cho các trận nhân thưởng hàng ngày
    const [p1Tier, p2Tier] = await Promise.all([
        getUserTier(player1Id),
        isDevBot ? Promise.resolve('FREE' as const) : getUserTier(player2Id),
    ]);

    const p1DoubleLimit = getTierLimit('arenaDailyDoubleRewardMatches', p1Tier);
    const p2DoubleLimit = isDevBot ? 0 : getTierLimit('arenaDailyDoubleRewardMatches', p2Tier);

    let p1WasDouble = false;
    if (shouldPersist && p1DoubleLimit > 0) {
        const p1Used = Number(await redis.get(`arena:daily_x2:${player1Id}:${todayKey}`) || 0);
        if (p1Used < p1DoubleLimit) {
            p1WasDouble = true;
            const p1NewUsed = await redis.incr(`arena:daily_x2:${player1Id}:${todayKey}`);
            if (p1NewUsed === 1) {
                await redis.expire(`arena:daily_x2:${player1Id}:${todayKey}`, 90000);
            }
        }
    }

    let p2WasDouble = false;
    if (!isDevBot && p2DoubleLimit > 0) {
        const p2Used = Number(await redis.get(`arena:daily_x2:${player2Id}:${todayKey}`) || 0);
        if (p2Used < p2DoubleLimit) {
            p2WasDouble = true;
            const p2NewUsed = await redis.incr(`arena:daily_x2:${player2Id}:${todayKey}`);
            if (p2NewUsed === 1) {
                await redis.expire(`arena:daily_x2:${player2Id}:${todayKey}`, 90000);
            }
        }
    }

    const p1BaseRewards = ARENA_MATCH_REWARDS[p1MatchResult];
    const p2BaseRewards = ARENA_MATCH_REWARDS[p2MatchResult];

    // Trận Giao Hữu: Tuyệt đối 0 Coin, 0 EXP, không áp dụng nhân đôi; EXP_BOOSTER & COIN_BOOSTER nhân đôi khi không phải Friendly
    const isFriendly = matchType === 'FRIENDLY';
    const p1CoinsBase = isFriendly ? 0 : (p1WasDouble ? p1BaseRewards.coins * 2 : p1BaseRewards.coins);
    const p1Coins = p1UsedCoinBooster ? p1CoinsBase * 2 : p1CoinsBase;
    const p1ExpBase = isFriendly ? 0 : (p1WasDouble ? p1BaseRewards.exp * 2 : p1BaseRewards.exp);
    const p1Exp = p1UsedExpBooster ? p1ExpBase * 2 : p1ExpBase;

    const p2CoinsBase = isFriendly ? 0 : (p2WasDouble ? p2BaseRewards.coins * 2 : p2BaseRewards.coins);
    const p2Coins = p2UsedCoinBooster ? p2CoinsBase * 2 : p2CoinsBase;
    const p2ExpBase = isFriendly ? 0 : (p2WasDouble ? p2BaseRewards.exp * 2 : p2BaseRewards.exp);
    const p2Exp = p2UsedExpBooster ? p2ExpBase * 2 : p2ExpBase;

    // 6. Lưu vào MySQL qua DB Transaction (chỉ khi không phải Sandbox Dev Mode)
    const p1FinalRank = matchType === 'RANK' ? p1Progression.newRank : p1Wallet.arena_rank;
    const p2FinalRank = matchType === 'RANK' ? p2Progression.newRank : p2Wallet.arena_rank;

    if (shouldPersist) {
        try {
            await saveMatchTransaction({
                matchId: roomId,
                player1Id,
                player2Id,
                topic: room['topic'] || 'general',
                rankSnapshot,
                p1Rank: p1FinalRank,
                p2Rank: p2FinalRank,
                matchType: matchType as any,
                isDevBot,
                totalQuestions,
                timeLimitSec,
                startedAt,
                endedAt,
                result,
                winnerId,
                p1: {
                    userId: player1Id,
                    correct: p1Correct,
                    timeMs: p1TimeMs,
                    progression: p1Progression,
                    winStreak: p1WinStreak,
                    rewards: { coins: p1Coins, exp: p1Exp, wasDoubleReward: p1WasDouble },
                    consumedBoosters: p1ConsumedBoosters,
                },
                p2: {
                    userId: player2Id,
                    correct: p2Correct,
                    timeMs: p2TimeMs,
                    progression: p2Progression,
                    winStreak: p2WinStreak,
                    rewards: { coins: p2Coins, exp: p2Exp, wasDoubleReward: p2WasDouble },
                    consumedBoosters: p2ConsumedBoosters,
                },
                words: matchWordRecords,
            });
        } catch (dbErr) {
            console.error('[Arena Gameplay] Lỗi khi lưu MySQL match transaction:', dbErr);
        }

        // 6b. Cập nhật tiến trình Nhiệm vụ & Thành tựu PvP cho người chơi thật
        try {
            const gamificationTasks: Promise<unknown>[] = [
                updateAchievementProgress(player1Id, 'pvp_match_played', 1),
                updateGoalProgress(player1Id, 'pvp_match_played', 1),
            ];
            if (!isDevBot) {
                gamificationTasks.push(
                    updateAchievementProgress(player2Id, 'pvp_match_played', 1),
                    updateGoalProgress(player2Id, 'pvp_match_played', 1)
                );
            }
            if (winnerId && result !== 'DRAW' && (!isDevBot || winnerId === player1Id)) {
                gamificationTasks.push(
                    updateAchievementProgress(winnerId, 'pvp_win', 1),
                    updateGoalProgress(winnerId, 'pvp_win', 1)
                );
            }
            await Promise.all(gamificationTasks);
        } catch (gamErr) {
            console.error('[Arena Gameplay] Lỗi cập nhật gamification PvP:', gamErr);
        }
    }

    // 7. Dọn dẹp Redis
    await redis.del(`arena:player:${player1Id}`);
    if (!isDevBot) {
        await redis.del(`arena:player:${player2Id}`);
    }
    await redis.expire(roomKey, 300); // Giữ room 5 phút phục vụ tra cứu sau trận nếu cần

    // 8. Emit kết quả tổng kết (arena:game_over)
    const isRankMatch = matchType === 'RANK';

    const buildGameOverStats = (
        userId: string,
        correct: number,
        timeMs: number,
        wallet: typeof p1Wallet,
        progression: typeof p1Progression,
        winStreak: number,
        wasDoubleReward: boolean,
        earnedCoins: number,
        earnedExp: number,
        includePromotion: boolean,
        boosters?: { usedExpBooster: boolean; usedCoinBooster: boolean; usedRankBoost: boolean; usedRankShield: boolean }
    ) => ({
        id: userId,
        correct,
        timeMs,
        rankPointDelta: isRankMatch ? progression.rankPointDelta : 0,
        leaderboardPointDelta: isRankMatch ? progression.leaderboardPointDelta : 0,
        newRank: isRankMatch ? progression.newRank : wallet.arena_rank,
        newRankPoint: isRankMatch ? progression.newRankPoint : wallet.rank_point,
        newLeaderboardPoint: isRankMatch ? progression.newLeaderboardPoint : wallet.leaderboard_point,
        winStreak,
        ...(includePromotion
            ? {
                  isPromoted: isRankMatch ? progression.isPromoted : false,
                  isDemoted: isRankMatch ? progression.isDemoted : false,
                  promotionDetails: isRankMatch ? progression.promotionDetails : undefined,
                  demotionDetails: isRankMatch ? progression.demotionDetails : undefined,
              }
            : {}),
        wasDoubleReward,
        earnedCoins,
        earnedExp,
        ...(boosters || {}),
    });

    // Emit cho Player 1
    io.to(`user:${player1Id}`).emit('arena:game_over', {
        roomId,
        matchType: matchType as 'RANK' | 'NORMAL' | 'FRIENDLY',
        isDevBot,
        devSaveToDb,
        result,
        winnerId,
        reason,
        myResult: p1MatchResult,
        wasDoubleReward: p1WasDouble,
        myStats: buildGameOverStats(
            player1Id,
            p1Correct,
            p1TimeMs,
            p1Wallet,
            p1Progression,
            p1WinStreak,
            p1WasDouble,
            p1Coins,
            p1Exp,
            true,
            { usedExpBooster: p1UsedExpBooster, usedCoinBooster: p1UsedCoinBooster, usedRankBoost: p1UsedRankBoost, usedRankShield: p1UsedRankShield }
        ),
        opponentStats: buildGameOverStats(
            player2Id,
            p2Correct,
            p2TimeMs,
            p2Wallet,
            p2Progression,
            p2WinStreak,
            p2WasDouble,
            p2Coins,
            p2Exp,
            false,
            { usedExpBooster: p2UsedExpBooster, usedCoinBooster: p2UsedCoinBooster, usedRankBoost: p2UsedRankBoost, usedRankShield: p2UsedRankShield }
        ),
        words: clientWords.map((w) => ({
            orderIndex: w.orderIndex,
            wordId: w.wordId,
            word: w.word,
            meaning: w.meaning,
            topic: w.topic,
            level: w.level,
            wordType: w.wordType,
            example: w.example,
            myAnswer: w.p1Answer,
            myCorrect: w.p1Correct,
            myTimeMs: w.p1TimeMs,
            opponentAnswer: w.p2Answer,
            opponentCorrect: w.p2Correct,
            opponentTimeMs: w.p2TimeMs,
        })),
    });

    // Emit cho Player 2 (chỉ khi không phải Bot ảo)
    if (!isDevBot) {
        io.to(`user:${player2Id}`).emit('arena:game_over', {
            roomId,
            matchType: matchType as 'RANK' | 'NORMAL' | 'FRIENDLY',
            result,
            winnerId,
            reason,
            myResult: p2MatchResult,
            wasDoubleReward: p2WasDouble,
            myStats: buildGameOverStats(
                player2Id,
                p2Correct,
                p2TimeMs,
                p2Wallet,
                p2Progression,
                p2WinStreak,
                p2WasDouble,
                p2Coins,
                p2Exp,
                true,
                { usedExpBooster: p2UsedExpBooster, usedCoinBooster: p2UsedCoinBooster, usedRankBoost: p2UsedRankBoost, usedRankShield: p2UsedRankShield }
            ),
            opponentStats: buildGameOverStats(
                player1Id,
                p1Correct,
                p1TimeMs,
                p1Wallet,
                p1Progression,
                p1WinStreak,
                p1WasDouble,
                p1Coins,
                p1Exp,
                false,
                { usedExpBooster: p1UsedExpBooster, usedCoinBooster: p1UsedCoinBooster, usedRankBoost: p1UsedRankBoost, usedRankShield: p1UsedRankShield }
            ),
            words: clientWords.map((w) => ({
                orderIndex: w.orderIndex,
                wordId: w.wordId,
                word: w.word,
                meaning: w.meaning,
                topic: w.topic,
                level: w.level,
                wordType: w.wordType,
                example: w.example,
                myAnswer: w.p2Answer,
                myCorrect: w.p2Correct,
                myTimeMs: w.p2TimeMs,
                opponentAnswer: w.p1Answer,
                opponentCorrect: w.p1Correct,
                opponentTimeMs: w.p1TimeMs,
            })),
        });
    }

    // Thông báo trạng thái kết thúc chung cho cả socket room
    io.to(`arena:room:${roomId}`).emit('arena:match_ended', {
        roomId,
        reason,
        surrenderedUserId,
        winnerId,
        result,
    });

    console.log(`[Arena Gameplay] Ván đấu ${roomId} (${isDevBot ? (devSaveToDb ? 'DEV-DB' : 'DEV-SANDBOX') : 'PVP'}) đã kết thúc và phát game_over thành công.`);
}

// Xử lý hàng đợi ghép trận từ Redis list
async function tryMatchmaking(io: SocketIOServer, queueType: 'RANK' | 'NORMAL' = 'RANK'): Promise<void> {
    const queueKey = queueType === 'NORMAL' ? 'arena:queue:normal' : 'arena:queue';
    const getInQueueKey = (id: string) => queueType === 'NORMAL' ? `arena:in_queue_normal:${id}` : `arena:in_queue:${id}`;

    try {
        while (true) {
            const queueLen = await redis.llen(queueKey);
            if (queueLen < 2) break;

            const p1Id = await redis.lpop(queueKey);
            if (!p1Id) break;

            const p2Id = await redis.lpop(queueKey);
            if (!p2Id) {
                // Không đủ 2 người, đưa p1 trở lại đầu hàng đợi
                await redis.lpush(queueKey, p1Id);
                break;
            }

            // Phòng ngừa trường hợp cùng 1 user lọt vào 2 lần
            if (p1Id === p2Id) {
                await redis.del(getInQueueKey(p1Id));
                continue;
            }

            // Kiểm tra trạng thái hàng đợi (loại bỏ trường hợp đã huỷ hoặc ngắt kết nối)
            const p1InQueue = await redis.get(getInQueueKey(p1Id));
            const p2InQueue = await redis.get(getInQueueKey(p2Id));

            if (!p1InQueue) {
                if (p2InQueue) await redis.lpush(queueKey, p2Id);
                continue;
            }

            if (!p2InQueue) {
                await redis.lpush(queueKey, p1Id);
                continue;
            }

            // Cả 2 người chơi hợp lệ -> Xoá trạng thái đang đợi
            await redis.del(getInQueueKey(p1Id));
            await redis.del(getInQueueKey(p2Id));

            // Khởi tạo phòng đấu với đúng loại trận (RANK hoặc NORMAL)
            await createArenaRoom(io, p1Id, p2Id, queueType);
        }
    } catch (error) {
        console.error(`[Arena Matchmaking] Lỗi khi xử lý hàng đợi tìm trận (${queueType}):`, error);
    }
}

// Khởi tạo Socket.IO cho Arena và gắn Middleware xác thực
export function initArenaSocket(io: SocketIOServer): void {
    registerMaintenanceAbortHandler(() => abortAllArenaMatchesForMaintenance(io));

    // ─── Middleware xác thực Socket.IO (Handshake Auth) ────────
    io.use((socket, next) => {
        try {
            const token = extractTokenFromHandshake(socket);

            if (!token) {
                return next(new Error('Authentication error: Không tìm thấy token xác thực'));
            }

            const jwtSecret = process.env.JWT_SECRET;
            if (!jwtSecret) {
                return next(new Error('Internal server error: JWT_SECRET chưa được cấu hình'));
            }

            const decoded = jwt.verify(token, jwtSecret) as SocketUserPayload;
            socket.data.user = decoded;
            next();
        } catch (error) {
            return next(new Error('Authentication error: Token không hợp lệ hoặc đã hết hạn'));
        }
    });

    // ─── Connection handler ────────────────────────────────────
    io.on('connection', (socket) => {
        const user = socket.data.user as SocketUserPayload | undefined;
        if (!user?.id) {
            socket.disconnect(true);
            return;
        }

        console.log(`[Arena Socket] Người chơi kết nối: ${user.id} (socket_id: ${socket.id})`);

        // Tham gia room cá nhân để dễ dàng gửi tin nhắn định danh theo userId
        socket.join(`user:${user.id}`);

        // 1. Event: Tìm trận đấu (hỗ trợ chế độ RANK và NORMAL)
        const handleFindMatch = async (payload?: { matchType?: 'RANK' | 'NORMAL' }) => {
            try {
                const blockMsg = await getArenaMaintenanceBlockMessage();
                if (blockMsg) {
                    socket.emit('arena:queue_rejected', { message: blockMsg });
                    socket.emit('arena:match_error', { message: blockMsg });
                    return;
                }

                const userId = user.id;
                const matchType = payload?.matchType === 'NORMAL' ? 'NORMAL' : 'RANK';
                const queueKey = matchType === 'NORMAL' ? 'arena:queue:normal' : 'arena:queue';
                const inQueueKey = matchType === 'NORMAL' ? `arena:in_queue_normal:${userId}` : `arena:in_queue:${userId}`;

                // Chỉ kiểm tra giới hạn số trận Rank mỗi ngày khi tìm trận RANK
                if (matchType === 'RANK') {
                    const userTier = await getUserTier(userId);
                    const maxRankMatches = getTierLimit('arenaDailyRankMatches', userTier);
                    if (maxRankMatches !== -1) {
                        const todayKey = getVNDateKey();
                        const playedMatches = Number(await redis.get(`arena:daily_rank:${userId}:${todayKey}`) || 0);
                        if (playedMatches >= maxRankMatches) {
                            const rejectMsg = 'Bạn đã dùng hết 10 lượt đấu Rank hôm nay. Nâng cấp lên Starter để leo Rank không giới hạn!';
                            socket.emit('arena:queue_rejected', { message: rejectMsg });
                            socket.emit('arena:match_error', { message: rejectMsg });
                            console.log(`[Arena Matchmaking] Chặn user ${userId} do đã đạt giới hạn Rank (${playedMatches}/${maxRankMatches})`);
                            return;
                        }
                    }
                }

                // Tự động kiểm tra và giải phóng phòng cũ nếu có
                const existingRoomId = await redis.get(`arena:player:${userId}`);
                if (existingRoomId) {
                    const room = await redis.hgetall(`arena:room:${existingRoomId}`);
                    const isRoomStale = !room || !room['roomId'] || room['status'] === 'FINISHED' || room['status'] === 'CANCELLED';

                    if (isRoomStale) {
                        console.log(`[Arena Matchmaking] Tự động dọn dẹp phòng cũ đã kết thúc cho user ${userId}: ${existingRoomId}`);
                        await redis.del(`arena:player:${userId}`);
                    } else if (room['status'] === 'MATCHED' || room['status'] === 'WAITING_READY') {
                        const createdAt = Number(room['createdAt'] || 0);
                        const isRecentlyCreated = createdAt > 0 && (Date.now() - createdAt) < 18000;
                        if (isRecentlyCreated) {
                            console.log(`[Arena Matchmaking] User ${userId} đã trong phòng vừa tạo ${existingRoomId}. Bỏ qua find_match lặp lại.`);
                            return;
                        }
                        // Phòng cũ chưa chơi nhưng bị kẹt ở bước ready quá 18s -> Hủy phòng cũ
                        console.log(`[Arena Matchmaking] Phòng cũ ${existingRoomId} chưa chơi bị kẹt. Tự động hủy.`);
                        await cancelUnreadyMatch(io, existingRoomId, userId);
                    } else if (room['status'] === 'PLAYING' || room['status'] === 'COUNTDOWN') {
                        // Phòng đang dở dang: kiểm tra quá giờ
                        const startedAt = Number(room['started_at'] || room['createdAt'] || 0);
                        const timeLimitSec = Number(room['timeLimitSec'] || 360);
                        const isTimedOut = startedAt > 0 && (Date.now() - startedAt) > (timeLimitSec + 5) * 1000;

                        if (isTimedOut) {
                            console.log(`[Arena Matchmaking] Phòng ${existingRoomId} đã quá giờ. Tự động kết thúc.`);
                            await finishMatch(io, existingRoomId, 'TIMEOUT');
                        } else {
                            // Người dùng bấm tìm trận mới khi trận cũ còn dở dang -> Xử thua trận cũ (surrender) để giải phóng!
                            console.log(`[Arena Matchmaking] User ${userId} yêu cầu tìm trận mới khi phòng ${existingRoomId} còn mở. Xử lý đầu hàng trận cũ.`);
                            await finishMatch(io, existingRoomId, 'SURRENDER', userId);
                        }
                    }
                }

                // Kiểm tra xem đã trong hàng đợi chưa (cập nhật socket id nếu cần)
                const alreadyInQueue = await redis.get(inQueueKey);
                if (alreadyInQueue) {
                    await redis.set(inQueueKey, socket.id, 'EX', 300);
                    socket.emit('arena:searching', { matchType });
                    await tryMatchmaking(io, matchType);
                    return;
                }

                // Đánh dấu người chơi đang tìm trận (TTL 5 phút)
                await redis.set(inQueueKey, socket.id, 'EX', 300);
                await redis.rpush(queueKey, userId);

                socket.emit('arena:searching', { matchType });
                console.log(`[Arena Matchmaking] Người chơi vào hàng đợi (${matchType}): ${userId}`);

                // Kích hoạt ghép trận
                await tryMatchmaking(io, matchType);
            } catch (error) {
                console.error('[Arena Matchmaking] Lỗi khi nhận yêu cầu tìm trận:', error);
                socket.emit('arena:match_error', { message: 'Có lỗi xảy ra khi tìm trận đấu.' });
            }
        };

        socket.on('arena:find_match', handleFindMatch);
        socket.on('arena:join_queue', handleFindMatch);

        // 1b. Event: Admin Dev Mode đấu giả lập với Bot (chỉ áp dụng RANK hoặc NORMAL, chỉ ADMIN)
        socket.on(
            'arena:dev_find_match',
            async (payload?: {
                matchType?: 'RANK' | 'NORMAL';
                saveToDb?: boolean;
                botSpeedMs?: number;
                botAccuracy?: number;
            }) => {
                try {
                    const isAdmin = await isAdminSocketUser(user);
                    if (!isAdmin) {
                        socket.emit('arena:match_error', {
                            message: 'Chức năng Dev Mode chỉ dành riêng cho Quản trị viên (Admin).',
                        });
                        return;
                    }

                    const userId = user.id;
                    const matchType: 'RANK' | 'NORMAL' = payload?.matchType === 'NORMAL' ? 'NORMAL' : 'RANK';

                    // Rời mọi hàng đợi tìm trận công cộng trước khi tạo phòng giả lập
                    await redis.lrem('arena:queue', 0, userId);
                    await redis.lrem('arena:queue:normal', 0, userId);
                    await redis.del(`arena:in_queue:${userId}`);
                    await redis.del(`arena:in_queue_normal:${userId}`);

                    // Giải phóng phòng cũ nếu còn kẹt
                    const existingRoomId = await redis.get(`arena:player:${userId}`);
                    if (existingRoomId) {
                        const existingRoom = await redis.hgetall(`arena:room:${existingRoomId}`);
                        if (existingRoom && ['MATCHED', 'WAITING_READY'].includes(existingRoom['status'] || '')) {
                            await cancelUnreadyMatch(io, existingRoomId, userId);
                        } else if (existingRoom && ['PLAYING', 'COUNTDOWN'].includes(existingRoom['status'] || '')) {
                            clearBotTimer(existingRoomId);
                            await voidRoomForMaintenance(io, existingRoomId);
                        } else {
                            await redis.del(`arena:player:${userId}`);
                        }
                    }

                    const botSpeedMs = Math.max(1500, Math.min(Number(payload?.botSpeedMs ?? 6000), 15000));
                    const botAccuracy = Math.max(0, Math.min(Number(payload?.botAccuracy ?? 75), 100));

                    await createArenaRoom(io, userId, DEV_BOT_ID, matchType, {
                        isDevBot: true,
                        devSaveToDb: false,
                        botSpeedMs,
                        botAccuracy,
                    });
                } catch (err) {
                    console.error('[Arena Dev Mode] Lỗi khi khởi tạo trận Bot:', err);
                    socket.emit('arena:match_error', { message: 'Không thể khởi tạo phòng Dev Mode với Bot.' });
                }
            }
        );

        // 1c. Event: Điều khiển trận đấu Admin Dev Mode (Tạm dừng Bot, Đổi tốc độ, +1 Bot, Dàn xếp kết quả)
        socket.on(
            'arena:dev_control',
            async (payload?: {
                roomId?: string;
                action?:
                    | 'TOGGLE_PAUSE_BOT'
                    | 'SET_BOT_SPEED'
                    | 'BOT_STEP'
                    | 'FORCE_OUTCOME'
                    | 'FORCE_TIMEOUT'
                    | 'JUMP_TO_WAITING';
                botSpeedMs?: number;
                forcedCorrect?: boolean;
                outcome?: 'WIN' | 'LOSS' | 'DRAW';
            }) => {
                try {
                    const isAdmin = await isAdminSocketUser(user);
                    if (!isAdmin) return;
                    const roomId = payload?.roomId;
                    if (!roomId || !payload?.action) return;

                    const roomKey = `arena:room:${roomId}`;
                    const room = await redis.hgetall(roomKey);
                    if (!room || room['isDevBot'] !== '1' || room['player1Id'] !== user.id) return;
                    if (room['status'] !== 'PLAYING') return;

                    if (payload.action === 'TOGGLE_PAUSE_BOT') {
                        const nextPaused = room['botPaused'] === '1' ? '0' : '1';
                        await redis.hset(roomKey, 'botPaused', nextPaused);
                        if (nextPaused === '1') {
                            clearBotTimer(roomId);
                        } else {
                            scheduleBotTick(io, roomId, Number(room['botSpeedMs'] || 6000));
                        }
                        socket.emit('arena:dev_state', {
                            roomId,
                            botPaused: nextPaused === '1',
                            botSpeedMs: Number(room['botSpeedMs'] || 6000),
                            devSaveToDb: room['devSaveToDb'] === '1',
                        });
                    } else if (payload.action === 'SET_BOT_SPEED') {
                        const nextSpeed = Math.max(1500, Math.min(Number(payload.botSpeedMs || 6000), 15000));
                        await redis.hset(roomKey, 'botSpeedMs', String(nextSpeed));
                        if (room['botPaused'] !== '1' && room['p2_finished'] !== '1') {
                            scheduleBotTick(io, roomId, nextSpeed);
                        }
                        socket.emit('arena:dev_state', {
                            roomId,
                            botPaused: room['botPaused'] === '1',
                            botSpeedMs: nextSpeed,
                            devSaveToDb: room['devSaveToDb'] === '1',
                        });
                    } else if (payload.action === 'BOT_STEP') {
                        await executeDevBotStep(io, roomId, payload.forcedCorrect);
                    } else if (payload.action === 'FORCE_OUTCOME' && payload.outcome) {
                        await forceDevMatchOutcome(io, roomId, payload.outcome);
                    } else if (payload.action === 'FORCE_TIMEOUT') {
                        await finishMatch(io, roomId, 'TIMEOUT');
                    } else if (payload.action === 'JUMP_TO_WAITING') {
                        const questions: ArenaMatchQuestion[] = JSON.parse(room['questions'] || '[]');
                        const total = questions.length;
                        if (total === 0) return;

                        const existingP1: PlayerAnswerRecord[] = JSON.parse(room['p1_answers'] || '[]');
                        const p1Map = new Map<number, PlayerAnswerRecord>(existingP1.map((a) => [a.questionIndex, a]));
                        const hasAnyWrong = existingP1.some((a) => !a.isCorrect);

                        const finalP1: PlayerAnswerRecord[] = [];
                        for (let i = 0; i < total; i++) {
                            const existing = p1Map.get(i);
                            if (existing) {
                                finalP1.push(existing);
                            } else {
                                // Để lại 1 câu sai nếu chưa có câu nào sai để tránh Perfect Win tự kết thúc trước khi vào màn chờ
                                const shouldMarkWrong = !hasAnyWrong && i === total - 1;
                                finalP1.push({
                                    questionIndex: i,
                                    wordId: questions[i].id,
                                    answer: shouldMarkWrong ? 'DEV_SKIP' : questions[i].word.trim(),
                                    isCorrect: !shouldMarkWrong,
                                    timeMs: 1800,
                                });
                            }
                        }

                        const myCorrect = finalP1.filter((a) => a.isCorrect).length;
                        const totalTimeMs = finalP1.reduce((sum, a) => sum + (Number(a.timeMs) || 1800), 0);

                        await redis.hset(roomKey, {
                            p1_answers: JSON.stringify(finalP1),
                            p1_correct: String(myCorrect),
                            p1_current: String(total),
                            p1_finished: '1',
                            p1_time_used_ms: String(totalTimeMs),
                        });

                        if (room['p2_finished'] === '1') {
                            await finishMatch(io, roomId, 'ALL_COMPLETED');
                        } else {
                            socket.emit('arena:dev_jump_synced', {
                                roomId,
                                records: finalP1,
                                myCorrect,
                                myScore: myCorrect * 10,
                                totalQuestions: total,
                            });
                            socket.emit('arena:waiting_opponent', {
                                message: `Bạn đã hoàn thành ${total} câu hỏi! Đang chờ đối thủ hoàn thành...`,
                                myCorrect,
                                myScore: myCorrect * 10,
                            });
                        }
                    }
                } catch (err) {
                    console.error('[Arena Dev Control] Lỗi khi xử lý điều khiển Dev Mode:', err);
                }
            }
        );

        // 2. Event: Huỷ tìm trận đấu (hủy cả hàng đợi Rank và Thường)
        socket.on('arena:cancel_match', async () => {
            try {
                const userId = user.id;
                await redis.lrem('arena:queue', 0, userId);
                await redis.lrem('arena:queue:normal', 0, userId);
                await redis.del(`arena:in_queue:${userId}`);
                await redis.del(`arena:in_queue_normal:${userId}`);

                // Nếu đang có phòng đấu chưa vào trận (MATCHED / WAITING_READY) -> Hủy phòng giải phóng cả 2 người
                const activeRoomId = await redis.get(`arena:player:${userId}`);
                if (activeRoomId) {
                    const room = await redis.hgetall(`arena:room:${activeRoomId}`);
                    if (room && (room['status'] === 'MATCHED' || room['status'] === 'WAITING_READY')) {
                        await cancelUnreadyMatch(io, activeRoomId, userId);
                    }
                }

                socket.emit('arena:match_cancelled', {
                    message: 'Đã huỷ tìm kiếm trận đấu.',
                });
                console.log(`[Arena Matchmaking] Người chơi huỷ tìm trận: ${userId}`);
            } catch (error) {
                console.error('[Arena Matchmaking] Lỗi khi huỷ tìm trận:', error);
            }
        });

        // ─── ĐẤU GIAO HỮU (FRIENDLY MATCH) ─────────────────────────
        // A. Gửi lời mời đấu giao hữu (hoặc lời mời đấu lại từ màn Kết quả)
        socket.on('arena:friendly_invite', async ({ targetUserId, isRematch }: { targetUserId?: string; isRematch?: boolean }) => {
            try {
                const blockMsg = await getArenaMaintenanceBlockMessage();
                if (blockMsg) {
                    socket.emit('arena:friendly_error', { message: blockMsg });
                    return;
                }

                const fromUserId = user.id;
                const trimmedTargetId = (targetUserId || '').trim();

                if (!trimmedTargetId) {
                    socket.emit('arena:friendly_error', { message: 'Vui lòng nhập mã User ID người chơi.' });
                    return;
                }

                // Truy vấn thông tin người nhận theo ID (Lưu ý: Bảng users không có cột username)
                const [rows] = await pool.execute(
                    `SELECT id, full_name, avatar_url FROM users WHERE id = ? LIMIT 1`,
                    [trimmedTargetId]
                );
                const targetUserRow = (rows as any[])[0];

                if (!targetUserRow) {
                    socket.emit('arena:friendly_error', { message: 'Không tìm thấy người chơi có mã User ID này.' });
                    return;
                }

                const toUserId = targetUserRow.id;
                if (toUserId === fromUserId) {
                    socket.emit('arena:friendly_error', { message: 'Bạn không thể tự thách đấu chính mình.' });
                    return;
                }

                // Nếu đối phương đã gửi lời mời giao hữu chờ sẵn cho mình -> Tự động đồng ý & ghép trận luôn!
                const reversePairKey = `arena:friendly_pair:${toUserId}:${fromUserId}`;
                const reverseInviteId = await redis.get(reversePairKey);
                if (reverseInviteId) {
                    const reverseInviteKey = `arena:friendly_invite:${reverseInviteId}`;
                    const reverseInvite = await redis.hgetall(reverseInviteKey);
                    if (
                        reverseInvite &&
                        reverseInvite['fromUserId'] === toUserId &&
                        reverseInvite['toUserId'] === fromUserId
                    ) {
                        await redis.del(reverseInviteKey, reversePairKey, `arena:friendly_pair:${fromUserId}:${toUserId}`);
                        console.log(`[Arena Friendly] Hai người chơi cùng bấm mời/đấu lại (${reverseInviteId}). Tự động ghép trận Giao Hữu!`);
                        await createArenaRoom(io, toUserId, fromUserId, 'FRIENDLY');
                        return;
                    }
                    await redis.del(reversePairKey);
                }

                // Kiểm tra target user có đang kết nối Socket hay không
                const targetSockets = await io.in(`user:${toUserId}`).fetchSockets();
                if (targetSockets.length === 0) {
                    socket.emit('arena:friendly_error', { message: `${targetUserRow.full_name} hiện không trực tuyến.` });
                    return;
                }

                // Kiểm tra xem đối thủ có đang ở trong phòng đấu khác hoặc đang tìm trận không
                const targetActiveRoomId = await redis.get(`arena:player:${toUserId}`);
                if (targetActiveRoomId) {
                    const targetRoom = await redis.hgetall(`arena:room:${targetActiveRoomId}`);
                    if (
                        targetRoom &&
                        ['MATCHED', 'WAITING_READY', 'COUNTDOWN', 'PLAYING'].includes(targetRoom['status'] || '')
                    ) {
                        socket.emit('arena:friendly_error', {
                            message: `${targetUserRow.full_name} hiện đang trong một trận đấu khác.`,
                        });
                        return;
                    }
                }

                const [inRankQueue, inNormalQueue] = await Promise.all([
                    redis.get(`arena:in_queue:${toUserId}`),
                    redis.get(`arena:in_queue_normal:${toUserId}`),
                ]);
                if (inRankQueue || inNormalQueue) {
                    socket.emit('arena:friendly_error', {
                        message: `${targetUserRow.full_name} đang trong hàng đợi tìm trận khác.`,
                    });
                    return;
                }

                // Nếu bản thân vừa có lời mời cũ chưa xử lý gửi tới cùng người này -> dọn sạch lời mời cũ trước
                const selfPairKey = `arena:friendly_pair:${fromUserId}:${toUserId}`;
                const prevInviteId = await redis.get(selfPairKey);
                if (prevInviteId) {
                    await redis.del(`arena:friendly_invite:${prevInviteId}`, selfPairKey);
                    io.to(`user:${toUserId}`).emit('arena:friendly_cancelled', {
                        inviteId: prevInviteId,
                    });
                }

                // Lấy profile người mời
                const profiles = await getPlayerProfiles([fromUserId]);
                const p1Data = profiles.get(fromUserId);

                const inviteId = uuidv4();
                const inviteKey = `arena:friendly_invite:${inviteId}`;
                await redis.hset(inviteKey, {
                    inviteId,
                    fromUserId,
                    toUserId,
                    fromName: p1Data?.full_name || 'Người chơi',
                    toName: targetUserRow.full_name || 'Bạn bè',
                    isRematch: isRematch ? '1' : '0',
                    createdAt: Date.now().toString(),
                });
                await redis.expire(inviteKey, 65); // TTL 65 giây
                await redis.set(selfPairKey, inviteId, 'EX', 65);

                // Bắn event lời mời tới P2 (kèm đếm ngược 60s)
                io.to(`user:${toUserId}`).emit('arena:friendly_received', {
                    inviteId,
                    isRematch: Boolean(isRematch),
                    fromUser: {
                        id: fromUserId,
                        fullName: p1Data?.full_name || 'Người chơi',
                        avatarUrl: p1Data?.avatar_url || null,
                        rank: p1Data?.arena_rank || 'BRONZE',
                    },
                    expireInSec: 60,
                });

                // Báo về P1 đã gửi lời mời thành công (cung cấp cả targetUser và toUser)
                const targetUserInfo = {
                    id: toUserId,
                    fullName: targetUserRow.full_name,
                    avatarUrl: targetUserRow.avatar_url,
                };
                socket.emit('arena:friendly_sent', {
                    inviteId,
                    isRematch: Boolean(isRematch),
                    targetUser: targetUserInfo,
                    toUser: targetUserInfo,
                    expireInSec: 60,
                });

                console.log(`[Arena Friendly] Lời mời ${isRematch ? 'đấu lại ' : ''}từ ${p1Data?.full_name} đến ${targetUserRow.full_name} (${inviteId})`);
            } catch (err) {
                console.error('[Arena Friendly] Lỗi khi gửi lời mời:', err);
                socket.emit('arena:friendly_error', { message: 'Có lỗi xảy ra khi gửi lời mời.' });
            }
        });

        // B. Người mời hủy lời mời (khi đang chờ)
        socket.on('arena:friendly_cancel', async ({ inviteId }: { inviteId: string }) => {
            try {
                if (!inviteId) return;
                const inviteKey = `arena:friendly_invite:${inviteId}`;
                const invite = await redis.hgetall(inviteKey);
                if (invite && invite['fromUserId'] === user.id) {
                    const pairKey = `arena:friendly_pair:${invite['fromUserId']}:${invite['toUserId']}`;
                    await redis.del(inviteKey, pairKey);
                    // Thông báo cho P2 lời mời đã bị hủy
                    io.to(`user:${invite['toUserId']}`).emit('arena:friendly_cancelled', {
                        inviteId,
                        message: `${invite['fromName'] || 'Đối thủ'} đã hủy lời mời thách đấu.`,
                    });
                    // Báo về cho P1
                    socket.emit('arena:friendly_cancelled', { inviteId });
                    console.log(`[Arena Friendly] P1 hủy lời mời: ${inviteId}`);
                }
            } catch (err) {
                console.error('[Arena Friendly] Lỗi khi hủy lời mời:', err);
            }
        });

        // C. Người nhận từ chối lời mời
        socket.on('arena:friendly_decline', async ({ inviteId }: { inviteId: string }) => {
            try {
                if (!inviteId) return;
                const inviteKey = `arena:friendly_invite:${inviteId}`;
                const invite = await redis.hgetall(inviteKey);
                if (invite && invite['toUserId'] === user.id) {
                    const pairKey = `arena:friendly_pair:${invite['fromUserId']}:${invite['toUserId']}`;
                    await redis.del(inviteKey, pairKey);
                    const declinePayload = {
                        inviteId,
                        declinedByUserId: user.id,
                        message: `${invite['toName'] || 'Đối thủ'} đã từ chối lời mời thách đấu.`,
                    };
                    // Báo về cho người gửi và đồng bộ trạng thái trên các component của người nhận (Toast & MatchResult)
                    io.to(`user:${invite['fromUserId']}`).emit('arena:friendly_declined', declinePayload);
                    io.to(`user:${invite['toUserId']}`).emit('arena:friendly_declined', declinePayload);
                    console.log(`[Arena Friendly] P2 từ chối lời mời: ${inviteId}`);
                }
            } catch (err) {
                console.error('[Arena Friendly] Lỗi khi từ chối lời mời:', err);
            }
        });

        // D. Người nhận chấp nhận lời mời -> Vào trận Giao Hữu ngay
        socket.on('arena:friendly_accept', async ({ inviteId }: { inviteId: string }) => {
            try {
                if (!inviteId) return;
                const blockMsg = await getArenaMaintenanceBlockMessage();
                if (blockMsg) {
                    socket.emit('arena:friendly_error', { message: blockMsg });
                    return;
                }

                const inviteKey = `arena:friendly_invite:${inviteId}`;
                const invite = await redis.hgetall(inviteKey);
                if (!invite || !invite['fromUserId'] || !invite['toUserId']) {
                    socket.emit('arena:friendly_error', { message: 'Lời mời thách đấu đã hết hạn hoặc không còn hiệu lực.' });
                    return;
                }

                const fromUserId = invite['fromUserId'];
                const toUserId = invite['toUserId'];
                if (toUserId !== user.id) {
                    socket.emit('arena:friendly_error', { message: 'Lời mời này không dành cho bạn.' });
                    return;
                }

                const fromSockets = await io.in(`user:${fromUserId}`).fetchSockets();
                if (fromSockets.length === 0) {
                    await redis.del(inviteKey, `arena:friendly_pair:${fromUserId}:${toUserId}`);
                    socket.emit('arena:friendly_error', { message: `${invite['fromName'] || 'Đối thủ'} hiện đã ngoại tuyến.` });
                    return;
                }

                await redis.del(inviteKey, `arena:friendly_pair:${fromUserId}:${toUserId}`);

                console.log(`[Arena Friendly] Chấp nhận lời mời (${inviteId}), bắt đầu trận Giao Hữu giữa ${fromUserId} và ${toUserId}`);
                await createArenaRoom(io, fromUserId, toUserId, 'FRIENDLY');
            } catch (err) {
                console.error('[Arena Friendly] Lỗi khi chấp nhận lời mời:', err);
                socket.emit('arena:friendly_error', { message: 'Có lỗi xảy ra khi chấp nhận lời mời.' });
            }
        });

        // 3. Event: Tham gia socket room thi đấu
        socket.on('arena:join_room', ({ roomId }: { roomId: string }) => {
            if (roomId) {
                socket.join(`arena:room:${roomId}`);
            }
        });

        // 4. Event: Xác nhận sẵn sàng
        socket.on('arena:ready', async ({ roomId }: { roomId: string }) => {
            try {
                if (roomId) {
                    await handlePlayerReady(io, socket, user.id, roomId);
                }
            } catch (error) {
                console.error('[Arena Gameplay] Lỗi khi xử lý ready:', error);
            }
        });

        // 5. Event: Nộp đáp án cho 1 câu
        socket.on('arena:submit_answer', async (payload: SubmitAnswerPayload) => {
            try {
                if (payload && payload.roomId && typeof payload.questionIndex === 'number') {
                    await handleSubmitAnswer(io, socket, user.id, payload);
                }
            } catch (error) {
                console.error('[Arena Gameplay] Lỗi khi xử lý submit_answer:', error);
            }
        });

        // 6. Event: Đầu hàng
        socket.on('arena:surrender', async ({ roomId }: { roomId: string }) => {
            try {
                if (roomId) {
                    await handleSurrender(io, socket, user.id, roomId);
                }
            } catch (error) {
                console.error('[Arena Gameplay] Lỗi khi xử lý surrender:', error);
            }
        });

        // 7. Event: Rời phòng ván đấu (về Hub hoặc chơi lại)
        socket.on('arena:leave_room', async ({ roomId }: { roomId?: string } = {}) => {
            try {
                const userId = user.id;
                await redis.del(`arena:player:${userId}`);
                if (roomId) {
                    const room = await redis.hgetall(`arena:room:${roomId}`);
                    if (room && room['roomId'] && (room['status'] === 'PLAYING' || room['status'] === 'COUNTDOWN')) {
                        const status = await getMaintenanceStatus();
                        if (status.active) {
                            await voidRoomForMaintenance(io, roomId);
                        } else {
                            await finishMatch(io, roomId, 'SURRENDER', userId);
                        }
                    } else if (room && (room['status'] === 'MATCHED' || room['status'] === 'WAITING_READY')) {
                        await cancelUnreadyMatch(io, roomId, userId);
                    }
                }
            } catch (err) {
                console.error('[Arena Socket] Lỗi khi xử lý leave_room:', err);
            }
        });

        // 8. Event: Ngắt kết nối
        socket.on('disconnect', async (reason) => {
            console.log(`[Arena Socket] Người chơi ngắt kết nối: ${user.id} (socket_id: ${socket.id}, reason: ${reason})`);

            try {
                // Tự động xoá khỏi hàng đợi nếu ngắt kết nối khi đang tìm trận (Rank & Thường)
                const inQueueSocketId = await redis.get(`arena:in_queue:${user.id}`);
                if (inQueueSocketId === socket.id) {
                    await redis.lrem('arena:queue', 0, user.id);
                    await redis.del(`arena:in_queue:${user.id}`);
                    console.log(`[Arena Matchmaking] Tự động huỷ tìm trận Rank cho user ${user.id} do ngắt kết nối.`);
                }
                const inNormalQueueSocketId = await redis.get(`arena:in_queue_normal:${user.id}`);
                if (inNormalQueueSocketId === socket.id) {
                    await redis.lrem('arena:queue:normal', 0, user.id);
                    await redis.del(`arena:in_queue_normal:${user.id}`);
                    console.log(`[Arena Matchmaking] Tự động huỷ tìm trận Thường cho user ${user.id} do ngắt kết nối.`);
                }

                // Xử lý ván đấu nếu ngắt kết nối khi đang trong trận
                const activeRoomId = await redis.get(`arena:player:${user.id}`);
                if (activeRoomId) {
                    const room = await redis.hgetall(`arena:room:${activeRoomId}`);
                    if (!room || !room['roomId'] || room['status'] === 'FINISHED' || room['status'] === 'CANCELLED') {
                        await redis.del(`arena:player:${user.id}`);
                    } else if (room['status'] === 'MATCHED' || room['status'] === 'WAITING_READY') {
                        // Tắt tab khi đang ở màn hình chờ Ready -> Hủy phòng, thông báo đối thủ, giải phóng cả 2!
                        await cancelUnreadyMatch(io, activeRoomId, user.id);
                    } else if (room['status'] === 'PLAYING' || room['status'] === 'COUNTDOWN') {
                        const status = await getMaintenanceStatus();
                        if (status.active) {
                            await voidRoomForMaintenance(io, activeRoomId);
                        } else {
                            const opponentId = user.id === room['player1Id'] ? room['player2Id'] : room['player1Id'];
                            if (opponentId) {
                                io.to(`user:${opponentId}`).emit('arena:opponent_disconnected', {
                                    opponentId: user.id,
                                    message: 'Đối thủ đã ngắt kết nối.',
                                });
                            }
                            // Xử lý kết thúc ván đấu coi như người ngắt kết nối đầu hàng
                            console.log(`[Arena Gameplay] Người chơi ${user.id} ngắt kết nối giữa ván đấu ${activeRoomId}. Xử thua.`);
                            await finishMatch(io, activeRoomId, 'SURRENDER', user.id);
                        }
                    }
                }
            } catch (err) {
                console.error('[Arena Socket] Lỗi khi dọn dẹp disconnect:', err);
            }
        });
    });
}
