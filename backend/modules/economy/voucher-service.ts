import { pool } from '../../config/mysql';
import { v4 as uuidv4 } from 'uuid';

export type VoucherType = 'SHOP_VOUCHER' | 'PAYMENT_VOUCHER';
export type VoucherSource = 'STORE' | 'MYSTERY_BOX' | 'EVENT_CAMPAIGN' | 'RANK_REWARD' | 'ADMIN_GIFT';

export const VOUCHER_TYPES = new Set<string>(['SHOP_VOUCHER', 'PAYMENT_VOUCHER']);

export interface ActiveUserVoucher {
    id: string;
    user_id: string;
    item_id: string;
    name: string;
    description: string | null;
    image_url: string | null;
    voucher_type: VoucherType;
    discount_percent: number;
    duration_days: number;
    source: VoucherSource;
    expires_at: string;
    created_at: string;
}

let cachedVoucherSchemaReady: boolean | null = null;

export async function hasVoucherSchema(): Promise<boolean> {
    if (cachedVoucherSchemaReady === true) return true;
    try {
        const [tableRows] = await pool.execute(
            `SELECT COUNT(*) AS cnt
             FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_vouchers'`
        );
        const [colRows] = await pool.execute(
            `SELECT COUNT(*) AS cnt
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'items' AND COLUMN_NAME = 'discount_percent'`
        );
        const ready = Number((tableRows as any[])[0]?.cnt || 0) > 0 && Number((colRows as any[])[0]?.cnt || 0) > 0;
        if (ready) cachedVoucherSchemaReady = true;
        return ready;
    } catch {
        return false;
    }
}

export function normalizeDiscountPercent(raw: any): number {
    const val = Math.round(Number(raw || 0));
    if (!Number.isFinite(val) || val <= 0) return 10;
    return Math.min(95, Math.max(1, val));
}

export function normalizeDurationDays(raw: any): number {
    const val = Math.round(Number(raw || 0));
    if (!Number.isFinite(val) || val <= 0) return 14;
    return Math.min(365, Math.max(1, val));
}

export function computeDiscountedStorePrice(originalPrice: number, discountPercent: number) {
    const base = Math.max(0, Math.round(Number(originalPrice || 0)));
    if (base <= 0) return { finalPrice: 0, discountAmount: 0 };
    const pct = normalizeDiscountPercent(discountPercent);
    const finalPrice = Math.max(1, Math.floor((base * (100 - pct)) / 100));
    return {
        finalPrice,
        discountAmount: Math.max(0, base - finalPrice),
    };
}

export function computeDiscountedVnd(originalVnd: number, discountPercent: number) {
    const base = Math.max(0, Math.round(Number(originalVnd || 0)));
    if (base <= 0) return { finalPrice: 0, discountVnd: 0 };
    const pct = normalizeDiscountPercent(discountPercent);
    const rawDiscount = Math.floor((base * pct) / 100);
    // Sàn tối thiểu 2.000 VNĐ phù hợp hạn mức chuyển khoản VietQR / Napas 247 (nhưng không vượt quá giá gốc)
    const finalPrice = Math.max(2000, Math.round((base - rawDiscount) / 100) * 100);
    return {
        finalPrice: Math.min(base, finalPrice),
        discountVnd: Math.max(0, base - Math.min(base, finalPrice)),
    };
}

export async function expireStaleUserVouchers(executor: any = pool, userId?: string): Promise<number> {
    if (!(await hasVoucherSchema())) return 0;
    if (userId) {
        const [result] = await executor.execute(
            `UPDATE user_vouchers
             SET status = 'EXPIRED'
             WHERE user_id = ? AND status = 'ACTIVE' AND expires_at <= NOW()`,
            [userId]
        );
        return Number((result as any)?.affectedRows || 0);
    }
    const [result] = await executor.execute(
        `UPDATE user_vouchers
         SET status = 'EXPIRED'
         WHERE status = 'ACTIVE' AND expires_at <= NOW()`
    );
    return Number((result as any)?.affectedRows || 0);
}

