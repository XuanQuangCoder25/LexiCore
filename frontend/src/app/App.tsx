import { useState, useEffect, useCallback } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "./components/ui/sidebar";
import { AppSidebar } from "./components/AppSidebar";
import { DashboardView } from "./components/dashboard/DashboardView";
import { CoursesView } from "./components/dashboard/CoursesView";
import { FlashcardsView } from "./components/dashboard/FlashcardsView";
import { ShadowingView } from "./components/dashboard/ShadowingView";
import { PracticeView } from "./components/dashboard/PracticeView";
import { CommunityView } from "./components/dashboard/CommunityView";
import { AchievementsView } from "./components/dashboard/AchievementsView";
import { ArenaView } from "./components/dashboard/ArenaView";
import { CreatorStudioView } from "./components/dashboard/CreatorStudioView";
import { StoreView } from "./components/dashboard/StoreView";
import { PrivateSpaceView } from "./components/dashboard/PrivateSpaceView";
import { AdminView } from "./components/dashboard/AdminEconomyView";
import { AdminFinanceView } from "./components/dashboard/AdminFinanceView";
import { AdminDashboardView } from "./components/dashboard/AdminDashboardView";
import { AdminHRView } from "./components/dashboard/AdminHRView";
import { AdminArenaView } from "./components/dashboard/AdminArenaView";
import { AdminModerationView } from "./components/dashboard/AdminModerationView";
import { AdminMarketingView } from "./components/dashboard/AdminMarketingView";
import { ExamView } from "./components/dashboard/ExamView";
import { ProfileView } from "./components/dashboard/ProfileView";
import { SettingsView } from "./components/dashboard/SettingsView";
import { SubscriptionView } from "./components/dashboard/SubscriptionView";
import { NotificationPopover } from "./components/global/NotificationPopover";
import { FriendsPanel } from "./components/global/FriendsPanel";
import { FriendsButton } from "./components/global/FriendsButton";
import { FriendlyInviteToast } from "./components/dashboard/arena/FriendlyInviteToast";
import { FriendlyInviteModal } from "./components/dashboard/arena/FriendlyInviteModal";
import { MatchedPayload } from "./services/arena-socket.service";
import { ChatButton } from "./components/global/ChatButton";
import { ChatDialog } from "./components/global/ChatDialog";
import { SocialProvider, useSocial } from "./features/social/SocialContext";
import { getChatSocket } from "./features/social/chat-socket";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./components/ui/popover";
import {
  AlertTriangle,
  CircleDollarSign,
  Clock,
  Flame,
  Gem,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Snowflake,
  ShoppingBag,
} from "lucide-react";
import { AnimatedBalanceNumber } from "./components/dashboard/store/StoreEffects";
import { toast } from "sonner";
import {
  createDefaultStreakInfo,
  formatRestoreCountdown,
  getStreakVisualMeta,
  navigateToStreakRestoreStore,
  restoreStreakUsingItem,
  type StreakStatusInfo,
} from "./utils/streakHelper";
import { MaintenancePage } from "./components/global/MaintenancePage";
import { tokenStore } from "./services/tokenStore";
import {
  MaintenanceState,
  SYSTEM_MAINTENANCE_EVENT,
  formatMaintenanceCountdown,
  installMaintenanceFetchInterceptor,
  normalizeMaintenanceState,
} from "./services/maintenance";

const TAB_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  courses: "Courses",
  flashcards: "Flashcards",
  shadowing: "Shadowing",
  practice: "Practice",
  exam: "Exam",
  arena: "PvP Arena",
  community: "Community",
  "private-space": "Private Space",
  creator: "Creator Studio",
  store: "Store",
  achievements: "Achievements",
  admin: "Admin Panel",
  "admin-dashboard": "Admin Dashboard",
  "admin-hr": "Admin - Human Resources",
  "admin-economy": "Admin - Shop & Gamification",
  "admin-finance": "Admin - Finance",
  "admin-moderation": "Admin - Moderation",
  "admin-marketing": "Admin - Marketing & Campaigns",
  "admin-arena": "Admin - Arena Words",
  profile: "Profile",
  settings: "Settings",
  subscription: "Gói Hội viên",
};

