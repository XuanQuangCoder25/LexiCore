/**
 * motion.tsx — Shared animation primitives & realistic skeletons cho LexiCore
 *
 * Công thức chuẩn:
 *   Trang / Card list : FadeSlideIn  (y: 16→0, opacity, stagger qua delay)
 *   Tab content       : TabPanel     (y: 10→0, opacity, 0.22s easeOut)
 *   Skeletons         : Mô phỏng đúng bộ khung thật + ShimmerOverlay giống StoreView
 */

import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "./utils";
import { Card, CardContent, CardHeader } from "./card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";

/* ─────────────────────────────────────────────────────────
   1. FadeSlideIn — dùng cho từng card / item / view entrance
   ───────────────────────────────────────────────────────── */
interface FadeSlideInProps {
  children: React.ReactNode;
  /** Delay (giây) — dùng delay={idx * 0.04} để stagger */
  delay?: number;
  /** Khoảng dịch chuyển dọc ban đầu (px), mặc định 16 */
  y?: number;
  /** Thêm className vào wrapper div */
  className?: string;
}

export function FadeSlideIn({ children, delay = 0, y = 16, className }: FadeSlideInProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: "easeOut", delay }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/* ─────────────────────────────────────────────────────────
   2. TabPanel — dùng để wrap nội dung của 1 tab
      Mỗi lần tab thay đổi → content mới slide nhẹ + fade in
   ───────────────────────────────────────────────────────── */
interface TabPanelProps {
  tabKey: string | number;
  children: React.ReactNode;
  className?: string;
}

export function TabPanel({ tabKey, children, className }: TabPanelProps) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={tabKey}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/* ─────────────────────────────────────────────────────────
   3. ShimmerOverlay & MotionSkeleton — vệt sáng quét mượt giống StoreView
   ───────────────────────────────────────────────────────── */
export function ShimmerOverlay({ delay = 0 }: { delay?: number }) {
  return (
    <motion.div
      className="pointer-events-none absolute inset-0 z-10 -translate-x-full bg-gradient-to-r from-transparent via-white/25 dark:via-white/10 to-transparent"
      animate={{ x: ["-100%", "200%"] }}
      transition={{ duration: 1.4, repeat: Infinity, delay, ease: "easeInOut" }}
    />
  );
}

interface MotionSkeletonProps {
  className?: string;
}

export function MotionSkeleton({ className }: MotionSkeletonProps) {
  return <div className={cn("animate-pulse rounded-lg bg-muted/75", className)} />;
}

interface PageSkeletonProps {
  count?: number;
  cardHeight?: string;
  gridClass?: string;
}

