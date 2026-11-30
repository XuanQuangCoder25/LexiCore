import { pool } from '../../config/mysql';
import { v4 as uuidv4 } from 'uuid';
import { RowDataPacket } from 'mysql2';
import { extractOrderDiscountMeta, formatPaymentGatewayLabel } from '../economy/voucher-service';

// ============================================================
// Types
// ============================================================

export interface CreditPackage {
    id: string;
    name: string;
    slug: string;
    package_type: 'SUBSCRIPTION' | 'COIN_PACK' | 'DIAMOND_PACK' | 'BUNDLE';
    tier: 'STARTER' | 'PRO' | 'ELITE' | 'TRIAL' | null;
    price_vnd: number;
    price_usd: number;
    coin_amount: number;
    diamond_amount: number;
    duration_days: number | null;
    sale_percent: number;
    sale_starts_at?: string | null;
    sale_ends_at: string | null;
    features: string[] | null;
    display_order: number;
    is_active: boolean;
    is_trial: boolean;
    campaign_id?: string | null;
}

export interface PaymentOrder {
    id: string;
    user_id: string;
    package_id: string;
    amount_vnd: number;
    gateway: 'SEPAY' | 'WALLET' | 'MOCK';
    status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'REFUNDED';
    gateway_txn_id: string | null;
    gateway_response: object | null;
    payment_reference: string | null;
    metadata: object | null;
    created_at: string;
}

export interface Subscription {
    id: string;
    user_id: string;
    package_id: string;
    tier: 'STARTER' | 'PRO' | 'ELITE' | 'TRIAL' | 'FREE';
    duration_days?: number | null;
    started_at: string;
    expires_at: string;
    auto_renew: boolean;
    email_reminder: boolean;
    status: 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
}

export interface UserTransaction {
    id: string;        // payment_reference (mã đơn hiển thị, ví dụ: LC583421)
    orderId: string;   // UUID thực của đơn (dùng để gọi API huỷ)
    date: string;      // định dạng "DD/MM/YYYY HH:mm"
    description: string; // tên gói hoặc nội dung
    amountVnd: number;
    status: 'SUCCESS' | 'PENDING' | 'FAILED' | 'CANCELLED';
    gateway?: 'SEPAY' | 'WALLET' | 'MOCK';
    paymentMethod?: string;
    originalAmountVnd?: number | null;
    discountVnd?: number;
    voucherLabel?: string | null;
    isAutoRenew?: boolean;
}

// Bậc ưu tiên gói hội viên
export const TIER_RANKS: Record<string, number> = {
    FREE: 0,
    TRIAL: 1,
    STARTER: 1,
    PRO: 2,
    ELITE: 3,
};

// ============================================================
// Packages
// ============================================================

// Hàm parse cột features an toàn:
// - Nếu mysql2 đã tự parse JSON column thành array/object thì dùng luôn
// - Nếu vẫn là string (kiểu TEXT) thì mới cần JSON.parse
function parseFeatures(raw: any): string[] | null {
    if (!raw) return null;
    if (Array.isArray(raw)) return raw as string[];
    if (typeof raw === 'string') {
        try { return JSON.parse(raw); } catch { return null; }
    }
    return null;
}

export async function getAllPackages(): Promise<CreditPackage[]> {
    const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT * FROM credit_packages WHERE is_active = TRUE ORDER BY display_order ASC`
    );
    return rows.map(row => ({
        ...row,
        features: parseFeatures(row.features),
        is_trial: Boolean(row.is_trial),
    })) as CreditPackage[];
}

export async function getPackageById(id: string): Promise<CreditPackage | null> {
    const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT * FROM credit_packages WHERE id = ? AND is_active = TRUE`,
        [id]
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    return {
        ...row,
        features: parseFeatures(row.features),
        is_trial: Boolean(row.is_trial),
    } as CreditPackage;
}

// ============================================================
// Payment Orders
// ============================================================

