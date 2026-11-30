import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import confetti from "canvas-confetti";
import { Card, CardContent } from "../ui/card";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../ui/dialog";
import { Tabs, TabsContent } from "../ui/tabs";
import { SegmentedTabBar, UnderlineTabBar } from "../ui/segmented-tabs";
import { Separator } from "../ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";
import {
  CircleDollarSign,
  Gem,
  Backpack,
  Flame,
  CheckCircle2,
  Lock,
  Store,
  Loader2,
  Sparkles,
  Power,
  RotateCcw,
  Clock,
  Ticket,
} from "lucide-react";
import { ItemThumbnail, ItemTypeBadge, isFramedItemType } from "../shared/ItemVisual";
import { StoreShimmerGrid } from "./store/StoreEffects";
import {
  STORE_FILTER_CATEGORIES,
  getItemTypeMeta,
} from "../../utils/itemTypeMeta";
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
  discount_percent?: number;
  duration_days?: number;
  is_owned?: boolean | number;
  owned_quantity?: number;
  is_item_active?: boolean | number;
  purchased_today?: boolean;
  is_weekend?: boolean;
  image_url?: string;
}

interface InventoryItem {
  id: string;
  voucher_id?: string;
  name: string;
  description: string;
  type: string;
  quantity: number;
  is_active?: boolean | number;
  image_url?: string;
  discount_percent?: number;
  duration_days?: number;
  expires_at?: string;
  source?: string;
}

interface MysteryReward {
  id: string;
  name: string;
  type: string;
  description: string | null;
  image_url: string | null;
  rarity: "RARE" | "COMMON";
  isWeekend: boolean;
  discountPercent?: number;
  durationDays?: number;
  expiresAt?: string;
}

const VOUCHER_TYPES = new Set(["SHOP_VOUCHER", "PAYMENT_VOUCHER"]);

function computeStoreVoucherPrice(originalPrice: number, discountPercent: number) {
  const base = Math.max(0, Math.round(Number(originalPrice || 0)));
  if (base <= 0 || discountPercent <= 0) return { finalPrice: base, discountAmount: 0 };
  const pct = Math.min(95, Math.max(1, Math.round(discountPercent)));
  const finalPrice = Math.max(1, Math.floor((base * (100 - pct)) / 100));
  return { finalPrice, discountAmount: Math.max(0, base - finalPrice) };
}

function formatVoucherExpiry(expiresAt?: string) {
  if (!expiresAt) return { countdown: "Còn hạn", dateStr: "", isUrgent: false };
  const expMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(expMs)) return { countdown: "Còn hạn", dateStr: "", isUrgent: false };
  const diffMs = Math.max(0, expMs - Date.now());
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const dateStr = new Date(expMs).toLocaleDateString("vi-VN");
  const isUrgent = diffMs <= 48 * 60 * 60 * 1000;
  const countdown = days > 0 ? `Còn ${days} ngày` : hours > 0 ? `Còn ${hours} giờ` : "Sắp hết hạn";
  return { countdown, dateStr, isUrgent };
}

const PERMANENT_ITEM_TYPES = new Set(["AVATAR", "COVER_PHOTO", "THEME"]);
const TOGGLEABLE_BOOSTER_TYPES = new Set([
  "STREAK_FREEZE",
  "EXP_BOOSTER",
  "COIN_BOOSTER",
  "RANK_BOOST",
  "RANK_SHIELD",
]);

const API_BASE = "";

function getTypeMeta(type: string) {
  return getItemTypeMeta(type);
}

