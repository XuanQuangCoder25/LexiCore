import confetti from "canvas-confetti";

export type StreakFlameState = "LIT" | "UNLIT" | "FROZEN" | "BROKEN" | "PROTECTED";

export interface StreakStatusInfo {
  displayStreak: number;
  rawStreak: number;
  flameState: StreakFlameState;
  canRestore: boolean;
  restorableStreak: number;
  projectedRestoredStreak: number;
  restoreExpiresAt: string | null;
  hasRestoreItem: boolean;
  restoreItemId: string | null;
}

export function createDefaultStreakInfo(streak = 0, isElite = false): StreakStatusInfo {
  return {
    displayStreak: streak,
    rawStreak: streak,
    flameState: streak > 0 ? (isElite ? "PROTECTED" : "LIT") : "UNLIT",
    canRestore: false,
    restorableStreak: 0,
    projectedRestoredStreak: 0,
    restoreExpiresAt: null,
    hasRestoreItem: false,
    restoreItemId: null,
  };
}

export function formatRestoreCountdown(expiresAt: string | null, nowMs = Date.now(), compact = false): string {
  if (!expiresAt) return compact ? "0p" : "Đã hết hạn";
  const diffMs = new Date(expiresAt).getTime() - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return compact ? "0p" : "Đã hết hạn";
  }

  const totalMinutes = Math.max(1, Math.floor(diffMs / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (compact) {
    if (hours >= 1) return `${hours}h`;
    return `${minutes}p`;
  }

  if (hours >= 1) {
    return `${hours} giờ ${minutes.toString().padStart(2, "0")} phút`;
  }
  return `${minutes} phút`;
}

export function getStreakVisualMeta(state: StreakFlameState, displayStreak: number) {
  switch (state) {
    case "LIT":
      return {
        label: "Đang cháy rực",
        hint: "Bạn đã hoàn thành hoạt động học tập hôm nay.",
        badgeClass:
          "border border-orange-500/35 bg-orange-500/10 text-orange-700 dark:text-orange-300 hover:bg-orange-500/15",
        flameClass: "text-orange-500 fill-orange-500/30",
        profileIconBoxClass: "bg-orange-500/15 text-orange-500",
      };
    case "FROZEN":
      return {
        label: "Đang đóng băng",
        hint: "Đóng băng chuỗi đang giữ mạch học cho những ngày bạn vừa nghỉ.",
        badgeClass:
          "border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/15",
        flameClass: "text-sky-500 fill-sky-400/25",
        profileIconBoxClass: "bg-sky-500/15 text-sky-500",
      };
    case "PROTECTED":
      return {
        label: "Bảo vệ bởi ELITE",
        hint: "Chuỗi Streak của bạn được bảo vệ tự động bởi đặc quyền ELITE.",
        badgeClass:
          "border border-amber-400/60 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15",
        flameClass: "text-amber-500 fill-amber-500/30",
        profileIconBoxClass: "bg-amber-500/15 text-amber-500",
      };
    case "BROKEN":
      return {
        label: "Chuỗi bị gián đoạn",
        hint: "Bạn đã bỏ lỡ ngày học trước đó mà chưa bật Đóng băng chuỗi.",
        badgeClass:
          "border border-zinc-300/80 dark:border-zinc-700 bg-zinc-100/80 dark:bg-zinc-800/70 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800",
        flameClass: "text-zinc-400 dark:text-zinc-500",
        profileIconBoxClass: "bg-zinc-200/70 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500",
      };
    case "UNLIT":
    default:
      return {
        label: displayStreak > 0 ? "Chưa thắp lửa hôm nay" : "Chưa có chuỗi ngày học",
        hint:
          displayStreak > 0
            ? "Hoàn thành 1 bài học, Flashcard hoặc Shadowing hôm nay để thắp sáng chuỗi!"
            : "Hoàn thành 1 bài học đầu tiên hôm nay để bắt đầu chuỗi ngày học.",
        badgeClass:
          "border border-zinc-300/80 dark:border-zinc-700 bg-zinc-100/70 dark:bg-zinc-800/60 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800",
        flameClass: "text-zinc-400 dark:text-zinc-500",
        profileIconBoxClass: "bg-zinc-200/70 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500",
      };
  }
}

export function emitStreakUpdate(streakInfo?: StreakStatusInfo | null) {
  if (streakInfo) {
    window.dispatchEvent(
      new CustomEvent("wallet-balance-change", {
        detail: {
          streak: streakInfo.displayStreak,
          streakInfo,
        },
      })
    );
  } else {
    window.dispatchEvent(new CustomEvent("streak-status-refresh"));
  }
}

export function navigateToStreakRestoreStore(hasRestoreItem: boolean) {
  window.dispatchEvent(
    new CustomEvent("navigate-tab", {
      detail: {
        tab: "store",
        storeTab: hasRestoreItem ? "inventory" : "store",
        storeCategory: "boosters",
      },
    })
  );
}

export async function restoreStreakUsingItem(itemId: string): Promise<{
  ok: boolean;
  message: string;
  restoredStreak?: number;
  streakInfo?: StreakStatusInfo;
}> {
  const res = await fetch(`/api/store/use/${itemId}`, {
    method: "POST",
    credentials: "include",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success) {
    return {
      ok: false,
      message: data?.message || "Không thể khôi phục chuỗi ngày học lúc này.",
    };
  }

  try {
    confetti({
      particleCount: 72,
      spread: 68,
      origin: { y: 0.55 },
      colors: ["#fb923c", "#f43f5e", "#fbbf24", "#e879f9"],
      disableForReducedMotion: true,
    });
  } catch {
    // Bỏ qua nếu môi trường không hỗ trợ canvas
  }

  if (data.streakInfo) {
    emitStreakUpdate(data.streakInfo);
  } else if (typeof data.restoredStreak === "number") {
    window.dispatchEvent(
      new CustomEvent("wallet-balance-change", {
        detail: { streak: data.restoredStreak },
      })
    );
  }

  return {
    ok: true,
    message: data.message || "Khôi phục chuỗi ngày học thành công!",
    restoredStreak: data.restoredStreak,
    streakInfo: data.streakInfo,
  };
}
