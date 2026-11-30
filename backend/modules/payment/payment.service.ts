import { v4 as uuidv4 } from 'uuid';
import { pool } from '../../config/mysql';
import { AppError } from '../../errors/AppError';
import {
    getAllPackages,
    getPackageById,
    createPaymentOrder,
    generateUniqueOrderCode,
    setOrderCode,
    getOrderStatus,
    creditWalletAfterPurchase,
    getUserOrders,
    getUserTransactions,
    getUserSubscription,
    activateSubscription,
    updateSubscriptionSettings,
    getVndBalance,
    getTodayTopupVnd,
    topupWalletVnd,
    deductWalletVnd,
    hasUsedTrial,
    markTrialUsed,
    getOrderByReference,
    getInvoiceByOrderId,
    cancelPendingOrdersOfUser,
    cancelSinglePendingOrder,
    CreditPackage,
    TIER_RANKS,
} from './payment.repository';
export { TIER_RANKS };
import { getActiveCampaigns } from './campaign.repository';
export { claimCampaignGift, claimRewardCampaign, getActiveRewardCampaigns } from './campaign.service';
import { sendSubscriptionSuccessEmail } from '../email/email.service';
import {
    getActiveUserVouchers,
    lockAndValidateUserVoucher,
    markUserVoucherUsed,
    computeDiscountedVnd,
    extractOrderDiscountMeta,
    formatPaymentGatewayLabel,
} from '../economy/voucher-service';

function toVoucherAppError(err: any): AppError | null {
    const code = err?.message;
    if (code === 'VOUCHER_NOT_FOUND') return new AppError('Voucher không tồn tại hoặc không thuộc sở hữu của bạn', 404);
    if (code === 'VOUCHER_INVALID_TYPE') return new AppError('Voucher này chỉ dùng trong Cửa hàng, không áp dụng cho thanh toán VNĐ', 400);
    if (code === 'VOUCHER_USED') return new AppError('Voucher này đã được sử dụng trước đó', 400);
    if (code === 'VOUCHER_EXPIRED') return new AppError('Voucher này đã hết hạn sử dụng', 400);
    if (code === 'VOUCHER_SCHEMA_MISSING') return new AppError('Hệ thống chưa chạy migration Voucher trên DB', 400);
    return null;
}

export const getMyCheckoutVouchers = async (userId: string) => {
    return await getActiveUserVouchers(userId, 'PAYMENT_VOUCHER');
};

// ============================================================
// Helpers
// ============================================================

export function calcFinalPrice(pkg: CreditPackage): number {
    if (pkg.sale_percent > 0 && pkg.sale_ends_at) {
        const now = new Date();
        const saleStart = pkg.sale_starts_at ? new Date(pkg.sale_starts_at) : new Date(0);
        const saleEnd = new Date(pkg.sale_ends_at);
        if (now >= saleStart && now < saleEnd) {
            return Math.round(pkg.price_vnd * (1 - pkg.sale_percent / 100));
        }
    }
    return pkg.price_vnd;
}

export interface UpgradeCalculation {
    type: 'NEW' | 'EXTEND' | 'UPGRADE' | 'DOWNGRADE' | 'INVALID_CYCLE';
    isUpgrade: boolean;
    finalPrice: number;
    originalPrice: number;
    unusedOldValue: number;
    remainingDays: number;
    currentTier: string | null;
    targetTier: string | null;
    currentPackageName?: string;
    message?: string;
}

// Tính toán giá cước khi mua gói hội viên (hỗ trợ Nâng cấp bù trừ Prorated / Chặn hạ cấp)
export async function calculateSubscriptionPricing(
    userId: string,
    targetPkg: CreditPackage
): Promise<UpgradeCalculation> {
    const finalPrice = calcFinalPrice(targetPkg);

    if (targetPkg.package_type !== 'SUBSCRIPTION') {
        return {
            type: 'NEW',
            isUpgrade: false,
            finalPrice,
            originalPrice: finalPrice,
            unusedOldValue: 0,
            remainingDays: 0,
            currentTier: null,
            targetTier: targetPkg.tier,
        };
    }

    const currentSub = await getUserSubscription(userId);

    // Trường hợp 1: Chưa có subscription hoặc gói cũ đã hết hạn
    if (!currentSub || !currentSub.expires_at || new Date(currentSub.expires_at).getTime() <= Date.now()) {
        return {
            type: 'NEW',
            isUpgrade: false,
            finalPrice,
            originalPrice: finalPrice,
            unusedOldValue: 0,
            remainingDays: 0,
            currentTier: 'FREE',
            targetTier: targetPkg.tier,
        };
    }

    const curRank = TIER_RANKS[currentSub.tier] ?? 0;
    const targetRank = TIER_RANKS[targetPkg.tier ?? ''] ?? 0;

    // Trường hợp 2: Hạ cấp (targetRank < curRank) -> Không cho phép khi gói cũ còn hạn
    if (targetRank < curRank) {
        return {
            type: 'DOWNGRADE',
            isUpgrade: false,
            finalPrice,
            originalPrice: finalPrice,
            unusedOldValue: 0,
            remainingDays: 0,
            currentTier: currentSub.tier,
            targetTier: targetPkg.tier,
            message: 'Đã bao gồm trong gói của bạn (không thể xuống gói thấp hơn)',
        };
    }

    // Trường hợp 3: Cùng hạng gói -> Gia hạn
    if (targetRank === curRank) {
        return {
            type: 'EXTEND',
            isUpgrade: false,
            finalPrice,
            originalPrice: finalPrice,
            unusedOldValue: 0,
            remainingDays: 0,
            currentTier: currentSub.tier,
            targetTier: targetPkg.tier,
        };
    }

    // Trường hợp 4: Nâng cấp gói cao hơn (targetRank > curRank)
    const curDuration = Number(currentSub.duration_days) || 30;
    const targetDuration = Number(targetPkg.duration_days) || 30;

    // Ràng buộc chu kỳ: Phải chọn gói có chu kỳ >= chu kỳ đang sử dụng
    if (targetDuration < curDuration) {
        return {
            type: 'INVALID_CYCLE',
            isUpgrade: false,
            finalPrice,
            originalPrice: finalPrice,
            unusedOldValue: 0,
            remainingDays: 0,
            currentTier: currentSub.tier,
            targetTier: targetPkg.tier,
            message: `Chỉ được nâng cấp lên gói có chu kỳ từ ${curDuration} ngày trở lên`,
        };
    }

    // Tính toán số tiền bù trừ (Prorated Formula theo chuẩn docs/payment-subscription.md)
    let oldPrice = 0;
    let oldPkgName: string = currentSub.tier;
    if (currentSub.package_id) {
        const oldPkg = await getPackageById(currentSub.package_id);
        if (oldPkg && !oldPkg.is_trial) {
            oldPrice = calcFinalPrice(oldPkg);
            oldPkgName = oldPkg.name;
        }
    }

    const remainingMs = Math.max(0, new Date(currentSub.expires_at).getTime() - Date.now());
    const remainingDays = Math.max(0, remainingMs / (24 * 60 * 60 * 1000));
    const unusedOldValue = Math.round((oldPrice / curDuration) * remainingDays);

    const diffPrice = finalPrice - unusedOldValue;
    // Số tiền chênh lệch thanh toán tối thiểu 10.000 VNĐ theo chuẩn VietQR
    const upgradePrice = Math.max(10000, Math.round(diffPrice));

    return {
        type: 'UPGRADE',
        isUpgrade: true,
        finalPrice: upgradePrice,
        originalPrice: finalPrice,
        unusedOldValue,
        remainingDays: Math.ceil(remainingDays),
        currentTier: currentSub.tier,
        targetTier: targetPkg.tier,
        currentPackageName: oldPkgName,
    };
}

