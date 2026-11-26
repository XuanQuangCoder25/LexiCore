import { Badge } from "../ui/badge";
import { Flame, RotateCcw, ShieldCheck, Snowflake } from "lucide-react";
import {
  createDefaultStreakInfo,
  formatRestoreCountdown,
  getStreakVisualMeta,
  navigateToStreakRestoreStore,
  type StreakStatusInfo,
} from "../../utils/streakHelper";

interface DashboardHeaderProps {
  userName: string;
  streak: number;
  streakInfo?: StreakStatusInfo;
}

export function DashboardHeader({ userName, streak, streakInfo }: DashboardHeaderProps) {
  const resolved = streakInfo ?? createDefaultStreakInfo(streak);
  const meta = getStreakVisualMeta(resolved.flameState, resolved.displayStreak);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900">
          Welcome back, {userName}!
        </h1>
        <p className="text-zinc-500 text-sm mt-1">
          Theo dõi tiến trình học tập, chuỗi ngày hoạt động và hiệu suất ghi nhớ của bạn
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant="secondary"
          className={`w-fit px-3.5 py-1.5 text-sm shadow-2xs rounded-full inline-flex items-center gap-1.5 font-semibold ${meta.badgeClass}`}
          title={meta.hint}
        >
          <Flame className={`w-4 h-4 shrink-0 ${meta.flameClass}`} strokeWidth={1.85} />
          <span>{resolved.displayStreak} day streak</span>
          {resolved.flameState === "FROZEN" && (
            <Snowflake className="w-3.5 h-3.5 shrink-0 text-sky-500" />
          )}
          {resolved.flameState === "PROTECTED" && (
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-amber-500" />
          )}
        </Badge>
        {resolved.canRestore && (
          <button
            type="button"
            onClick={() => navigateToStreakRestoreStore(resolved.hasRestoreItem)}
            className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-500/15 transition-colors"
            title={`Có thể khôi phục chuỗi ${resolved.restorableStreak} ngày trong hạn 48 giờ`}
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>
              Khôi phục {resolved.restorableStreak}d · {formatRestoreCountdown(resolved.restoreExpiresAt, Date.now(), true)}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
