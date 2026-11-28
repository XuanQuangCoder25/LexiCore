import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { RefreshCw, ArrowUpRight, Loader2 } from "lucide-react";
import { Button } from "../ui/button";
import { SegmentedTabBar } from "../ui/segmented-tabs";
import { formatVND } from "../../utils/invoiceGenerator";

interface DashboardData {
  period: "6m" | "12m";
  generatedAt: string;
  kpis: {
    totalRevenueVnd: number;
    currentMonthRevenueVnd: number;
    prevMonthRevenueVnd: number;
    revenueGrowthPercent: number | null;
    totalPaidOrders: number;
    totalUsers: number;
    currentMonthNewUsers: number;
    prevMonthNewUsers: number;
    userGrowthPercent: number | null;
    activeCreators: number;
    weeklyActiveLearners: number;
    paidActiveUsers: number;
    trialActiveUsers: number;
    paidConversionRate: number;
    total14dActions: number;
  };
  revenueSeries: Array<{
    month: string;
    monthKey: string;
    totalVnd: number;
    sepayVnd: number;
    walletVnd: number;
    ordersCount: number;
  }>;
  userGrowthSeries: Array<{
    month: string;
    monthKey: string;
    newUsers: number;
    newCreators: number;
  }>;
  learningActivitySeries: Array<{
    date: string;
    dateKey: string;
    srsReviews: number;
    shadowing: number;
    pvpMatches: number;
    examsCompleted: number;
  }>;
  tierDistribution: Array<{
    tier: "ELITE" | "PRO" | "STARTER" | "TRIAL" | "FREE";
    count: number;
  }>;
  virtualEconomy: {
    totalCoins: number;
    totalDiamonds: number;
    totalWalletVndHeld: number;
    totalOwnedItems: number;
    totalCoinSpent: number;
  };
  contentBreakdown: Array<{
    key: string;
    label: string;
    count: number;
  }>;
  topPackages: Array<{
    packageName: string;
    packageType: string;
    ordersCount: number;
    revenueVnd: number;
  }>;
  actionQueue: {
    pendingCreatorApps: number;
    pendingOrders: number;
    examReports: number;
    activeMaintenance: boolean;
  };
  recentPaidOrders: Array<{
    id: string;
    orderCode: string;
    customerName: string;
    packageName: string;
    amountVnd: number;
    gateway: string;
    createdAt: string;
  }>;
}

const TIER_META: Record<string, { label: string; color: string }> = {
  ELITE: { label: "Elite", color: "#f59e0b" },
  PRO: { label: "Pro", color: "#2563eb" },
  STARTER: { label: "Starter", color: "#10b981" },
  TRIAL: { label: "Dùng thử", color: "#8b5cf6" },
  FREE: { label: "Miễn phí", color: "#94a3b8" },
};

function formatCompactVnd(value: number): string {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}Tr`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}K`;
  }
  return String(value);
}

function DeltaPill({ value, suffix = "so với tháng trước" }: { value: number | null; suffix?: string }) {
  if (value === null || value === undefined) return null;
  const isUp = value > 0;
  const isFlat = value === 0;
  const pillClass = isFlat
    ? "bg-muted text-muted-foreground"
    : isUp
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : "bg-rose-500/10 text-rose-600 dark:text-rose-400";

  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <span className={`px-2 py-0.5 rounded-md font-semibold tabular-nums ${pillClass}`}>
        {isUp ? `+${value}%` : `${value}%`}
      </span>
      <span className="text-muted-foreground">{suffix}</span>
    </span>
  );
}