// ============================================================
// Packages (Tự động tích hợp Campaign Free Trial và lọc Trial đã dùng)
// ============================================================

export const getPackages = async (userId?: string) => {
    let activeCampaigns: any[] = [];
    try {
        activeCampaigns = await getActiveCampaigns();
    } catch (err) {
        console.error('[Campaign] Chưa thể tải active campaigns (vui lòng kiểm tra migration bảng subscription_campaigns):', err);
    }
    const packages = await getAllPackages();
    let subscriptions = packages.filter(p => p.package_type === 'SUBSCRIPTION');

    // Nếu user đã từng dùng trial HOẶC đang có gói trả phí hoạt động, ẩn gói trial chào mừng mặc định đi
    if (userId) {
        const [usedTrial, currentSub] = await Promise.all([
            hasUsedTrial(userId),
            getUserSubscription(userId),
        ]);
        const isPaidActive = Boolean(currentSub && currentSub.tier !== 'FREE' && currentSub.expires_at && new Date(currentSub.expires_at).getTime() > Date.now());
        if (usedTrial || isPaidActive) {
            subscriptions = subscriptions.filter(p => !p.is_trial);
        }
    }

    // Nếu có chiến dịch tặng Trial đang hoạt động, chèn vào đầu danh sách
    if (activeCampaigns.length > 0) {
        const camp = activeCampaigns[0];
        const campaignPkg: CreditPackage = {
            id: `campaign-${camp.id}`,
            name: camp.name,
            slug: `campaign-${camp.id}`,
            package_type: 'SUBSCRIPTION',
            tier: camp.tier,
            price_vnd: 0,
            price_usd: 0,
            coin_amount: 0,
            diamond_amount: 0,
            duration_days: camp.duration_days,
            sale_percent: 0,
            sale_ends_at: null,
            features: [
                `Trải nghiệm đầy đủ đặc quyền gói ${camp.tier}`,
                `Thời hạn quà tặng ${camp.duration_days} ngày`,
                'Sự kiện giới hạn dành cho tất cả thành viên',
            ],
            display_order: 0, // Đứng đầu tiên
            is_active: true,
            is_trial: true,
            campaign_id: camp.id,
        };

        subscriptions.unshift(campaignPkg);
    }

    return {
        subscription:   subscriptions,
        coin_packs:     packages.filter(p => p.package_type === 'COIN_PACK'),
        diamond_packs:  packages.filter(p => p.package_type === 'DIAMOND_PACK'),
        bundles:        packages.filter(p => p.package_type === 'BUNDLE'),
    };
};

// ============================================================
// My Subscription (dashboard)
// ============================================================

export const getMySubscription = async (userId: string) => {
    const [sub, vndBalance, trialUsed, todayTopup] = await Promise.all([
        getUserSubscription(userId),
        getVndBalance(userId),
        hasUsedTrial(userId),
        getTodayTopupVnd(userId),
    ]);

    // Lấy coin/diamond balance từ wallets
    const [walletRows] = await (pool as any).execute(
        `SELECT coin_balance, diamond_balance FROM wallets WHERE user_id = ?`,
        [userId]
    );
    const wallet = walletRows[0] ?? { coin_balance: 0, diamond_balance: 0 };

    return {
        tier:              sub ? sub.tier : 'FREE',
        packageId:         sub ? (sub as any).package_id : null,
        durationDays:      sub ? (sub as any).duration_days : null,
        startedAt:         sub ? sub.started_at : null,
        expiresAt:         sub ? sub.expires_at : null,
        autoRenew:         sub ? sub.auto_renew : false,
        emailReminder:     sub ? sub.email_reminder : true,
        coinBalance:       Number(wallet.coin_balance),
        diamondBalance:    Number(wallet.diamond_balance),
        walletBalanceVnd:  vndBalance,
        todayTopupVnd:     todayTopup,
        hasUsedTrial:      trialUsed,
    };
};

// ============================================================
// My Transactions (dashboard)
// ============================================================

export const getMyTransactions = async (userId: string) => {
    return getUserTransactions(userId, 30);
};

// ============================================================
// Patch subscription settings (auto_renew, email_reminder)
// ============================================================

