import { AppError } from '../../errors/AppError';
import {
    getActiveItems,
    findItemById,
    getUserInventory,
    purchaseItem,
    equipItemInDb,
    useOrToggleItemInDb,
} from './economy-repository';

export const getStoreItems = async (userId: string) => {
    return await getActiveItems(userId);
};

export const getInventory = async (userId: string) => {
    return await getUserInventory(userId);
};

export const buyItem = async (userId: string, itemId: string, voucherId?: string) => {
    const item = await findItemById(itemId);

    if (!item) {
        throw new AppError('Vật phẩm không tồn tại.', 404);
    }
    if (!item.is_active) {
        throw new AppError('Vật phẩm này hiện không còn được bán.', 400);
    }

    try {
        const result = await purchaseItem(userId, item, voucherId);
        return {
            message: result.mysteryReward
                ? `Mở Rương Bí Ẩn thành công! Bạn nhận được "${result.mysteryReward.name}".`
                : `Mua thành công vật phẩm "${item.name}"!`,
            chargedPrice: result.chargedPrice,
            originalPrice: result.originalPrice,
            ...(result.voucherApplied ? { voucherApplied: result.voucherApplied } : {}),
            ...(result.grantedVoucher ? { grantedVoucher: result.grantedVoucher } : {}),
            ...(result.mysteryReward ? { mysteryReward: result.mysteryReward } : {}),
        };
    } catch (error: any) {
        if (error.message === 'INSUFFICIENT_BALANCE') {
            const unitName = item.price_type === 'DIAMOND' ? 'kim cương' : 'xu';
            throw new AppError(`Số ${unitName} trong ví không đủ để mua vật phẩm này.`, 400);
        }
        if (error.message === 'ALREADY_OWNED') {
            throw new AppError('Bạn đã sở hữu vật phẩm này rồi, không thể mua thêm.', 400);
        }
        if (error.message === 'LEVEL_TOO_LOW') {
            throw new AppError(`Bạn cần đạt cấp ${item.required_level || 1} để mua vật phẩm này.`, 400);
        }
        if (error.message === 'MYSTERY_BOX_DAILY_LIMIT') {
            throw new AppError('Bạn đã mở Rương Bí Ẩn hôm nay rồi. Hãy quay lại vào ngày mai!', 400);
        }
        if (error.message === 'MYSTERY_BOX_EMPTY_POOL') {
            throw new AppError('Hiện chưa có vật phẩm Booster nào hoạt động trong kho phần thưởng.', 400);
        }
        if (error.message === 'VOUCHER_NOT_APPLICABLE') {
            throw new AppError('Voucher Cửa hàng không áp dụng khi mua Voucher khác hoặc Rương Bí Ẩn.', 400);
        }
        if (error.message === 'VOUCHER_NOT_FOUND') {
            throw new AppError('Voucher không tồn tại hoặc không thuộc sở hữu của bạn.', 404);
        }
        if (error.message === 'VOUCHER_INVALID_TYPE') {
            throw new AppError('Voucher này chỉ dùng cho thanh toán gói hội viên/nạp VNĐ, không dùng trong Store.', 400);
        }
        if (error.message === 'VOUCHER_USED') {
            throw new AppError('Voucher này đã được sử dụng rồi.', 400);
        }
        if (error.message === 'VOUCHER_EXPIRED') {
            throw new AppError('Voucher này đã hết hạn sử dụng.', 400);
        }
        if (error.message === 'VOUCHER_SCHEMA_MISSING') {
            throw new AppError('Cơ sở dữ liệu chưa cập nhật bảng Voucher. Vui lòng chạy migration_vouchers.sql.', 400);
        }
        throw error;
    }
};

export const equipItem = async (userId: string, itemId: string) => {
    try {
        await equipItemInDb(userId, itemId);
        return { message: 'Trang bị thành công!' };
    } catch (error: any) {
        if (error.message === 'NOT_OWNED') {
            throw new AppError('Bạn chưa sở hữu vật phẩm này.', 400);
        }
        if (error.message === 'NOT_FOUND') {
            throw new AppError('Vật phẩm không tồn tại.', 404);
        }
        if (error.message === 'NOT_EQUIPPABLE') {
            throw new AppError('Vật phẩm này không thể trang bị.', 400);
        }
        throw error;
    }
};

export const useOrToggleItem = async (userId: string, itemId: string) => {
    try {
        return await useOrToggleItemInDb(userId, itemId);
    } catch (error: any) {
        if (error.message === 'NOT_FOUND') {
            throw new AppError('Vật phẩm không tồn tại.', 404);
        }
        if (error.message === 'NOT_OWNED') {
            throw new AppError('Bạn chưa sở hữu vật phẩm này hoặc đã dùng hết.', 400);
        }
        if (error.message === 'NO_LOST_STREAK') {
            throw new AppError('Bạn chưa bị mất chuỗi ngày học nào để khôi phục.', 400);
        }
        if (error.message === 'RESTORE_WINDOW_EXPIRED') {
            throw new AppError('Đã quá thời hạn 48 giờ để khôi phục chuỗi ngày học trước đó.', 400);
        }
        if (error.message === 'STREAK_STILL_PROTECTED') {
            throw new AppError('Chuỗi học của bạn đang được Đóng băng chuỗi hoặc gói ELITE bảo vệ, chưa bị mất!', 400);
        }
        if (error.message === 'NOT_USABLE') {
            throw new AppError('Vật phẩm này không hỗ trợ kích hoạt.', 400);
        }
        throw error;
    }
};
