import { Request, Response, NextFunction } from 'express';
import { pool } from '../../config/mysql';
import Course from '../../database/models/Course';
import Exam from '../../database/models/Exam';
import ExamResult from '../../database/models/ExamResult';
import ExamReport from '../../database/models/ExamReport';
import CardReview from '../../database/models/CardReview';
import CommunityPost from '../../database/models/CommunityPost';

const db = pool as any;

function pad2(n: number): string {
    return String(n).padStart(2, '0');
}

function buildRecentMonthBuckets(monthsCount: number): Array<{ key: string; label: string }> {
    const now = new Date();
    const list: Array<{ key: string; label: string }> = [];
    for (let i = monthsCount - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
        const label = `T${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`;
        list.push({ key, label });
    }
    return list;
}

function buildRecentDayBuckets(daysCount: number): Array<{ key: string; label: string }> {
    const now = new Date();
    const list: Array<{ key: string; label: string }> = [];
    for (let i = daysCount - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
        const label = `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
        list.push({ key, label });
    }
    return list;
}

function calcGrowthPercent(current: number, previous: number): number | null {
    if (previous <= 0) {
        return current > 0 ? 100 : 0;
    }
    return Math.round(((current - previous) / previous) * 1000) / 10;
}

/**
 * GET /api/admin/dashboard?period=6m|12m
 * Tổng hợp số liệu thực tế từ MySQL & MongoDB cho trang Admin Dashboard.
 */
export const getAdminDashboardStats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const rawPeriod = String(req.query.period || '6m').toLowerCase();
        const monthsCount = rawPeriod === '12m' ? 12 : 6;
        const monthBuckets = buildRecentMonthBuckets(monthsCount);
        const dayBuckets = buildRecentDayBuckets(14);
        const firstMonthKey = monthBuckets[0].key;
        const currentMonthKey = monthBuckets[monthBuckets.length - 1].key;
        const prevMonthKey = monthBuckets.length >= 2 ? monthBuckets[monthBuckets.length - 2].key : currentMonthKey;

        const now = new Date();
        const start14d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13, 0, 0, 0, 0);

        const [
            [revenueOverviewRows],
            [monthlyRevenueRows],
            [userOverviewRows],
            [monthlyUserRows],
            [tierRows],
            [virtualEconomyRows],
            [shadowing14dRows],
            [arena14dRows],
            [topPackageRows],
            [opsPendingRows],
            [contentMysqlRows],
            [recentOrderRows],
            mongoStats,
        ] = await Promise.all([
            db.execute(
                `SELECT
                    COALESCE(SUM(CASE WHEN status = 'SUCCESS' AND gateway != 'MOCK' THEN amount_vnd ELSE 0 END), 0) AS total_revenue_vnd,
                    COUNT(CASE WHEN status = 'SUCCESS' AND gateway != 'MOCK' THEN 1 END) AS total_paid_orders,
                    COUNT(CASE WHEN status = 'PENDING' THEN 1 END) AS pending_orders
                 FROM payment_orders`
            ),
            db.execute(
                `SELECT
                    DATE_FORMAT(created_at, '%Y-%m') AS ym,
                    COALESCE(SUM(amount_vnd), 0) AS total_vnd,
                    COALESCE(SUM(CASE WHEN gateway = 'SEPAY' THEN amount_vnd ELSE 0 END), 0) AS sepay_vnd,
                    COALESCE(SUM(CASE WHEN gateway = 'WALLET' THEN amount_vnd ELSE 0 END), 0) AS wallet_vnd,
                    COUNT(*) AS orders_count
                 FROM payment_orders
                 WHERE status = 'SUCCESS'
                   AND gateway != 'MOCK'
                   AND DATE_FORMAT(created_at, '%Y-%m') >= ?
                 GROUP BY ym
                 ORDER BY ym ASC`,
                [firstMonthKey]
            ),
            db.execute(
                `SELECT
                    COUNT(*) AS total_users,
                    COUNT(CASE WHEN role = 'CONTENT_CREATOR' AND creator_status = 'ACTIVE' THEN 1 END) AS active_creators,
                    COUNT(CASE WHEN status = 'BANNED' THEN 1 END) AS banned_users,
                    (SELECT COUNT(*) FROM wallets WHERE last_study_date >= CURDATE() - INTERVAL 6 DAY) AS weekly_active_learners
                 FROM users`
            ),
            db.execute(
                `SELECT
                    DATE_FORMAT(created_at, '%Y-%m') AS ym,
                    COUNT(*) AS new_users,
                    COUNT(CASE WHEN role = 'CONTENT_CREATOR' THEN 1 END) AS new_creators
                 FROM users
                 WHERE DATE_FORMAT(created_at, '%Y-%m') >= ?
                 GROUP BY ym
                 ORDER BY ym ASC`,
                [firstMonthKey]
            ),
            db.execute(
                `SELECT
                    CASE
                        WHEN s.status = 'ACTIVE' AND s.expires_at > NOW() THEN s.tier
                        ELSE 'FREE'
                    END AS effective_tier,
                    COUNT(*) AS cnt
                 FROM users u
                 LEFT JOIN user_subscription s ON u.id = s.user_id
                 WHERE u.status != 'BANNED'
                 GROUP BY effective_tier`
            ),
            db.execute(
                `SELECT
                    COALESCE(SUM(coin_balance), 0) AS total_coins,
                    COALESCE(SUM(diamond_balance), 0) AS total_diamonds,
                    COALESCE(SUM(vnd_balance), 0) AS total_vnd_held,
                    (SELECT COUNT(*) FROM user_items WHERE quantity > 0) AS total_owned_items,
                    (SELECT COALESCE(SUM(ABS(amount)), 0) FROM billing_transactions WHERE transaction_type = 'BUY_ITEM') AS total_coin_spent
                 FROM wallets`
            ),
            db.execute(
                `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS ymd, COUNT(*) AS cnt
                 FROM user_shadowing_history
                 WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)
                 GROUP BY ymd`
            ),
            db.execute(
                `SELECT DATE_FORMAT(started_at, '%Y-%m-%d') AS ymd, COUNT(*) AS cnt
                 FROM arena_matches
                 WHERE started_at >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)
                 GROUP BY ymd`
            ),
            db.execute(
                `SELECT
                    COALESCE(cp.name, 'Nạp tiền Ví LexiCore') AS package_name,
                    cp.package_type,
                    COUNT(*) AS orders_count,
                    COALESCE(SUM(po.amount_vnd), 0) AS revenue_vnd
                 FROM payment_orders po
                 LEFT JOIN credit_packages cp ON po.package_id = cp.id
                 WHERE po.status = 'SUCCESS' AND po.gateway != 'MOCK'
                 GROUP BY po.package_id, package_name, cp.package_type
                 ORDER BY revenue_vnd DESC
                 LIMIT 5`
            ),
            db.execute(
                `SELECT
                    (SELECT COUNT(*) FROM creator_applications WHERE status = 'PENDING') AS pending_creator_apps,
                    (SELECT COUNT(*) FROM payment_orders WHERE status = 'PENDING') AS pending_orders,
                    (SELECT COUNT(*) FROM system_announcements WHERE is_maintenance_active = TRUE) AS active_maintenance`
            ),
            db.execute(
                `SELECT
                    (SELECT COUNT(*) FROM shadowing_videos) AS shadowing_videos,
                    (SELECT COUNT(*) FROM arena_words) AS arena_words`
            ),
            db.execute(
                `SELECT
                    po.id,
                    po.payment_reference,
                    u.full_name AS customer_name,
                    COALESCE(cp.name, 'Nạp tiền Ví LexiCore') AS package_name,
                    po.amount_vnd,
                    po.gateway,
                    po.created_at
                 FROM payment_orders po
                 JOIN users u ON po.user_id = u.id
                 LEFT JOIN credit_packages cp ON po.package_id = cp.id
                 WHERE po.status = 'SUCCESS' AND po.gateway != 'MOCK'
                 ORDER BY po.created_at DESC
                 LIMIT 5`
            ),
            Promise.all([
                Course.countDocuments({ type: 'course', isPublished: true }).catch(() => 0),
                Course.countDocuments({ type: 'flashcard', isPublished: true }).catch(() => 0),
                Exam.countDocuments({ status: 'Published' }).catch(() => 0),
                ExamReport.countDocuments().catch(() => 0),
                CommunityPost.countDocuments({ isDeleted: { $ne: true } }).catch(() => 0),
                ExamResult.aggregate([
                    {
                        $match: {
                            status: 'Completed',
                            createdAt: { $gte: start14d },
                        },
                    },
                    {
                        $group: {
                            _id: {
                                $dateToString: {
                                    format: '%Y-%m-%d',
                                    date: '$createdAt',
                                    timezone: '+07:00',
                                },
                            },
                            count: { $sum: 1 },
                        },
                    },
                ]).catch(() => []),
                CardReview.aggregate([
                    { $match: { updatedAt: { $gte: start14d } } },
                    { $unwind: '$reviewHistory' },
                    { $match: { 'reviewHistory.date': { $gte: start14d } } },
                    {
                        $group: {
                            _id: {
                                $dateToString: {
                                    format: '%Y-%m-%d',
                                    date: '$reviewHistory.date',
                                    timezone: '+07:00',
                                },
                            },
                            count: { $sum: 1 },
                        },
                    },
                ]).catch(() => []),
            ]),
        ]);

        const [
            publishedCourses,
            publishedDecks,
            publishedExams,
            examReportsCount,
            communityPostsCount,
            examResults14d,
            srsReviews14d,
        ] = mongoStats;

        // Map Revenue Series (zero-filled)
        const revMap = new Map<string, any>();
        for (const r of monthlyRevenueRows as any[]) {
            revMap.set(String(r.ym), r);
        }
        const revenueSeries = monthBuckets.map((b) => {
            const row = revMap.get(b.key);
            return {
                month: b.label,
                monthKey: b.key,
                totalVnd: Number(row?.total_vnd || 0),
                sepayVnd: Number(row?.sepay_vnd || 0),
                walletVnd: Number(row?.wallet_vnd || 0),
                ordersCount: Number(row?.orders_count || 0),
            };
        });

        // Map User Growth Series (zero-filled)
        const userMonthMap = new Map<string, any>();
        for (const r of monthlyUserRows as any[]) {
            userMonthMap.set(String(r.ym), r);
        }
        const userGrowthSeries = monthBuckets.map((b) => {
            const row = userMonthMap.get(b.key);
            return {
                month: b.label,
                monthKey: b.key,
                newUsers: Number(row?.new_users || 0),
                newCreators: Number(row?.new_creators || 0),
            };
        });

        // Current vs Previous Month KPI Deltas
        const curRevRow = revMap.get(currentMonthKey);
        const prevRevRow = revMap.get(prevMonthKey);
        const curMonthRevenueVnd = Number(curRevRow?.total_vnd || 0);
        const prevMonthRevenueVnd = Number(prevRevRow?.total_vnd || 0);

        const curUserRow = userMonthMap.get(currentMonthKey);
        const prevUserRow = userMonthMap.get(prevMonthKey);
        const curMonthNewUsers = Number(curUserRow?.new_users || 0);
        const prevMonthNewUsers = Number(prevUserRow?.new_users || 0);

        // Tier Breakdown
        const tierOrder = ['ELITE', 'PRO', 'STARTER', 'TRIAL', 'FREE'] as const;
        const tierCountMap = new Map<string, number>();
        for (const row of tierRows as any[]) {
            tierCountMap.set(String(row.effective_tier || 'FREE'), Number(row.cnt || 0));
        }
        const tierDistribution = tierOrder.map((tier) => ({
            tier,
            count: tierCountMap.get(tier) || 0,
        }));
        const paidActiveUsers =
            (tierCountMap.get('STARTER') || 0) +
            (tierCountMap.get('PRO') || 0) +
            (tierCountMap.get('ELITE') || 0);
        const trialActiveUsers = tierCountMap.get('TRIAL') || 0;

        // Map 14-day Learning Activity
        const shadMap = new Map<string, number>();
        for (const r of shadowing14dRows as any[]) shadMap.set(String(r.ymd), Number(r.cnt || 0));

        const arenaMap = new Map<string, number>();
        for (const r of arena14dRows as any[]) arenaMap.set(String(r.ymd), Number(r.cnt || 0));

        const examMap = new Map<string, number>();
        for (const r of examResults14d as any[]) examMap.set(String(r._id), Number(r.count || 0));

        const srsMap = new Map<string, number>();
        for (const r of srsReviews14d as any[]) srsMap.set(String(r._id), Number(r.count || 0));

        let total14dActions = 0;
        const learningActivitySeries = dayBuckets.map((d) => {
            const shadowing = shadMap.get(d.key) || 0;
            const pvpMatches = arenaMap.get(d.key) || 0;
            const examsCompleted = examMap.get(d.key) || 0;
            const srsReviews = srsMap.get(d.key) || 0;
            total14dActions += shadowing + pvpMatches + examsCompleted + srsReviews;
            return {
                date: d.label,
                dateKey: d.key,
                srsReviews,
                shadowing,
                pvpMatches,
                examsCompleted,
            };
        });

        const revOverview = (revenueOverviewRows as any[])[0] || {};
        const userOverview = (userOverviewRows as any[])[0] || {};
        const virtualOverview = (virtualEconomyRows as any[])[0] || {};
        const opsOverview = (opsPendingRows as any[])[0] || {};
        const contentMysql = (contentMysqlRows as any[])[0] || {};

        const totalUsers = Number(userOverview.total_users || 0);
        const paidConversionRate = totalUsers > 0 ? Math.round((paidActiveUsers / totalUsers) * 1000) / 10 : 0;

        res.json({
            success: true,
            data: {
                period: monthsCount === 12 ? '12m' : '6m',
                generatedAt: new Date().toISOString(),
                kpis: {
                    totalRevenueVnd: Number(revOverview.total_revenue_vnd || 0),
                    currentMonthRevenueVnd: curMonthRevenueVnd,
                    prevMonthRevenueVnd,
                    revenueGrowthPercent: calcGrowthPercent(curMonthRevenueVnd, prevMonthRevenueVnd),
                    totalPaidOrders: Number(revOverview.total_paid_orders || 0),

                    totalUsers,
                    currentMonthNewUsers: curMonthNewUsers,
                    prevMonthNewUsers,
                    userGrowthPercent: calcGrowthPercent(curMonthNewUsers, prevMonthNewUsers),
                    activeCreators: Number(userOverview.active_creators || 0),
                    weeklyActiveLearners: Number(userOverview.weekly_active_learners || 0),

                    paidActiveUsers,
                    trialActiveUsers,
                    paidConversionRate,
                    total14dActions,
                },
                revenueSeries,
                userGrowthSeries,
                learningActivitySeries,
                tierDistribution,
                virtualEconomy: {
                    totalCoins: Number(virtualOverview.total_coins || 0),
                    totalDiamonds: Number(virtualOverview.total_diamonds || 0),
                    totalWalletVndHeld: Number(virtualOverview.total_vnd_held || 0),
                    totalOwnedItems: Number(virtualOverview.total_owned_items || 0),
                    totalCoinSpent: Number(virtualOverview.total_coin_spent || 0),
                },
                contentBreakdown: [
                    { key: 'courses', label: 'Khóa học xuất bản', count: Number(publishedCourses || 0) },
                    { key: 'decks', label: 'Bộ thẻ Flashcard', count: Number(publishedDecks || 0) },
                    { key: 'exams', label: 'Đề thi xuất bản', count: Number(publishedExams || 0) },
                    { key: 'videos', label: 'Video Shadowing', count: Number(contentMysql.shadowing_videos || 0) },
                    { key: 'arenaWords', label: 'Kho từ vựng Arena', count: Number(contentMysql.arena_words || 0) },
                    { key: 'posts', label: 'Bài viết Cộng đồng', count: Number(communityPostsCount || 0) },
                ],
                topPackages: (topPackageRows as any[]).map((r) => ({
                    packageName: String(r.package_name || 'Gói dịch vụ'),
                    packageType: String(r.package_type || 'BUNDLE'),
                    ordersCount: Number(r.orders_count || 0),
                    revenueVnd: Number(r.revenue_vnd || 0),
                })),
                actionQueue: {
                    pendingCreatorApps: Number(opsOverview.pending_creator_apps || 0),
                    pendingOrders: Number(opsOverview.pending_orders || 0),
                    examReports: Number(examReportsCount || 0),
                    activeMaintenance: Number(opsOverview.active_maintenance || 0) > 0,
                },
                recentPaidOrders: (recentOrderRows as any[]).map((r) => ({
                    id: String(r.id),
                    orderCode: String(r.payment_reference || `LC${String(r.id).slice(0, 6).toUpperCase()}`),
                    customerName: String(r.customer_name || 'Học viên'),
                    packageName: String(r.package_name || 'Dịch vụ LexiCore'),
                    amountVnd: Number(r.amount_vnd || 0),
                    gateway: String(r.gateway || 'SEPAY'),
                    createdAt: r.created_at,
                })),
            },
        });
    } catch (err) {
        next(err);
    }
};
