import * as React from "react";
import { motion } from "motion/react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./utils";

type NoInferCompat<T> = [T][T extends any ? 0 : never];

export interface SegmentedTabItem<T extends string = string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  badge?: string | number;
  iconClassName?: string;
  activeTextClassName?: string;
  activePillClassName?: string;
  badgeClassName?: string;
}

interface SegmentedTabBarProps<T extends string> {
  tabs: SegmentedTabItem<NoInferCompat<T>>[];
  value: T;
  onChange: (value: NoInferCompat<T>) => void;
  layoutId: string;
  variant?: "profile" | "arena" | "header";
  className?: string;
  minTabWidthClassName?: string;
}

export function SegmentedTabBar<T extends string>({
  tabs,
  value,
  onChange,
  layoutId,
  variant = "profile",
  className,
  minTabWidthClassName,
}: SegmentedTabBarProps<T>) {
  const containerStyles =
    variant === "arena"
      ? "border border-border/80 bg-muted/50 rounded-2xl p-1.5 flex items-center gap-1.5 overflow-x-auto shadow-xs"
      : variant === "header"
        ? "inline-flex items-center gap-1 rounded-xl border border-border/80 bg-muted/50 p-1 w-full sm:w-auto overflow-x-auto"
        : "border bg-card/60 rounded-xl p-1.5 flex items-center gap-1 overflow-x-auto";

  const defaultButtonWidth =
    variant === "header"
      ? "flex-1 sm:flex-initial px-4 py-2"
      : minTabWidthClassName || "flex-1 min-w-[130px] py-2.5 px-3.5";

  const buttonRadius = variant === "arena" ? "rounded-xl" : "rounded-lg";

  const defaultPillStyles =
    variant === "arena"
      ? "rounded-xl bg-background shadow-sm border border-primary/25 ring-1 ring-primary/10"
      : "rounded-lg bg-background shadow-sm border border-border/70";

  return (
    <div role="tablist" className={cn(containerStyles, className)}>
      {tabs.map((tab) => {
        const isActive = value === tab.value;
        const IconComp = tab.icon;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.value)}
            className={cn(
              "relative text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 sm:shrink cursor-pointer",
              buttonRadius,
              defaultButtonWidth,
              isActive
                ? tab.activeTextClassName || "text-primary"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
            )}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                className={cn("absolute inset-0", defaultPillStyles, tab.activePillClassName)}
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-2">
              {IconComp && (
                <IconComp
                  className={cn(
                    "h-4 w-4 shrink-0 transition-colors",
                    isActive ? tab.iconClassName : tab.iconClassName || ""
                  )}
                />
              )}
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge !== null && tab.badge !== "" && (
                <span
                  className={cn(
                    "text-[11px] font-semibold px-2 py-0.5 rounded-full leading-none",
                    isActive
                      ? "bg-primary/12 text-primary"
                      : "bg-muted text-muted-foreground",
                    tab.badgeClassName
                  )}
                >
                  {tab.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface UnderlineTabBarProps<T extends string> {
  tabs: SegmentedTabItem<NoInferCompat<T>>[];
  value: T;
  onChange: (value: NoInferCompat<T>) => void;
  layoutId: string;
  className?: string;
}

export function UnderlineTabBar<T extends string>({
  tabs,
  value,
  onChange,
  layoutId,
  className,
}: UnderlineTabBarProps<T>) {
  return (
    <div role="tablist" className={cn("flex items-center gap-1 border-b overflow-x-auto", className)}>
      {tabs.map((tab) => {
        const isSelected = value === tab.value;
        const IconComp = tab.icon;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => onChange(tab.value)}
            className={cn(
              "relative px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-2 cursor-pointer",
              isSelected
                ? "text-primary"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {IconComp && <IconComp className={cn("h-4 w-4 shrink-0", tab.iconClassName)} />}
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== null && tab.badge !== "" && (
              <span
                className={cn(
                  "text-[11px] font-semibold px-1.5 py-0.5 rounded-full leading-none",
                  isSelected ? "bg-primary/12 text-primary" : "bg-muted text-muted-foreground",
                  tab.badgeClassName
                )}
              >
                {tab.badge}
              </span>
            )}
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
