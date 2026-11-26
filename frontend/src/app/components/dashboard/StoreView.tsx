import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import confetti from "canvas-confetti";
import { Card, CardContent } from "../ui/card";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Separator } from "../ui/separator";
import {
  CircleDollarSign,
  Gem,
  ShoppingBag,
  Shield,
  ShieldCheck,
  Flame,
  Star,
  CheckCircle2,
  Lock,
  Store,
  Loader2,
  Image as ImageIcon,
  Zap,
  TrendingUp,
  Package,
  Sparkles,
  Power,
  RotateCcw,
} from "lucide-react";
import { optimizeImageUrl } from "../../services/arena-service";
import { StoreShimmerGrid } from "./store/StoreEffects";
import {
  emitStreakUpdate,
  formatRestoreCountdown,
  type StreakStatusInfo,
} from "../../utils/streakHelper";

interface StoreItem {
  id: string;
  name: string;
  description: string;
  price: number;
  price_type?: "COIN" | "DIAMOND" | string;
  type: string;
  required_level?: number;
  is_owned?: boolean | number;
  owned_quantity?: number;
  is_item_active?: boolean | number;
  purchased_today?: boolean;
  is_weekend?: boolean;
  image_url?: string;
}

interface InventoryItem {
  id: string;
  name: string;
  description: string;
  type: string;
  quantity: number;
  is_active?: boolean | number;
  image_url?: string;
}

interface MysteryReward {
  id: string;
  name: string;
  type: string;
  description: string | null;
  image_url: string | null;
  rarity: "RARE" | "COMMON";
  isWeekend: boolean;
}

interface CategoryItem {
  value: string;
  label: string;
}

const CATEGORIES: CategoryItem[] = [
  { value: "all", label: "All Items" },
  { value: "avatar", label: "Avatar" },
  { value: "cover", label: "Cover" },
  { value: "boosters", label: "Boosters" },
];

const PERMANENT_ITEM_TYPES = new Set(["AVATAR", "COVER_PHOTO", "THEME"]);
const TOGGLEABLE_BOOSTER_TYPES = new Set([
  "STREAK_FREEZE",
  "EXP_BOOSTER",
  "COIN_BOOSTER",
  "RANK_BOOST",
  "RANK_SHIELD",
]);

// Map type từ DB sang icon, category lọc và nhãn hiển thị bên dưới ảnh
const typeConfig: Record<
  string,
  {
    icon: React.ComponentType<{ className?: string }>;
    category: string;
    label: string;
    badgeClass: string;
    hint?: string;
  }
> = {
  AVATAR: {
    icon: Shield,
    category: "avatar",
    label: "Avatar",
    badgeClass: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25",
  },
  COVER_PHOTO: {
    icon: ImageIcon,
    category: "cover",
    label: "Ảnh bìa",
    badgeClass: "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25",
  },
  STREAK_FREEZE: {
    icon: ShieldCheck,
    category: "boosters",
    label: "Bảo vệ chuỗi",
    badgeClass: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/25",
    hint: "Tự động đóng băng 1 ngày lỡ học khi đang bật.",
  },
  STREAK_RESTORE: {
    icon: Flame,
    category: "boosters",
    label: "Khôi phục chuỗi",
    badgeClass: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25",
    hint: "Dùng trong 48 giờ sau khi đứt chuỗi để nối lại chuỗi cũ (+ chuỗi hiện tại).",
  },
  EXP_BOOSTER: {
    icon: Zap,
    category: "boosters",
    label: "Booster EXP",
    badgeClass: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25",
    hint: "Áp dụng nhân đôi EXP cho 1 trận Arena kế tiếp.",
  },
  COIN_BOOSTER: {
    icon: CircleDollarSign,
    category: "boosters",
    label: "Booster Coin",
    badgeClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    hint: "Áp dụng nhân đôi LexiCoin cho 1 trận Arena kế tiếp.",
  },
  RANK_BOOST: {
    icon: TrendingUp,
    category: "boosters",
    label: "Booster Rank",
    badgeClass: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
    hint: "Nhân đôi RP & LP nếu thắng trận Rank tiếp theo.",
  },
  RANK_SHIELD: {
    icon: Shield,
    category: "boosters",
    label: "Khiên Rank",
    badgeClass: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25",
    hint: "Không bị trừ RP/LP hoặc tụt hạng khi thua 1 trận Rank.",
  },
  MYSTERY_BOX: {
    icon: Package,
    category: "boosters",
    label: "Rương bí ẩn",
    badgeClass: "bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/25",
    hint: "Mở 1 lần/ngày. Cuối tuần tăng tỉ lệ rơi vật phẩm hiếm!",
  },
};

