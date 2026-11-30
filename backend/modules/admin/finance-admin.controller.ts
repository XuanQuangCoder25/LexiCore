import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../../config/mysql';
import {
    activateSubscription,
    creditWalletAfterPurchase,
    topupWalletVnd,
} from '../payment/payment.repository';
import { extractOrderDiscountMeta, markUserVoucherUsed } from '../economy/voucher-service';
import { dispatchOrderSuccessEmail } from '../payment/payment.service';

const db = pool as any;

function parsePaginationParams(query: any, defaultPageSize = 15) {
    const rawPage = Number(query?.page || 1);
    const rawSize = Number(query?.pageSize ?? query?.limit ?? defaultPageSize);
    const pageSize = Number.isFinite(rawSize)
        ? Math.max(5, Math.min(10000, Math.round(rawSize)))
        : defaultPageSize;
    const requestedPage = Number.isFinite(rawPage) ? Math.max(1, Math.round(rawPage)) : 1;
    return { requestedPage, pageSize };
}

function buildPaginationMeta(total: number, requestedPage: number, pageSize: number) {
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const offset = (page - 1) * pageSize;
    return { page, pageSize, total, totalPages, offset };
}

/**
 * GET /api/admin/finance/orders
 * Danh sách đơn thanh toán tiền thật (VNĐ) phân trang + bộ lọc + tổng hợp đối soát nhanh.
 */
export const getFinanceOrders = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const search = String(req.query.search || '').trim();
        const status = String(req.query.status || 'ALL').toUpperCase();
        const gateway = String(req.query.gateway || 'ALL').toUpperCase();
        const { requestedPage, pageSize } = parsePaginationParams(req.query, 15);

        const conditions: string[] = [];
        const params: any[] = [];

        if (status !== 'ALL' && ['PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'REFUNDED'].includes(status)) {
            conditions.push('po.status = ?');
            params.push(status);
        }

        if (gateway !== 'ALL' && ['SEPAY', 'WALLET', 'MOCK'].includes(gateway)) {
            conditions.push('po.gateway = ?');
            params.push(gateway);
        }

        if (search) {
            const pattern = `%${search}%`;
            conditions.push(`(
                COALESCE(po.payment_reference, '') LIKE ?
                OR po.id LIKE ?
                OR COALESCE(po.gateway_txn_id, '') LIKE ?
                OR u.full_name LIKE ?
                OR u.email LIKE ?
                OR COALESCE(cp.name, '') LIKE ?
            )`);
            params.push(pattern, pattern, pattern, pattern, pattern, pattern);
        }

        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

        const [countRows] = await db.execute(
            `SELECT COUNT(*) AS total
             FROM payment_orders po
             JOIN users u ON po.user_id = u.id
             LEFT JOIN credit_packages cp ON po.package_id = cp.id
             ${whereClause}`,
            params
        );
        const total = Number(countRows[0]?.total || 0);
        const { page, totalPages, offset } = buildPaginationMeta(total, requestedPage, pageSize);

        const [orderRows] = await db.execute(
            `SELECT
                po.id,
                po.payment_reference,
                po.user_id,
                u.full_name AS customer_name,
                u.email AS customer_email,
                po.package_id,
                COALESCE(cp.name, 'Nạp tiền Ví LexiCore') AS package_name,
                cp.package_type,
                cp.tier,
                po.amount_vnd,
                po.gateway,
                po.status,
                po.gateway_txn_id,
                po.metadata,
                po.created_at,
                po.updated_at
             FROM payment_orders po
             JOIN users u ON po.user_id = u.id
             LEFT JOIN credit_packages cp ON po.package_id = cp.id
             ${whereClause}
             ORDER BY po.created_at DESC
             LIMIT ${pageSize} OFFSET ${offset}`,
            params
        );

        const enrichedOrders = (orderRows as any[]).map((row) => {
            const discountMeta = extractOrderDiscountMeta(row.metadata, Number(row.amount_vnd || 0));
            return {
                ...row,
                original_amount_vnd: discountMeta.originalAmountVnd,
                discount_vnd: discountMeta.discountVnd,
                voucher_name: discountMeta.voucherName,
                voucher_percent: discountMeta.voucherPercent,
                is_auto_renew: discountMeta.isAutoRenew,
            };
        });

        const [summaryRows] = await db.execute(
            `SELECT
                COALESCE(SUM(CASE WHEN status = 'SUCCESS' AND gateway != 'MOCK' THEN amount_vnd ELSE 0 END), 0) AS total_success_vnd,
                COUNT(CASE WHEN status = 'SUCCESS' AND gateway != 'MOCK' THEN 1 END) AS success_count,
                COUNT(CASE WHEN status = 'PENDING' THEN 1 END) AS pending_count,
                COUNT(CASE WHEN status IN ('FAILED', 'CANCELLED') THEN 1 END) AS failed_or_cancelled_count,
                COALESCE(SUM(CASE WHEN status = 'SUCCESS' AND gateway = 'SEPAY' THEN amount_vnd ELSE 0 END), 0) AS sepay_success_vnd,
                COALESCE(SUM(CASE WHEN status = 'SUCCESS' AND gateway = 'WALLET' THEN amount_vnd ELSE 0 END), 0) AS wallet_success_vnd,
                (SELECT COALESCE(SUM(vnd_balance), 0) FROM wallets) AS total_wallet_vnd_held
             FROM payment_orders`
        );

        const summary = summaryRows[0] || {};

        res.json({
            success: true,
            data: enrichedOrders,
            pagination: { page, pageSize, total, totalPages },
            summary: {
                totalSuccessVnd: Number(summary.total_success_vnd || 0),
                successCount: Number(summary.success_count || 0),
                pendingCount: Number(summary.pending_count || 0),
                failedOrCancelledCount: Number(summary.failed_or_cancelled_count || 0),
                sepaySuccessVnd: Number(summary.sepay_success_vnd || 0),
                walletSuccessVnd: Number(summary.wallet_success_vnd || 0),
                totalWalletVndHeld: Number(summary.total_wallet_vnd_held || 0),
            },
        });
    } catch (err) {
        next(err);
    }
};

