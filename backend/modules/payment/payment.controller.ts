import { Request, Response, NextFunction } from 'express';
import {
    getPackages,
    getMySubscription,
    getMyTransactions,
    patchSubscriptionSettings,
    payWithWallet,
    activateTrialPlan,
    initMockPayment,
    confirmMockPayment,
    initSepayPayment,
    initWalletTopup,
    handleSepayWebhook,
    simulateSepayMockForOrder,
    getMyOrders,
    checkOrderStatus,
    cancelMyPendingOrder,
    claimCampaignGift,
    claimRewardCampaign,
    getActiveRewardCampaigns,
    getInvoiceData,
    getActivePaymentAnnouncements,
    getMyCheckoutVouchers,
} from './payment.service';
import { getPackageById } from './payment.repository';
import { getUserClaimedRewardCampaignIds } from './campaign.repository';

// --- Packages -----------------------------------------------------------------

// GET /api/payment/packages
export const listPackages = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = (req as any).user?.id as string | undefined;
        const data = await getPackages(userId);
        res.json({ success: true, data });
    } catch (err) { next(err); }
};

// GET /api/payment/announcements
export const listPaymentAnnouncements = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const data = await getActivePaymentAnnouncements();
        res.json({ success: true, data });
    } catch (err) { next(err); }
};

// --- My Subscription ----------------------------------------------------------

// GET /api/payment/my-subscription
export const mySubscription = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = (req as any).user.id as string;
        const data   = await getMySubscription(userId);
        res.json({ success: true, data });
    } catch (err) { next(err); }
};

// PATCH /api/payment/my-subscription
export const patchSubscription = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = (req as any).user.id as string;
        const { auto_renew, email_reminder } = req.body as {
            auto_renew?: boolean;
            email_reminder?: boolean;
        };
        const data = await patchSubscriptionSettings(userId, { auto_renew, email_reminder });
        res.json({ success: true, data });
    } catch (err) { next(err); }
};

// --- My Transactions ---------------------------------------------------------

// GET /api/payment/my-transactions
export const myTransactions = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = (req as any).user.id as string;
        const data   = await getMyTransactions(userId);
        res.json({ success: true, data });
    } catch (err) { next(err); }
};

// --- Wallet Pay --------------------------------------------------------------

// GET /api/payment/my-vouchers
export const myCheckoutVouchers = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = (req as any).user.id as string;
        const data = await getMyCheckoutVouchers(userId);
        res.json({ success: true, data });
    } catch (err) { next(err); }
};

// POST /api/payment/wallet/pay
export const walletPay = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId    = (req as any).user.id as string;
        const { packageId, voucherId } = req.body as { packageId: string; voucherId?: string };
        if (!packageId) {
            res.status(400).json({ success: false, message: 'Mã gói (packageId) là bắt buộc' });
            return;
        }
        const data = await payWithWallet(userId, packageId, voucherId);
        res.json({ success: true, data });
    } catch (err) { next(err); }
};

// POST /api/payment/wallet/topup
export const walletTopup = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = (req as any).user.id as string;
        const { amountVnd } = req.body as { amountVnd: number };
        if (!amountVnd || typeof amountVnd !== 'number') {
            res.status(400).json({ success: false, message: 'Số tiền nạp (amountVnd) là bắt buộc và phải là số hợp lệ' });
            return;
        }
        const data = await initWalletTopup(userId, amountVnd);
        res.json({ success: true, data });
    } catch (err) { next(err); }
};

// --- Trial -------------------------------------------------------------------

// POST /api/payment/trial/activate
export const activateTrial = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = (req as any).user.id as string;
        // Tìm gói trial trong DB
        const { packageId } = req.body as { packageId?: string };
        if (!packageId) {
            res.status(400).json({ success: false, message: 'Mã gói (packageId) là bắt buộc' });
            return;
        }
        const pkg = await getPackageById(packageId);
        if (!pkg || !pkg.is_trial) {
            res.status(404).json({ success: false, message: 'Gói dùng thử không tồn tại' });
            return;
        }
        const data = await activateTrialPlan(userId, pkg);
        res.json({ success: true, data });
    } catch (err) { next(err); }
};

// --- Mock Payment -------------------------------------------------------------

// POST /api/payment/mock/init
export const initMock = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId    = (req as any).user.id as string;
        const { packageId } = req.body as { packageId: string };
        if (!packageId) {
            res.status(400).json({ success: false, message: 'Mã gói (packageId) là bắt buộc' });
            return;
        }
        const result = await initMockPayment(userId, packageId);
        res.json({ success: true, data: result });
    } catch (err) { next(err); }
};