export async function createPaymentOrder(
    userId: string,
    packageId: string,
    amountVnd: number,
    gateway: PaymentOrder['gateway'],
    metadata: object | null = null
): Promise<string> {
    const orderId = uuidv4();
    await pool.execute(
        `INSERT INTO payment_orders (id, user_id, package_id, amount_vnd, gateway, status, metadata)
         VALUES (?, ?, ?, ?, ?, 'PENDING', ?)`,
        [orderId, userId, packageId, amountVnd, gateway, metadata ? JSON.stringify(metadata) : null]
    );
    return orderId;
}

export async function generateUniqueOrderCode(): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt++) {
        // Sinh 6 chữ số ngẫu nhiên: LC100000 -> LC999999
        const suffix = Math.floor(100000 + Math.random() * 900000).toString();
        const code = `LC${suffix}`;
        const [rows] = await pool.execute<RowDataPacket[]>(
            `SELECT id FROM payment_orders WHERE payment_reference = ? LIMIT 1`,
            [code]
        );
        if (rows.length === 0) return code;
    }
    // Fallback: timestamp 8 chữ số cuối (cực kỳ hiếm chạm)
    return `LC${Date.now().toString().slice(-8)}`;
}

export async function setOrderCode(orderId: string, orderCode: string): Promise<void> {
    await pool.execute(
        `UPDATE payment_orders SET payment_reference = ? WHERE id = ?`,
        [orderCode, orderId]
    );
}

export async function getOrderStatus(orderId: string): Promise<{ status: string; tier?: string } | null> {
    const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT po.status, cp.tier
         FROM payment_orders po
         LEFT JOIN credit_packages cp ON po.package_id = cp.id
         WHERE po.id = ? LIMIT 1`,
        [orderId]
    );
    if (rows.length === 0) return null;
    return { status: rows[0].status as string, tier: rows[0].tier as string | undefined };
}

export async function getOrderByReference(paymentReference: string): Promise<any | null> {
    const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT po.*, cp.slug, cp.coin_amount, cp.diamond_amount, cp.package_type, cp.duration_days, cp.tier, cp.name as package_name,
                u.email as user_email, u.full_name as user_full_name
         FROM payment_orders po
         LEFT JOIN credit_packages cp ON po.package_id = cp.id
         LEFT JOIN users u ON po.user_id = u.id
         WHERE po.payment_reference = ? LIMIT 1`,
        [paymentReference]
    );
    if (rows.length === 0) return null;
    return rows[0];
}

export async function getInvoiceByOrderId(orderId: string): Promise<any | null> {
    const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT 
            po.id as order_id,
            po.user_id,
            po.payment_reference,
            po.amount_vnd,
            po.gateway,
            po.gateway_txn_id,
            po.metadata,
            po.status,
            po.created_at,
            po.updated_at,
            u.full_name as customer_name,
            u.email as customer_email,
            cp.name as package_name,
            cp.package_type,
            cp.duration_days,
            cp.tier,
            cp.coin_amount,
            cp.diamond_amount
         FROM payment_orders po
         JOIN users u ON po.user_id = u.id
         LEFT JOIN credit_packages cp ON po.package_id = cp.id
         WHERE (po.id = ? OR po.payment_reference = ?)
         LIMIT 1`,
        [orderId, orderId]
    );
    if (rows.length === 0) return null;
    return rows[0];
}

export async function updateOrderStatus(
    orderId: string,
    status: PaymentOrder['status'],
    gatewayTxnId?: string,
    gatewayResponse?: object
): Promise<void> {
    await pool.execute(
        `UPDATE payment_orders 
         SET status = ?, gateway_txn_id = ?, gateway_response = ?, updated_at = NOW()
         WHERE id = ?`,
        [status, gatewayTxnId || null, gatewayResponse ? JSON.stringify(gatewayResponse) : null, orderId]
    );
}

// Lấy lịch sử đơn của user (hiển thị trong TransactionTable)
export async function getUserOrders(userId: string, limit = 20): Promise<PaymentOrder[]> {
    const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT po.*, cp.name as package_name, cp.package_type
         FROM payment_orders po
         JOIN credit_packages cp ON po.package_id = cp.id
         WHERE po.user_id = ?
         ORDER BY po.created_at DESC
         LIMIT ?`,
        [userId, limit]
    );
    return rows as PaymentOrder[];
}