function ChartTooltipCard({
  active,
  payload,
  label,
  valueFormatter,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
  valueFormatter?: (val: number, name?: string) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border bg-popover/95 backdrop-blur-sm px-3.5 py-2.5 shadow-lg text-xs space-y-1.5">
      {label && <p className="font-semibold text-foreground border-b border-border/60 pb-1">{label}</p>}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || "#6366f1" }}
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-bold text-foreground tabular-nums">
              {valueFormatter
                ? valueFormatter(Number(entry.value || 0), entry.name)
                : Number(entry.value || 0).toLocaleString("vi-VN")}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminDashboardView() {
  const [period, setPeriod] = useState<"6m" | "12m">("6m");
  const [revenueMode, setRevenueMode] = useState<"amount" | "orders">("amount");
  const [visibleActivitySeries, setVisibleActivitySeries] = useState({
    srsReviews: true,
    shadowing: true,
    pvpMatches: true,
    examsCompleted: true,
  });

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchStats = useCallback(async (selectedPeriod: "6m" | "12m", silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch(`/api/admin/dashboard?period=${selectedPeriod}`, {
        credentials: "include",
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setData(json.data);
      } else {
        toast.error(json.message || "Không thể tải số liệu tổng quan.");
      }
    } catch {
      toast.error("Lỗi kết nối khi tải dữ liệu Dashboard.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchStats(period, Boolean(data));
  }, [period, fetchStats]);

  const navigateAdminTab = (tab: string) => {
    window.dispatchEvent(new CustomEvent("navigate-tab", { detail: { tab } }));
  };

  if (loading && !data) {
    return (
      <div className="p-8 max-w-7xl mx-auto flex flex-col items-center justify-center min-h-[60vh] text-muted-foreground gap-3">
        <Loader2 className="w-7 h-7 animate-spin" />
        <p className="text-sm font-medium">Đang tổng hợp số liệu toàn hệ thống...</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-8 max-w-7xl mx-auto">
        <div className="rounded-2xl border bg-card p-10 text-center space-y-3">
          <p className="text-muted-foreground">Không thể tải dữ liệu Dashboard.</p>
          <Button variant="outline" onClick={() => fetchStats(period)}>Thử lại</Button>
        </div>
      </div>
    );
  }

  const { kpis } = data;
  const totalTierUsers = data.tierDistribution.reduce((sum, t) => sum + t.count, 0);
  const maxPackageRev = Math.max(1, ...data.topPackages.map((p) => p.revenueVnd));
  const maxContentCount = Math.max(1, ...data.contentBreakdown.map((c) => c.count));

  const toggleActivityKey = (key: keyof typeof visibleActivitySeries) => {
    setVisibleActivitySeries((prev) => {
      const activeCount = Object.values(prev).filter(Boolean).length;
      if (prev[key] && activeCount <= 1) return prev;
      return { ...prev, [key]: !prev[key] };
    });
  };

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="p-6 rounded-2xl border bg-card shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Dashboard</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Tổng quan doanh thu, tăng trưởng học viên, hoạt động học tập và tình trạng vận hành LexiCore.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <SegmentedTabBar
            layoutId="admin-dashboard-period-tabs"
            value={period}
            onChange={(v) => setPeriod(v as "6m" | "12m")}
            tabs={[
              { value: "6m", label: "6 tháng" },
              { value: "12m", label: "12 tháng" },
            ]}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchStats(period, true)}
            disabled={refreshing}
            className="h-9 rounded-xl gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Làm mới
          </Button>
        </div>
      </div>

      {/* Row 1: 4 Executive KPI Cards (clean typography, zero icon spam) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border bg-card p-5 shadow-xs flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Tổng doanh thu thuần
            </span>
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground tabular-nums">
              {formatVND(kpis.totalRevenueVnd)}
            </p>
            <p className="text-xs text-muted-foreground mt-1 tabular-nums">
              Tháng này: <span className="font-semibold text-foreground">{formatVND(kpis.currentMonthRevenueVnd)}</span> ({kpis.totalPaidOrders} đơn)
            </p>
          </div>
          <DeltaPill value={kpis.revenueGrowthPercent} />
        </div>

        <div className="rounded-2xl border bg-card p-5 shadow-xs flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Tổng tài khoản
            </span>
            <span className="w-2 h-2 rounded-full bg-indigo-500" />
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground tabular-nums">
              {kpis.totalUsers.toLocaleString("vi-VN")}
            </p>
            <p className="text-xs text-muted-foreground mt-1 tabular-nums">
              Tháng này: <span className="font-semibold text-foreground">+{kpis.currentMonthNewUsers} mới</span>, {kpis.activeCreators} Creator
            </p>
          </div>
          <DeltaPill value={kpis.userGrowthPercent} />
        </div>

        <div className="rounded-2xl border bg-card p-5 shadow-xs flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Hội viên trả phí
            </span>
            <span className="w-2 h-2 rounded-full bg-blue-500" />
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground tabular-nums">
              {kpis.paidActiveUsers.toLocaleString("vi-VN")}
            </p>
            <p className="text-xs text-muted-foreground mt-1 tabular-nums">
              Đang dùng thử: <span className="font-semibold text-foreground">{kpis.trialActiveUsers} tài khoản</span>
            </p>
          </div>
          <span className="text-xs text-muted-foreground">
            Tỉ lệ chuyển đổi trả phí:{" "}
            <span className="font-semibold text-foreground tabular-nums">{kpis.paidConversionRate}%</span>
          </span>
        </div>

        <div className="rounded-2xl border bg-card p-5 shadow-xs flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Nhịp học 14 ngày
            </span>
            <span className="w-2 h-2 rounded-full bg-violet-500" />
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground tabular-nums">
              {kpis.total14dActions.toLocaleString("vi-VN")}
            </p>
            <p className="text-xs text-muted-foreground mt-1 tabular-nums">
              Học trong 7 ngày gần nhất: <span className="font-semibold text-foreground">{kpis.weeklyActiveLearners} học viên</span>
            </p>
          </div>
          <span className="text-xs text-muted-foreground">
            Gồm SRS, Shadowing, PvP & Đề thi
          </span>
        </div>
      </div>

      {/* Row 2: Revenue Over Time (8 cols) + User Registration Growth (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl border bg-card p-6 shadow-xs flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-foreground">Doanh thu & Lưu lượng giao dịch theo tháng</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Thống kê các đơn thanh toán hoàn tất trong {period === "12m" ? "12 tháng" : "6 tháng"} gần nhất
              </p>
            </div>

            <div className="inline-flex rounded-xl border bg-muted/40 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setRevenueMode("amount")}
                className={`px-3 py-1.5 rounded-lg transition-all ${revenueMode === "amount"
                  ? "bg-background text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
                  }`}
              >
                Doanh thu (VNĐ)
              </button>
              <button
                type="button"
                onClick={() => setRevenueMode("orders")}
                className={`px-3 py-1.5 rounded-lg transition-all ${revenueMode === "orders"
                  ? "bg-background text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
                  }`}
              >
                Số lượng đơn
              </button>
            </div>
          </div>

          {revenueMode === "amount" && (
            <div className="flex flex-wrap items-center gap-5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-500" />
                SePay VietQR
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                Ví LexiCore
              </span>
            </div>
          )}

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {revenueMode === "amount" ? (
                <AreaChart data={data.revenueSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revSepayGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="revWalletGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border/55" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke="currentColor" className="text-muted-foreground" tickLine={false} axisLine={false} />
                  <YAxis tickFormatter={formatCompactVnd} tick={{ fontSize: 12 }} stroke="currentColor" className="text-muted-foreground" tickLine={false} axisLine={false} width={52} />
                  <Tooltip
                    content={
                      <ChartTooltipCard
                        valueFormatter={(val) => formatVND(val)}
                      />
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey="sepayVnd"
                    name="SePay VietQR"
                    stroke="#0ea5e9"
                    strokeWidth={2.2}
                    fill="url(#revSepayGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="walletVnd"
                    name="Ví LexiCore"
                    stroke="#10b981"
                    strokeWidth={2.2}
                    fill="url(#revWalletGrad)"
                  />
                </AreaChart>
              ) : (
                <BarChart data={data.revenueSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border/55" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke="currentColor" className="text-muted-foreground" tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="currentColor" className="text-muted-foreground" tickLine={false} axisLine={false} width={38} />
                  <Tooltip
                    content={
                      <ChartTooltipCard
                        valueFormatter={(val) => `${val.toLocaleString("vi-VN")} đơn`}
                      />
                    }
                  />
                  <Bar
                    dataKey="ordersCount"
                    name="Đơn thành công"
                    fill="#2563eb"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={42}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* User Registration Growth */}
        <div className="lg:col-span-4 rounded-2xl border bg-card p-6 shadow-xs flex flex-col gap-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Tài khoản mới hàng tháng</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Tốc độ mở rộng học viên & giảng viên theo tháng
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500" />
              Học viên mới
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
              Creator mới
            </span>
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.userGrowthSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border/55" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="currentColor" className="text-muted-foreground" tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="currentColor" className="text-muted-foreground" tickLine={false} axisLine={false} width={32} />
                <Tooltip
                  content={
                    <ChartTooltipCard
                      valueFormatter={(val) => `${val.toLocaleString("vi-VN")} người`}
                    />
                  }
                />
                <Bar dataKey="newUsers" name="Tổng tài khoản mới" fill="#6366f1" radius={[6, 6, 0, 0]} maxBarSize={28} />
                <Bar dataKey="newCreators" name="Creator mới" fill="#f59e0b" radius={[6, 6, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 3: 14-day Learning Activity (7 cols) + Tier Distribution & Virtual Economy (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border bg-card p-6 shadow-xs flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-foreground">Hoạt động học tập 14 ngày gần nhất</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Nhấn vào chú thích bên dưới để bật hoặc ẩn từng phân hệ học tập
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {[
              { key: "srsReviews" as const, label: "Ôn thẻ SRS", color: "#10b981" },
              { key: "shadowing" as const, label: "Luyện Shadowing", color: "#8b5cf6" },
              { key: "pvpMatches" as const, label: "Trận PvP Arena", color: "#0ea5e9" },
              { key: "examsCompleted" as const, label: "Bài thi hoàn thành", color: "#f59e0b" },
            ].map((item) => {
              const enabled = visibleActivitySeries[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleActivityKey(item.key)}
                  className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border transition-all ${enabled
                    ? "bg-background border-border text-foreground font-medium"
                    : "bg-muted/40 border-transparent text-muted-foreground opacity-55"
                    }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.learningActivitySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="actSrsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="actShadGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border/55" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="currentColor" className="text-muted-foreground" tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="currentColor" className="text-muted-foreground" tickLine={false} axisLine={false} width={34} />
                <Tooltip
                  content={
                    <ChartTooltipCard
                      valueFormatter={(val) => `${val.toLocaleString("vi-VN")} lượt`}
                    />
                  }
                />
                {visibleActivitySeries.srsReviews && (
                  <Area type="monotone" dataKey="srsReviews" name="Ôn thẻ SRS" stroke="#10b981" strokeWidth={2} fill="url(#actSrsGrad)" />
                )}
                {visibleActivitySeries.shadowing && (
                  <Area type="monotone" dataKey="shadowing" name="Luyện Shadowing" stroke="#8b5cf6" strokeWidth={2} fill="url(#actShadGrad)" />
                )}
                {visibleActivitySeries.pvpMatches && (
                  <Area type="monotone" dataKey="pvpMatches" name="Trận PvP Arena" stroke="#0ea5e9" strokeWidth={2} fillOpacity={0} />
                )}
                {visibleActivitySeries.examsCompleted && (
                  <Area type="monotone" dataKey="examsCompleted" name="Bài thi hoàn thành" stroke="#f59e0b" strokeWidth={2} fillOpacity={0} />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Tier Distribution Donut + Virtual Economy Health */}
        <div className="lg:col-span-5 rounded-2xl border bg-card p-6 shadow-xs flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Cơ cấu hạng Hội viên</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Phân bổ gói thành viên đang có hiệu lực trên toàn hệ thống
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
            <div className="h-[195px] w-full relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.tierDistribution
                      .filter((t) => t.count > 0)
                      .map((t) => ({
                        ...t,
                        label: TIER_META[t.tier]?.label || t.tier,
                      }))}
                    dataKey="count"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={3}
                    strokeWidth={0}
                  >
                    {data.tierDistribution
                      .filter((t) => t.count > 0)
                      .map((entry) => (
                        <Cell key={entry.tier} fill={TIER_META[entry.tier]?.color || "#94a3b8"} />
                      ))}
                  </Pie>
                  <Tooltip
                    content={
                      <ChartTooltipCard
                        valueFormatter={(val) => `${val.toLocaleString("vi-VN")} tài khoản`}
                      />
                    }
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-xl font-extrabold text-foreground tabular-nums">
                  {totalTierUsers}
                </span>
                <span className="text-[11px] text-muted-foreground">Học viên</span>
              </div>
            </div>

            <div className="space-y-2.5">
              {data.tierDistribution.map((entry) => {
                const meta = TIER_META[entry.tier] || { label: entry.tier, color: "#94a3b8" };
                const pct = totalTierUsers > 0 ? Math.round((entry.count / totalTierUsers) * 100) : 0;
                return (
                  <div key={entry.tier} className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 text-muted-foreground font-medium">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                      {meta.label}
                    </span>
                    <span className="font-bold text-foreground tabular-nums">
                      {entry.count} <span className="text-muted-foreground font-normal">({pct}%)</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-border/60 text-xs">
            <div>
              <p className="text-muted-foreground">Coin lưu hành</p>
              <p className="font-bold text-emerald-600 dark:text-emerald-400 text-sm tabular-nums mt-0.5">
                {data.virtualEconomy.totalCoins.toLocaleString("vi-VN")}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Kim cương</p>
              <p className="font-bold text-fuchsia-600 dark:text-fuchsia-400 text-sm tabular-nums mt-0.5">
                {data.virtualEconomy.totalDiamonds.toLocaleString("vi-VN")}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Vật phẩm sở hữu</p>
              <p className="font-bold text-foreground text-sm tabular-nums mt-0.5">
                {data.virtualEconomy.totalOwnedItems.toLocaleString("vi-VN")}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Row 4: Top Revenue Packages (4 cols) + Content Scale (4 cols) + Ops Queue & Recent Orders (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Top Revenue Packages */}
        <div className="lg:col-span-4 rounded-2xl border bg-card p-6 shadow-xs flex flex-col gap-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Top gói đóng góp doanh thu</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Xếp hạng theo tổng giá trị đơn thành công</p>
          </div>

          {data.topPackages.length === 0 ? (
            <p className="text-xs text-muted-foreground py-8 text-center">Chưa phát sinh đơn thanh toán thành công.</p>
          ) : (
            <div className="space-y-3.5">
              {data.topPackages.map((pkg, idx) => {
                const widthPct = Math.max(6, Math.round((pkg.revenueVnd / maxPackageRev) * 100));
                return (
                  <div key={pkg.packageName + idx} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-foreground truncate" title={pkg.packageName}>
                        {idx + 1}. {pkg.packageName}
                      </span>
                      <span className="font-bold text-foreground tabular-nums shrink-0">
                        {formatVND(pkg.revenueVnd)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-500"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                      <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                        {pkg.ordersCount} đơn
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Content Library Scale */}
        <div className="lg:col-span-4 rounded-2xl border bg-card p-6 shadow-xs flex flex-col gap-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Quy mô kho nội dung</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Tổng hợp tài nguyên đang phục vụ trên nền tảng</p>
          </div>

          <div className="space-y-3">
            {data.contentBreakdown.map((item) => {
              const widthPct = item.count > 0 ? Math.max(6, Math.round((item.count / maxContentCount) * 100)) : 0;
              return (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground font-medium">{item.label}</span>
                    <span className="font-bold text-foreground tabular-nums">
                      {item.count.toLocaleString("vi-VN")}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-sky-500/80 transition-all duration-500"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Operations Queue & Recent Orders */}
        <div className="lg:col-span-4 rounded-2xl border bg-card p-6 shadow-xs flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div>
              <h2 className="text-base font-bold text-foreground">Cần xử lý & Vận hành</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Nhấn vào từng mục để mở trang quản lý tương ứng</p>
            </div>

            <div className="divide-y divide-border/60 rounded-xl border bg-muted/20">
              {[
                {
                  label: "Đơn đăng ký Creator chờ duyệt",
                  count: data.actionQueue.pendingCreatorApps,
                  tab: "admin-moderation",
                  highlight: data.actionQueue.pendingCreatorApps > 0,
                },
                {
                  label: "Đơn thanh toán đang PENDING",
                  count: data.actionQueue.pendingOrders,
                  tab: "admin-finance",
                  highlight: data.actionQueue.pendingOrders > 0,
                },
                {
                  label: "Báo cáo đề thi từ học viên",
                  count: data.actionQueue.examReports,
                  tab: "admin-moderation",
                  highlight: data.actionQueue.examReports > 0,
                },
              ].map((row) => (
                <button
                  key={row.label}
                  type="button"
                  onClick={() => navigateAdminTab(row.tab)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs hover:bg-muted/50 transition-colors first:rounded-t-xl last:rounded-b-xl text-left"
                >
                  <span className="font-medium text-foreground">{row.label}</span>
                  <span className="inline-flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold tabular-nums ${row.highlight
                        ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                        : "bg-muted text-muted-foreground"
                        }`}
                    >
                      {row.count}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground" />
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-border/60">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-muted-foreground uppercase tracking-wider">
                Giao dịch thành công mới nhất
              </span>
              <button
                type="button"
                onClick={() => navigateAdminTab("admin-finance")}
                className="text-primary font-semibold hover:underline"
              >
                Xem tất cả
              </button>
            </div>
            {data.recentPaidOrders.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">Chưa có giao dịch gần đây.</p>
            ) : (
              <div className="space-y-2">
                {data.recentPaidOrders.slice(0, 3).map((ord) => (
                  <div key={ord.id} className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground truncate">
                        {ord.customerName}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {ord.orderCode} - {ord.packageName}
                      </p>
                    </div>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                      {formatVND(ord.amountVnd)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