export const patchSubscriptionSettings = async (
    userId: string,
    body: { auto_renew?: boolean; email_reminder?: boolean }
) => {
    // Nếu người dùng muốn BẬT tự động gia hạn, kiểm tra điều kiện gói hợp lệ
    if (body.auto_renew === true) {
        const sub = await getUserSubscription(userId);
        if (!sub) {
            throw new AppError('Bạn chưa đăng ký gói hội viên nào để bật tự động gia hạn', 400);
        }
        if (sub.tier === 'TRIAL') {
            throw new AppError('Gói dùng thử không áp dụng tính năng tự động gia hạn', 400);
        }
        // Kiểm tra thông tin gói cước trong credit_packages
        const pkg = await getPackageById((sub as any).package_id);
        if (pkg && (pkg.is_trial || pkg.price_vnd <= 0)) {
            throw new AppError('Gói dùng thử hoặc gói sự kiện miễn phí không áp dụng tính năng tự động gia hạn', 400);
        }
    }

    await updateSubscriptionSettings(userId, body.auto_renew, body.email_reminder);
    return { success: true };
};

// ============================================================
// Wallet Pay (mua gói bằng Ví LexiCore)
// ============================================================

export const payWithWallet = async (userId: string, packageId: string, voucherId?: string) => {
    const pkg = await getPackageById(packageId);
    if (!pkg) throw new AppError('Gói không tồn tại', 404);

    // Gói trial
    if (pkg.is_trial) {
        return activateTrialPlan(userId, pkg);
    }

    const pricing = await calculateSubscriptionPricing(userId, pkg);
    if (pricing.type === 'DOWNGRADE') {
        throw new AppError(pricing.message || 'Không thể hạ xuống gói thấp hơn gói hiện tại', 400);
    }
    if (pricing.type === 'INVALID_CYCLE') {
        throw new AppError(pricing.message || 'Chỉ có thể nâng cấp chu kỳ bằng hoặc dài hơn', 400);
    }

    const basePrice = pricing.finalPrice;
    if (basePrice === 0) throw new AppError('Giá trị gói thanh toán không hợp lệ', 400);

    const conn = await (pool as any).getConnection();
    try {
        await conn.beginTransaction();

        let finalPrice = basePrice;
        let appliedVoucher: { id: string; itemName: string; discountPercent: number; discountVnd: number } | null = null;

        if (voucherId) {
            if (pkg.id === 'pkg_wallet_topup' || pkg.slug === 'wallet-topup') {
                throw new AppError('Voucher không áp dụng cho giao dịch nạp tiền Ví LexiCore', 400);
            }
            let locked: Awaited<ReturnType<typeof lockAndValidateUserVoucher>>;
            try {
                locked = await lockAndValidateUserVoucher(conn, userId, voucherId, 'PAYMENT_VOUCHER');
            } catch (vErr: any) {
                throw toVoucherAppError(vErr) || vErr;
            }
            const discounted = computeDiscountedVnd(basePrice, locked.discountPercent);
            finalPrice = discounted.finalPrice;
            appliedVoucher = {
                id: locked.id,
                itemName: locked.itemName,
                discountPercent: locked.discountPercent,
                discountVnd: discounted.discountVnd,
            };
        }

        // Trừ tiền ví
        const ok = await deductWalletVnd(conn, userId, finalPrice);
        if (!ok) throw new AppError('Số dư Ví LexiCore không đủ để thanh toán', 400);

        // Tạo đơn thanh toán
        const orderId = uuidv4();
        const orderCode = await generateUniqueOrderCode();
        const walletTxnId = `WALLET_${orderId.slice(0, 8).toUpperCase()}`;

        if (appliedVoucher) {
            await markUserVoucherUsed(conn, appliedVoucher.id, orderId);
        }

        const metadataObj: Record<string, any> = {};
        if (pricing.isUpgrade) {
            metadataObj.isUpgrade = true;
            metadataObj.fromTier = pricing.currentTier;
            metadataObj.toTier = pricing.targetTier;
            metadataObj.unusedOldValue = pricing.unusedOldValue;
            metadataObj.remainingDays = pricing.remainingDays;
            metadataObj.originalPrice = pricing.originalPrice;
        }
        if (appliedVoucher) {
            metadataObj.voucherId = appliedVoucher.id;
            metadataObj.voucherName = appliedVoucher.itemName;
            metadataObj.voucherPercent = appliedVoucher.discountPercent;
            metadataObj.discountVnd = appliedVoucher.discountVnd;
            metadataObj.originalFinalPrice = basePrice;
        }
        const metadataJson = Object.keys(metadataObj).length > 0 ? JSON.stringify(metadataObj) : null;

        await conn.execute(
            `INSERT INTO payment_orders (id, user_id, package_id, amount_vnd, gateway, status, gateway_txn_id, payment_reference, metadata)
             VALUES (?, ?, ?, ?, 'WALLET', 'SUCCESS', ?, ?, ?)`,
            [orderId, userId, packageId, finalPrice, walletTxnId, orderCode, metadataJson]
        );

        // Cộng coin/diamond (nếu là topup pack)
        if (pkg.coin_amount > 0 || pkg.diamond_amount > 0) {
            await creditWalletAfterPurchase(conn, userId, pkg.coin_amount, pkg.diamond_amount);
        }

        // Kích hoạt subscription (nếu là gói hội viên)
        if (pkg.package_type === 'SUBSCRIPTION' && pkg.tier && pkg.duration_days) {
            await activateSubscription(conn, userId, packageId, pkg.tier as any, pkg.duration_days, pricing.isUpgrade);
        }

        await conn.commit();

        dispatchOrderSuccessEmail(orderId).catch((err) => {
            console.error('[Wallet Pay] Lỗi gửi email biên lai PDF:', err);
        });

        return {
            success: true,
            orderId,
            message: pricing.isUpgrade
                ? `Nâng cấp lên gói ${pkg.name} thành công qua Ví LexiCore!`
                : 'Thanh toán thành công qua Ví LexiCore!',
            coinEarned:    pkg.coin_amount,
            diamondEarned: pkg.diamond_amount,
            amountVnd:     finalPrice,
            isUpgrade:     pricing.isUpgrade,
            ...(appliedVoucher ? { voucherApplied: appliedVoucher } : {}),
        };
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
};

// ============================================================
// Activate Trial
// ============================================================

export const activateTrialPlan = async (userId: string, pkg: CreditPackage) => {
    const alreadyUsed = await hasUsedTrial(userId);
    if (alreadyUsed) throw new AppError('Bạn đã sử dụng gói dùng thử rồi', 400);
    if (!pkg.duration_days) throw new AppError('Gói dùng thử cấu hình chưa chính xác', 500);

    const currentSub = await getUserSubscription(userId);
    if (currentSub && currentSub.tier !== 'FREE' && currentSub.expires_at && new Date(currentSub.expires_at).getTime() > Date.now()) {
        throw new AppError(`Bạn đang sử dụng gói hội viên ${currentSub.tier}. Gói dùng thử chỉ áp dụng cho tài khoản Miễn phí.`, 400);
    }

    const conn = await (pool as any).getConnection();
    try {
        await conn.beginTransaction();

        // Tạo đơn với amount = 0
        // Lưu ý: PK là UUID nên insertId = 0, dùng generateUniqueOrderCode()
        const orderId = uuidv4();
        const trialOrderCode = await generateUniqueOrderCode();
        await conn.execute(
            `INSERT INTO payment_orders (id, user_id, package_id, amount_vnd, gateway, status, gateway_txn_id, payment_reference)
             VALUES (?, ?, ?, 0, 'MOCK', 'SUCCESS', ?, ?)`,
            [orderId, userId, pkg.id, `TRIAL_${orderId.slice(0, 8).toUpperCase()}`, trialOrderCode]
        );

        await activateSubscription(conn, userId, pkg.id, pkg.tier as any ?? 'PRO', pkg.duration_days);
        await markTrialUsed(conn, userId);

        await conn.commit();
        return {
            success: true,
            orderId,
            message: 'Kích hoạt gói dùng thử thành công! Chúc bạn học tốt.',
        };
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
};

// ============================================================
// Mock Payment (demo/test)
// ============================================================

export const initMockPayment = async (userId: string, packageId: string) => {
    const pkg = await getPackageById(packageId);
    if (!pkg) throw new AppError('Gói không tồn tại', 404);

    // Tự động hủy các đơn PENDING cũ của user trước khi tạo đơn mới
    await cancelPendingOrdersOfUser(userId);

    const finalPrice = calcFinalPrice(pkg);
    const orderId = await createPaymentOrder(userId, packageId, finalPrice, 'MOCK');

    return {
        orderId,
        packageName: pkg.name,
        amountVnd: finalPrice,
        gateway: 'MOCK',
        payUrl: `/api/payment/mock/confirm?orderId=${orderId}`,
    };
};

export const confirmMockPayment = async (userId: string, orderId: string) => {
    const [rows] = await (pool as any).execute(
        `SELECT po.*, cp.coin_amount, cp.diamond_amount, cp.package_type, cp.duration_days, cp.tier, cp.is_trial
         FROM payment_orders po
         JOIN credit_packages cp ON po.package_id = cp.id
         WHERE po.id = ? AND po.user_id = ? AND po.status = 'PENDING'`,
        [orderId, userId]
    );

    if (!rows || rows.length === 0) {
        throw new AppError('Đơn hàng không tồn tại hoặc đã được xử lý', 404);
    }

    const order = rows[0] as any;
    const conn = await (pool as any).getConnection();

    try {
        await conn.beginTransaction();

        await creditWalletAfterPurchase(conn, userId, order.coin_amount, order.diamond_amount);

        if (order.package_type === 'SUBSCRIPTION' && order.tier && order.duration_days) {
            await activateSubscription(conn, userId, order.package_id, order.tier, order.duration_days);
        }

        const mockTxnId = `MOCK_${uuidv4().slice(0, 8).toUpperCase()}`;
        await conn.execute(
            `UPDATE payment_orders SET status = 'SUCCESS', gateway_txn_id = ?, updated_at = NOW() WHERE id = ?`,
            [mockTxnId, orderId]
        );

        await conn.commit();
        return {
            success: true,
            message: 'Thanh toán thành công!',
            coinEarned:    order.coin_amount,
            diamondEarned: order.diamond_amount,
            txnId:         mockTxnId,
        };
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
};

// ============================================================
// SePay Integration (VietQR + Webhook)
// ============================================================

export const initSepayPayment = async (userId: string, packageId: string, voucherId?: string) => {
    const pkg = await getPackageById(packageId);
    if (!pkg) throw new AppError('Gói không tồn tại', 404);

    const pricing = await calculateSubscriptionPricing(userId, pkg);
    if (pricing.type === 'DOWNGRADE') {
        throw new AppError(pricing.message || 'Không thể hạ xuống gói thấp hơn gói hiện tại', 400);
    }
    if (pricing.type === 'INVALID_CYCLE') {
        throw new AppError(pricing.message || 'Chỉ có thể nâng cấp chu kỳ bằng hoặc dài hơn', 400);
    }

    const basePrice = pricing.finalPrice;
    if (basePrice <= 0) {
        throw new AppError('Gói miễn phí không cần thanh toán qua ngân hàng', 400);
    }

    let finalPrice = basePrice;
    let appliedVoucher: { id: string; itemName: string; discountPercent: number; discountVnd: number } | null = null;
    if (voucherId) {
        if (pkg.id === 'pkg_wallet_topup' || pkg.slug === 'wallet-topup') {
            throw new AppError('Voucher không áp dụng cho giao dịch nạp tiền Ví LexiCore', 400);
        }
        const activeVouchers = await getActiveUserVouchers(userId, 'PAYMENT_VOUCHER');
        const matched = activeVouchers.find((v) => v.id === voucherId);
        if (!matched) {
            throw new AppError('Voucher thanh toán không tồn tại hoặc đã hết hạn', 400);
        }
        const discounted = computeDiscountedVnd(basePrice, matched.discount_percent);
        finalPrice = discounted.finalPrice;
        appliedVoucher = {
            id: matched.id,
            itemName: matched.name,
            discountPercent: matched.discount_percent,
            discountVnd: discounted.discountVnd,
        };
    }

    // Tự động hủy các đơn PENDING cũ của user trước khi tạo đơn mới
    await cancelPendingOrdersOfUser(userId);

    // Tạo đơn với metadata ghi nhận nếu là đơn nâng cấp hoặc có Voucher
    const metadataObj: Record<string, any> = {};
    if (pricing.isUpgrade) {
        metadataObj.isUpgrade = true;
        metadataObj.fromTier = pricing.currentTier;
        metadataObj.toTier = pricing.targetTier;
        metadataObj.unusedOldValue = pricing.unusedOldValue;
        metadataObj.remainingDays = pricing.remainingDays;
        metadataObj.originalPrice = pricing.originalPrice;
    }
    if (appliedVoucher) {
        metadataObj.voucherId = appliedVoucher.id;
        metadataObj.voucherName = appliedVoucher.itemName;
        metadataObj.voucherPercent = appliedVoucher.discountPercent;
        metadataObj.discountVnd = appliedVoucher.discountVnd;
        metadataObj.originalFinalPrice = basePrice;
    }
    const metadata = Object.keys(metadataObj).length > 0 ? metadataObj : null;

    const orderId = await createPaymentOrder(userId, packageId, finalPrice, 'SEPAY', metadata);

    // Sinh order_code ngẫu nhiên, đảm bảo không trùng (ví dụ: LC583421)
    const orderCode = await generateUniqueOrderCode();
    await setOrderCode(orderId, orderCode);

    const bankCode    = process.env.SEPAY_BANK_CODE   || 'BIDV';
    const accNumber   = process.env.SEPAY_ACC_NUMBER  || '0000000000';
    const accName     = process.env.SEPAY_ACC_NAME    || 'LEXICORE';
    // BIDV yêu cầu dùng số tài khoản ảo (VA) thay vì số TK thật
    const qrAcc       = process.env.SEPAY_VA_NUMBER   || accNumber;

    // Dùng vietqr.app (cùng chuẩn mà SePay dashboard dùng), VA cho BIDV
    const qrUrl = `https://vietqr.app/img?bank=${bankCode}&acc=${qrAcc}&amount=${finalPrice}&des=${orderCode}&template=compact`;

    return {
        orderId,
        orderCode,
        amountVnd: finalPrice,
        originalAmountVnd: basePrice,
        bankCode,
        accountNumber: accNumber,
        accountName:   accName,
        qrUrl,
        isUpgrade: pricing.isUpgrade,
        pricingDetails: pricing,
        ...(appliedVoucher ? { voucherApplied: appliedVoucher } : {}),
    };
};

export const initWalletTopup = async (userId: string, amountVnd: number) => {
    if (!amountVnd || isNaN(amountVnd) || amountVnd < 10000) {
        throw new AppError('Số tiền nạp tối thiểu là 10.000 VNĐ', 400);
    }
    if (amountVnd > 50000000) {
        throw new AppError('Số tiền nạp tối đa mỗi lần là 50.000.000 VNĐ', 400);
    }

    // Tự động hủy các đơn PENDING cũ của user trước khi tạo đơn nạp mới
    await cancelPendingOrdersOfUser(userId);

    // Đảm bảo gói ảo pkg_wallet_topup tồn tại trong database
    const [existing] = await (pool as any).execute(
        `SELECT id FROM credit_packages WHERE slug = 'wallet-topup' OR id = 'pkg_wallet_topup' LIMIT 1`
    );
    let packageId = 'pkg_wallet_topup';
    if (!existing || existing.length === 0) {
        await (pool as any).execute(
            `INSERT INTO credit_packages (id, slug, name, package_type, price_vnd, price_usd, coin_amount, diamond_amount, display_order, is_trial, features, is_active)
             VALUES ('pkg_wallet_topup', 'wallet-topup', 'Nạp tiền Ví LexiCore', 'BUNDLE', 0, 0, 0, 0, 999, FALSE, '["Nạp tiền vào số dư Ví LexiCore"]', TRUE)`
        );
    } else {
        packageId = existing[0].id;
    }

    // Tạo đơn thanh toán, sau đó sinh order code duy nhất
    const orderId = await createPaymentOrder(userId, packageId, amountVnd, 'SEPAY');

    const orderCode = await generateUniqueOrderCode();
    await setOrderCode(orderId, orderCode);

    const bankCode    = process.env.SEPAY_BANK_CODE   || 'BIDV';
    const accNumber   = process.env.SEPAY_ACC_NUMBER  || '0000000000';
    const accName     = process.env.SEPAY_ACC_NAME    || 'LEXICORE';
    // BIDV yêu cầu dùng số tài khoản ảo (VA) thay vì số TK thật
    const qrAcc       = process.env.SEPAY_VA_NUMBER   || accNumber;

    // Dùng vietqr.app — cùng chuẩn mà SePay dashboard dùng, hỗ trợ VA cho BIDV
    const qrUrl = `https://vietqr.app/img?bank=${bankCode}&acc=${qrAcc}&amount=${amountVnd}&des=${orderCode}&template=compact`;

    return {
        orderId,
        orderCode,
        amountVnd,
        bankCode,
        accountNumber: accNumber,
        accountName:   accName,
        qrUrl,
        packageName: 'Nạp tiền Ví LexiCore',
        isWalletTopup: true,
    };
};

export interface SepayWebhookPayload {
    id: number;
    gateway: string;
    transactionDate: string;
    accountNumber: string;
    code: string | null;
    content: string;
    transferType: 'in' | 'out';
    transferAmount: number;
    accumulated: number;
    subAccount: string | null;
    referenceCode: string;
    description: string;
}

export const handleSepayWebhook = async (
    payload: SepayWebhookPayload,
    authorizationHeader?: string,
    options?: { isMockSimulation?: boolean }
) => {
    const isMockSim = Boolean(options?.isMockSimulation);
    // Log toàn bộ payload để debug (sẽ xoá sau khi xác nhận hoạt động đúng)
    console.log(`[SePay Webhook${isMockSim ? ' (MOCK)' : ''}] Nhận webhook. Header Authorization:`, authorizationHeader || '(không có)');
    console.log(`[SePay Webhook${isMockSim ? ' (MOCK)' : ''}] Payload:`, JSON.stringify(payload));

    // 1. Kiểm tra API Key nếu cấu hình trong .env
    const configuredApiKey = process.env.SEPAY_API_KEY;
    if (configuredApiKey) {
        const rawToken = authorizationHeader || '';
        const token = rawToken.replace(/^Apikey\s+/i, '').replace(/^Bearer\s+/i, '').trim();
        console.log('[SePay Webhook] API Key nhận được:', token ? token.slice(0, 8) + '...' : '(trống)');
        console.log('[SePay Webhook] API Key cấu hình:', configuredApiKey ? configuredApiKey.slice(0, 8) + '...' : '(chưa cấu hình)');
        if (token !== configuredApiKey) {
            console.error('[SePay Webhook] Xác thực thất bại! Key không khớp.');
            throw new AppError('Xác thực SePay webhook thất bại: API Key không hợp lệ', 401);
        }
        console.log('[SePay Webhook] Xác thực API Key thành công.');
    } else {
        console.warn('[SePay Webhook] CANH BAO: SEPAY_API_KEY chua duoc cau hinh, bo qua kiem tra xac thuc!');
    }

    // Chỉ xử lý giao dịch tiền vào (transferType = 'in')
    if (payload.transferType && payload.transferType !== 'in') {
        return { success: true, message: 'Bỏ qua giao dịch tiền ra' };
    }

    // 2. Hỗ trợ test webhook từ SePay Dashboard (khi admin bấm "Test Webhook" hoặc "Gửi thử")
    if (
        !isMockSim && (
            payload.id === 0 ||
            payload.code === 'TEST' ||
            payload.referenceCode === 'TEST123456' ||
            (payload.content && payload.content.toLowerCase().includes('test'))
        )
    ) {
        console.log('[SePay Webhook] Nhận được tín hiệu Test Webhook từ SePay Dashboard. Trả về 200 OK.');
        return { success: true, message: 'Test webhook thành công!' };
    }

    // 3. Bóc tách paymentReference từ code hoặc content
    let matchRef = payload.code ? payload.code.trim().toUpperCase() : null;
    if (matchRef && !matchRef.startsWith('LC') && /^\d+$/.test(matchRef)) {
        matchRef = `LC${matchRef}`;
    }
    if (!matchRef && payload.content) {
        const match = payload.content.match(/LC\d+/i);
        if (match) {
            matchRef = match[0].toUpperCase();
        }
    }

    if (!matchRef) {
        console.warn('[SePay Webhook] Không tìm thấy mã tham chiếu trong nội dung:', payload.content);
        return { success: false, message: 'Không tìm thấy mã tham chiếu' };
    }

    // 3. Tìm order trong database
    const order = await getOrderByReference(matchRef);
    if (!order) {
        console.warn(`[SePay Webhook] Không tìm thấy đơn hàng với mã tham chiếu: ${matchRef}`);
        return { success: false, message: 'Đơn hàng không tồn tại' };
    }

    // 4. Idempotency Check: Nếu đơn đã thành công trước đó thì return success ngay (tránh kích hoạt 2 lần)
    if (order.status === 'SUCCESS') {
        console.log(`[SePay Webhook] Đơn hàng ${order.id} (${matchRef}) đã được xử lý trước đó.`);
        return { success: true, message: 'Đơn hàng đã được xử lý' };
    }

    // 5. Kiểm tra số tiền chuyển có khớp hoặc đủ với giá trị đơn hàng
    if (Number(payload.transferAmount) < Number(order.amount_vnd)) {
        console.warn(
            `[SePay Webhook] Số tiền không đủ: chuyển ${payload.transferAmount}, yêu cầu ${order.amount_vnd}`
        );
        return { success: false, message: 'Số tiền thanh toán chưa đủ' };
    }

    // 6. ACID Transaction xử lý kích hoạt gói hoặc cộng coin/diamond
    const conn = await (pool as any).getConnection();
    try {
        await conn.beginTransaction();

        const [lockRows] = await conn.execute(
            `SELECT status FROM payment_orders WHERE id = ? FOR UPDATE`,
            [order.id]
        );
        if (lockRows?.[0]?.status === 'SUCCESS') {
            await conn.commit();
            return { success: true, message: 'Đơn hàng đã được xử lý' };
        }

        const gatewayTxnId = payload.referenceCode || String(payload.id);
        const targetGateway = isMockSim ? 'MOCK' : 'SEPAY';
        await conn.execute(
            `UPDATE payment_orders 
             SET status = 'SUCCESS', 
                 gateway = ?,
                 gateway_txn_id = ?, 
                 gateway_response = ?,
                 updated_at = NOW() 
             WHERE id = ?`,
            [targetGateway, gatewayTxnId, JSON.stringify(payload), order.id]
        );

        const isWalletTopup =
            order.package_id === 'pkg_wallet_topup' ||
            order.slug === 'wallet-topup' ||
            (order.package_name && String(order.package_name).includes('Ví LexiCore'));

        if (isWalletTopup) {
            // Nạp tiền thẳng vào số dư Ví LexiCore (vnd_balance)
            await topupWalletVnd(conn, order.user_id, Number(order.amount_vnd));
            console.log(`[SePay Webhook] Đã nạp thành công ${order.amount_vnd} VNĐ vào Ví LexiCore của user ${order.user_id}`);
        } else {
            let parsedMeta: any = null;
            try {
                if (order.metadata) {
                    parsedMeta = typeof order.metadata === 'string' ? JSON.parse(order.metadata) : order.metadata;
                }
            } catch { }

            if (parsedMeta?.voucherId) {
                await markUserVoucherUsed(conn, String(parsedMeta.voucherId), order.id);
            }

            // Kích hoạt subscription nếu là gói SUBSCRIPTION
            if (order.package_type === 'SUBSCRIPTION' && order.tier && order.duration_days) {
                const isUpgrade = Boolean(parsedMeta?.isUpgrade);

                await activateSubscription(
                    conn,
                    order.user_id,
                    order.package_id,
                    order.tier,
                    order.duration_days,
                    isUpgrade
                );
            }

            // Cộng coin / diamond nếu là topup pack
            if (order.coin_amount > 0 || order.diamond_amount > 0) {
                await creditWalletAfterPurchase(
                    conn,
                    order.user_id,
                    order.coin_amount,
                    order.diamond_amount
                );
            }
        }

        // Tạo thông báo in-app
        const notifId = uuidv4();
        const notifTitle = isWalletTopup ? 'Nạp tiền ví thành công' : 'Thanh toán thành công';
        const notifBody = isWalletTopup
            ? `Bạn đã nạp thành công ${Number(order.amount_vnd).toLocaleString('vi-VN')} VNĐ vào Ví LexiCore!`
            : `Giao dịch thanh toán gói ${order.package_name} qua chuyển khoản đã hoàn tất thành công!`;

        await conn.execute(
            `INSERT INTO notifications (id, user_id, type, title, body)
             VALUES (?, ?, 'payment', ?, ?)`,
            [notifId, order.user_id, notifTitle, notifBody]
        );

        await conn.commit();
        console.log(`[SePay Webhook] Kích hoạt thành công đơn hàng ${order.id} (${matchRef})!`);

        // Gửi email xác nhận giao dịch kèm file Hóa đơn PDF cho mọi đơn thành công (Subscription, Coin/Diamond, Nạp ví)
        dispatchOrderSuccessEmail(order.id).catch((err) => {
            console.error('[SePay Webhook] Lỗi gửi email biên lai PDF:', err);
        });

        return {
            success: true,
            message: 'Kích hoạt đơn hàng thành công',
            orderId: order.id,
            coinEarned: order.coin_amount,
            diamondEarned: order.diamond_amount,
        };
    } catch (err) {
        await conn.rollback();
        console.error('[SePay Webhook] Lỗi khi xử lý transaction:', err);
        throw err;
    } finally {
        conn.release();
    }
};

/**
 * Giả lập tín hiệu SePay Webhook dành riêng cho Admin kiểm thử luồng thanh toán
 * mà không cần chuyển tiền thật (vẫn đi trọn vẹn qua handleSepayWebhook, chỉ lưu gateway = 'MOCK').
 */
export const simulateSepayMockForOrder = async (adminUserId: string, orderId: string) => {
    const [rows] = await (pool as any).execute(
        `SELECT id, user_id, amount_vnd, payment_reference, status
         FROM payment_orders
         WHERE id = ? OR payment_reference = ?
         LIMIT 1`,
        [orderId, orderId]
    );
    const order = rows?.[0];
    if (!order) {
        throw new AppError('Không tìm thấy đơn hàng để giả lập thanh toán', 404);
    }
    if (order.status === 'SUCCESS') {
        return { success: true, message: 'Đơn hàng đã được kích hoạt trước đó', orderId: order.id };
    }
    if (order.status !== 'PENDING') {
        throw new AppError(`Đơn hàng đang ở trạng thái ${order.status}, không thể giả lập thanh toán`, 400);
    }

    let orderCode = order.payment_reference as string | null;
    if (!orderCode) {
        orderCode = await generateUniqueOrderCode();
        await setOrderCode(order.id, orderCode);
    }

    const simulatedPayload: SepayWebhookPayload = {
        id: Date.now(),
        gateway: 'BIDV_MOCK',
        transactionDate: new Date().toISOString().replace('T', ' ').slice(0, 19),
        accountNumber: process.env.SEPAY_VA_NUMBER || process.env.SEPAY_ACC_NUMBER || '0000000000',
        code: orderCode,
        content: `MOCK SEPAY ${orderCode}`,
        transferType: 'in',
        transferAmount: Number(order.amount_vnd),
        accumulated: Number(order.amount_vnd),
        subAccount: null,
        referenceCode: `MOCK_SEPAY_${uuidv4().slice(0, 8).toUpperCase()}`,
        description: `Giả lập chuyển khoản VietQR Admin (${adminUserId})`,
    };

    const configuredApiKey = process.env.SEPAY_API_KEY;
    const authHeader = configuredApiKey ? `Apikey ${configuredApiKey}` : undefined;

    return handleSepayWebhook(simulatedPayload, authHeader, { isMockSimulation: true });
};

// ============================================================
// Huỷ đơn PENDING do user chủ động yêu cầu
// ============================================================

export const cancelMyPendingOrder = async (userId: string, orderId: string) => {
    const cancelled = await cancelSinglePendingOrder(orderId, userId);
    if (!cancelled) {
        throw new AppError('Không tìm thấy đơn hàng hoặc đơn không ở trạng thái chờ thanh toán', 404);
    }
    return { success: true, message: 'Đã huỷ đơn hàng thành công' };
};

// ============================================================
// Kiểm tra trạng thái đơn hàng (dùng cho polling ở frontend)
// ============================================================

export const checkOrderStatus = async (userId: string, orderId: string) => {
    const result = await getOrderStatus(orderId);
    if (!result) throw new AppError('Đơn hàng không tồn tại', 404);
    return result;
};

// ============================================================
// Orders
// ============================================================

export const getMyOrders = async (userId: string) => {
    return getUserOrders(userId, 20);
};

/**
 * Gửi email xác nhận giao dịch kèm file Hóa đơn PDF đính kèm cho bất kỳ đơn hàng thành công nào
 * (SePay VietQR, Ví LexiCore, Auto-Renew, hoặc Admin duyệt thủ công).
 */
export const dispatchOrderSuccessEmail = async (
    orderId: string,
    opts?: { expiresAt?: string }
): Promise<void> => {
    const invoice = await getInvoiceByOrderId(orderId);
    if (!invoice || !invoice.customer_email || Number(invoice.amount_vnd) <= 0) return;

    const actualAmountVnd = Number(invoice.amount_vnd);
    const discountMeta = extractOrderDiscountMeta(invoice.metadata, actualAmountVnd);
    const orderCode = invoice.payment_reference || `LC${String(invoice.order_id).slice(0, 6).toUpperCase()}`;
    const originalAmountVnd =
        discountMeta.discountVnd > 0 && discountMeta.originalAmountVnd
            ? discountMeta.originalAmountVnd
            : actualAmountVnd;
    const voucherLabel =
        discountMeta.discountVnd > 0
            ? discountMeta.voucherPercent
                ? `${discountMeta.voucherName || 'Voucher Thanh Toán'} (-${discountMeta.voucherPercent}%)`
                : (discountMeta.voucherName || 'Voucher Thanh Toán')
            : null;

    let resolvedExpiresAt = opts?.expiresAt;
    if (!resolvedExpiresAt && invoice.package_type === 'SUBSCRIPTION') {
        try {
            const sub = await getUserSubscription(String(invoice.user_id));
            if (sub?.expires_at) {
                resolvedExpiresAt = new Date(sub.expires_at).toISOString();
            }
        } catch {
            // Bỏ qua nếu không truy vấn được ngày hết hạn
        }
        if (!resolvedExpiresAt && Number(invoice.duration_days || 0) > 0) {
            resolvedExpiresAt = new Date(Date.now() + Number(invoice.duration_days) * 86400 * 1000).toISOString();
        }
    }

    const baseGatewayLabel = formatPaymentGatewayLabel(invoice.gateway);
    const paymentMethod = discountMeta.isAutoRenew
        ? `${baseGatewayLabel} (Gia hạn tự động)`
        : baseGatewayLabel;

    await sendSubscriptionSuccessEmail({
        toEmail: String(invoice.customer_email),
        fullName: String(invoice.customer_name || 'Học viên'),
        packageName: String(invoice.package_name || 'Nạp tiền Ví LexiCore'),
        orderCode,
        amountVnd: actualAmountVnd,
        originalAmountVnd,
        discountVnd: discountMeta.discountVnd,
        voucherLabel,
        paymentMethod,
        date: new Date(invoice.created_at).toLocaleString('vi-VN'),
        durationDays: invoice.package_type === 'SUBSCRIPTION' ? Number(invoice.duration_days || 0) : undefined,
        expiresAt: resolvedExpiresAt,
        isAutoRenew: discountMeta.isAutoRenew,
    });
};

// ============================================================
// Invoice (Hóa đơn điện tử)
// ============================================================

export const getInvoiceData = async (userId: string, orderId: string, isAdmin: boolean = false) => {
    const invoice = await getInvoiceByOrderId(orderId);
    if (!invoice) {
        throw new AppError('Hóa đơn không tồn tại', 404);
    }
    if (!isAdmin && String(invoice.user_id) !== String(userId)) {
        throw new AppError('Bạn không có quyền truy cập hóa đơn này', 403);
    }
    const actualAmountVnd = Number(invoice.amount_vnd);
    const discountMeta = extractOrderDiscountMeta(invoice.metadata, actualAmountVnd);
    const unitPriceVnd =
        discountMeta.discountVnd > 0 && discountMeta.originalAmountVnd
            ? discountMeta.originalAmountVnd
            : actualAmountVnd;
    const voucherLabel =
        discountMeta.discountVnd > 0
            ? discountMeta.voucherPercent
                ? `${discountMeta.voucherName || 'Voucher Thanh Toán'} (-${discountMeta.voucherPercent}%)`
                : (discountMeta.voucherName || 'Voucher Thanh Toán')
            : null;

    return {
        invoiceNumber: `Invoice_${invoice.payment_reference || invoice.order_id.slice(0, 8).toUpperCase()}`,
        orderId: invoice.order_id,
        orderCode: invoice.payment_reference || `LC${invoice.order_id.slice(0, 6).toUpperCase()}`,
        date: new Date(invoice.created_at).toLocaleString('vi-VN'),
        updatedAt: invoice.updated_at ? new Date(invoice.updated_at).toLocaleString('vi-VN') : undefined,
        amountVnd: actualAmountVnd,
        originalAmountVnd: unitPriceVnd,
        discountVnd: discountMeta.discountVnd,
        voucherName: discountMeta.voucherName,
        voucherPercent: discountMeta.voucherPercent,
        voucherLabel,
        isAutoRenew: discountMeta.isAutoRenew,
        status: invoice.status === 'SUCCESS' ? 'PAID' : invoice.status,
        rawStatus: invoice.status,
        gateway: invoice.gateway,
        gatewayTxnId: invoice.gateway_txn_id || null,
        paymentMethod: formatPaymentGatewayLabel(invoice.gateway),
        seller: {
            companyName: 'CÔNG TY CỔ PHẦN CÔNG NGHỆ LEXICORE',
            taxCode: '52300055_52300054',
            address: 'LexiCore Tower, phường Tân Hưng, TP. HCM',
            email: 'support@lexicore.site',
            hotline: '52300055 52300044',
            website: 'https://lexicore.site',
        },
        customer: {
            name: invoice.customer_name || 'Học viên LexiCore',
            email: invoice.customer_email || 'hocvien@lexicore.site',
        },
        item: {
            name: invoice.package_name || 'Nạp tiền Ví LexiCore',
            quantity: 1,
            unitPriceVnd,
            discountVnd: discountMeta.discountVnd,
            totalVnd: actualAmountVnd,
        },
    };
};

// ============================================================
// Payment Announcements (Tab Thông tin trong SubscriptionModal)
// ============================================================

export type PaymentAnnouncementType = 'INFO' | 'SALE' | 'NEW_FEATURE' | 'POLICY';

export interface PaymentAnnouncementDTO {
    id: string;
    title: string;
    content: string;
    type: PaymentAnnouncementType;
    starts_at: string | null;
    ends_at: string | null;
    created_at: string;
}

export const getActivePaymentAnnouncements = async (): Promise<PaymentAnnouncementDTO[]> => {
    try {
        const [rows] = await pool.execute<any[]>(
            `SELECT id, title, content, type, starts_at, ends_at, created_at
             FROM payment_announcements
             WHERE is_active = TRUE
               AND (starts_at IS NULL OR starts_at <= NOW())
               AND (ends_at IS NULL OR ends_at >= NOW())
             ORDER BY FIELD(type, 'NEW_FEATURE', 'SALE', 'INFO', 'POLICY'), created_at DESC
             LIMIT 20`
        );
        return (rows || []).map((r) => ({
            id: r.id,
            title: r.title,
            content: r.content,
            type: r.type as PaymentAnnouncementType,
            starts_at: r.starts_at ? new Date(r.starts_at).toISOString() : null,
            ends_at: r.ends_at ? new Date(r.ends_at).toISOString() : null,
            created_at: new Date(r.created_at).toISOString(),
        }));
    } catch {
        return [];
    }
};
