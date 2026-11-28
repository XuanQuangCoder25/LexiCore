import type { ReactNode } from "react";
import { motion, AnimatePresence } from "motion/react";
import confetti from "canvas-confetti";
import { Award, CircleDollarSign, Gem, Trophy, X, Zap } from "lucide-react";

/** Fires a tasteful confetti burst when newly unlocked achievements are detected. */
export function triggerAchievementConfetti() {
  try {
    confetti({
      particleCount: 60,
      spread: 70,
      origin: { y: 0.78 },
      disableForReducedMotion: true,
    });
  } catch {
    // Ignore confetti failures in headless or restricted contexts
  }
}

/** SVG circular progress ring (stroke-dashoffset animated over 1s ease-out). */
export function AchievementProgressRing({
  percent,
  isUnlocked = false,
  size = 52,
  strokeWidth = 4.5,
}: {
  percent: number;
  isUnlocked?: boolean;
  size?: number;
  strokeWidth?: number;
}) {
  const safePct = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (safePct / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-muted/60"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ duration: 1, ease: "easeOut" }}
          className={isUnlocked ? "text-emerald-500" : "text-primary"}
        />
      </svg>
      <span
        className={`absolute text-[11px] font-bold tabular-nums ${
          isUnlocked ? "text-emerald-600 dark:text-emerald-400" : "text-foreground"
        }`}
      >
        {safePct}%
      </span>
    </div>
  );
}

/** Subtle vertical float (3s loop) used strictly for Top 3 Leaderboard emblems. */
export function FloatingRankEmblem({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  if (!active) return <>{children}</>;

  return (
    <motion.div
      animate={{ y: [-2, 2, -2] }}
      transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
      className="inline-flex items-center justify-center"
    >
      {children}
    </motion.div>
  );
}

export interface NewlyUnlockedAchievement {
  achievement_id: string;
  title: string;
  description: string;
  reward_coin: number;
  reward_diamond: number;
  reward_exp: number;
}

/** Slide-up bottom popup (0.4s) showcasing newly unlocked achievement(s), auto-dismissed after 3s. */
export function AchievementUnlockPopup({
  item,
  extraCount = 0,
  onClose,
}: {
  item: NewlyUnlockedAchievement | null;
  extraCount?: number;
  onClose: () => void;
}) {
  return (
    <AnimatePresence>
      {item && (
        <motion.div
          key={item.achievement_id}
          initial={{ opacity: 0, y: 40, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.96 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          className="fixed bottom-6 right-6 z-50 w-[min(360px,calc(100vw-2rem))] rounded-2xl border border-emerald-500/45 bg-card/95 backdrop-blur-md p-4 shadow-[0_14px_34px_-8px_rgba(16,185,129,0.4)]"
        >
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Award className="w-6 h-6" />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                <Trophy className="w-3.5 h-3.5" />
                <span>Mở khóa thành tựu mới</span>
                {extraCount > 0 && (
                  <span className="ml-auto rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px]">
                    +{extraCount} khác
                  </span>
                )}
              </div>
              <p className="font-bold text-sm text-foreground leading-snug">{item.title}</p>
              <p className="text-xs text-muted-foreground line-clamp-2">{item.description}</p>

              <div className="flex flex-wrap gap-1.5 pt-1.5 text-[11px] font-bold">
                {item.reward_coin > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-2 py-0.5">
                    <CircleDollarSign className="w-3 h-3" /> +{item.reward_coin}
                  </span>
                )}
                {item.reward_diamond > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400 px-2 py-0.5">
                    <Gem className="w-3 h-3" /> +{item.reward_diamond}
                  </span>
                )}
                {item.reward_exp > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400 px-2 py-0.5">
                    <Zap className="w-3 h-3" /> +{item.reward_exp} EXP
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng thông báo"
              className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