export async function grantUserVoucher(
    executor: any,
    params: {
        userId: string;
        itemId: string;
        voucherType: VoucherType;
        discountPercent?: number | null;
        durationDays?: number | null;
        source: VoucherSource;
    }
) {
    const discountPercent = normalizeDiscountPercent(params.discountPercent);
    const durationDays = normalizeDurationDays(params.durationDays);
    const voucherId = uuidv4();
    const expiresAt = new Date(Date.now() + durationDays * 86400 * 1000);

    await executor.execute(
        `INSERT INTO user_vouchers (id, user_id, item_id, voucher_type, discount_percent, source, status, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
        [voucherId, params.userId, params.itemId, params.voucherType, discountPercent, params.source, expiresAt]
    );

    return {
        voucherId,
        voucherType: params.voucherType,
        discountPercent,
        durationDays,
        expiresAt: expiresAt.toISOString(),
    };
}

export async function getActiveUserVouchers(userId: string, voucherType?: VoucherType): Promise<ActiveUserVoucher[]> {
    if (!(await hasVoucherSchema())) return [];
    await expireStaleUserVouchers(pool, userId);

    const params: any[] = [userId];
    let filterTypeSql = '';
    if (voucherType) {
        filterTypeSql = ' AND uv.voucher_type = ?';
        params.push(voucherType);
    }

    const [rows] = await pool.execute(
        `SELECT uv.id, uv.user_id, uv.item_id, i.name, i.description, i.image_url,
                uv.voucher_type, uv.discount_percent, COALESCE(i.duration_days, 14) AS duration_days,
                uv.source, uv.expires_at, uv.created_at
         FROM user_vouchers uv
         JOIN items i ON uv.item_id = i.id
         WHERE uv.user_id = ? AND uv.status = 'ACTIVE' AND uv.expires_at > NOW()${filterTypeSql}
         ORDER BY uv.discount_percent DESC, uv.expires_at ASC`,
        params
    );

    return (rows as any[]).map((r) => ({
        id: String(r.id),
        user_id: String(r.user_id),
        item_id: String(r.item_id),
        name: String(r.name),
        description: r.description ?? null,
        image_url: r.image_url ?? null,
        voucher_type: r.voucher_type as VoucherType,
        discount_percent: Number(r.discount_percent || 10),
        duration_days: Number(r.duration_days || 14),
        source: r.source as VoucherSource,
        expires_at: new Date(r.expires_at).toISOString(),
        created_at: new Date(r.created_at).toISOString(),
    }));
}

export async function lockAndValidateUserVoucher(
    conn: any,
    userId: string,
    voucherId: string,
    expectedType: VoucherType
) {
    if (!(await hasVoucherSchema())) {
        throw new Error('VOUCHER_SCHEMA_MISSING');
    }

    const [rows] = await conn.execute(
        `SELECT uv.id, uv.user_id, uv.item_id, uv.voucher_type, uv.discount_percent, uv.status, uv.expires_at,
                i.name AS item_name
         FROM user_vouchers uv
         JOIN items i ON uv.item_id = i.id
         WHERE uv.id = ? AND uv.user_id = ?
         FOR UPDATE`,
        [voucherId, userId]
    );

    const row = (rows as any[])[0];
    if (!row) throw new Error('VOUCHER_NOT_FOUND');
    if (row.voucher_type !== expectedType) throw new Error('VOUCHER_INVALID_TYPE');
    if (row.status === 'USED') throw new Error('VOUCHER_USED');
    if (row.status === 'EXPIRED' || new Date(row.expires_at).getTime() <= Date.now()) {
        if (row.status === 'ACTIVE') {
            await conn.execute(`UPDATE user_vouchers SET status = 'EXPIRED' WHERE id = ?`, [row.id]);
        }
        throw new Error('VOUCHER_EXPIRED');
    }

    return {
        id: String(row.id),
        itemId: String(row.item_id),
        itemName: String(row.item_name),
        voucherType: row.voucher_type as VoucherType,
        discountPercent: Number(row.discount_percent || 0),
        expiresAt: new Date(row.expires_at).toISOString(),
    };
}

export async function markUserVoucherUsed(
    conn: any,
    voucherId: string,
    referenceId: string | null = null
): Promise<boolean> {
    if (!(await hasVoucherSchema())) return false;
    const [result] = await conn.execute(
        `UPDATE user_vouchers
         SET status = 'USED', used_at = NOW(), used_reference_id = ?
         WHERE id = ? AND status = 'ACTIVE'`,
        [referenceId, voucherId]
    );
    const consumed = Number((result as any)?.affectedRows || 0) === 1;
    if (consumed) {
        // Tự động hủy các đơn PENDING khác đang gắn cùng voucherId để tránh dùng 1 voucher cho 2 đơn song song
        await conn.execute(
            `UPDATE payment_orders
             SET status = 'CANCELLED', updated_at = NOW()
             WHERE status = 'PENDING'
               AND id != COALESCE(?, '')
               AND metadata IS NOT NULL
               AND JSON_VALID(metadata)
               AND JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.voucherId')) = ?`,
            [referenceId, voucherId]
        );
    }
    return consumed;
}

