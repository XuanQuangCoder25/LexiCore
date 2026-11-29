import type { LucideIcon } from "lucide-react";
import {
  CircleDollarSign,
  Crown,
  Flame,
  Image as ImageIcon,
  Package,
  Shield,
  ShieldCheck,
  Star,
  Ticket,
  TrendingUp,
  Zap,
} from "lucide-react";

export type ItemCategoryKey = "all" | "avatar" | "cover" | "boosters" | "vouchers";

export interface ItemTypeMeta {
  icon: LucideIcon;
  category: Exclude<ItemCategoryKey, "all">;
  label: string;
  adminLabel: string;
  badgeClass: string;
  hint?: string;
}

export const ITEM_TYPE_BADGE_CLASS =
  "inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border whitespace-nowrap";

export const STORE_FILTER_CATEGORIES: { value: ItemCategoryKey; label: string; adminLabel: string }[] = [
  { value: "all", label: "All Items", adminLabel: "Tất cả" },
  { value: "avatar", label: "Avatar", adminLabel: "Avatar" },
  { value: "cover", label: "Cover", adminLabel: "Ảnh bìa" },
  { value: "boosters", label: "Boosters", adminLabel: "Boosters" },
  { value: "vouchers", label: "Vouchers", adminLabel: "Voucher" },
];

export const ITEM_TYPE_META: Record<string, ItemTypeMeta> = {
  AVATAR: {
    icon: Shield,
    category: "avatar",
    label: "Avatar",
    adminLabel: "Avatar",
    badgeClass: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25",
  },
  COVER_PHOTO: {
    icon: ImageIcon,
    category: "cover",
    label: "Ảnh bìa",
    adminLabel: "Ảnh bìa",
    badgeClass: "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25",
  },
  STREAK_FREEZE: {
    icon: ShieldCheck,
    category: "boosters",
    label: "Bảo vệ chuỗi",
    adminLabel: "Đóng băng chuỗi",
    badgeClass: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/25",
    hint: "Tự động đóng băng 1 ngày lỡ học khi đang bật.",
  },
  STREAK_RESTORE: {
    icon: Flame,
    category: "boosters",
    label: "Khôi phục chuỗi",
    adminLabel: "Khôi phục chuỗi",
    badgeClass: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25",
    hint: "Dùng trong 48 giờ sau khi đứt chuỗi để nối lại chuỗi cũ (+ chuỗi hiện tại).",
  },
  EXP_BOOSTER: {
    icon: Zap,
    category: "boosters",
    label: "Booster EXP",
    adminLabel: "Bình x2 EXP",
    badgeClass: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25",
    hint: "Áp dụng nhân đôi EXP cho 1 trận Arena kế tiếp.",
  },
  COIN_BOOSTER: {
    icon: CircleDollarSign,
    category: "boosters",
    label: "Booster Coin",
    adminLabel: "Bình x2 Coin",
    badgeClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    hint: "Áp dụng nhân đôi LexiCoin cho 1 trận Arena kế tiếp.",
  },
  RANK_BOOST: {
    icon: TrendingUp,
    category: "boosters",
    label: "Booster Rank",
    adminLabel: "Tăng tốc Rank",
    badgeClass: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
    hint: "Nhân đôi RP & LP nếu thắng trận Rank tiếp theo.",
  },
  RANK_SHIELD: {
    icon: Shield,
    category: "boosters",
    label: "Khiên Rank",
    adminLabel: "Khiên bảo vệ Rank",
    badgeClass: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25",
    hint: "Không bị trừ RP/LP hoặc tụt hạng khi thua 1 trận Rank.",
  },
  MYSTERY_BOX: {
    icon: Package,
    category: "boosters",
    label: "Rương bí ẩn",
    adminLabel: "Rương bí ẩn",
    badgeClass: "bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/25",
    hint: "Mở 1 lần/ngày. Cuối tuần tăng tỉ lệ rơi vật phẩm hiếm!",
  },
  SHOP_VOUCHER: {
    icon: Ticket,
    category: "vouchers",
    label: "Voucher Shop",
    adminLabel: "Voucher Cửa hàng",
    badgeClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    hint: "Giảm giá Coin hoặc Kim cương khi mua vật phẩm trong Reward Store.",
  },
  PAYMENT_VOUCHER: {
    icon: Crown,
    category: "vouchers",
    label: "Voucher Thanh Toán",
    adminLabel: "Voucher Thanh toán VNĐ",
    badgeClass: "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25",
    hint: "Giảm giá VNĐ khi đăng ký/nâng cấp gói Hội viên hoặc nạp Coin/Diamond (tự động áp dụng khi Auto-Renew).",
  },
};

export function getItemTypeMeta(type: string): ItemTypeMeta {
  return (
    ITEM_TYPE_META[type] ?? {
      icon: Star,
      category: "boosters",
      label: "Vật phẩm",
      adminLabel: type || "Vật phẩm",
      badgeClass: "bg-secondary text-secondary-foreground border-border",
    }
  );
}