export async function cancelPendingOrdersOfUser(userId: string): Promise<number> {
    const [result] = await pool.execute(
        `UPDATE payment_orders 
         SET status = 'CANCELLED', updated_at = NOW() 
         WHERE user_id = ? AND status = 'PENDING'`,
        [userId]
    ) as any;
    return result?.affectedRows ?? 0;
}

// Huỷ 1 đơn PENDING cụ thể do user chủ động yêu cầu
// Chỉ cho phép xoá nếu đơn thuộc về đúng user và đang ở trạng thái PENDING
export async function cancelSinglePendingOrder(orderId: string, userId: string): Promise<boolean> {
    const [result] = await pool.execute(
        `UPDATE payment_orders
         SET status = 'CANCELLED', updated_at = NOW()
         WHERE id = ? AND user_id = ? AND status = 'PENDING'`,
        [orderId, userId]
    ) as any;
    return (result?.affectedRows ?? 0) > 0;
}

export async function cleanupOldOrders(): Promise<{ deletedPending: number; deletedCancelled: number }> {
    // 1. Xóa đơn PENDING quá 24 giờ (đơn nháp bỏ dở sinh ra do lựa gói)
    const [resPending] = await pool.execute(
        `DELETE FROM payment_orders 
         WHERE status = 'PENDING' AND created_at < NOW() - INTERVAL 24 HOUR`
    ) as any;

    // 2. Xóa đơn CANCELLED quá 1 giờ (đơn bị huỷ do user bấm Huỷ hoặc hệ thống tự huỷ khi tạo đơn mới)
    const [resCancelled] = await pool.execute(
        `DELETE FROM payment_orders 
         WHERE status = 'CANCELLED' AND created_at < NOW() - INTERVAL 1 HOUR`
    ) as any;

    return {
        deletedPending: resPending?.affectedRows ?? 0,
        deletedCancelled: resCancelled?.affectedRows ?? 0,
    };
}

// Lấy lịch sử giao dịch đã format cho frontend
export async function getUserTransactions(userId: string, limit = 30): Promise<UserTransaction[]> {
    const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT 
            po.id,
            po.payment_reference,
            po.created_at,
            cp.name         AS package_name,
            cp.package_type,
            cp.coin_amount,
            cp.diamond_amount,
            po.amount_vnd,
            po.gateway,
            po.metadata,
            po.status
         FROM payment_orders po
         LEFT JOIN credit_packages cp ON po.package_id = cp.id
         WHERE po.user_id = ? AND po.status IN ('SUCCESS', 'PENDING')
         ORDER BY po.created_at DESC
         LIMIT 60`,
        [userId]
    );

    let hasFoundPending = false;
    const formatted: UserTransaction[] = [];

    for (const r of rows) {
        const status = (r.status as string).toUpperCase();

        // Chỉ hiển thị tối đa 1 đơn PENDING duy nhất (đơn được tạo gần đây nhất)
        if (status === 'PENDING') {
            if (hasFoundPending) continue;
            hasFoundPending = true;
        }

        const d = new Date(r.created_at as string);
        const pad = (n: number) => String(n).padStart(2, '0');
        const dateStr = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

        // Nội dung giao dịch: chỉ hiển thị đúng tên gói
        const description = (r.package_name as string) || 'Gói dịch vụ';
        const actualAmountVnd = Number(r.amount_vnd);
        const discountMeta = extractOrderDiscountMeta(r.metadata, actualAmountVnd);
        const voucherLabel =
            discountMeta.discountVnd > 0
                ? discountMeta.voucherPercent
                    ? `Voucher -${discountMeta.voucherPercent}%`
                    : (discountMeta.voucherName || 'Voucher')
                : null;

        // Mã đơn gọn gàng: ưu tiên mã đơn LCxxx, nếu chưa có thì lấy 8 ký tự đầu của UUID
        const displayId = r.payment_reference 
            ? (r.payment_reference as string) 
            : (r.id ? (r.id as string).slice(0, 8).toUpperCase() : '');

        formatted.push({
            id: displayId,
            orderId: r.id as string,   // UUID thực để gọi API huỷ
            date: dateStr,
            description,
            amountVnd: actualAmountVnd,
            status: (['SUCCESS', 'PENDING', 'CANCELLED'].includes(status)
                ? status
                : 'FAILED') as UserTransaction['status'],
            gateway: r.gateway as UserTransaction['gateway'],
            paymentMethod: formatPaymentGatewayLabel(r.gateway as string),
            originalAmountVnd: discountMeta.discountVnd > 0 ? discountMeta.originalAmountVnd : null,
            discountVnd: discountMeta.discountVnd,
            voucherLabel,
            isAutoRenew: discountMeta.isAutoRenew,
        });

        if (formatted.length >= limit) break;
    }

    return formatted;
}

// ============================================================
// Subscription
// ============================================================

export async function getUserSubscription(userId: string): Promise<Subscription | null> {
    const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT * FROM user_subscription WHERE user_id = ? AND status = 'ACTIVE'`,
        [userId]
    );
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
        ...r,
        auto_renew: Boolean(r.auto_renew),
        email_reminder: Boolean(r.email_reminder),
    } as Subscription;
}