const CATEGORY_TABS = STORE_FILTER_CATEGORIES.map((cat) => ({
  value: cat.value,
  label: cat.label,
}));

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
  const [selectedVoucherId, setSelectedVoucherId] = useState<string>("");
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
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(selectedVoucherId ? { voucherId: selectedVoucherId } : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "Mua hàng thất bại.");
      } else {
        setConfirmItem(null);
        setSelectedVoucherId("");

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
  const availableShopVouchers = inventory.filter(
    (i) =>
      i.type === "SHOP_VOUCHER" &&
      Boolean(i.voucher_id) &&
      (!i.expires_at || new Date(i.expires_at).getTime() > Date.now())
  );
  const bestShopVoucherDiscount = availableShopVouchers.reduce(
    (max, v) => Math.max(max, Number(v.discount_percent || 0)),
    0
  );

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
      {/* Header gọn gàng + Switcher đặt bên phải phân tách rõ tầng Cha / Con */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Reward Store</h1>
          <p className="text-muted-foreground">Spend your earned coins and diamonds on exclusive items</p>
        </div>
        <SegmentedTabBar
          variant="header"
          layoutId="store-main-tabs-pill"
          value={activeMainTab}
          onChange={setActiveMainTab}
          tabs={[
            { value: "store", label: "Store", icon: Store },
            { value: "inventory", label: "Inventory", icon: Backpack },
          ]}
        />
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
                Xem Inventory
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
        {/* STORE TAB */}
        <TabsContent value="store" className="space-y-5 mt-0">
          <UnderlineTabBar
            tabs={CATEGORY_TABS}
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
                const isPermanent = PERMANENT_ITEM_TYPES.has(item.type);
                const isVoucherItem = VOUCHER_TYPES.has(item.type);
                const owned = item.is_owned || item.is_owned === 1 || ownedItemIds.has(item.id);
                const isPermanentOwned = isPermanent && Boolean(owned);
                const isMysteryBox = item.type === "MYSTERY_BOX";
                const isMysteryOpenedToday = isMysteryBox && Boolean(item.purchased_today);

                const isDiamond = String(item.price_type || "COIN").toUpperCase() === "DIAMOND";
                const currentCurrencyBalance = isDiamond ? diamondBalance : balance;
                const canAfford = currentCurrencyBalance >= item.price;
                const canAffordWithVoucher =
                  !canAfford &&
                  !isVoucherItem &&
                  !isMysteryBox &&
                  bestShopVoucherDiscount > 0 &&
                  currentCurrencyBalance >= computeStoreVoucherPrice(item.price, bestShopVoucherDiscount).finalPrice;
                const canOpenConfirm = canAfford || canAffordWithVoucher;
                const reqLevel = Number(item.required_level || 1);
                const meetsLevel = userLevel >= reqLevel;
                const detailTooltipText = item.description || meta.hint || "";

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
                        {/* Khung ảnh cố định chiều cao h-36 để đồng bộ mọi loại item trên cùng một hàng */}
                        {(() => {
                          const isFramed = isFramedItemType(item.type);
                          return (
                            <div className="w-full h-36 flex items-center justify-center shrink-0 mb-3">
                              <div
                                className={`flex items-center justify-center group ${
                                  item.type === "COVER_PHOTO"
                                    ? "w-full h-full rounded-2xl bg-secondary/30 border overflow-hidden"
                                    : isFramed
                                      ? "aspect-square h-36 w-36 rounded-2xl bg-secondary/30 border overflow-hidden"
                                      : "aspect-square h-36 w-36"
                                }`}
                              >
                                <ItemThumbnail
                                  imageUrl={item.image_url}
                                  name={item.name}
                                  type={item.type}
                                  width={item.type === "COVER_PHOTO" ? 440 : 220}
                                  extraImgClassName={
                                    isFramed
                                      ? "transition-transform duration-500 group-hover:scale-110"
                                      : "p-1.5 transition-transform duration-500 group-hover:scale-110"
                                  }
                                  fallbackIconClassName="h-10 w-10 text-muted-foreground/30"
                                />
                              </div>
                            </div>
                          );
                        })()}

                        {/* Pill + Tên + 1 dòng phụ cố định chiều cao; hover hiện mô tả chi tiết */}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="text-center flex-1 flex flex-col items-center justify-start min-w-0 w-full cursor-default">
                              <div className="h-6 flex items-center justify-center mb-1.5 w-full overflow-hidden">
                                <ItemTypeBadge type={item.type} />
                              </div>

                              <p className="font-semibold leading-tight truncate w-full px-1">
                                {item.name}
                              </p>

                              <div className="h-5 mt-1 w-full flex items-center justify-center px-1">
                                {reqLevel > 1 ? (
                                  <p
                                    className={`text-[11px] font-semibold truncate ${
                                      meetsLevel ? "text-muted-foreground" : "text-amber-600 dark:text-amber-400"
                                    }`}
                                  >
                                    Yêu cầu cấp {reqLevel}
                                  </p>
                                ) : isVoucherItem ? (
                                  <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400 truncate">
                                    <Clock className="w-3 h-3 shrink-0" />
                                    HSD: {item.duration_days || 14} ngày
                                  </p>
                                ) : (
                                  <p className="text-xs text-muted-foreground truncate w-full">
                                    {detailTooltipText || "\u00A0"}
                                  </p>
                                )}
                              </div>
                            </div>
                          </TooltipTrigger>
                          {(detailTooltipText || isVoucherItem || reqLevel > 1) && (
                            <TooltipContent side="top" className="max-w-[260px] text-center space-y-1 p-2.5">
                              <p className="font-semibold">{item.name}</p>
                              {detailTooltipText && (
                                <p className="text-xs opacity-90 leading-relaxed">{detailTooltipText}</p>
                              )}
                              {isVoucherItem && (
                                <p className="text-[11px] font-medium text-amber-300">
                                  Hạn sử dụng: {item.duration_days || 14} ngày sau khi nhận
                                </p>
                              )}
                              {reqLevel > 1 && (
                                <p className="text-[11px] opacity-85">Yêu cầu đạt Cấp {reqLevel}</p>
                              )}
                            </TooltipContent>
                          )}
                        </Tooltip>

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
                              disabled={!canOpenConfirm || !meetsLevel}
                              onClick={() => {
                                setErrorMsg(null);
                                setSelectedVoucherId("");
                                setConfirmItem(item);
                              }}
                            >
                              {(!meetsLevel || !canOpenConfirm) && <Lock className="h-3 w-3 mr-1" />}
                              {!meetsLevel
                                ? `Cấp ${reqLevel}`
                                : canAfford
                                  ? (isMysteryBox ? "Mở rương" : "Buy Now")
                                  : canAffordWithVoucher
                                    ? "Dùng Voucher"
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
        <TabsContent value="inventory" className="space-y-5 mt-0">
          <UnderlineTabBar
            tabs={CATEGORY_TABS}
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
                const isEquipped =
                  (item.type === "AVATAR" && item.image_url === equippedAvatar) ||
                  (item.type === "COVER_PHOTO" && item.image_url === equippedCover);
                const isVoucher = VOUCHER_TYPES.has(item.type);
                const voucherExpiry = isVoucher ? formatVoucherExpiry(item.expires_at) : null;
                const isToggleBooster = TOGGLEABLE_BOOSTER_TYPES.has(item.type);
                const isBoosterActive = isToggleBooster && Boolean(item.is_active);
                const isStreakRestore = item.type === "STREAK_RESTORE";
                const isBusy = usingItemId === item.id;
                const inventoryTooltipText = isStreakRestore
                  ? streakInfo?.canRestore
                    ? `Có thể khôi phục chuỗi ${streakInfo.restorableStreak} ngày thành ${streakInfo.projectedRestoredStreak} ngày (còn ${formatRestoreCountdown(streakInfo.restoreExpiresAt)}).`
                    : `${meta.hint} Hiện chưa có chuỗi bị đứt cần khôi phục.`
                  : (item.description || meta.hint || "");

                return (
                  <motion.div
                    key={`${activeInventoryCategory}-${item.voucher_id || item.id}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, delay: Math.min(idx * 0.04, 0.35) }}
                    whileHover={{ y: -3 }}
                    className="h-full"
                  >
                    <Card
                      className={`transition-shadow duration-200 hover:shadow-md h-full ${
                        isEquipped || isBoosterActive
                          ? "border-emerald-500/45 bg-emerald-500/5"
                          : isVoucher && voucherExpiry?.isUrgent
                            ? "border-amber-500/40"
                            : ""
                      }`}
                    >
                      <CardContent className="p-4 flex items-center gap-3.5 h-full">
                        {(() => {
                          const isFramed = isFramedItemType(item.type);
                          return (
                            <div
                              className={`flex items-center justify-center shrink-0 ${
                                item.type === "COVER_PHOTO"
                                  ? "aspect-video h-14 rounded-lg bg-secondary/30 border overflow-hidden"
                                  : isFramed
                                    ? "aspect-square h-14 rounded-lg bg-secondary/30 border overflow-hidden"
                                    : "aspect-square h-14"
                              }`}
                            >
                              <ItemThumbnail
                                imageUrl={item.image_url}
                                name={item.name}
                                type={item.type}
                                width={item.type === "COVER_PHOTO" ? 220 : 120}
                                contourSize="sm"
                                fallbackIconClassName="h-6 w-6 text-muted-foreground/50"
                              />
                            </div>
                          );
                        })()}

                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="flex-1 min-w-0 cursor-default">
                              <div className="flex items-center mb-1 overflow-hidden">
                                <ItemTypeBadge type={item.type} />
                              </div>
                              <p className="font-semibold text-sm truncate leading-tight">{item.name}</p>
                              <div className="h-4 mt-0.5 flex items-center">
                                {isVoucher && voucherExpiry ? (
                                  <p
                                    className={`inline-flex items-center gap-1 text-[11px] font-semibold truncate ${
                                      voucherExpiry.isUrgent
                                        ? "text-amber-600 dark:text-amber-400"
                                        : "text-emerald-600 dark:text-emerald-400"
                                    }`}
                                  >
                                    <Clock className="w-3 h-3 shrink-0" />
                                    {voucherExpiry.countdown}
                                    {voucherExpiry.dateStr ? ` (${voucherExpiry.dateStr})` : ""}
                                  </p>
                                ) : isStreakRestore && streakInfo?.canRestore ? (
                                  <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 truncate">
                                    Khôi phục +{streakInfo.projectedRestoredStreak} ngày ({formatRestoreCountdown(streakInfo.restoreExpiresAt)})
                                  </p>
                                ) : (
                                  <p className="text-xs text-muted-foreground truncate">Số lượng: {item.quantity}</p>
                                )}
                              </div>
                            </div>
                          </TooltipTrigger>
                          {(inventoryTooltipText || isVoucher) && (
                            <TooltipContent side="top" className="max-w-[260px] space-y-1 p-2.5">
                              <p className="font-semibold">{item.name}</p>
                              {inventoryTooltipText && (
                                <p className="text-xs opacity-90 leading-relaxed">{inventoryTooltipText}</p>
                              )}
                              {isVoucher && voucherExpiry?.dateStr && (
                                <p className="text-[11px] font-medium text-amber-300">
                                  Hạn sử dụng: {voucherExpiry.dateStr} ({voucherExpiry.countdown})
                                </p>
                              )}
                            </TooltipContent>
                          )}
                        </Tooltip>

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

                          {isVoucher && (
                            <Button
                              size="sm"
                              className={`h-8 rounded-full px-3.5 text-xs font-semibold text-white ${
                                item.type === "PAYMENT_VOUCHER"
                                  ? "bg-violet-600 hover:bg-violet-700"
                                  : "bg-emerald-600 hover:bg-emerald-700"
                              }`}
                              onClick={() => {
                                if (item.type === "PAYMENT_VOUCHER") {
                                  window.dispatchEvent(new CustomEvent("navigate-tab", { detail: { tab: "subscription" } }));
                                } else {
                                  setActiveMainTab("store");
                                  setActiveCategory("all");
                                }
                              }}
                            >
                              Dùng ngay
                            </Button>
                          )}

                          {isToggleBooster && (
                            <Button
                              size="sm"
                              variant={isBoosterActive ? "secondary" : "default"}
                              disabled={isBusy}
                              onClick={() => handleUseOrToggleItem(item)}
                              title={isBoosterActive ? "Nhấn để tắt kích hoạt" : "Kích hoạt vật phẩm"}
                              className={`h-8 rounded-full text-xs font-semibold gap-1.5 ${
                                isBoosterActive
                                  ? "px-3.5 text-muted-foreground hover:bg-secondary/80"
                                  : "px-4 bg-emerald-500 hover:bg-emerald-600 text-white shadow-sm"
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
          setSelectedVoucherId("");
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
            const isVoucherEligible =
              confirmItem.type !== "MYSTERY_BOX" &&
              !VOUCHER_TYPES.has(confirmItem.type) &&
              confirmItem.price > 0;
            const activeSelectedVoucher = isVoucherEligible
              ? availableShopVouchers.find((v) => v.voucher_id === selectedVoucherId) || null
              : null;
            const pricing = activeSelectedVoucher
              ? computeStoreVoucherPrice(confirmItem.price, Number(activeSelectedVoucher.discount_percent || 0))
              : { finalPrice: confirmItem.price, discountAmount: 0 };
            const effectivePrice = pricing.finalPrice;
            const canAffordEffective = currentBal >= effectivePrice;

            return (
              <div className="space-y-4">
                <div className="rounded-2xl border bg-muted/40 p-4 flex flex-col items-center gap-3">
                  {(() => {
                    const isConfirmFramed = isFramedItemType(confirmItem.type);
                    return (
                      <div
                        className={`flex items-center justify-center ${
                          confirmItem.type === "COVER_PHOTO"
                            ? "w-full aspect-video rounded-xl bg-background border overflow-hidden shadow-sm"
                            : isConfirmFramed
                              ? "w-44 h-44 aspect-square rounded-2xl bg-background border overflow-hidden shadow-sm"
                              : "w-28 h-28"
                        }`}
                      >
                        <ItemThumbnail
                          imageUrl={confirmItem.image_url}
                          name={confirmItem.name}
                          type={confirmItem.type}
                          width={confirmItem.type === "COVER_PHOTO" ? 640 : 400}
                          fallbackIconClassName="h-10 w-10 text-muted-foreground/40"
                        />
                      </div>
                    );
                  })()}

                  <div className="text-center space-y-1">
                    <ItemTypeBadge type={confirmItem.type} />
                    <p className="font-bold text-lg leading-snug">{confirmItem.name}</p>
                    <p className="text-xs text-muted-foreground max-w-xs mx-auto">{confirmItem.description}</p>
                    {VOUCHER_TYPES.has(confirmItem.type) && (
                      <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400 pt-0.5">
                        <Clock className="w-3 h-3" /> HSD: {confirmItem.duration_days || 14} ngày sau khi mua
                      </p>
                    )}
                  </div>
                </div>

                {isVoucherEligible && availableShopVouchers.length > 0 && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
                        <Ticket className="h-3.5 w-3.5" />
                        Áp dụng Voucher Cửa Hàng ({availableShopVouchers.length})
                      </span>
                      {pricing.discountAmount > 0 && (
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          Tiết kiệm -{pricing.discountAmount.toLocaleString("vi-VN")}
                        </span>
                      )}
                    </div>
                    <select
                      value={selectedVoucherId}
                      onChange={(e) => setSelectedVoucherId(e.target.value)}
                      className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-xs font-medium outline-none"
                    >
                      <option value="">Không dùng Voucher (giá gốc)</option>
                      {availableShopVouchers.map((v) => (
                        <option key={v.voucher_id} value={v.voucher_id}>
                          {v.name} (-{v.discount_percent}% | {formatVoucherExpiry(v.expires_at).countdown})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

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
                    <span className="text-muted-foreground">
                      {pricing.discountAmount > 0 ? "Giá sau Voucher" : "Giá vật phẩm"}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {pricing.discountAmount > 0 && (
                        <span className="text-xs line-through text-muted-foreground tabular-nums">
                          {confirmItem.price.toLocaleString("vi-VN")}
                        </span>
                      )}
                      {isDiamond ? (
                        <Gem className="h-4 w-4 text-fuchsia-500" />
                      ) : (
                        <CircleDollarSign className="h-4 w-4 text-emerald-600" />
                      )}
                      <span className="font-medium text-destructive tabular-nums">
                        -{effectivePrice.toLocaleString("vi-VN")}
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
                      <span className={`tabular-nums ${!canAffordEffective ? "text-destructive" : ""}`}>
                        {(currentBal - effectivePrice).toLocaleString("vi-VN")}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmItem(null);
                setSelectedVoucherId("");
              }}
              disabled={buying}
            >
              Cancel
            </Button>
            {(() => {
              if (!confirmItem) return null;
              const isDiamond = String(confirmItem.price_type || "COIN").toUpperCase() === "DIAMOND";
              const currentBal = isDiamond ? diamondBalance : balance;
              const activeV = availableShopVouchers.find((v) => v.voucher_id === selectedVoucherId);
              const effectivePrice = activeV
                ? computeStoreVoucherPrice(confirmItem.price, Number(activeV.discount_percent || 0)).finalPrice
                : confirmItem.price;
              const canConfirm = currentBal >= effectivePrice;
              return (
                <Button
                  onClick={() => confirmItem && handleBuy(confirmItem)}
                  disabled={buying || !canConfirm}
                  className={
                    isDiamond
                      ? "bg-fuchsia-600 hover:bg-fuchsia-700 text-white"
                      : "bg-emerald-600 hover:bg-emerald-700 text-white"
                  }
                >
                  {buying ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  {!canConfirm
                    ? "Không đủ số dư"
                    : confirmItem.type === "MYSTERY_BOX"
                      ? "Mở Rương Ngay"
                      : "Confirm Purchase"}
                </Button>
              );
            })()}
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
            const isRare = mysteryReward.rarity === "RARE";
            const isVoucherReward = VOUCHER_TYPES.has(mysteryReward.type);
            return (
              <motion.div
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
                className="space-y-4 py-2"
              >
                {(() => {
                  const isRewardFramed = isFramedItemType(mysteryReward.type);
                  return (
                    <div
                      className={
                        isRewardFramed
                          ? `mx-auto w-32 h-32 rounded-2xl border-2 flex items-center justify-center overflow-hidden shadow-lg ${
                              isRare
                                ? "border-amber-400 bg-amber-500/10 shadow-amber-500/25"
                                : "border-primary/30 bg-muted/40"
                            }`
                          : "relative mx-auto w-32 h-32 flex items-center justify-center"
                      }
                    >
                      {!isRewardFramed && (
                        <div
                          className={`pointer-events-none absolute inset-2 rounded-full blur-xl ${
                            isRare ? "bg-amber-400/25" : "bg-primary/15"
                          }`}
                        />
                      )}
                      <ItemThumbnail
                        imageUrl={mysteryReward.image_url}
                        name={mysteryReward.name}
                        type={mysteryReward.type}
                        width={256}
                        aspectRatio="1:1"
                        imgClassName={
                          !isRewardFramed && isRare
                            ? "relative w-full h-full object-contain drop-shadow-[0_10px_20px_rgba(245,158,11,0.45)]"
                            : undefined
                        }
                        extraImgClassName={!isRewardFramed && !isRare ? "relative" : ""}
                        fallbackIconClassName={`relative h-12 w-12 ${isRare ? "text-amber-500" : "text-primary"}`}
                      />
                    </div>
                  );
                })()}

                <div className="space-y-1.5">
                  <span
                    className={`inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                      isRare
                        ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35"
                        : meta.badgeClass
                    }`}
                  >
                    {isVoucherReward
                      ? (isRare ? "Voucher Hiếm" : "Voucher")
                      : (isRare ? "Vật phẩm Hiếm" : "Booster")}
                  </span>
                  <h3 className="text-lg font-bold">{mysteryReward.name}</h3>
                  {mysteryReward.description && (
                    <p className="text-xs text-muted-foreground">{mysteryReward.description}</p>
                  )}
                  {isVoucherReward && mysteryReward.expiresAt && (
                    <p className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                      <Clock className="w-3.5 h-3.5" />
                      HSD đến {new Date(mysteryReward.expiresAt).toLocaleDateString("vi-VN")}
                    </p>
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
                      setActiveInventoryCategory(isVoucherReward ? "vouchers" : "boosters");
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    Xem trong Inventory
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