// POST /api/payment/mock/confirm
export const confirmMock = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId  = (req as any).user.id as string;
        const orderId = (req.query.orderId || req.body.orderId) as string;
        if (!orderId) {
            res.status(400).json({ success: false, message: 'Mã đơn hàng (orderId) là bắt buộc' });
            return;
        }
        const result = await confirmMockPayment(userId, orderId);
        res.json({ success: true, data: result });
    } catch (err) { next(err); }
};

// --- SePay -------------------------------------------------------------------

// POST /api/payment/sepay/init
export const initSepay = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = (req as any).user.id as string;
        const { packageId, voucherId } = req.body as { packageId: string; voucherId?: string };
        if (!packageId) {
            res.status(400).json({ success: false, message: 'Mã gói (packageId) là bắt buộc' });
            return;
        }
        const result = await initSepayPayment(userId, packageId, voucherId);
        res.json({ success: true, data: result });
    } catch (err) { next(err); }
};

// POST /api/payment/sepay/webhook (SePay server-to-server IPN)
export const sepayWebhook = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const payload = req.body;
        const authHeader = req.headers['authorization'];
        const result = await handleSepayWebhook(payload, authHeader);
        res.json(result);
    } catch (err) { next(err); }
};

// POST /api/payment/sepay/mock-webhook (Chỉ Admin dùng để giả lập luồng SePay hoàn chỉnh không tốn tiền thật)
export const mockSepayWebhook = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const adminUserId = (req as any).user.id as string;
        const { orderId } = req.body as { orderId?: string };
        if (!orderId) {
            res.status(400).json({ success: false, message: 'Mã đơn hàng (orderId) là bắt buộc' });
            return;
        }
        const result = await simulateSepayMockForOrder(adminUserId, orderId);
        res.json(result);
    } catch (err) { next(err); }
};

// --- Orders ------------------------------------------------------------------

// GET /api/payment/orders
export const myOrders = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = (req as any).user.id as string;
        const orders = await getMyOrders(userId);
        res.json({ success: true, data: orders });
    } catch (err) { next(err); }
};

// GET /api/payment/order-status/:orderId
export const orderStatus = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId  = (req as any).user.id as string;
        const orderId = req.params.orderId as string;
        if (!orderId) {
            res.status(400).json({ success: false, message: 'Mã đơn hàng (orderId) là bắt buộc' });
            return;
        }
        const data = await checkOrderStatus(userId, orderId);
        res.json({ success: true, data });
    } catch (err) { next(err); }
};

// --- Campaign Claim ----------------------------------------------------------

// POST /api/payment/campaign/claim
export const claimCampaign = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = (req as any).user.id as string;
        const { campaignId } = req.body as { campaignId: string };
        if (!campaignId) {
            res.status(400).json({ success: false, message: 'campaignId là bắt buộc' });
            return;
        }
        const result = await claimCampaignGift(userId, campaignId);
        res.json(result);
    } catch (err) { next(err); }
};

// --- Invoice ------------------------------------------------------------------

// GET /api/payment/invoice/:orderId
export const getInvoice = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId  = (req as any).user.id as string;
        const isAdmin = String((req as any).user?.role || '').toLowerCase() === 'admin';
        const orderId = req.params.orderId as string;
        if (!orderId) {
            res.status(400).json({ success: false, message: 'orderId là bắt buộc' });
            return;
        }
        const data = await getInvoiceData(userId, orderId, isAdmin);
        res.json({ success: true, data });
    } catch (err) { next(err); }
};

// --- Cancel Pending Order (do user chủ động huỷ) ------------------------------

// DELETE /api/payment/order/:orderId
export const cancelOrder = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId  = (req as any).user.id as string;
        const orderId = Array.isArray(req.params.orderId) ? req.params.orderId[0] : req.params.orderId;
        if (!orderId) {
            res.status(400).json({ success: false, message: 'orderId là bắt buộc' });
            return;
        }
        const result = await cancelMyPendingOrder(userId, orderId);
        res.json(result);
    } catch (err) { next(err); }
};

// --- Reward Campaigns (Coin / Diamond / Item) ---------------------------------
// GET /api/payment/reward-campaigns/active
export const listActiveRewardCampaigns = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = req.user?.id;
        const campaigns = await getActiveRewardCampaigns();
        const claimedSet = userId
            ? new Set(await getUserClaimedRewardCampaignIds(userId))
            : new Set<string>();
        const data = campaigns.map((c) => ({
            ...c,
            claimed: claimedSet.has(c.id),
        }));
        res.json({ success: true, data });
    } catch (err) { next(err); }
};

// POST /api/payment/reward-campaign/claim
export const claimReward = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = (req as any).user.id as string;
        const { campaignId } = req.body as { campaignId: string };
        if (!campaignId) {
            res.status(400).json({ success: false, message: 'campaignId là bắt buộc' });
            return;
        }
        const result = await claimRewardCampaign(userId, campaignId);
        res.json(result);
    } catch (err) { next(err); }
};