const API_BASE = "";

function getTypeMeta(type: string) {
  return (
    typeConfig[type] ?? {
      icon: Star,
      category: "boosters",
      label: "Vật phẩm",
      badgeClass: "bg-secondary text-secondary-foreground border-border",
    }
  );
}

function CategoryUnderlineTabs({
  value,
  onChange,
  layoutId,
}: {
  value: string;
  onChange: (next: string) => void;
  layoutId: string;
}) {
  return (
    <div className="flex items-center gap-1 border-b overflow-x-auto">
      {CATEGORIES.map((cat) => {
        const isSelected = value === cat.value;
        return (
          <button
            key={cat.value}
            type="button"
            onClick={() => onChange(cat.value)}
            className={`relative px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors ${
              isSelected
                ? "text-primary"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {cat.label}
            {isSelected && (
              <motion.span
                layoutId={layoutId}
                className="absolute bottom-0 inset-x-2 h-0.5 rounded-full bg-primary"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface StoreViewProps {
  initialMainTab?: "store" | "inventory";
  initialCategory?: string;
  navNonce?: number;
}

export function StoreView({
  initialMainTab,
  initialCategory,
  navNonce = 0,
}: StoreViewProps = {}) {
  const [balance, setBalance] = useState<number>(0);
  const [diamondBalance, setDiamondBalance] = useState<number>(0);
  const [userLevel, setUserLevel] = useState<number>(1);
  const [equippedAvatar, setEquippedAvatar] = useState<string | null>(null);
  const [equippedCover, setEquippedCover] = useState<string | null>(null);
  const [storeItems, setStoreItems] = useState<StoreItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [streakInfo, setStreakInfo] = useState<StreakStatusInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState(false);
  const [usingItemId, setUsingItemId] = useState<string | null>(null);
  const [confirmItem, setConfirmItem] = useState<StoreItem | null>(null);
  const [mysteryReward, setMysteryReward] = useState<MysteryReward | null>(null);
  const [purchaseSuccess, setPurchaseSuccess] = useState<string | null>(null);
  const [activeMainTab, setActiveMainTab] = useState<"store" | "inventory">(initialMainTab || "store");
  const [activeCategory, setActiveCategory] = useState(initialCategory || "all");
  const [activeInventoryCategory, setActiveInventoryCategory] = useState(initialCategory || "all");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (navNonce <= 0) return;
    if (initialMainTab) setActiveMainTab(initialMainTab);
    if (initialCategory) {
      if (initialMainTab === "inventory") {
        setActiveInventoryCategory(initialCategory);
      } else {
        setActiveCategory(initialCategory);
      }
    }
  }, [navNonce, initialMainTab, initialCategory]);

  // Lấy danh sách cửa hàng + số dư ví + túi đồ
  const fetchAll = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      const [itemsRes, meRes, inventoryRes] = await Promise.all([
        fetch(`${API_BASE}/api/store/items`, { credentials: "include" }),
        fetch(`${API_BASE}/api/auth/me`, { credentials: "include" }),
        fetch(`${API_BASE}/api/store/inventory`, { credentials: "include" }),
      ]);
      const items = await itemsRes.json();
      const me = await meRes.json();
      const inv = await inventoryRes.json();
      const nextCoin = Number(me?.coin_balance ?? 0);
      const nextDiamond = Number(me?.diamond_balance ?? 0);
      const nextStreakInfo: StreakStatusInfo | null = me?.streak_info ?? null;

      setStoreItems(Array.isArray(items) ? items : []);
      setBalance(nextCoin);
      setDiamondBalance(nextDiamond);
      setUserLevel(Number(me?.level ?? 1));
      setEquippedAvatar(me?.avatar_url ?? null);
      setEquippedCover(me?.cover_url ?? null);
      setInventory(Array.isArray(inv) ? inv : []);
      setStreakInfo(nextStreakInfo);

      return { coinBalance: nextCoin, diamondBalance: nextDiamond, streakInfo: nextStreakInfo };
    } catch {
      setErrorMsg("Không thể tải dữ liệu. Vui lòng thử lại.");
      return null;
    } finally {
      if (showLoader) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const firePurchaseConfetti = (isDiamondOrRare: boolean) => {
    try {
      confetti({
        particleCount: 72,
        spread: 68,
        origin: { y: 0.62 },
        colors: isDiamondOrRare
          ? ["#d946ef", "#f472b6", "#fbbf24", "#e879f9"]
          : ["#fbbf24", "#f59e0b", "#fcd34d", "#10b981"],
        disableForReducedMotion: true,
      });
    } catch {
      // Bỏ qua nếu môi trường không hỗ trợ canvas
    }
  };

  const handleBuy = async (item: StoreItem) => {
    const isDiamond = String(item.price_type || "COIN").toUpperCase() === "DIAMOND";
    setBuying(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/store/buy/${item.id}`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "Mua hàng thất bại.");
      } else {
        setConfirmItem(null);

        if (data.mysteryReward) {
          const reward: MysteryReward = data.mysteryReward;
          setMysteryReward(reward);
          firePurchaseConfetti(reward.rarity === "RARE");
        } else {
          setPurchaseSuccess(data.message || `Mua thành công "${item.name}"!`);
          firePurchaseConfetti(isDiamond);
          setTimeout(() => setPurchaseSuccess(null), 4000);
        }

        const refreshed = await fetchAll(false);
        if (refreshed) {
          window.dispatchEvent(
            new CustomEvent("wallet-balance-change", {
              detail: {
                ...(isDiamond
                  ? { diamondBalance: refreshed.diamondBalance }
                  : { coinBalance: refreshed.coinBalance }),
                ...(refreshed.streakInfo ? { streakInfo: refreshed.streakInfo, streak: refreshed.streakInfo.displayStreak } : {}),
              },
            })
          );
        }
      }
    } catch {
      setErrorMsg("Lỗi kết nối, vui lòng thử lại.");
    } finally {
      setBuying(false);
    }
  };

  const handleEquip = async (item: InventoryItem) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/store/equip/${item.id}`, {
        method: "POST",
        credentials: "include",
      });
      if (res.ok) {
        setPurchaseSuccess(`Đã trang bị "${item.name}" thành công!`);
        await fetchAll(false);
        setTimeout(() => setPurchaseSuccess(null), 3500);
      } else {
        const data = await res.json();
        setErrorMsg(data.message || "Không thể trang bị.");
      }
    } catch {
      setErrorMsg("Lỗi kết nối khi trang bị.");
    }
  };

  const handleUseOrToggleItem = async (item: InventoryItem) => {
    if (usingItemId) return;
    setUsingItemId(item.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/store/use/${item.id}`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setPurchaseSuccess(data.message || "Cập nhật vật phẩm thành công!");
        if (data.action === "restored") {
          firePurchaseConfetti(true);
        }
        if (data.streakInfo) {
          setStreakInfo(data.streakInfo);
          emitStreakUpdate(data.streakInfo);
        } else if (typeof data.restoredStreak === "number") {
          window.dispatchEvent(
            new CustomEvent("wallet-balance-change", {
              detail: { streak: data.restoredStreak },
            })
          );
        }
        await fetchAll(false);
        setTimeout(() => setPurchaseSuccess(null), 4000);
      } else {
        setErrorMsg(data.message || "Không thể sử dụng vật phẩm này.");
      }
    } catch {
      setErrorMsg("Lỗi kết nối khi kích hoạt vật phẩm.");
    } finally {
      setUsingItemId(null);
    }
  };

  const ownedItemIds = new Set(inventory.map((i) => i.id));
  const filteredStore = storeItems.filter((item) => {
    const cat = getTypeMeta(item.type).category;
    return activeCategory === "all" || cat === activeCategory;
  });

  const filteredInventory = inventory.filter((item) => {
    const cat = getTypeMeta(item.type).category;
    return activeInventoryCategory === "all" || cat === activeInventoryCategory;
  });

  if (loading) {
    return <StoreShimmerGrid count={8} />;
  }

  return (
    <div className="space-y-6">
      {/* Header gọn gàng (số dư Coin & Kim cương đã hiển thị trên Header chính toàn cục) */}
      <div>
        <h1 className="text-3xl font-bold">Reward Store</h1>
        <p className="text-muted-foreground">Spend your earned coins and diamonds on exclusive items</p>
      </div>

      <AnimatePresence>
        {purchaseSuccess && (
          <motion.div
            key="purchase-success-banner"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <p className="text-sm font-medium">{purchaseSuccess}</p>
            </div>
            {activeMainTab === "store" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setActiveMainTab("inventory")}
                className="h-7 rounded-lg text-xs border-emerald-500/40 bg-background/80 hover:bg-background"
              >
                Xem túi đồ
              </Button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {errorMsg && (
        <div className="flex items-center gap-2 p-3 rounded-lg border border-destructive bg-destructive/10">
          <p className="text-sm font-medium text-destructive">{errorMsg}</p>
        </div>
      )}

      <Tabs
        value={activeMainTab}
        onValueChange={(val) => setActiveMainTab(val as "store" | "inventory")}
      >
        <TabsList>
          <TabsTrigger value="store">
            <Store className="h-4 w-4 mr-2" />
            Store
          </TabsTrigger>
          <TabsTrigger value="inventory">
            <ShoppingBag className="h-4 w-4 mr-2" />
            My Items ({inventory.length})
          </TabsTrigger>
        </TabsList>

        {/* STORE TAB */}
        <TabsContent value="store" className="space-y-5 mt-4">
          <CategoryUnderlineTabs
            value={activeCategory}
            onChange={setActiveCategory}
            layoutId="store-category-underline"
          />

          {filteredStore.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">Chưa có vật phẩm nào trong danh mục này.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredStore.map((item, idx) => {
                const meta = getTypeMeta(item.type);
                const Icon = meta.icon;
                const isPermanent = PERMANENT_ITEM_TYPES.has(item.type);
                const owned = item.is_owned || item.is_owned === 1 || ownedItemIds.has(item.id);
                const isPermanentOwned = isPermanent && Boolean(owned);
                const isMysteryBox = item.type === "MYSTERY_BOX";
                const isMysteryOpenedToday = isMysteryBox && Boolean(item.purchased_today);
                const ownedQty = Number(item.owned_quantity || 0);

                const isDiamond = String(item.price_type || "COIN").toUpperCase() === "DIAMOND";
                const currentCurrencyBalance = isDiamond ? diamondBalance : balance;
                const canAfford = currentCurrencyBalance >= item.price;
                const reqLevel = Number(item.required_level || 1);
                const meetsLevel = userLevel >= reqLevel;

                return (
                  <motion.div
                    key={`${activeCategory}-${item.id}`}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.24,
                      delay: Math.min(idx * 0.05, 0.4),
                      ease: "easeOut",
                    }}
                    whileHover={{ y: -4 }}
                    className="h-full"
                  >
                    <Card className="relative h-full hover:shadow-lg transition-shadow duration-200">
                      <CardContent className="p-4 flex flex-col h-full">
                        {/* Image container hoàn toàn thoáng, không đè chữ/badge lên ảnh */}
                        <div
                          className={`rounded-2xl bg-secondary/30 border flex items-center justify-center overflow-hidden shrink-0 mb-3 group mx-auto ${
                            item.type === "COVER_PHOTO" ? "w-full aspect-video" : "aspect-square w-40 max-w-[85%]"
                          }`}
                        >
                          {item.image_url ? (
                            <img
                              src={optimizeImageUrl(item.image_url, {
                                width: item.type === "COVER_PHOTO" ? 440 : 220,
                                aspectRatio: item.type === "COVER_PHOTO" ? "16:9" : "1:1",
                              })}
                              alt={item.name}
                              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                            />
                          ) : (
                            <Icon className="h-10 w-10 text-muted-foreground/30" />
                          )}
                        </div>

                        {/* Text details + Pill phân loại đặt dưới ảnh */}
                        <div className="text-center flex-1 flex flex-col items-center">
                          <div className="flex flex-wrap items-center justify-center gap-1.5 mb-1.5">
                            <span className={`inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${meta.badgeClass}`}>
                              {meta.label}
                            </span>
                            {!isPermanent && ownedQty > 0 && (
                              <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border">
                                Đang có: {ownedQty}
                              </span>
                            )}
                            {isMysteryBox && item.is_weekend && (
                              <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                                Rate hiếm Cuối tuần
                              </span>
                            )}
                          </div>
                          <p className="font-semibold leading-tight">{item.name}</p>
                          <p className="text-xs text-muted-foreground mt-1">{item.description}</p>
                          {reqLevel > 1 && (
                            <p
                              className={`text-[11px] font-semibold mt-1.5 ${
                                meetsLevel ? "text-muted-foreground" : "text-amber-600 dark:text-amber-400"
                              }`}
                            >
                              Yêu cầu cấp {reqLevel}
                            </p>
                          )}
                        </div>

                        {/* Footer: Chỉ hiển thị 1 loại tiền tệ (Coin hoặc Kim cương) */}
                        <div className="flex items-center justify-between mt-4 pt-3 border-t">
                          <div className="flex items-center gap-1.5 pl-1">
                            {isDiamond ? (
                              <Gem className="h-4 w-4 text-fuchsia-500 shrink-0" />
                            ) : (
                              <CircleDollarSign className="h-4 w-4 text-emerald-600 shrink-0" />
                            )}
                            <span
                              className={`text-sm font-bold tabular-nums ${
                                isDiamond ? "text-fuchsia-600 dark:text-fuchsia-400" : "text-foreground"
                              }`}
                            >
                              {item.price.toLocaleString("vi-VN")}
                            </span>
                          </div>

                          {isPermanentOwned ? (
                            <Button variant="secondary" size="sm" disabled className="h-8 rounded-full px-4 text-xs">
                              Đã sở hữu
                            </Button>
                          ) : isMysteryOpenedToday ? (
                            <Button variant="secondary" size="sm" disabled className="h-8 rounded-full px-3 text-xs">
                              Đã mở hôm nay
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              className={`h-8 rounded-full px-4 text-xs text-white font-semibold shadow-sm ${
                                isDiamond
                                  ? "bg-fuchsia-600 hover:bg-fuchsia-700"
                                  : "bg-emerald-500 hover:bg-emerald-600"
                              }`}
                              disabled={!canAfford || !meetsLevel}
                              onClick={() => {
                                setErrorMsg(null);
                                setConfirmItem(item);
                              }}
                            >
                              {(!meetsLevel || !canAfford) && <Lock className="h-3 w-3 mr-1" />}
                              {!meetsLevel
                                ? `Cấp ${reqLevel}`
                                : canAfford
                                  ? (isMysteryBox ? "Mở rương" : "Buy Now")
                                  : isDiamond
                                    ? "Thiếu kim cương"
                                    : "Thiếu xu"}
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* INVENTORY TAB */}
        <TabsContent value="inventory" className="space-y-5 mt-4">
          <CategoryUnderlineTabs
            value={activeInventoryCategory}
            onChange={setActiveInventoryCategory}
            layoutId="inventory-category-underline"
          />

          {inventory.length === 0 ? (
            <div className="text-center py-12">
              <Store className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
              <p className="font-medium">No items yet</p>
              <p className="text-sm text-muted-foreground">Purchase items from the store to see them here</p>
            </div>
          ) : filteredInventory.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              Bạn chưa sở hữu vật phẩm nào trong danh mục này.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredInventory.map((item, idx) => {
                const meta = getTypeMeta(item.type);
                const Icon = meta.icon;
                const isEquipped =
                  (item.type === "AVATAR" && item.image_url === equippedAvatar) ||
                  (item.type === "COVER_PHOTO" && item.image_url === equippedCover);
                const isToggleBooster = TOGGLEABLE_BOOSTER_TYPES.has(item.type);
                const isBoosterActive = isToggleBooster && Boolean(item.is_active);
                const isStreakRestore = item.type === "STREAK_RESTORE";
                const isBusy = usingItemId === item.id;

                return (
                  <motion.div
                    key={`${activeInventoryCategory}-${item.id}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, delay: Math.min(idx * 0.04, 0.35) }}
                    whileHover={{ y: -3 }}
                  >
                    <Card
                      className={`transition-shadow duration-200 hover:shadow-md h-full ${
                        isEquipped || isBoosterActive
                          ? "border-emerald-500/45 bg-emerald-500/5"
                          : ""
                      }`}
                    >
                      <CardContent className="p-4 flex flex-col justify-between gap-3 h-full">
                        <div className="flex items-center gap-3.5">
                          <div
                            className={`rounded-lg bg-secondary/30 border flex items-center justify-center shrink-0 overflow-hidden ${
                              item.type === "COVER_PHOTO" ? "aspect-video h-14" : "aspect-square h-14"
                            }`}
                          >
                            {item.image_url ? (
                              <img
                                src={optimizeImageUrl(item.image_url, {
                                  width: item.type === "COVER_PHOTO" ? 220 : 120,
                                  aspectRatio: item.type === "COVER_PHOTO" ? "16:9" : "1:1",
                                })}
                                alt={item.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Icon className="h-6 w-6 text-muted-foreground/50" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <span className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded border mb-1 ${meta.badgeClass}`}>
                              {meta.label}
                            </span>
                            <p className="font-medium truncate leading-tight">{item.name}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">Số lượng: {item.quantity}</p>
                          </div>
                          <div className="shrink-0 ml-auto pl-1">
                            {(item.type === "AVATAR" || item.type === "COVER_PHOTO") &&
                              (isEquipped ? (
                                <Button variant="secondary" size="sm" disabled className="h-8 rounded-full px-3.5 text-xs font-semibold">
                                  Đang dùng
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  className="h-8 rounded-full px-4 text-xs bg-emerald-500 hover:bg-emerald-600 text-white font-semibold shadow-sm"
                                  onClick={() => handleEquip(item)}
                                >
                                  Trang bị
                                </Button>
                              ))}

                            {isToggleBooster && (
                              <Button
                                size="sm"
                                variant={isBoosterActive ? "default" : "outline"}
                                disabled={isBusy}
                                onClick={() => handleUseOrToggleItem(item)}
                                className={`h-8 rounded-full px-3.5 text-xs font-semibold gap-1.5 ${
                                  isBoosterActive
                                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                                    : ""
                                }`}
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Power className="h-3.5 w-3.5" />
                                )}
                                {isBoosterActive ? "Đang bật" : "Kích hoạt"}
                              </Button>
                            )}

                            {isStreakRestore && (
                              <Button
                                size="sm"
                                disabled={isBusy || !streakInfo?.canRestore}
                                onClick={() => handleUseOrToggleItem(item)}
                                title={
                                  streakInfo?.canRestore
                                    ? `Khôi phục thành ${streakInfo.projectedRestoredStreak} ngày`
                                    : "Chưa có chuỗi bị đứt trong hạn 48 giờ"
                                }
                                className="h-8 rounded-full px-3.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white gap-1.5"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <RotateCcw className="h-3.5 w-3.5" />
                                )}
                                Sử dụng
                              </Button>
                            )}
                          </div>
                        </div>
                        {isStreakRestore ? (
                          streakInfo?.canRestore ? (
                            <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400 border-t pt-2">
                              Đang trong hạn 48h: Có thể khôi phục chuỗi {streakInfo.restorableStreak} ngày thành{" "}
                              <span className="font-bold">{streakInfo.projectedRestoredStreak} ngày</span> (còn{" "}
                              {formatRestoreCountdown(streakInfo.restoreExpiresAt)}).
                            </p>
                          ) : (
                            <p className="text-[11px] text-muted-foreground border-t pt-2">
                              {meta.hint} Hiện chưa có chuỗi bị đứt cần khôi phục.
                            </p>
                          )
                        ) : (
                          meta.hint && (
                            <p className="text-[11px] text-muted-foreground border-t pt-2">{meta.hint}</p>
                          )
                        )}
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Purchase Confirmation Dialog */}
      <Dialog
        open={confirmItem !== null}
        onOpenChange={() => {
          setConfirmItem(null);
          setErrorMsg(null);
        }}
      >
        <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Confirm Purchase</DialogTitle>
          </DialogHeader>
          {confirmItem && (() => {
            const isDiamond = String(confirmItem.price_type || "COIN").toUpperCase() === "DIAMOND";
            const currentBal = isDiamond ? diamondBalance : balance;
            const meta = getTypeMeta(confirmItem.type);
            const Icon = meta.icon;

            return (
              <div className="space-y-4">
                <div className="rounded-2xl border bg-muted/40 p-4 flex flex-col items-center gap-3">
                  <div
                    className={`rounded-xl bg-background border flex items-center justify-center overflow-hidden shadow-sm ${
                      confirmItem.type === "COVER_PHOTO"
                        ? "w-full aspect-video"
                        : confirmItem.type === "AVATAR"
                          ? "w-44 h-44 aspect-square"
                          : "w-24 h-24 rounded-2xl"
                    }`}
                  >
                    {confirmItem.image_url ? (
                      <img
                        src={optimizeImageUrl(confirmItem.image_url, {
                          width: confirmItem.type === "COVER_PHOTO" ? 640 : 400,
                          aspectRatio: confirmItem.type === "COVER_PHOTO" ? "16:9" : "1:1",
                        })}
                        alt={confirmItem.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Icon className="h-10 w-10 text-muted-foreground" />
                    )}
                  </div>

                  <div className="text-center space-y-1">
                    <span className={`inline-block text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                    <p className="font-bold text-lg leading-snug">{confirmItem.name}</p>
                    <p className="text-xs text-muted-foreground max-w-xs mx-auto">{confirmItem.description}</p>
                  </div>
                </div>

                <Separator />

                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Số dư hiện tại</span>
                    <div className="flex items-center gap-1.5">
                      {isDiamond ? (
                        <Gem className="h-4 w-4 text-fuchsia-500" />
                      ) : (
                        <CircleDollarSign className="h-4 w-4 text-emerald-600" />
                      )}
                      <span className="font-medium tabular-nums">{currentBal.toLocaleString("vi-VN")}</span>
                    </div>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Giá vật phẩm</span>
                    <div className="flex items-center gap-1.5">
                      {isDiamond ? (
                        <Gem className="h-4 w-4 text-fuchsia-500" />
                      ) : (
                        <CircleDollarSign className="h-4 w-4 text-emerald-600" />
                      )}
                      <span className="font-medium text-destructive tabular-nums">
                        -{confirmItem.price.toLocaleString("vi-VN")}
                      </span>
                    </div>
                  </div>
                  <div className="flex justify-between font-bold pt-1">
                    <span>Sau khi mua</span>
                    <div className="flex items-center gap-1.5">
                      {isDiamond ? (
                        <Gem className="h-4 w-4 text-fuchsia-500" />
                      ) : (
                        <CircleDollarSign className="h-4 w-4 text-emerald-600" />
                      )}
                      <span className="tabular-nums">{(currentBal - confirmItem.price).toLocaleString("vi-VN")}</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmItem(null)} disabled={buying}>
              Cancel
            </Button>
            <Button
              onClick={() => confirmItem && handleBuy(confirmItem)}
              disabled={buying}
              className={
                confirmItem && String(confirmItem.price_type || "COIN").toUpperCase() === "DIAMOND"
                  ? "bg-fuchsia-600 hover:bg-fuchsia-700 text-white"
                  : "bg-emerald-600 hover:bg-emerald-700 text-white"
              }
            >
              {buying ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {confirmItem?.type === "MYSTERY_BOX" ? "Mở Rương Ngay" : "Confirm Purchase"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Mystery Box Reveal Dialog */}
      <Dialog open={mysteryReward !== null} onOpenChange={() => setMysteryReward(null)}>
        <DialogContent className="sm:max-w-sm text-center" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle className="flex items-center justify-center gap-2 text-xl">
              <Sparkles className="h-5 w-5 text-amber-500" />
              Mở Rương Bí Ẩn
            </DialogTitle>
          </DialogHeader>
          {mysteryReward && (() => {
            const meta = getTypeMeta(mysteryReward.type);
            const Icon = meta.icon;
            const isRare = mysteryReward.rarity === "RARE";
            return (
              <motion.div
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
                className="space-y-4 py-2"
              >
                <div
                  className={`mx-auto w-32 h-32 rounded-2xl border-2 flex items-center justify-center overflow-hidden shadow-lg ${
                    isRare
                      ? "border-amber-400 bg-amber-500/10 shadow-amber-500/25"
                      : "border-primary/30 bg-muted/40"
                  }`}
                >
                  {mysteryReward.image_url ? (
                    <img
                      src={optimizeImageUrl(mysteryReward.image_url, { width: 256, aspectRatio: "1:1" })}
                      alt={mysteryReward.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Icon className={`h-12 w-12 ${isRare ? "text-amber-500" : "text-primary"}`} />
                  )}
                </div>

                <div className="space-y-1.5">
                  <span
                    className={`inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                      isRare
                        ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35"
                        : meta.badgeClass
                    }`}
                  >
                    {isRare ? "Vật phẩm Hiếm" : "Booster"}
                  </span>
                  <h3 className="text-lg font-bold">{mysteryReward.name}</h3>
                  {mysteryReward.description && (
                    <p className="text-xs text-muted-foreground">{mysteryReward.description}</p>
                  )}
                </div>

                <div className="flex items-center justify-center gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setMysteryReward(null)}
                  >
                    Đóng
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      setMysteryReward(null);
                      setActiveMainTab("inventory");
                      setActiveInventoryCategory("boosters");
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    Xem trong My Items
                  </Button>
                </div>
              </motion.div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
