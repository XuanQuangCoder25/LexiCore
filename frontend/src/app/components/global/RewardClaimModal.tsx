import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../ui/dialog";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { toast } from "sonner";
import { Gift, Coins, Gem, Sparkles, CheckCircle2, Loader2, AlertCircle } from "lucide-react";
import httpClient from "../../services/httpClient";

interface RewardClaimModalProps {
  open: boolean;
  campaignId: string | null;
  campaignName?: string | null;
  onClose: () => void;
  onSuccess?: () => void;
}

interface ActiveReward {
  id: string;
  name: string;
  description: string | null;
  coin_amount: number;
  diamond_amount: number;
  item_name?: string | null;
  fallback_coin: number;
  ends_at: string;
  claimed?: boolean;
}

export function RewardClaimModal({
  open,
  campaignId,
  campaignName,
  onClose,
  onSuccess,
}: RewardClaimModalProps) {
  const [loading, setLoading] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [reward, setReward] = useState<ActiveReward | null>(null);
  const [claimedResult, setClaimedResult] = useState<{
    coinEarned: number;
    diamondEarned: number;
    itemName?: string | null;
    usedFallback: boolean;
    fallbackCoin: number;
    voucherInfo?: {
      discountPercent: number;
      durationDays: number;
      expiresAt: string;
    } | null;
  } | null>(null);

  // Fetch thông tin chi tiết sự kiện khi mở modal (dùng httpClient để đính Bearer token & kiểm tra đã claim)
  useEffect(() => {
    if (!open) {
      setClaimedResult(null);
      return;
    }

    setLoading(true);
    httpClient
      .get("/api/payment/reward-campaigns/active")
      .then((res) => {
        const json = res.data;
        if (json?.success && Array.isArray(json.data)) {
          const list = json.data as ActiveReward[];
          const normalizedTarget = campaignName?.trim().toLowerCase();
          const found =
            (campaignId ? list.find((c) => c.id === campaignId) : undefined) ||
            (normalizedTarget
              ? list.find((c) => c.name.trim().toLowerCase() === normalizedTarget)
              : undefined) ||
            list.find((c) => !c.claimed) ||
            list[0];
          setReward(found || null);
        }
      })
      .catch(() => {
        toast.error("Không thể tải thông tin phần quà sự kiện");
      })
      .finally(() => {
        setLoading(false);
      });
  }, [open, campaignId, campaignName]);

  const handleClaim = async () => {
    if (!reward) return;
    setClaiming(true);
    try {
      const res = await httpClient.post("/api/payment/reward-campaign/claim", {
        campaignId: reward.id,
      });
      const json = res.data;
      if (!json.success) throw new Error(json.message);

      // Cập nhật số dư ví trên toàn bộ ứng dụng
      if (json.data?.newCoinBalance !== undefined || json.data?.newDiamondBalance !== undefined) {
        window.dispatchEvent(
          new CustomEvent("wallet-balance-change", {
            detail: {
              ...(json.data?.newCoinBalance !== undefined ? { coinBalance: json.data.newCoinBalance } : {}),
              ...(json.data?.newDiamondBalance !== undefined ? { diamondBalance: json.data.newDiamondBalance } : {}),
            },
          })
        );
      }

      setClaimedResult({
        coinEarned: json.data?.coinEarned ?? reward.coin_amount,
        diamondEarned: json.data?.diamondEarned ?? reward.diamond_amount,
        itemName: json.data?.itemName ?? reward.item_name,
        usedFallback: Boolean(json.data?.usedFallback),
        fallbackCoin: json.data?.fallbackCoin ?? 50,
        voucherInfo: json.data?.voucherInfo ?? null,
      });

      toast.success(json.message || "Nhận quà sự kiện thành công!");
      if (onSuccess) onSuccess();
    } catch (err: any) {
      toast.error(err.message || "Không thể nhận quà lúc này");
    } finally {
      setClaiming(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-sm sm:max-w-md w-[92vw] p-6 rounded-3xl bg-background border shadow-2xl">
        <DialogHeader>
          <DialogTitle className="inline-flex items-center gap-2 text-xl font-black">
            <Gift className="w-5 h-5 shrink-0 text-zinc-900 dark:text-zinc-100" strokeWidth={1.75} />
            <span>Quà tặng sự kiện LexiCore</span>
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="w-6 h-6 shrink-0 animate-spin text-zinc-900 dark:text-zinc-100" strokeWidth={1.75} />
            <p className="text-xs">Đang kiểm tra phần quà...</p>
          </div>
        ) : !reward && !claimedResult ? (
          <div className="py-8 text-center text-muted-foreground space-y-2">
            <AlertCircle className="w-10 h-10 text-zinc-400 mx-auto" strokeWidth={1.5} />
            <p className="text-sm font-semibold">Sự kiện quà tặng không khả dụng hoặc đã kết thúc</p>
            <p className="text-xs">Vui lòng đón chờ các sự kiện tiếp theo từ LexiCore nhé!</p>
          </div>
        ) : claimedResult ? (
          <div className="py-6 flex flex-col items-center text-center space-y-4">
            <div className="h-16 w-16 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-900 dark:text-zinc-100">
              <CheckCircle2 className="w-10 h-10 shrink-0" strokeWidth={1.5} />
            </div>

            <div>
              <h3 className="text-lg font-bold text-foreground">Nhận quà thành công!</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Phần thưởng đã được cộng ngay vào tài khoản của bạn.
              </p>
            </div>

            <div className="w-full bg-muted/40 rounded-2xl p-4 space-y-2 text-xs">
              {claimedResult.coinEarned > 0 && (
                <div className="flex justify-between items-center font-medium">
                  <span className="inline-flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100">
                    <Coins className="w-4 h-4 shrink-0 text-zinc-700 dark:text-zinc-300" strokeWidth={1.75} />
                    <span>Số Coin nhận được</span>
                  </span>
                  <span className="font-bold">+{claimedResult.coinEarned.toLocaleString("vi-VN")}</span>
                </div>
              )}

              {claimedResult.diamondEarned > 0 && (
                <div className="flex justify-between items-center font-medium">
                  <span className="inline-flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100">
                    <Gem className="w-4 h-4 shrink-0 text-zinc-700 dark:text-zinc-300" strokeWidth={1.75} />
                    <span>Số Diamond nhận được</span>
                  </span>
                  <span className="font-bold">+{claimedResult.diamondEarned.toLocaleString("vi-VN")}</span>
                </div>
              )}

              {claimedResult.itemName && (
                <div className="flex justify-between items-center font-medium">
                  <span className="inline-flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100">
                    <Sparkles className="w-4 h-4 shrink-0 text-zinc-700 dark:text-zinc-300" strokeWidth={1.75} />
                    <span>Vật phẩm</span>
                  </span>
                  <span className="font-bold text-right">
                    {claimedResult.itemName}
                    {claimedResult.voucherInfo && (
                      <span className="block text-[11px] font-normal text-muted-foreground">
                        HSD đến {new Date(claimedResult.voucherInfo.expiresAt).toLocaleDateString("vi-VN")}
                      </span>
                    )}
                  </span>
                </div>
              )}

              {claimedResult.usedFallback && (
                <div className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-[11px] text-left">
                  Lưu ý: Do bạn đã sở hữu vật phẩm này trong kho, hệ thống đã tự động quy đổi thành +{claimedResult.fallbackCoin} Coin vào ví!
                </div>
              )}
            </div>

            <Button onClick={onClose} className="w-full bg-zinc-900 hover:bg-zinc-800 text-white">
              Tiếp tục học tập
            </Button>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            <div>
              <h3 className="text-base font-bold text-foreground">{reward.name}</h3>
              {reward.description && (
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  {reward.description}
                </p>
              )}
            </div>

            {/* Chi tiết phần thưởng */}
            <div className="bg-muted/50 rounded-2xl p-4 space-y-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Phần quà dành riêng cho bạn:
              </p>

              <div className="flex flex-wrap gap-2">
                {reward.coin_amount > 0 && (
                  <Badge variant="outline" className="px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100">
                    <Coins className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>+{reward.coin_amount.toLocaleString("vi-VN")} Coin</span>
                  </Badge>
                )}

                {reward.diamond_amount > 0 && (
                  <Badge variant="outline" className="px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100">
                    <Gem className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>+{reward.diamond_amount.toLocaleString("vi-VN")} Diamond</span>
                  </Badge>
                )}

                {reward.item_name && (
                  <Badge variant="outline" className="px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100">
                    <Sparkles className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>{reward.item_name}</span>
                  </Badge>
                )}
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground text-center">
              {reward.claimed
                ? "Bạn đã nhận phần quà từ sự kiện này rồi. Cảm ơn bạn đã đồng hành cùng LexiCore!"
                : "Nhấn nhận quà ngay để cộng tài nguyên vào tài khoản mà không làm gián đoạn bài học của bạn!"}
            </p>

            <DialogFooter className="pt-2 gap-2.5">
              <Button variant="outline" onClick={onClose} disabled={claiming}>
                {reward.claimed ? "Đóng" : "Để sau"}
              </Button>
              {!reward.claimed && (
                <Button
                  onClick={handleClaim}
                  disabled={claiming}
                  className="inline-flex items-center gap-2 bg-zinc-900 hover:bg-zinc-800 text-white"
                >
                  {claiming ? (
                    <>
                      <Loader2 className="w-4 h-4 shrink-0 animate-spin" strokeWidth={1.75} />
                      <span>Đang nhận...</span>
                    </>
                  ) : (
                    <>
                      <Gift className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                      <span>Nhận quà ngay</span>
                    </>
                  )}
                </Button>
              )}
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