// Upsert subscription (tạo mới, gia hạn hoặc nâng cấp)
export async function activateSubscription(
    conn: any,
    userId: string,
    packageId: string,
    tier: Subscription['tier'],
    durationDays: number,
    isUpgrade: boolean = false
): Promise<void> {
    const subId = uuidv4();
    let baseTime = Date.now();
    let expiresAt: Date;

    const [existing] = await conn.execute(
        `SELECT expires_at, tier FROM user_subscription WHERE user_id = ? AND status = 'ACTIVE' LIMIT 1`,
        [userId]
    );

    const hasActiveSub = existing && existing.length > 0 && existing[0].expires_at && new Date(existing[0].expires_at).getTime() > Date.now();
    const curExp = hasActiveSub ? new Date(existing[0].expires_at).getTime() : 0;

    if (!isUpgrade) {
        // Gia hạn cùng hạng (hoặc nhận quà sự kiện cùng hạng): cộng dồn từ ngày hết hạn cũ
        if (hasActiveSub && existing[0].tier === tier) {
            baseTime = curExp;
        }
        expiresAt = new Date(baseTime + durationDays * 86400 * 1000);
    } else {
        // Nâng cấp: Chu kỳ mới bắt đầu từ NOW(), nhưng đảm bảo thời hạn không bao giờ ngắn hơn hạn cũ
        const targetExp = Date.now() + durationDays * 86400 * 1000;
        expiresAt = new Date(Math.max(targetExp, curExp));
    }

    await conn.execute(
        `INSERT INTO user_subscription (id, user_id, package_id, tier, duration_days, started_at, expires_at, status)
         VALUES (?, ?, ?, ?, ?, NOW(), ?, 'ACTIVE')
         ON DUPLICATE KEY UPDATE
             package_id    = VALUES(package_id),
             tier          = VALUES(tier),
             duration_days = VALUES(duration_days),
             started_at    = IF(?, NOW(), started_at),
             expires_at    = VALUES(expires_at),
             status        = 'ACTIVE',
             updated_at    = NOW()`,
        [subId, userId, packageId, tier, durationDays, expiresAt, isUpgrade]
    );
}

export async function updateSubscriptionSettings(
    userId: string,
    autoRenew?: boolean,
    emailReminder?: boolean
): Promise<void> {
    const fields: string[] = [];
    const values: any[] = [];

    if (autoRenew !== undefined) { fields.push('auto_renew = ?');     values.push(autoRenew ? 1 : 0); }
    if (emailReminder !== undefined) { fields.push('email_reminder = ?'); values.push(emailReminder ? 1 : 0); }

    if (fields.length === 0) return;
    values.push(userId);

    await pool.execute(
        `UPDATE user_subscription SET ${fields.join(', ')}, updated_at = NOW() WHERE user_id = ?`,
        values
    );
}