/**
 * POST /api/admin/finance/orders/:orderId/approve
 * Admin kích hoạt thủ công đơn PENDING sau khi đã đối soát sao kê ngân hàng thực tế.
 */
export const approvePendingOrderManually = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const orderId = String(req.params.orderId || '');
    const adminId = req.user?.id || 'admin';
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';

    if (!orderId) {
        res.status(400).json({ success: false, message: 'Thiếu mã đơn hàng.' });
        return;
    }

    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const [rows] = await conn.execute(
            `SELECT po.*, cp.slug, cp.name AS package_name, cp.package_type, cp.tier,
                    cp.duration_days, cp.coin_amount, cp.diamond_amount
             FROM payment_orders po
             LEFT JOIN credit_packages cp ON po.package_id = cp.id
             WHERE po.id = ?
             FOR UPDATE`,
            [orderId]
        );
        const order = rows[0];
        if (!order) {
            await conn.rollback();
            res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng.' });
            return;
        }
        if (order.status !== 'PENDING') {
            await conn.rollback();
            res.status(400).json({ success: false, message: `Đơn hàng đang ở trạng thái ${order.status}, không thể kích hoạt.` });
            return;
        }

        const manualTxnId = `ADMIN_MANUAL_${Date.now().toString(36).toUpperCase()}`;
        let existingMeta: Record<string, any> = {};
        try {
            if (order.metadata) {
                existingMeta = typeof order.metadata === 'string' ? JSON.parse(order.metadata) : order.metadata;
            }
        } catch {
            existingMeta = {};
        }
        const mergedMeta = {
            ...existingMeta,
            manualApprovedBy: adminId,
            manualApprovedAt: new Date().toISOString(),
            manualNote: note || 'Admin xác nhận đối soát thủ công',
        };

        await conn.execute(
            `UPDATE payment_orders
             SET status = 'SUCCESS',
                 gateway_txn_id = ?,
                 metadata = ?,
                 updated_at = NOW()
             WHERE id = ?`,
            [manualTxnId, JSON.stringify(mergedMeta), order.id]
        );

        const isWalletTopup =
            order.package_id === 'pkg_wallet_topup' ||
            order.slug === 'wallet-topup' ||
            (order.package_name && String(order.package_name).includes('Ví LexiCore'));

        if (isWalletTopup) {
            await topupWalletVnd(conn, order.user_id, Number(order.amount_vnd));
        } else {
            if (existingMeta?.voucherId) {
                await markUserVoucherUsed(conn, String(existingMeta.voucherId), order.id);
            }
            if (order.package_type === 'SUBSCRIPTION' && order.tier && order.duration_days) {
                const isUpgrade = Boolean(existingMeta?.isUpgrade);
                await activateSubscription(
                    conn,
                    order.user_id,
                    order.package_id,
                    order.tier,
                    Number(order.duration_days),
                    isUpgrade
                );
            }
            if (Number(order.coin_amount || 0) > 0 || Number(order.diamond_amount || 0) > 0) {
                await creditWalletAfterPurchase(
                    conn,
                    order.user_id,
                    Number(order.coin_amount || 0),
                    Number(order.diamond_amount || 0)
                );
            }
        }

        const orderCode = order.payment_reference || `LC${String(order.id).slice(0, 6).toUpperCase()}`;
        await conn.execute(
            `INSERT INTO notifications (id, user_id, type, title, body)
             VALUES (?, ?, 'payment', ?, ?)`,
            [
                uuidv4(),
                order.user_id,
                isWalletTopup ? 'Nạp tiền ví thành công' : 'Đơn hàng đã được kích hoạt',
                isWalletTopup
                    ? `Đơn nạp ví ${orderCode} (${Number(order.amount_vnd).toLocaleString('vi-VN')} VNĐ) đã được xác nhận thành công.`
                    : `Đơn ${orderCode} (${order.package_name || 'Dịch vụ LexiCore'}) đã được xác nhận và kích hoạt thành công.`,
            ]
        );

        await conn.commit();

        dispatchOrderSuccessEmail(order.id).catch((emailErr) => {
            console.error('[Admin Finance] Lỗi gửi email biên lai PDF sau duyệt tay:', emailErr);
        });

        res.json({
            success: true,
            message: `Đã xác nhận và kích hoạt thành công đơn ${orderCode}.`,
            txnId: manualTxnId,
        });
    } catch (err) {
        await conn.rollback();
        next(err);
    } finally {
        conn.release();
    }
};