function AppContent() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const initialTab =
    (location.state as any)?.tab ||
    searchParams.get("tab") ||
    "dashboard";
  const [activeTab, setActiveTab] = useState(initialTab);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [coins, setCoins] = useState(0);
  const [diamonds, setDiamonds] = useState(0);
  const [userStreak, setUserStreak] = useState(0);
  const [streakInfo, setStreakInfo] = useState<StreakStatusInfo | null>(null);
  const [streakPopoverOpen, setStreakPopoverOpen] = useState(false);
  const [restoringStreak, setRestoringStreak] = useState(false);
  const [streakNowMs, setStreakNowMs] = useState<number>(() => Date.now());
  const [initialStoreNav, setInitialStoreNav] = useState<{
    tab?: "store" | "inventory";
    category?: string;
    nonce: number;
  }>({ nonce: 0 });
  const [userRole, setUserRole] = useState<string | null>(() => localStorage.getItem("lexicore_user_role"));
  const [authResolved, setAuthResolved] = useState(false);
  const [creatorStatus, setCreatorStatus] = useState<string | null>(null);
  const [userName, setUserName] = useState<string>("Guest");
  const [userId, setUserId] = useState<string | undefined>(undefined);
  const [userTier, setUserTier] = useState<"STARTER" | "PRO" | "ELITE" | null>(() => {
    return (localStorage.getItem("lexicore_user_tier") as any) || null;
  });
  const [pendingArenaMatch, setPendingArenaMatch] = useState<MatchedPayload | null>(null);
  const [initialArenaTab, setInitialArenaTab] = useState<"hub" | "history" | "leaderboard" | "analytics">("hub");
  const [isFriendlyModalOpen, setIsFriendlyModalOpen] = useState<boolean>(false);
  const [targetFriendForInvite, setTargetFriendForInvite] = useState<{ id: string; fullName: string; avatarUrl?: string | null } | null>(null);
  const [friendlyRestoreTick, setFriendlyRestoreTick] = useState<number>(0);
  const [maintenance, setMaintenance] = useState<MaintenanceState>({
    active: false,
    scheduled: false,
    phase: "NONE",
  });
  const [countdownNowMs, setCountdownNowMs] = useState<number>(() => Date.now());

  // Kiểm tra tình trạng bảo trì hệ thống + bắt 503 toàn cục + lắng nghe Socket real-time
  useEffect(() => {
    installMaintenanceFetchInterceptor();

    const checkSystemStatus = () => {
      fetch("/api/system/status")
        .then((res) => res.json())
        .then((data) => {
          if (data && data.success) {
            setMaintenance(normalizeMaintenanceState(data));
          }
        })
        .catch(() => {});
    };

    const handleMaintenanceEvent = (e: Event) => {
      const detail = (e as CustomEvent<MaintenanceState>).detail;
      if (detail) {
        setMaintenance(detail);
      }
    };

    window.addEventListener(SYSTEM_MAINTENANCE_EVENT, handleMaintenanceEvent);
    checkSystemStatus();
    const interval = setInterval(checkSystemStatus, 45000);
    return () => {
      window.removeEventListener(SYSTEM_MAINTENANCE_EVENT, handleMaintenanceEvent);
      clearInterval(interval);
    };
  }, []);

  // Lắng nghe sự kiện Socket real-time từ namespace /chat (luôn mở toàn app, kể cả trên MaintenancePage)
  useEffect(() => {
    const socket = getChatSocket(userId);
    if (!socket.connected) {
      socket.connect();
    }
    const handleSocketMaintenance = (payload: any) => {
      if (!payload) return;
      setMaintenance(normalizeMaintenanceState(payload));
    };
    socket.on("system:maintenance_updated", handleSocketMaintenance);
    return () => {
      socket.off("system:maintenance_updated", handleSocketMaintenance);
    };
  }, [userId]);

  // Đếm ngược từng giây khi ở chế độ chuẩn bị bảo trì (SCHEDULED) & đồng bộ chuyển trạng thái đúng giờ
  useEffect(() => {
    if (maintenance.phase !== "SCHEDULED" || !maintenance.startsAt) return;
    setCountdownNowMs(Date.now());
    const startsAtMs = new Date(maintenance.startsAt).getTime();
    let syncedAtBoundary = false;

    const timer = setInterval(() => {
      const now = Date.now();
      setCountdownNowMs(now);
      if (now >= startsAtMs && !syncedAtBoundary) {
        syncedAtBoundary = true;
        fetch("/api/system/status")
          .then((res) => res.json())
          .then((data) => {
            if (data && data.success) {
              setMaintenance(normalizeMaintenanceState(data));
            }
          })
          .catch(() => {});
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [maintenance.phase, maintenance.startsAt]);

  // Sync tab khi location state hoặc search params thay đổi
  useEffect(() => {
    const tabFromState = (location.state as any)?.tab || searchParams.get("tab");
    if (tabFromState && TAB_LABELS[tabFromState]) {
      setActiveTab(tabFromState);
    }
  }, [location.state, searchParams]);


  const { isChatOpen, setIsChatOpen, openChatWithFriend } = useSocial();

  const syncAuthMe = useCallback(() => {
    const token = tokenStore.getToken();
    return fetch("/api/auth/me", {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (!data) return;
        if (data?.coin_balance !== undefined) setCoins(data.coin_balance);
        if (data?.diamond_balance !== undefined) setDiamonds(Number(data.diamond_balance || 0));
        if (data?.streak_info) {
          setStreakInfo(data.streak_info);
          setUserStreak(Number(data.streak_info.displayStreak ?? data.current_streak ?? 0));
        } else if (data?.current_streak !== undefined) {
          const val = Number(data.current_streak || 0);
          setUserStreak(val);
          setStreakInfo(createDefaultStreakInfo(val, data?.tier === "ELITE"));
        }
        if (data?.role) {
          const normalizedRole = data.role.toLowerCase();
          setUserRole(normalizedRole);
          localStorage.setItem("lexicore_user_role", normalizedRole);
        }
        const statusVal = data?.creator_status ?? null;
        setCreatorStatus(statusVal);
        localStorage.setItem("lexicore_creator_status", statusVal || "");
        if (data?.id) setUserId(data.id);
        if (data?.full_name) setUserName(data.full_name);
        if (data?.tier !== undefined) {
          setUserTier(data.tier);
          if (data.tier) localStorage.setItem("lexicore_user_tier", data.tier);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    syncAuthMe().finally(() => setAuthResolved(true));
  }, [syncAuthMe]);

  useEffect(() => {
    if (!streakInfo?.canRestore) return;
    setStreakNowMs(Date.now());
    const timer = window.setInterval(() => setStreakNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [streakInfo?.canRestore]);

  // Lắng nghe sự kiện chuyển hướng tab toàn cục (ví dụ từ Chat chuyển sang Community)
  useEffect(() => {
    const handleNavigateTab = (e: any) => {
      if (e.detail?.arenaTab) {
        setInitialArenaTab(e.detail.arenaTab);
      }
      if (e.detail?.tab === "store" && (e.detail?.storeTab || e.detail?.storeCategory)) {
        setInitialStoreNav((prev) => ({
          tab: e.detail.storeTab,
          category: e.detail.storeCategory,
          nonce: prev.nonce + 1,
        }));
      }
      if (e.detail?.tab) {
        setActiveTab(e.detail.tab);
      }
    };
    const handleTierChange = (e: any) => {
      if (e.detail?.tier !== undefined) {
        setUserTier(e.detail.tier);
        if (e.detail.tier) localStorage.setItem("lexicore_user_tier", e.detail.tier);
        else localStorage.removeItem("lexicore_user_tier");
        syncAuthMe();
      }
    };
    const handleWalletChange = (e: any) => {
      if (e.detail?.coinBalance !== undefined) {
        setCoins(Number(e.detail.coinBalance));
      }
      if (e.detail?.diamondBalance !== undefined) {
        setDiamonds(Number(e.detail.diamondBalance));
      }
      if (e.detail?.streakInfo) {
        setStreakInfo(e.detail.streakInfo);
        setUserStreak(Number(e.detail.streakInfo.displayStreak ?? 0));
      } else if (e.detail?.streak !== undefined) {
        setUserStreak(Number(e.detail.streak));
      }
    };
    const handleStreakRefresh = () => {
      syncAuthMe();
    };
    const handleOpenFriendlyInvite = () => {
      setTargetFriendForInvite(null);
      setFriendlyRestoreTick((prev) => prev + 1);
      setIsFriendlyModalOpen(true);
    };
    const handleChallengeUser = (e: any) => {
      const friend = e.detail;
      if (friend) {
        setTargetFriendForInvite({
          id: friend.id,
          fullName: friend.full_name || friend.fullName,
          avatarUrl: friend.avatar_url || friend.avatarUrl,
        });
      } else {
        setTargetFriendForInvite(null);
      }
      setFriendlyRestoreTick((prev) => prev + 1);
      setIsFriendlyModalOpen(true);
    };
    const handleCloseFriendlyInvite = () => {
      setIsFriendlyModalOpen(false);
    };
    window.addEventListener("navigate-tab", handleNavigateTab);
    window.addEventListener("membership-tier-change", handleTierChange);
    window.addEventListener("wallet-balance-change", handleWalletChange);
    window.addEventListener("streak-status-refresh", handleStreakRefresh);
    window.addEventListener("arena:open_friendly_invite", handleOpenFriendlyInvite);
    window.addEventListener("arena:challenge_user", handleChallengeUser);
    window.addEventListener("arena:close_friendly_invite", handleCloseFriendlyInvite);
    return () => {
      window.removeEventListener("navigate-tab", handleNavigateTab);
      window.removeEventListener("membership-tier-change", handleTierChange);
      window.removeEventListener("wallet-balance-change", handleWalletChange);
      window.removeEventListener("streak-status-refresh", handleStreakRefresh);
      window.removeEventListener("arena:open_friendly_invite", handleOpenFriendlyInvite);
      window.removeEventListener("arena:challenge_user", handleChallengeUser);
      window.removeEventListener("arena:close_friendly_invite", handleCloseFriendlyInvite);
    };
  }, [syncAuthMe]);

  const handleChallenge = (friend?: any) => {
    setFriendsOpen(false);
    setIsChatOpen(false);
    setActiveTab("arena");
    if (friend) {
      setTargetFriendForInvite({
        id: friend.id,
        fullName: friend.full_name || friend.fullName,
        avatarUrl: friend.avatar_url || friend.avatarUrl,
      });
    } else {
      setTargetFriendForInvite(null);
    }
    setFriendlyRestoreTick((prev) => prev + 1);
    setIsFriendlyModalOpen(true);
  };

  const handleOpenChatWithFriend = (friend: { id: string; full_name: string; avatar_url: string | null }) => {
    setFriendsOpen(false);
    openChatWithFriend(friend);
  };

  const renderContent = () => {
    switch (activeTab) {
      case "dashboard": return <DashboardView onNavigateTab={setActiveTab} userName={userName} />;
      case "courses": return <CoursesView />;
      case "flashcards": return <FlashcardsView />;
      case "shadowing": return <ShadowingView />;
      case "practice": return <PracticeView />;
      case "exam": return <ExamView />;
      case "arena": return (
        <ArenaView
          initialPendingMatch={pendingArenaMatch}
          onClearPendingMatch={() => setPendingArenaMatch(null)}
          initialTab={initialArenaTab}
          onConsumeInitialTab={() => setInitialArenaTab("hub")}
        />
      );
      case "community": return <CommunityView />;
      case "private-space": return <PrivateSpaceView onNavigateTab={setActiveTab} userRole={userRole || "user"} creatorStatus={creatorStatus} />;
      case "creator": return <CreatorStudioView onNavigateTab={setActiveTab} userRole={userRole || "user"} creatorStatus={creatorStatus} />;
      case "store": return (
        <StoreView
          initialMainTab={initialStoreNav.tab}
          initialCategory={initialStoreNav.category}
          navNonce={initialStoreNav.nonce}
        />
      );
      case "achievements": return <AchievementsView />;
      case "admin":
      case "admin-economy": return <AdminView />;
      case "admin-finance": return <AdminFinanceView />;
      case "admin-dashboard": return <AdminDashboardView />;
      case "admin-hr": return <AdminHRView />;
      case "admin-moderation": return <AdminModerationView />;
      case "admin-marketing": return <AdminMarketingView />;
      case "admin-arena": return <AdminArenaView />;
      case "profile": return <ProfileView />;
      case "settings": return <SettingsView onNavigateTab={setActiveTab} userRole={userRole || "user"} />;
      case "subscription": return <SubscriptionView />;
      default: return <DashboardView onNavigateTab={setActiveTab} userName={userName} />;
    }
  };

  if (maintenance.active) {
    if (!authResolved && userRole !== "admin") {
      return (
        <div className="min-h-screen bg-[#050b14] flex items-center justify-center">
          <div className="w-8 h-8 border-4 border-cyan-500 border-t-transparent rounded-full animate-spin" />
        </div>
      );
    }
    if (userRole !== "admin") {
      return (
        <MaintenancePage
          title={maintenance.title}
          message={maintenance.message}
          estimatedEnd={maintenance.estimatedEnd}
        />
      );
    }
  }

  return (
    <SidebarProvider>
      {/* MARKER-MAKE-KIT-INVOKED */}
      <div className="flex h-screen w-full overflow-hidden">
        <AppSidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          coins={coins}
          isAdmin={userRole === "admin"}
          userName={userName}
          userRole={userRole || "user"}
          userTier={userTier}
        />
        <SidebarInset className="flex-1 overflow-hidden flex flex-col">
          {/* Top Header */}
          <header className="border-b px-6 py-3 flex items-center justify-between shrink-0 bg-background">
            <div className="flex items-center gap-3">
              <SidebarTrigger className="h-8 w-8" />
              <div className="h-4 w-px bg-border" />
              <h2 className="font-semibold">{TAB_LABELS[activeTab]}</h2>
            </div>
            <div className="flex items-center gap-2">
              {/* Coins Balance */}
              <div
                className="flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/35 rounded-lg px-3 py-1"
                title="Số dư LexiCoin"
              >
                <CircleDollarSign className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <AnimatedBalanceNumber
                  value={coins}
                  duration={300}
                  className="text-sm font-bold text-emerald-700 dark:text-emerald-300"
                />
              </div>
              {/* Diamond Balance */}
              <div
                className="flex items-center gap-1.5 bg-fuchsia-500/10 border border-fuchsia-500/35 rounded-lg px-3 py-1"
                title="Số dư Kim cương"
              >
                <Gem className="h-4 w-4 text-fuchsia-500 dark:text-fuchsia-400" />
                <AnimatedBalanceNumber
                  value={diamonds}
                  duration={300}
                  className="text-sm font-bold text-fuchsia-700 dark:text-fuchsia-300"
                />
              </div>
              {/* Friends Button */}
              <FriendsButton onClick={() => setFriendsOpen(true)} />
              {/* Chat Button */}
              <ChatButton onClick={() => setIsChatOpen(true)} />
              {/* Notifications */}
              <NotificationPopover />
              {/* Streak Pill + 48h Restore Indicator */}
              {(() => {
                const resolvedStreak =
                  streakInfo ?? createDefaultStreakInfo(userStreak, userTier === "ELITE");
                const flameMeta = getStreakVisualMeta(
                  resolvedStreak.flameState,
                  resolvedStreak.displayStreak
                );
                const countdownCompact = resolvedStreak.canRestore
                  ? formatRestoreCountdown(resolvedStreak.restoreExpiresAt, streakNowMs, true)
                  : "";
                const countdownFull = resolvedStreak.canRestore
                  ? formatRestoreCountdown(resolvedStreak.restoreExpiresAt, streakNowMs, false)
                  : "";

                const handleHeaderRestore = async () => {
                  if (!resolvedStreak.canRestore) return;
                  if (resolvedStreak.hasRestoreItem && resolvedStreak.restoreItemId) {
                    setRestoringStreak(true);
                    try {
                      const result = await restoreStreakUsingItem(resolvedStreak.restoreItemId);
                      if (result.ok) {
                        toast.success(result.message);
                        setStreakPopoverOpen(false);
                        await syncAuthMe();
                      } else {
                        toast.error(result.message);
                      }
                    } finally {
                      setRestoringStreak(false);
                    }
                  } else {
                    setStreakPopoverOpen(false);
                    navigateToStreakRestoreStore(false);
                  }
                };

                return (
                  <Popover open={streakPopoverOpen} onOpenChange={setStreakPopoverOpen}>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-full focus:outline-none"
                        title={
                          resolvedStreak.canRestore
                            ? `Có thể khôi phục chuỗi ${resolvedStreak.restorableStreak} ngày (còn ${countdownFull})`
                            : flameMeta.hint
                        }
                      >
                        <Badge
                          variant="secondary"
                          className={`text-xs px-2.5 py-1 inline-flex items-center gap-1.5 font-medium cursor-pointer transition-colors ${flameMeta.badgeClass}`}
                        >
                          <Flame
                            className={`w-3.5 h-3.5 shrink-0 ${flameMeta.flameClass}`}
                            strokeWidth={1.85}
                          />
                          <span>{resolvedStreak.displayStreak} day streak</span>
                          {resolvedStreak.flameState === "FROZEN" && (
                            <Snowflake className="w-3.5 h-3.5 shrink-0 text-sky-500" />
                          )}
                          {resolvedStreak.flameState === "PROTECTED" && (
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                          )}
                        </Badge>
                        {resolvedStreak.canRestore && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/12 px-2 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 transition-colors">
                            <RotateCcw className="w-3 h-3 shrink-0" />
                            <span>
                              Khôi phục {resolvedStreak.restorableStreak}d · {countdownCompact}
                            </span>
                          </span>
                        )}
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-80 p-4 space-y-3 rounded-2xl">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <div className={`p-2 rounded-xl ${flameMeta.profileIconBoxClass}`}>
                            <Flame className={`w-5 h-5 ${flameMeta.flameClass}`} />
                          </div>
                          <div>
                            <p className="text-sm font-bold leading-tight">
                              {resolvedStreak.displayStreak} ngày liên tiếp
                            </p>
                            <p className="text-xs text-muted-foreground mt-0.5">{flameMeta.label}</p>
                          </div>
                        </div>
                        {resolvedStreak.flameState === "FROZEN" && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 bg-sky-500/10 border border-sky-500/25 rounded-full px-2 py-0.5">
                            <Snowflake className="w-3 h-3" /> Đóng băng
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-muted-foreground leading-relaxed">{flameMeta.hint}</p>

                      {resolvedStreak.canRestore && (
                        <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-rose-600 dark:text-rose-300 inline-flex items-center gap-1">
                              <RotateCcw className="w-3.5 h-3.5" />
                              Khôi phục chuỗi {resolvedStreak.restorableStreak} ngày
                            </span>
                            <span className="text-[11px] font-mono font-semibold text-rose-600 dark:text-rose-300 bg-rose-500/12 px-1.5 py-0.5 rounded">
                              Còn {countdownFull}
                            </span>
                          </div>
                          <p className="text-xs text-foreground/85 leading-relaxed">
                            {resolvedStreak.displayStreak > 0
                              ? `Bạn đang ở chuỗi mới ${resolvedStreak.displayStreak} ngày, nhưng vẫn kịp nối lại chuỗi ${resolvedStreak.restorableStreak} ngày cũ thành ${resolvedStreak.projectedRestoredStreak} ngày liên tiếp trong hạn 48 giờ.`
                              : `Chuỗi ${resolvedStreak.restorableStreak} ngày vừa gián đoạn. Dùng 1 Bình Khôi Phục ngay trong hạn 48 giờ để nâng chuỗi lên ${resolvedStreak.projectedRestoredStreak} ngày.`}
                          </p>
                          <Button
                            size="sm"
                            disabled={restoringStreak}
                            onClick={handleHeaderRestore}
                            className="w-full h-8 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white gap-1.5"
                          >
                            {restoringStreak ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : resolvedStreak.hasRestoreItem ? (
                              <RotateCcw className="w-3.5 h-3.5" />
                            ) : (
                              <ShoppingBag className="w-3.5 h-3.5" />
                            )}
                            {resolvedStreak.hasRestoreItem
                              ? `Khôi phục ngay (${resolvedStreak.projectedRestoredStreak} ngày)`
                              : "Mua Bình Khôi Phục ở Store"}
                          </Button>
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1 border-t text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setStreakPopoverOpen(false);
                            setActiveTab("profile");
                          }}
                          className="text-muted-foreground hover:text-foreground font-medium"
                        >
                          Xem ở Hồ sơ
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStreakPopoverOpen(false);
                            navigateToStreakRestoreStore(resolvedStreak.hasRestoreItem);
                          }}
                          className="text-primary hover:underline font-semibold"
                        >
                          Kho Boosters &rarr;
                        </button>
                      </div>
                    </PopoverContent>
                  </Popover>
                );
              })()}
            </div>
          </header>

          {/* Banner đếm ngược chuẩn bị bảo trì (Phase SCHEDULED) */}
          {maintenance.phase === "SCHEDULED" && maintenance.startsAt && (
            <div className="bg-amber-500/15 border-b border-amber-500/30 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 text-xs sm:text-sm text-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="font-medium truncate sm:whitespace-normal">
                  {userRole === "admin"
                    ? "Đang đếm ngược chuẩn bị bảo trì hệ thống — Tìm trận Arena mới đã tạm khóa."
                    : "Hệ thống chuẩn bị bảo trì nâng cấp. Vui lòng hoàn tất bài học hoặc trận đấu đang dở (tìm trận Arena mới đã tạm khóa)."}
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 font-mono font-bold text-amber-900 dark:text-amber-100 shrink-0">
                <Clock className="h-3.5 w-3.5" />
                <span>{formatMaintenanceCountdown(maintenance.startsAt, countdownNowMs)}</span>
              </div>
            </div>
          )}

          {/* Main Content */}
          <main className="flex-1 overflow-auto p-6">
            {renderContent()}
          </main>
        </SidebarInset>
      </div>

      <FriendsPanel
        open={friendsOpen}
        onClose={() => setFriendsOpen(false)}
        onChallenge={handleChallenge}
        onMessage={handleOpenChatWithFriend}
      />

      <ChatDialog
        open={isChatOpen}
        onClose={() => setIsChatOpen(false)}
        onChallenge={handleChallenge}
      />

      {/* Thông báo thách đấu giao hữu trượt từ mép phải dưới header */}
      <FriendlyInviteToast
        onNavigateArena={() => setActiveTab("arena")}
        onAcceptMatched={(matchData) => {
          setPendingArenaMatch(matchData);
          setActiveTab("arena");
        }}
      />

      {/* Modal mời đấu giao hữu (render cấp App để toast thu nhỏ luôn tồn tại khi chuyển tab) */}
      <FriendlyInviteModal
        isOpen={isFriendlyModalOpen}
        onClose={() => {
          setIsFriendlyModalOpen(false);
          setTargetFriendForInvite(null);
        }}
        currentUserId={userId}
        initialTargetFriend={targetFriendForInvite}
        restoreTrigger={friendlyRestoreTick}
        onFriendlyMatched={(matchData) => {
          setPendingArenaMatch(matchData);
          setActiveTab("arena");
        }}
      />
    </SidebarProvider>
  );
}

export default function App() {
  return (
    <SocialProvider>
      <AppContent />
    </SocialProvider>
  );
}