export async function lockBestAutoRenewVoucher(conn: any, userId: string) {
    if (!(await hasVoucherSchema())) return null;
    await conn.execute(
        `UPDATE user_vouchers SET status = 'EXPIRED'
         WHERE user_id = ? AND status = 'ACTIVE' AND expires_at <= NOW()`,
        [userId]
    );
    const [rows] = await conn.execute(
        `SELECT uv.id, uv.discount_percent, uv.expires_at, i.name AS item_name
         FROM user_vouchers uv
         JOIN items i ON uv.item_id = i.id
         WHERE uv.user_id = ?
           AND uv.voucher_type = 'PAYMENT_VOUCHER'
           AND uv.status = 'ACTIVE'
           AND uv.expires_at > NOW()
         ORDER BY uv.discount_percent DESC, uv.expires_at ASC
         LIMIT 1
         FOR UPDATE`,
        [userId]
    );
    const row = (rows as any[])[0];
    if (!row) return null;
    return {
        id: String(row.id),
        itemName: String(row.item_name),
        discountPercent: Number(row.discount_percent || 0),
        expiresAt: new Date(row.expires_at).toISOString(),
    };
}

export interface OrderDiscountMeta {
    isUpgrade: boolean;
    isAutoRenew: boolean;
    voucherId: string | null;
    voucherName: string | null;
    voucherPercent: number | null;
    discountVnd: number;
    originalAmountVnd: number | null;
}

/** Bóc tách thông tin giảm giá Voucher / bù trừ nâng cấp từ cột metadata của payment_orders */
export function extractOrderDiscountMeta(metadataRaw: any, actualAmountVnd: number): OrderDiscountMeta {
    let meta: Record<string, any> = {};
    try {
        if (metadataRaw) {
            meta = typeof metadataRaw === 'string' ? JSON.parse(metadataRaw) : metadataRaw;
        }
    } catch {
        meta = {};
    }

    const discountVnd = Math.max(0, Math.round(Number(meta?.discountVnd || 0)));
    const voucherPercent = meta?.voucherPercent ? Number(meta.voucherPercent) : null;
    const voucherName = typeof meta?.voucherName === 'string' ? meta.voucherName : null;
    const voucherId = typeof meta?.voucherId === 'string' ? meta.voucherId : null;
    const isAutoRenew = Boolean(meta?.autoRenew);
    const isUpgrade = Boolean(meta?.isUpgrade);

    const rawOriginal =
        meta?.originalFinalPrice ??
        meta?.originalPriceVnd ??
        (discountVnd > 0 ? Number(actualAmountVnd || 0) + discountVnd : null);
    const originalAmountVnd =
        rawOriginal !== null && Number.isFinite(Number(rawOriginal))
            ? Math.max(0, Math.round(Number(rawOriginal)))
            : null;

    return {
        isUpgrade,
        isAutoRenew,
        voucherId,
        voucherName,
        voucherPercent,
        discountVnd,
        originalAmountVnd,
    };
}

export function formatPaymentGatewayLabel(gateway?: string | null): string {
    const gw = String(gateway || 'SEPAY').toUpperCase();
    if (gw === 'WALLET') return 'Ví LexiCore';
    if (gw === 'MOCK') return 'Thanh toán thử nghiệm (Mock)';
    return 'Chuyển khoản VietQR (SePay)';
}