/**
 * POST /api/admin/finance/orders/:orderId/cancel
 * Admin hủy đơn PENDING bị treo / quá hạn.
 */
export const cancelPendingOrderByAdmin = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const orderId = String(req.params.orderId || '');
        const [result] = await db.execute(
            `UPDATE payment_orders
             SET status = 'CANCELLED', updated_at = NOW()
             WHERE id = ? AND status = 'PENDING'`,
            [orderId]
        );
        if (!result || result.affectedRows === 0) {
            res.status(400).json({ success: false, message: 'Không tìm thấy đơn PENDING phù hợp để hủy.' });
            return;
        }
        res.json({ success: true, message: 'Đã hủy đơn hàng chờ thành công.' });
    } catch (err) {
        next(err);
    }
};

/**
 * GET /api/admin/finance/subscriptions
 * Danh sách hội viên các hạng (TRIAL / STARTER / PRO / ELITE) phục vụ đối soát thời hạn.
 */
export const getFinanceSubscriptions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const search = String(req.query.search || '').trim();
        const status = String(req.query.status || 'ALL').toUpperCase();
        const tier = String(req.query.tier || 'ALL').toUpperCase();
        const { requestedPage, pageSize } = parsePaginationParams(req.query, 15);

        const conditions: string[] = [];
        const params: any[] = [];

        if (status !== 'ALL' && ['ACTIVE', 'EXPIRED', 'CANCELLED'].includes(status)) {
            conditions.push('s.status = ?');
            params.push(status);
        }
        if (tier !== 'ALL' && ['TRIAL', 'STARTER', 'PRO', 'ELITE'].includes(tier)) {
            conditions.push('s.tier = ?');
            params.push(tier);
        }
        if (search) {
            const pattern = `%${search}%`;
            conditions.push('(u.full_name LIKE ? OR u.email LIKE ? OR cp.name LIKE ?)');
            params.push(pattern, pattern, pattern);
        }

        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

        const [countRows] = await db.execute(
            `SELECT COUNT(*) AS total
             FROM user_subscription s
             JOIN users u ON s.user_id = u.id
             LEFT JOIN credit_packages cp ON s.package_id = cp.id
             ${whereClause}`,
            params
        );
        const total = Number(countRows[0]?.total || 0);
        const { page, totalPages, offset } = buildPaginationMeta(total, requestedPage, pageSize);

        const [rows] = await db.execute(
            `SELECT
                s.id,
                s.user_id,
                u.full_name,
                u.email,
                s.package_id,
                cp.name AS package_name,
                s.tier,
                s.duration_days,
                s.started_at,
                s.expires_at,
                s.auto_renew,
                s.email_reminder,
                s.status
             FROM user_subscription s
             JOIN users u ON s.user_id = u.id
             LEFT JOIN credit_packages cp ON s.package_id = cp.id
             ${whereClause}
             ORDER BY (s.status = 'ACTIVE') DESC, s.expires_at DESC
             LIMIT ${pageSize} OFFSET ${offset}`,
            params
        );

        res.json({
            success: true,
            data: rows,
            pagination: { page, pageSize, total, totalPages },
        });
    } catch (err) {
        next(err);
    }
};