export function PageSkeleton({
  count = 6,
  cardHeight = "h-32",
  gridClass = "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
}: PageSkeletonProps) {
  return (
    <div className={cn("grid gap-4", gridClass)}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={cn("relative overflow-hidden rounded-xl border bg-card", cardHeight)}>
          <ShimmerOverlay delay={(i % 4) * 0.12} />
          <div className="p-4 space-y-2.5">
            <MotionSkeleton className="h-4 w-2/3" />
            <MotionSkeleton className="h-3 w-full bg-muted/55" />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   4. Arena Skeletons (Hub, History, Leaderboard Banner + Table, Radar Stats)
   ───────────────────────────────────────────────────────── */

/** Khớp ArenaHub: Cột trái Cover + Avatar + 3 stats + 4 nút 2x2 | Cột phải Rank Badge + Progress + 2 nút */
export function ArenaSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Cột trái */}
      <div className="lg:col-span-7">
        <Card className="relative overflow-hidden border shadow-sm">
          <ShimmerOverlay />
          <div className="w-full h-32 md:h-36 bg-muted/70 animate-pulse" />
          <CardContent className="pt-0 px-6 pb-6 space-y-5">
            <div className="flex items-end justify-between gap-3 -mt-10 relative z-10">
              <div className="flex items-end gap-3 sm:gap-4">
                <div className="w-20 h-20 rounded-full border-4 border-background bg-muted animate-pulse shrink-0 shadow-md" />
                <div className="pb-1 space-y-2">
                  <MotionSkeleton className="h-5 w-36" />
                  <MotionSkeleton className="h-5 w-16 rounded-full" />
                </div>
              </div>
              <MotionSkeleton className="h-3.5 w-32 mb-6 hidden sm:block" />
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="p-3 rounded-lg border bg-card/70 space-y-2 flex flex-col items-center">
                  <MotionSkeleton className="h-3 w-16" />
                  <MotionSkeleton className="h-6 w-12" />
                  <MotionSkeleton className="h-2.5 w-14 bg-muted/55" />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {Array.from({ length: 4 }).map((_, idx) => (
                <MotionSkeleton key={idx} className="h-11 w-full rounded-md" />
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Cột phải */}
      <div className="lg:col-span-5">
        <Card className="relative overflow-hidden border shadow-sm">
          <ShimmerOverlay delay={0.18} />
          <CardContent className="p-6 text-center space-y-5">
            <div className="w-40 h-40 mx-auto rounded-3xl bg-muted/70 animate-pulse rotate-45 scale-75 my-2" />
            <div className="space-y-2 flex flex-col items-center">
              <MotionSkeleton className="h-7 w-40" />
              <MotionSkeleton className="h-3.5 w-48 bg-muted/55" />
            </div>
            <div className="space-y-2">
              <div className="flex justify-between">
                <MotionSkeleton className="h-3 w-20" />
                <MotionSkeleton className="h-3 w-24" />
              </div>
              <MotionSkeleton className="h-2.5 w-full rounded-full" />
              <MotionSkeleton className="h-2.5 w-20 ml-auto bg-muted/55" />
            </div>
            <div className="space-y-2 pt-2">
              <MotionSkeleton className="h-9 w-full rounded-md" />
              <MotionSkeleton className="h-9 w-full rounded-md" />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Khớp ArenaHistory: Các hàng trận đấu phong cách Valorant edge-to-edge */
export function ArenaHistorySkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="relative flex items-center justify-between rounded-lg border bg-card overflow-hidden shadow-xs"
        >
          <ShimmerOverlay delay={(idx % 4) * 0.1} />
          {/* Bên trái */}
          <div className="flex items-center gap-3 sm:gap-4 flex-1 min-w-0 pr-2">
            <div className="w-16 sm:w-20 h-16 sm:h-20 bg-muted/80 animate-pulse shrink-0 border-r border-border/50" />
            <div className="space-y-1.5 w-[115px] sm:w-[140px] shrink-0">
              <MotionSkeleton className="h-4 w-24" />
              <MotionSkeleton className="h-2.5 w-20 bg-muted/55" />
              <MotionSkeleton className="h-2.5 w-20 bg-muted/55" />
            </div>
            <div className="hidden md:flex flex-col items-center gap-1 w-14 shrink-0">
              <div className="w-9 h-9 rounded-full bg-muted/75 animate-pulse" />
              <MotionSkeleton className="h-2.5 w-10" />
            </div>
            <div className="hidden sm:flex flex-col gap-1.5 pl-1 w-16 shrink-0">
              <MotionSkeleton className="h-3.5 w-12" />
              <MotionSkeleton className="h-3.5 w-10 bg-muted/55" />
            </div>
          </div>

          {/* Badge WIN/LOSS ở giữa */}
          <MotionSkeleton className="h-7 w-16 sm:w-20 rounded-md mx-2 shrink-0" />

          {/* Bên phải */}
          <div className="flex items-center justify-end gap-3 sm:gap-4 flex-1 min-w-0 pl-2">
            <div className="hidden sm:flex flex-col items-end gap-1.5 pr-1 w-16 shrink-0">
              <MotionSkeleton className="h-3.5 w-12" />
              <MotionSkeleton className="h-3.5 w-10 bg-muted/55" />
            </div>
            <div className="hidden md:flex flex-col items-center gap-1 w-14 shrink-0">
              <div className="w-9 h-9 rounded-full bg-muted/75 animate-pulse" />
              <MotionSkeleton className="h-2.5 w-10" />
            </div>
            <div className="space-y-1.5 w-[100px] sm:w-[130px] flex flex-col items-end shrink-0">
              <MotionSkeleton className="h-4 w-24" />
              <MotionSkeleton className="h-2.5 w-16 bg-muted/55" />
            </div>
            <div className="w-16 sm:w-20 h-16 sm:h-20 bg-muted/80 animate-pulse shrink-0 border-l border-border/50" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Khớp Banner vị trí cá nhân phía trên BXH ArenaLeaderboard */
export function ArenaLeaderboardBannerSkeleton() {
  return (
    <Card className="relative overflow-hidden border bg-gradient-to-r from-primary/10 via-card to-background shadow-sm gap-0">
      <ShimmerOverlay />
      <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-13 h-13 rounded-2xl border-2 border-primary/15 bg-muted/80 animate-pulse shrink-0" />
          <div className="space-y-2">
            <MotionSkeleton className="h-4 w-32" />
            <div className="flex items-center gap-2.5">
              <MotionSkeleton className="h-7 w-12" />
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-muted/75 animate-pulse" />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="space-y-1.5">
            <MotionSkeleton className="h-2.5 w-12 bg-muted/55" />
            <MotionSkeleton className="h-4 w-16" />
          </div>
          <div className="border-l pl-6 space-y-1.5">
            <MotionSkeleton className="h-2.5 w-14 bg-muted/55" />
            <MotionSkeleton className="h-4 w-12" />
          </div>
          <div className="border-l pl-6 space-y-1.5">
            <MotionSkeleton className="h-2.5 w-14 bg-muted/55" />
            <MotionSkeleton className="h-4 w-10" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/** Khớp Bảng Top 50 ArenaLeaderboard (5 cột) */
export function ArenaLeaderboardTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="bg-primary/5 hover:bg-primary/5">
          <TableHead className="w-16 sm:w-20 text-center font-bold">Hạng</TableHead>
          <TableHead className="font-bold">Chiến binh</TableHead>
          <TableHead className="font-bold hidden sm:table-cell">Bậc Rank</TableHead>
          <TableHead className="text-center font-bold hidden md:table-cell">Thành tích</TableHead>
          <TableHead className="text-right pr-6 sm:pr-8 font-bold">Điểm mùa giải</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {Array.from({ length: rows }).map((_, i) => (
          <TableRow key={i} className="hover:bg-transparent">
            <TableCell className="text-center">
              <div className="w-6 h-6 rounded-full bg-muted/80 animate-pulse mx-auto" />
            </TableCell>
            <TableCell>
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-full bg-muted/80 animate-pulse shrink-0" />
                <div className="space-y-1.5">
                  <MotionSkeleton className="h-3.5 w-28 sm:w-36" />
                  <MotionSkeleton className="h-2.5 w-16 sm:hidden bg-muted/55" />
                </div>
              </div>
            </TableCell>
            <TableCell className="hidden sm:table-cell">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-muted/75 animate-pulse shrink-0" />
                <MotionSkeleton className="h-3.5 w-20" />
              </div>
            </TableCell>
            <TableCell className="hidden md:table-cell">
              <MotionSkeleton className="h-3.5 w-24 mx-auto bg-muted/65" />
            </TableCell>
            <TableCell className="text-right pr-6 sm:pr-8">
              <MotionSkeleton className="h-4 w-16 ml-auto" />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Khớp ArenaRadarStats: 4 KPI cards trên cùng + Radar lục giác SVG + 6 Skill cards (2+2+1+1) + Topic & CEFR */
export function ArenaRadarStatsSkeleton() {
  return (
    <div className="space-y-6">
      {/* 1. 4 KPI cards trên cùng */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="relative overflow-hidden p-4 rounded-2xl border bg-card/70 shadow-xs space-y-2">
            <ShimmerOverlay delay={i * 0.08} />
            <MotionSkeleton className="h-3 w-20 bg-muted/60" />
            <div className="flex items-baseline gap-2">
              <MotionSkeleton className="h-7 w-14" />
              <MotionSkeleton className="h-3 w-12 bg-muted/55" />
            </div>
          </div>
        ))}
      </div>

      {/* 2. Trung tâm: Biểu đồ Radar Lục Giác SVG (trái) & 6 Skill cards (phải) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Cột trái: Radar Lục giác SVG wireframe */}
        <div className="lg:col-span-6 relative overflow-hidden p-5 sm:p-6 rounded-3xl border bg-card/70 shadow-lg flex flex-col justify-between space-y-4">
          <ShimmerOverlay delay={0.1} />
          <div className="flex items-center justify-between border-b pb-3">
            <MotionSkeleton className="h-4 w-52" />
            <MotionSkeleton className="h-3 w-20 bg-muted/55" />
          </div>

          <div className="flex-1 min-h-[300px] flex flex-col items-center justify-center relative py-2">
            <svg viewBox="0 0 240 220" className="w-60 h-56 text-muted-foreground/25 animate-pulse">
              <polygon
                points="120,18 202,65 202,155 120,202 38,155 38,65"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <polygon
                points="120,48 175,80 175,140 120,172 65,140 65,80"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
              />
              <polygon
                points="120,78 148,94 148,126 120,142 92,126 92,94"
                fill="currentColor"
                fillOpacity="0.16"
                stroke="currentColor"
                strokeWidth="1.2"
              />
              <line x1="120" y1="18" x2="120" y2="202" stroke="currentColor" strokeWidth="1" />
              <line x1="38" y1="65" x2="202" y2="155" stroke="currentColor" strokeWidth="1" />
              <line x1="202" y1="65" x2="38" y2="155" stroke="currentColor" strokeWidth="1" />
            </svg>
            <div className="flex justify-center gap-3 mt-1 flex-wrap">
              <MotionSkeleton className="h-3 w-20 bg-muted/60" />
              <MotionSkeleton className="h-3 w-20 bg-muted/60" />
              <MotionSkeleton className="h-3 w-20 bg-muted/60" />
            </div>
          </div>

          <div className="pt-2 border-t border-border/40">
            <MotionSkeleton className="h-3 w-3/4 mx-auto bg-muted/55" />
          </div>
        </div>

        {/* Cột phải: 4 hàng phân tích 6 kỹ năng (2 + 2 + 1 + 1) */}
        <div className="lg:col-span-6 relative overflow-hidden p-5 sm:p-6 rounded-3xl border bg-card/70 shadow-lg flex flex-col justify-between space-y-3.5">
          <ShimmerOverlay delay={0.2} />
          <div className="flex items-center justify-between border-b pb-3">
            <MotionSkeleton className="h-4 w-48" />
            <MotionSkeleton className="h-3 w-20 bg-muted/55" />
          </div>

          <div className="flex-1 flex flex-col justify-between gap-2.5 pt-1">
            {[2, 2, 1, 1].map((cols, rowIdx) => (
              <div
                key={rowIdx}
                className={cols === 2 ? "grid grid-cols-1 sm:grid-cols-2 gap-2.5" : "grid grid-cols-1"}
              >
                {Array.from({ length: cols }).map((_, cardIdx) => (
                  <div
                    key={cardIdx}
                    className="rounded-2xl border border-border/50 bg-muted/20 p-3 min-h-[78px] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-muted/80 animate-pulse shrink-0" />
                        <MotionSkeleton className="h-3.5 w-24" />
                      </div>
                      <MotionSkeleton className="h-3.5 w-10" />
                    </div>
                    <MotionSkeleton className="h-1.5 w-full rounded-full" />
                    <MotionSkeleton className="h-2.5 w-4/5 bg-muted/55" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Dưới: Hiệu suất chủ đề (col-7) & Khung CEFR + 10 trận (col-5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 relative overflow-hidden p-5 sm:p-6 rounded-3xl border bg-card/70 shadow-lg space-y-4">
          <ShimmerOverlay delay={0.12} />
          <div className="flex items-center justify-between border-b pb-3">
            <MotionSkeleton className="h-4 w-56" />
            <MotionSkeleton className="h-3 w-16 bg-muted/55" />
          </div>
          <div className="space-y-3">
            <MotionSkeleton className="h-3 w-40 bg-muted/60" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="p-3 rounded-xl border border-border/50 space-y-2">
                  <MotionSkeleton className="h-3.5 w-20" />
                  <div className="flex justify-between">
                    <MotionSkeleton className="h-4 w-10" />
                    <MotionSkeleton className="h-3 w-12 bg-muted/55" />
                  </div>
                </div>
              ))}
            </div>
            <MotionSkeleton className="h-3 w-36 bg-muted/60 pt-1" />
            <MotionSkeleton className="h-10 w-full rounded-xl bg-muted/40" />
          </div>
        </div>

        <div className="lg:col-span-5 relative overflow-hidden p-5 sm:p-6 rounded-3xl border bg-card/70 shadow-lg flex flex-col justify-between space-y-4">
          <ShimmerOverlay delay={0.22} />
          <div className="space-y-4">
            <div className="border-b pb-3">
              <MotionSkeleton className="h-4 w-48" />
            </div>
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="space-y-1.5">
                  <div className="flex justify-between">
                    <MotionSkeleton className="h-3 w-28" />
                    <MotionSkeleton className="h-3 w-16 bg-muted/60" />
                  </div>
                  <MotionSkeleton className="h-1.5 w-full rounded-full" />
                </div>
              ))}
            </div>
          </div>
          <div className="pt-2 border-t space-y-2">
            <MotionSkeleton className="h-3 w-36 bg-muted/55" />
            <div className="flex items-center gap-1.5 flex-wrap">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="w-7 h-7 rounded-lg bg-muted/75 animate-pulse" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   5. SubscriptionSkeleton — Khớp toàn bộ 5 sections của SubscriptionView
   ───────────────────────────────────────────────────────── */
export function SubscriptionSkeleton() {
  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      {/* SECTION 1: 2 Cards trên cùng (Trạng thái hội viên & Cài đặt) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        <Card className="relative overflow-hidden border-2">
          <ShimmerOverlay />
          <CardHeader className="pb-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-muted/80 animate-pulse shrink-0" />
              <div className="space-y-2 flex-1">
                <div className="flex items-center gap-2">
                  <MotionSkeleton className="h-4 w-28" />
                  <MotionSkeleton className="h-4 w-16 rounded-full" />
                </div>
                <MotionSkeleton className="h-3 w-48 bg-muted/55" />
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 pt-0">
            <div className="rounded-xl bg-muted/40 p-2.5 border border-border/60 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-muted/80 animate-pulse" />
                <div className="space-y-1.5">
                  <MotionSkeleton className="h-2.5 w-24 bg-muted/55" />
                  <MotionSkeleton className="h-3.5 w-32" />
                </div>
              </div>
              <MotionSkeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <MotionSkeleton className="h-13 rounded-lg" />
              <MotionSkeleton className="h-13 rounded-lg" />
            </div>
            <div className="flex items-center justify-between gap-2 bg-muted/50 rounded-lg px-3 py-2">
              <div className="space-y-1">
                <MotionSkeleton className="h-2.5 w-16 bg-muted/55" />
                <MotionSkeleton className="h-4 w-24" />
              </div>
              <MotionSkeleton className="h-7 w-[72px] rounded-full" />
            </div>
          </CardContent>
        </Card>

        <Card className="relative overflow-hidden">
          <ShimmerOverlay delay={0.14} />
          <CardHeader className="pb-3">
            <MotionSkeleton className="h-4 w-44" />
          </CardHeader>
          <CardContent className="space-y-4 pt-0">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <MotionSkeleton className="h-2.5 w-16 bg-muted/55" />
                <MotionSkeleton className="h-4 w-28" />
              </div>
              <div className="space-y-1.5">
                <MotionSkeleton className="h-2.5 w-16 bg-muted/55" />
                <MotionSkeleton className="h-4 w-28" />
              </div>
            </div>
            <div className="border-t" />
            <div className="space-y-3.5">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="flex items-center justify-between gap-3">
                  <div className="space-y-1.5 flex-1">
                    <MotionSkeleton className="h-3.5 w-32" />
                    <MotionSkeleton className="h-2.5 w-48 bg-muted/55" />
                  </div>
                  <MotionSkeleton className="h-5 w-9 rounded-full shrink-0" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* SECTION 2: Gói Hội viên */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <MotionSkeleton className="h-4 w-28" />
          <div className="flex items-center gap-2">
            <MotionSkeleton className="h-7 w-28 rounded-md" />
            <MotionSkeleton className="h-7 w-28 rounded-md" />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 pb-2">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="relative overflow-hidden rounded-2xl border bg-card p-5 space-y-4 flex flex-col justify-between min-h-[300px]"
            >
              <ShimmerOverlay delay={idx * 0.12} />
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <MotionSkeleton className="h-5 w-20 rounded-full" />
                  <MotionSkeleton className="h-5 w-14 rounded-full bg-muted/55" />
                </div>
                <MotionSkeleton className="h-6 w-32" />
                <MotionSkeleton className="h-8 w-36" />
                <MotionSkeleton className="h-3 w-full bg-muted/55" />
                <div className="border-t pt-3 space-y-2.5">
                  {Array.from({ length: 4 }).map((__, lineIdx) => (
                    <div key={lineIdx} className="flex items-center gap-2">
                      <div className="w-4 h-4 rounded-full bg-muted/75 shrink-0" />
                      <MotionSkeleton className="h-3 flex-1 bg-muted/60" />
                    </div>
                  ))}
                </div>
              </div>
              <MotionSkeleton className="h-9 w-full rounded-xl" />
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 bg-muted/40 rounded-xl border">
          <MotionSkeleton className="h-4 w-64 bg-muted/60" />
          <MotionSkeleton className="h-9 w-32 rounded-xl" />
        </div>
      </div>

      {/* SECTION 3: Hàng gói nạp Coin / Diamond */}
      <div className="space-y-3">
        <MotionSkeleton className="h-4 w-24" />
        <div className="flex flex-wrap gap-3 pt-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="relative overflow-hidden w-36 h-24 rounded-xl border bg-card p-3 flex flex-col justify-between"
            >
              <ShimmerOverlay delay={idx * 0.08} />
              <div className="flex items-center gap-1.5">
                <div className="w-4 h-4 rounded-full bg-muted/80" />
                <MotionSkeleton className="h-4 w-16" />
              </div>
              <MotionSkeleton className="h-3.5 w-20 bg-muted/60" />
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 5: Bảng lịch sử giao dịch */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="space-y-1.5">
              <MotionSkeleton className="h-4 w-36" />
              <MotionSkeleton className="h-3 w-48 bg-muted/55" />
            </div>
            <MotionSkeleton className="h-4 w-36 hidden sm:block bg-muted/55" />
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="rounded-xl border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="text-xs font-semibold">Mã đơn</TableHead>
                  <TableHead className="text-xs font-semibold">Thời gian</TableHead>
                  <TableHead className="text-xs font-semibold">Nội dung</TableHead>
                  <TableHead className="text-xs font-semibold text-right">Số tiền</TableHead>
                  <TableHead className="text-xs font-semibold text-center">Trạng thái</TableHead>
                  <TableHead className="text-xs font-semibold text-right">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={i} className="hover:bg-transparent">
                    <TableCell><MotionSkeleton className="h-3.5 w-16" /></TableCell>
                    <TableCell><MotionSkeleton className="h-3.5 w-24 bg-muted/60" /></TableCell>
                    <TableCell><MotionSkeleton className="h-3.5 w-36" /></TableCell>
                    <TableCell><MotionSkeleton className="h-3.5 w-20 ml-auto" /></TableCell>
                    <TableCell><MotionSkeleton className="h-5 w-20 rounded-full mx-auto bg-muted/60" /></TableCell>
                    <TableCell><MotionSkeleton className="h-6 w-14 rounded-md ml-auto bg-muted/60" /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   6. AchievementsHub Skeletons (Quests, Achievements, Collections, Items, Leaderboard)
   ───────────────────────────────────────────────────────── */
export function QuestsSkeleton() {
  return (
    <div className="space-y-6">
      {["Daily Goals", "Weekly Goals"].map((sectionLabel, sectionIdx) => (
        <Card key={sectionLabel} className="border shadow-sm overflow-hidden">
          <div className="bg-primary/5 px-6 py-4 border-b flex items-center gap-2">
            <div className="w-5 h-5 rounded bg-muted/80 animate-pulse" />
            <MotionSkeleton className="h-5 w-28" />
          </div>
          <CardContent className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="relative overflow-hidden rounded-xl border bg-card p-4 flex flex-col justify-between gap-3"
                >
                  <ShimmerOverlay delay={(sectionIdx * 3 + idx) * 0.08} />
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-muted/80 animate-pulse shrink-0" />
                    <div className="space-y-1.5 flex-1">
                      <MotionSkeleton className="h-4 w-3/4" />
                      <MotionSkeleton className="h-3 w-full bg-muted/55" />
                    </div>
                  </div>
                  <div className="space-y-1.5 mt-1">
                    <div className="flex justify-between">
                      <MotionSkeleton className="h-3 w-16 bg-muted/55" />
                      <MotionSkeleton className="h-3 w-10" />
                    </div>
                    <MotionSkeleton className="h-2 w-full rounded-full" />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-border">
                    <div className="flex items-center gap-2">
                      <MotionSkeleton className="h-9 w-16 rounded-xl" />
                      <MotionSkeleton className="h-9 w-16 rounded-xl" />
                    </div>
                    <MotionSkeleton className="h-9 w-24 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function AchievementsGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {Array.from({ length: count }).map((_, idx) => (
        <Card key={idx} className="relative overflow-hidden border bg-card">
          <ShimmerOverlay delay={(idx % 3) * 0.12} />
          <CardContent className="p-5 flex flex-col justify-between gap-4 h-full">
            <div className="flex items-start justify-between gap-3">
              <div className="w-11 h-11 rounded-xl bg-muted/80 animate-pulse shrink-0" />
              <div className="w-12 h-12 rounded-full border-4 border-muted/70 animate-pulse shrink-0" />
            </div>
            <div className="space-y-1.5">
              <MotionSkeleton className="h-4 w-2/3" />
              <MotionSkeleton className="h-3 w-full bg-muted/55" />
              <MotionSkeleton className="h-3 w-4/5 bg-muted/45" />
            </div>
            <div className="space-y-3 mt-auto">
              <div className="flex items-center justify-between pt-3 border-t border-border/60">
                <MotionSkeleton className="h-3 w-28 bg-muted/55" />
                <MotionSkeleton className="h-3 w-12" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  <MotionSkeleton className="h-6 w-14 rounded-lg" />
                  <MotionSkeleton className="h-6 w-14 rounded-lg" />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function CollectionsGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="relative overflow-hidden rounded-xl border-2 border-border bg-card flex flex-col"
        >
          <ShimmerOverlay delay={idx * 0.12} />
          <div className="aspect-video w-full bg-muted/70 animate-pulse relative p-4 flex flex-col justify-between">
            <MotionSkeleton className="h-5 w-14 rounded-md ml-auto" />
            <MotionSkeleton className="h-6 w-40" />
          </div>
          <div className="p-4 border-t space-y-2.5">
            <MotionSkeleton className="h-3 w-5/6 bg-muted/55" />
            <MotionSkeleton className="h-2 w-full rounded-full" />
            <div className="flex justify-between pt-1">
              <MotionSkeleton className="h-3 w-24 bg-muted/55" />
              <MotionSkeleton className="h-3 w-20" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function CollectionItemsSkeleton() {
  return (
    <div className="space-y-10">
      {/* Phần 1: 6 cột Avatars 1:1 */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 border-b pb-2.5">
          <MotionSkeleton className="h-5 w-20" />
          <MotionSkeleton className="h-4 w-14 rounded-md bg-muted/55" />
          <MotionSkeleton className="h-5 w-16 rounded-md ml-auto bg-muted/60" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Card key={idx} className="relative overflow-hidden p-3 flex flex-col items-center gap-2.5">
              <ShimmerOverlay delay={idx * 0.08} />
              <div className="w-full aspect-square rounded-xl bg-muted/70 animate-pulse" />
              <MotionSkeleton className="h-3.5 w-3/4" />
              <MotionSkeleton className="h-3 w-1/2 bg-muted/55" />
              <MotionSkeleton className="h-8 w-full rounded-lg" />
            </Card>
          ))}
        </div>
      </div>

      {/* Phần 2: 2 cột Cover Photos 16:9 */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 border-b pb-2.5">
          <MotionSkeleton className="h-5 w-28" />
          <MotionSkeleton className="h-4 w-16 rounded-md bg-muted/55" />
          <MotionSkeleton className="h-5 w-16 rounded-md ml-auto bg-muted/60" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {Array.from({ length: 2 }).map((_, idx) => (
            <Card key={idx} className="relative overflow-hidden">
              <ShimmerOverlay delay={idx * 0.14} />
              <div className="aspect-video w-full bg-muted/70 animate-pulse" />
              <CardContent className="p-4 flex items-center justify-between gap-4">
                <div className="space-y-1.5 flex-1">
                  <MotionSkeleton className="h-4 w-36" />
                  <MotionSkeleton className="h-3 w-52 bg-muted/55" />
                </div>
                <MotionSkeleton className="h-9 w-24 rounded-lg shrink-0" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AchievementLeaderboardSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="bg-primary/5 hover:bg-primary/5">
          <TableHead className="w-16 sm:w-20 text-center font-bold">Hạng</TableHead>
          <TableHead className="font-bold">Học viên</TableHead>
          <TableHead className="font-bold hidden sm:table-cell">Bậc Rank</TableHead>
          <TableHead className="text-center font-bold hidden sm:table-cell">Level</TableHead>
          <TableHead className="text-right pr-6 sm:pr-8 font-bold">Điểm mùa giải</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {Array.from({ length: rows }).map((_, i) => (
          <TableRow key={i} className="hover:bg-transparent">
            <TableCell className="text-center">
              <div className="w-6 h-6 rounded-full bg-muted/80 animate-pulse mx-auto" />
            </TableCell>
            <TableCell>
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-full bg-muted/80 animate-pulse shrink-0" />
                <div className="space-y-1.5">
                  <MotionSkeleton className="h-3.5 w-28 sm:w-36" />
                  <MotionSkeleton className="h-2.5 w-16 sm:hidden bg-muted/55" />
                </div>
              </div>
            </TableCell>
            <TableCell className="hidden sm:table-cell">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-muted/75 animate-pulse shrink-0" />
                <MotionSkeleton className="h-3.5 w-20" />
              </div>
            </TableCell>
            <TableCell className="hidden sm:table-cell">
              <MotionSkeleton className="h-5 w-12 rounded-full mx-auto bg-muted/65" />
            </TableCell>
            <TableCell className="text-right pr-6 sm:pr-8">
              <MotionSkeleton className="h-4 w-16 ml-auto" />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/* ─────────────────────────────────────────────────────────
   7. ShadowingLibrarySkeleton — Khớp Video cards ở ShadowingView
   ───────────────────────────────────────────────────────── */
export function ShadowingLibrarySkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="w-5 h-5 rounded bg-muted/80 animate-pulse" />
        <MotionSkeleton className="h-5 w-36" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {Array.from({ length: count }).map((_, idx) => (
          <Card key={idx} className="relative overflow-hidden flex flex-col">
            <ShimmerOverlay delay={idx * 0.12} />
            <div className="relative h-48 w-full bg-muted/75 animate-pulse">
              <MotionSkeleton className="h-5 w-12 rounded absolute bottom-2 right-2" />
            </div>
            <CardContent className="p-4 flex-1 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <MotionSkeleton className="h-4 w-5/6" />
                <MotionSkeleton className="h-4 w-2/3 bg-muted/60" />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-border/50">
                <MotionSkeleton className="h-3.5 w-24 bg-muted/55" />
                <MotionSkeleton className="h-8 w-20 rounded-md" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   8. ProfileSkeleton — Khớp ProfileView (Cover + Avatar + 3 Tabs + 2 Cards + 4 Stats + Rank)
   ───────────────────────────────────────────────────────── */
export function ProfileSkeleton() {
  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      {/* Cover Photo */}
      <div className="relative overflow-hidden w-full h-56 md:h-72 lg:h-80 rounded-2xl bg-muted/75 animate-pulse">
        <ShimmerOverlay />
      </div>

      {/* Avatar & Header Info */}
      <div className="flex flex-col md:flex-row items-center md:items-end gap-5 px-4 sm:px-6 -mt-12 md:-mt-16 relative z-10">
        <div className="w-28 h-28 md:w-32 md:h-32 rounded-full border-4 border-background bg-muted animate-pulse shrink-0 shadow-lg" />
        <div className="pb-1 space-y-2 flex flex-col items-center md:items-start">
          <div className="flex items-center gap-2">
            <MotionSkeleton className="h-7 w-44" />
            <MotionSkeleton className="h-5 w-16 rounded-full" />
          </div>
          <MotionSkeleton className="h-4 w-52 bg-muted/55" />
        </div>
      </div>

      {/* Navigation Sub-tabs (3 tabs) */}
      <div className="border bg-card/50 rounded-xl px-2 py-1.5 flex items-center gap-1">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div key={idx} className="flex-1 py-2.5 px-4 flex items-center justify-center">
            <MotionSkeleton className="h-4 w-28" />
          </div>
        ))}
      </div>

      {/* Card 1: Giới thiệu */}
      <Card className="relative overflow-hidden">
        <ShimmerOverlay delay={0.1} />
        <CardContent className="pt-6 space-y-4">
          <div className="border-b pb-3">
            <MotionSkeleton className="h-6 w-32" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="p-3 rounded-xl bg-muted/30 border border-border/60 flex items-center gap-3">
                <div className="w-4 h-4 rounded bg-muted/80 shrink-0" />
                <MotionSkeleton className="h-3.5 flex-1 bg-muted/60" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Card 2: Chỉ số & Tài sản */}
      <Card className="relative overflow-hidden">
        <ShimmerOverlay delay={0.2} />
        <CardContent className="pt-6 space-y-6">
          <div className="border-b pb-3">
            <MotionSkeleton className="h-6 w-40" />
          </div>

          {/* Level & EXP box */}
          <div className="bg-muted/30 p-4 rounded-2xl border space-y-4">
            <div className="flex justify-between items-end">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-muted/80 animate-pulse shrink-0" />
                <div className="space-y-1.5">
                  <MotionSkeleton className="h-3 w-28 bg-muted/55" />
                  <MotionSkeleton className="h-5 w-36" />
                </div>
              </div>
              <MotionSkeleton className="h-6 w-28" />
            </div>
            <MotionSkeleton className="h-2.5 w-full rounded-full" />
          </div>

          {/* Grid 4 Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="p-4 rounded-2xl border bg-card space-y-3">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-muted/80 animate-pulse shrink-0" />
                  <MotionSkeleton className="h-3.5 w-20 bg-muted/60" />
                </div>
                <div className="space-y-1.5">
                  <MotionSkeleton className="h-6 w-16" />
                  <MotionSkeleton className="h-3 w-24 bg-muted/55" />
                </div>
              </div>
            ))}
          </div>

          {/* Arena Rank Showcase Strip */}
          <div className="p-4 sm:p-5 rounded-2xl border bg-muted/20 flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-muted/80 animate-pulse shrink-0" />
              <div className="space-y-2">
                <MotionSkeleton className="h-5 w-36" />
                <MotionSkeleton className="h-3 w-48 bg-muted/55" />
              </div>
            </div>
            <MotionSkeleton className="h-9 w-28 rounded-xl hidden sm:block" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