// Đánh dấu các subscription hết hạn (dành cho cron)
export async function expireSubscriptions(): Promise<number> {
    const [result] = await pool.execute(
        `UPDATE user_subscription SET status = 'EXPIRED', updated_at = NOW()
         WHERE status = 'ACTIVE' AND expires_at < NOW()`
    ) as any;
    return result.affectedRows as number;
}

// Lấy danh sách subscription sắp hết hạn trong vòng N ngày (dành cho cron)
// Chỉ lấy các gói trả phí chính thức (loại trừ Trial và gói sự kiện miễn phí)
export async function getExpiringSubscriptions(withinDays: number): Promise<any[]> {
    const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT s.*, u.email, u.full_name, cp.price_vnd, cp.name as package_name, cp.is_trial, cp.duration_days as pkg_duration_days, cp.tier as pkg_tier, w.vnd_balance
         FROM user_subscription s
         JOIN users u           ON s.user_id    = u.id
         JOIN credit_packages cp ON s.package_id = cp.id
         JOIN wallets w         ON s.user_id    = w.user_id
         WHERE s.status = 'ACTIVE'
           AND s.auto_renew = TRUE
           AND s.tier != 'TRIAL'
           AND cp.is_trial = FALSE
           AND cp.price_vnd > 0
           AND s.expires_at BETWEEN DATE_SUB(NOW(), INTERVAL 1 DAY) AND DATE_ADD(NOW(), INTERVAL ? DAY)`,
        [withinDays]
    );
    return rows as any[];
}

// ============================================================
// Wallet VND (Ví LexiCore)
// ============================================================

export async function getVndBalance(userId: string): Promise<number> {
    const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT vnd_balance FROM wallets WHERE user_id = ?`,
        [userId]
    );
    return rows.length > 0 ? Number(rows[0].vnd_balance) : 0;
}

// Lấy tổng số tiền đã nạp vào ví thành công trong ngày hôm nay (tính từ 00:00)
export async function getTodayTopupVnd(userId: string): Promise<number> {
    const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT COALESCE(SUM(po.amount_vnd), 0) AS total
         FROM payment_orders po
         LEFT JOIN credit_packages cp ON po.package_id = cp.id
         WHERE po.user_id = ?
           AND po.status = 'SUCCESS'
           AND (po.package_id = 'pkg_wallet_topup' OR cp.slug = 'wallet-topup')
           AND DATE(po.created_at) = CURDATE()`,
        [userId]
    );
    return rows.length > 0 ? Number(rows[0].total) : 0;
}

export async function topupWalletVnd(conn: any, userId: string, amount: number): Promise<void> {
    await conn.execute(
        `UPDATE wallets SET vnd_balance = vnd_balance + ? WHERE user_id = ?`,
        [amount, userId]
    );
}

// Trừ tiền ví, trả về false nếu không đủ số dư
export async function deductWalletVnd(conn: any, userId: string, amount: number): Promise<boolean> {
    const [result] = await conn.execute(
        `UPDATE wallets SET vnd_balance = vnd_balance - ?
         WHERE user_id = ? AND vnd_balance >= ?`,
        [amount, userId, amount]
    ) as any;
    return result.affectedRows === 1;
}

// ============================================================
// Coin & Diamond
// ============================================================

export async function creditWalletAfterPurchase(
    conn: any,
    userId: string,
    coinAmount: number,
    diamondAmount: number
): Promise<void> {
    await conn.execute(
        `UPDATE wallets 
         SET coin_balance    = coin_balance    + ?,
             diamond_balance = diamond_balance + ?
         WHERE user_id = ?`,
        [coinAmount, diamondAmount, userId]
    );
}

// ============================================================
// Trial
// ============================================================

export async function hasUsedTrial(userId: string): Promise<boolean> {
    const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT has_used_trial FROM users WHERE id = ?`,
        [userId]
    );
    return rows.length > 0 && Boolean(rows[0].has_used_trial);
}

export async function markTrialUsed(conn: any, userId: string): Promise<void> {
    await conn.execute(
        `UPDATE users SET has_used_trial = TRUE WHERE id = ?`,
        [userId]
    );
}