/**
 * GET /api/admin/finance/wallets
 * Danh sách học viên đang giữ số dư Ví VNĐ (vnd_balance > 0).
 */
export const getFinanceWallets = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const search = String(req.query.search || '').trim();
        const { requestedPage, pageSize } = parsePaginationParams(req.query, 15);
        const conditions: string[] = ['w.vnd_balance > 0'];
        const params: any[] = [];

        if (search) {
            const pattern = `%${search}%`;
            conditions.push('(u.full_name LIKE ? OR u.email LIKE ?)');
            params.push(pattern, pattern);
        }

        const whereSql = conditions.join(' AND ');

        const [countRows] = await db.execute(
            `SELECT COUNT(*) AS total
             FROM wallets w
             JOIN users u ON w.user_id = u.id
             WHERE ${whereSql}`,
            params
        );
        const total = Number(countRows[0]?.total || 0);
        const { page, totalPages, offset } = buildPaginationMeta(total, requestedPage, pageSize);

        const [rows] = await db.execute(
            `SELECT
                w.user_id,
                u.full_name,
                u.email,
                w.vnd_balance,
                w.coin_balance,
                w.diamond_balance,
                (SELECT COUNT(*) FROM payment_orders po WHERE po.user_id = w.user_id AND po.status = 'SUCCESS') AS paid_orders_count,
                (SELECT MAX(po.created_at) FROM payment_orders po WHERE po.user_id = w.user_id AND po.status = 'SUCCESS') AS last_paid_at
             FROM wallets w
             JOIN users u ON w.user_id = u.id
             WHERE ${whereSql}
             ORDER BY w.vnd_balance DESC
             LIMIT ${pageSize} OFFSET ${offset}`,
            params
        );

        res.json({
            success: true,
            data: rows,
            pagination: { page, pageSize, total, totalPages },
        });
    } catch (err) {
        next(err);
    }
};
