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

const STREAK_BADGE_CLASS = "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/25";
const ARENA_BADGE_CLASS = "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25";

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
    label: "Cover",
    adminLabel: "Ảnh bìa",
    badgeClass: "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25",
  },
  STREAK_FREEZE: {
    icon: ShieldCheck,
    category: "boosters",
    label: "Streak",
    adminLabel: "Đóng băng chuỗi",
    badgeClass: STREAK_BADGE_CLASS,
    hint: "Tự động đóng băng 1 ngày lỡ học khi đang bật.",
  },
  STREAK_RESTORE: {
    icon: Flame,
    category: "boosters",
    label: "Streak",
    adminLabel: "Khôi phục chuỗi",
    badgeClass: STREAK_BADGE_CLASS,
    hint: "Dùng trong 48 giờ sau khi đứt chuỗi để nối lại chuỗi cũ (+ chuỗi hiện tại).",
  },
  EXP_BOOSTER: {
    icon: Zap,
    category: "boosters",
    label: "Arena",
    adminLabel: "Bình x2 EXP",
    badgeClass: ARENA_BADGE_CLASS,
    hint: "Áp dụng nhân đôi EXP cho 1 trận Arena kế tiếp.",
  },
  COIN_BOOSTER: {
    icon: CircleDollarSign,
    category: "boosters",
    label: "Arena",
    adminLabel: "Bình x2 Coin",
    badgeClass: ARENA_BADGE_CLASS,
    hint: "Áp dụng nhân đôi LexiCoin cho 1 trận Arena kế tiếp.",
  },
  RANK_BOOST: {
    icon: TrendingUp,
    category: "boosters",
    label: "Arena",
    adminLabel: "Tăng tốc Rank",
    badgeClass: ARENA_BADGE_CLASS,
    hint: "Nhân đôi RP & LP nếu thắng trận Rank tiếp theo.",
  },
  RANK_SHIELD: {
    icon: Shield,
    category: "boosters",
    label: "Arena",
    adminLabel: "Khiên bảo vệ Rank",
    badgeClass: ARENA_BADGE_CLASS,
    hint: "Không bị trừ RP/LP hoặc tụt hạng khi thua 1 trận Rank.",
  },
  MYSTERY_BOX: {
    icon: Package,
    category: "boosters",
    label: "Mystery",
    adminLabel: "Rương bí ẩn",
    badgeClass: "bg-slate-900/90 text-amber-300 border-amber-500/45 dark:bg-slate-900 dark:text-amber-300 dark:border-amber-400/45",
    hint: "Mở 1 lần/ngày. Cuối tuần tăng tỉ lệ rơi vật phẩm hiếm!",
  },
  SHOP_VOUCHER: {
    icon: Ticket,
    category: "vouchers",
    label: "Voucher Shop",
    adminLabel: "Voucher Shop",
    badgeClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    hint: "Giảm giá Coin hoặc Kim cương khi mua vật phẩm trong Reward Store.",
  },
  PAYMENT_VOUCHER: {
    icon: Crown,
    category: "vouchers",
    label: "Voucher Payment",
    adminLabel: "Voucher Payment",
    badgeClass: "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25",
    hint: "Giảm giá VNĐ khi đăng ký/nâng cấp gói Hội viên hoặc nạp Coin/Diamond (tự động áp dụng khi Auto-Renew).",
  },
};

export function getItemTypeMeta(type: string): ItemTypeMeta {
  return (
    ITEM_TYPE_META[type] ?? {
      icon: Star,
      category: "boosters",
      label: "Item",
      adminLabel: type || "Vật phẩm",
      badgeClass: "bg-secondary text-secondary-foreground border-border",
    }
  );
}
