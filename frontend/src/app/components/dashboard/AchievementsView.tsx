import { useState, useEffect, useRef } from "react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { Card, CardContent } from "../ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Progress } from "../ui/progress";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import {
  Trophy,
  Target,
  Award,
  Image as ImageIcon,
  Coins,
  Zap,
  CalendarDays,
  CalendarRange,
  BookOpen,
  Mic,
  PenTool,
  Swords,
  Flame,
  Users,
  CheckCircle,
  Gem,
  Crown,
  Medal,
  Lock,
  BookImage,
  Loader2,
  MoveLeft,
  Store,
  Sparkles,
} from "lucide-react";
import { getRankBadgeUrl, formatRankName, optimizeAvatarUrl } from "../../services/arena-service";
import { getNameGradientClass, getVipAvatarFrameClass, getEliteRowHighlightClass } from "../../utils/vipStyling";
import {
  AchievementProgressRing,
  AchievementUnlockPopup,
  FloatingRankEmblem,
  triggerAchievementConfetti,
  type NewlyUnlockedAchievement,
} from "./achievements/AchievementMotionWidgets";

interface Quest {
  user_goal_id: string;
  title: string;
  description: string;
  icon: string;
  target_value: number;
  reward_coin: number;
  reward_exp: number;
  type: "DAILY" | "WEEKLY";
  current_progress: number;
  is_completed: number;
  is_claimed: number;
}

interface Achievement {
  achievement_id: string;
  title: string;
  description: string;
  icon: string;
  category: "LEARNING" | "STREAK" | "PVP" | "COLLECTION";
  target_value: number;
  reward_coin: number;
  reward_diamond: number;
  reward_exp: number;
  current_progress: number;
  is_unlocked: number;
  unlocked_at: string | null;
}

interface LeaderboardUser {
  id: string;
  full_name?: string | null;
  fullName?: string | null;
  avatar_url?: string | null;
  avatarUrl?: string | null;
  leaderboard_point?: number;
  leaderboardPoint?: number;
  rank_point?: number;
  level?: number;
  arena_rank?: string;
  arenaRank?: string;
  tier?: string;
}

interface Collection {
  id: string;
  name: string;
  description: string;
  unlock_level: number;
  theme_color: string;
  is_unlocked: number;
  image_url?: string;
  current_items: number;
  total_items: number;
}

interface CollectionItem {
  id: string;
  name: string;
  type: "AVATAR" | "COVER_PHOTO";
  price: number;
  price_type: "COIN" | "DIAMOND";
  description: string;
  image_url: string;
  required_level: number;
  collection_id: string;
  is_owned: number;
  is_equipped: number;
}

type ItemCollectionState = "OWNED" | "UNLOCKED_UNOWNED" | "LOCKED";

function getCollectionItemState(
  item: CollectionItem,
  collection: Collection,
  userLevel: number | null
): { state: ItemCollectionState; requiredLevel: number } {
  if (item.is_owned === 1) {
    return { state: "OWNED", requiredLevel: Number(item.required_level || 1) };
  }
  const itemReq = Number(item.required_level || 1);
  const colReq = Number(collection.unlock_level || 1);
  const requiredLevel = Math.max(itemReq, colReq);

  const meetsLevel =
    userLevel !== null
      ? userLevel >= requiredLevel
      : collection.is_unlocked === 1 && itemReq <= colReq;

  return {
    state: meetsLevel ? "UNLOCKED_UNOWNED" : "LOCKED",
    requiredLevel,
  };
}

export function AchievementsView() {
  const [activeHubTab, setActiveHubTab] = useState("quests");
  const [quests, setQuests] = useState<Quest[]>([]);
  const [loading, setLoading] = useState(true);

  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [loadingAchievements, setLoadingAchievements] = useState(true);
  const [activeCategory, setActiveCategory] = useState<string>("ALL");

  const [userId, setUserId] = useState<string | null>(null);
  const [userLevel, setUserLevel] = useState<number | null>(null);
  const [newlyUnlockedIds, setNewlyUnlockedIds] = useState<Set<string>>(new Set());
  const [popupAchievement, setPopupAchievement] = useState<NewlyUnlockedAchievement | null>(null);
  const [popupExtraCount, setPopupExtraCount] = useState(0);
  const popupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasDetectedUnlocksRef = useRef(false);

  const [leaderboard, setLeaderboard] = useState<LeaderboardUser[]>([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(true);

  const [collections, setCollections] = useState<Collection[]>([]);
  const [loadingCollections, setLoadingCollections] = useState(true);

  // Collection Detail View State
  const [selectedCollection, setSelectedCollection] = useState<Collection | null>(null);
  const [collectionItems, setCollectionItems] = useState<CollectionItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [equippingItemId, setEquippingItemId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (popupTimerRef.current) clearTimeout(popupTimerRef.current);
    };
  }, []);

  const navigateAppTab = (tab: string) => {
    window.dispatchEvent(new CustomEvent("navigate-tab", { detail: { tab } }));
  };

  const fetchUserIdentity = async () => {
    try {
      const res = await fetch("/api/auth/me", { credentials: "include" });
      if (res.ok) {
        const user = await res.json();
        if (user?.id) setUserId(String(user.id));
        if (user?.level !== undefined && user?.level !== null) {
          setUserLevel(Number(user.level) || 1);
        }
      }
    } catch {
      // Ignore transient auth check error
    }
  };

  const fetchQuests = async () => {
    try {
      const res = await fetch("/api/gamification/daily-goals", {
        credentials: "include",
      });
      const data = await res.json();
      if (data.success) {
        setQuests(data.data || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const fetchAchievements = async () => {
    try {
      const res = await fetch("/api/gamification/achievements", {
        credentials: "include",
      });
      const data = await res.json();
      if (data.success) {
        setAchievements(data.data || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingAchievements(false);
    }
  };

  const fetchLeaderboard = async () => {
    try {
      const res = await fetch("/api/gamification/leaderboard", {
        credentials: "include",
      });
      const data = await res.json();
      if (data.success) {
        setLeaderboard(data.data || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingLeaderboard(false);
    }
  };

  const fetchCollections = async () => {
    try {
      const res = await fetch("/api/gamification/collections", {
        credentials: "include",
      });
      const data = await res.json();
      if (data.success) {
        setCollections(data.data || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingCollections(false);
    }
  };

  // Detect newly unlocked achievements compared to persisted browser snapshot (per user)
  useEffect(() => {
    if (hasDetectedUnlocksRef.current || loadingAchievements || !userId || achievements.length === 0) {
      return;
    }
    hasDetectedUnlocksRef.current = true;

    const unlockedNow = achievements.filter((a) => a.is_unlocked === 1);
    const storageKey = `lexicore_seen_achievements_${userId}`;

    try {
      const rawSeen = localStorage.getItem(storageKey);
      const currentIds = unlockedNow.map((a) => a.achievement_id);

      if (rawSeen === null) {
        // First time initializing snapshot on this device — silently record without false confetti burst
        localStorage.setItem(storageKey, JSON.stringify(currentIds));
        return;
      }

      const parsed = JSON.parse(rawSeen);
      const seenSet = new Set(Array.isArray(parsed) ? parsed : []);
      const fresh = unlockedNow.filter((a) => !seenSet.has(a.achievement_id));

      if (fresh.length > 0) {
        localStorage.setItem(storageKey, JSON.stringify(currentIds));
        setNewlyUnlockedIds(new Set(fresh.map((a) => a.achievement_id)));
        setPopupAchievement(fresh[0]);
        setPopupExtraCount(Math.max(0, fresh.length - 1));
        triggerAchievementConfetti();

        if (popupTimerRef.current) clearTimeout(popupTimerRef.current);
        popupTimerRef.current = setTimeout(() => {
          setPopupAchievement(null);
        }, 3000);
      }
    } catch {
      // Ignore localStorage quota/parse issues
    }
  }, [achievements, loadingAchievements, userId]);

  const handleOpenCollection = async (col: Collection) => {
    setSelectedCollection(col);
    setLoadingItems(true);
    try {
      const res = await fetch(`/api/gamification/collections/${col.id}/items`, {
        credentials: "include",
      });
      const data = await res.json();
      if (data.success) {
        setCollectionItems(data.data || []);
      }
    } catch (e) {
      console.error(e);
      toast.error("Không thể tải vật phẩm trong bộ sưu tập.");
    } finally {
      setLoadingItems(false);
    }
  };

  const handleEquipItem = async (item: CollectionItem) => {
    if (item.is_equipped === 1) return;
    setEquippingItemId(item.id);
    try {
      const res = await fetch(`/api/store/equip/${item.id}`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (data.success) {
        setCollectionItems((prev) =>
          prev.map((i) => {
            if (i.type === item.type) {
              return { ...i, is_equipped: i.id === item.id ? 1 : 0 };
            }
            return i;
          })
        );
        toast.success(`Đã trang bị "${item.name}" thành công!`);
      } else {
        toast.error(data.message || "Lỗi khi trang bị vật phẩm.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Không thể kết nối máy chủ.");
    } finally {
      setEquippingItemId(null);
    }
  };

  useEffect(() => {
    fetchUserIdentity();
    fetchQuests();
    fetchAchievements();
    fetchLeaderboard();
    fetchCollections();
  }, []);

  const handleClaim = async (goalId: string) => {
    try {
      const res = await fetch(`/api/gamification/daily-goals/claim/${goalId}`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (data.success) {
        fetchQuests();
        toast.success(`Tuyệt vời! Bạn nhận được ${data.reward_coin} Coin và ${data.reward_exp} EXP.`);
      } else {
        toast.error(data.message || "Lỗi khi nhận thưởng.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Đã xảy ra lỗi hệ thống.");
    }
  };

  const getIcon = (iconStr: string) => {
    switch (iconStr) {
      case "Mic": return <Mic className="w-5 h-5" />;
      case "BookOpen": return <BookOpen className="w-5 h-5" />;
      case "PenTool": return <PenTool className="w-5 h-5" />;
      case "Swords": return <Swords className="w-5 h-5" />;
      case "Trophy": return <Trophy className="w-5 h-5" />;
      case "Award": return <Award className="w-5 h-5" />;
      case "Medal": return <Medal className="w-5 h-5" />;
      case "Crown": return <Crown className="w-5 h-5" />;
      case "BookImage": return <BookImage className="w-5 h-5" />;
      case "Flame": return <Flame className="w-5 h-5" />;
      case "Users": return <Users className="w-5 h-5" />;
      default: return <Target className="w-5 h-5" />;
    }
  };

  const renderQuestCard = (quest: Quest) => {
    const isCompleted = quest.is_completed === 1 || quest.current_progress >= quest.target_value;
    const isClaimed = quest.is_claimed === 1;
    const progressPercent = Math.min(100, (quest.current_progress / quest.target_value) * 100);

    return (
      <Card
        key={quest.user_goal_id}
        className={`flex flex-col transition-all duration-300 ${
          isClaimed ? "opacity-60 bg-gray-50 dark:bg-gray-900" : "hover:shadow-md"
        }`}
      >
        <CardContent className="p-4 flex flex-col h-full justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                isCompleted && !isClaimed
                  ? "bg-green-100 text-green-600 dark:bg-green-900/40 dark:text-green-400"
                  : "bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-400"
              }`}
            >
              {getIcon(quest.icon)}
            </div>
            <div>
              <h4 className="font-semibold text-sm leading-tight text-foreground">{quest.title}</h4>
              <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{quest.description}</p>
            </div>
          </div>

          <div className="space-y-1.5 mt-2">
            <div className="flex justify-between text-xs font-medium text-foreground">
              <span>Tiến trình</span>
              <span className="tabular-nums">
                {quest.current_progress} / {quest.target_value}
              </span>
            </div>
            <Progress value={progressPercent} className="h-2 bg-secondary" indicatorClassName={isCompleted ? "bg-green-500" : ""} />
          </div>

          <div className="flex items-center justify-between gap-2 mt-2 pt-3 border-t border-border">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <span className="inline-flex items-center text-yellow-600 bg-yellow-100 dark:bg-yellow-900/30 dark:text-yellow-400 px-2.5 py-1 rounded-lg tabular-nums">
                <Coins className="w-3.5 h-3.5 mr-1 shrink-0" /> {quest.reward_coin}
              </span>
              <span className="inline-flex items-center text-blue-600 bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 px-2.5 py-1 rounded-lg tabular-nums">
                <Zap className="w-3.5 h-3.5 mr-1 shrink-0" /> {quest.reward_exp}
              </span>
            </div>
            <Button
              size="sm"
              className={`text-sm h-9 px-5 rounded-full font-semibold transition-all ${
                isCompleted && !isClaimed ? "animate-pulse" : ""
              }`}
              disabled={!isCompleted || isClaimed}
              variant={isClaimed ? "secondary" : isCompleted ? "default" : "outline"}
              onClick={() => handleClaim(quest.user_goal_id)}
            >
              {isClaimed ? "Claimed" : "Claim"}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  };

  const dailyQuests = quests.filter((q) => q.type === "DAILY");
  const weeklyQuests = quests.filter((q) => q.type === "WEEKLY");

  const filteredAchievements =
    activeCategory === "ALL" ? achievements : achievements.filter((a) => a.category === activeCategory);

  const unlockedAchievements = achievements.filter((a) => a.is_unlocked === 1);

  const categories = [
    { id: "ALL", label: "Tất cả" },
    { id: "LEARNING", label: "Học tập" },
    { id: "STREAK", label: "Chuỗi ngày" },
    { id: "PVP", label: "Thi đấu" },
    { id: "COLLECTION", label: "Bộ sưu tập" },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Compact Unlocked Badges Summary Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Gamification Hub</h1>
          <p className="text-muted-foreground">Track your quests, achievements, and collections</p>
        </div>

        {!loadingAchievements && achievements.length > 0 && (
          <button
            type="button"
            onClick={() => setActiveHubTab("achievements")}
            className="flex items-center gap-3 px-4 py-2.5 rounded-2xl border bg-card hover:bg-muted/40 transition-colors shadow-xs w-fit text-left"
          >
            <div className="flex items-center -space-x-1.5">
              {unlockedAchievements.slice(0, 4).map((badgeItem) => (
                <motion.div
                  key={badgeItem.achievement_id}
                  whileHover={{ scale: 1.15, zIndex: 10 }}
                  transition={{ duration: 0.15 }}
                  title={badgeItem.title}
                  className="h-8 w-8 rounded-full border-2 border-background bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-xs"
                >
                  {getIcon(badgeItem.icon)}
                </motion.div>
              ))}
              {unlockedAchievements.length === 0 && (
                <div className="h-8 w-8 rounded-full border-2 border-background bg-muted text-muted-foreground flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
              )}
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Thành tựu của bạn
              </p>
              <p className="text-sm font-bold text-foreground tabular-nums">
                {unlockedAchievements.length}/{achievements.length} huy hiệu đã mở
              </p>
            </div>
          </button>
        )}
      </div>

      {/* Main Content Tabs */}
      <Tabs value={activeHubTab} onValueChange={setActiveHubTab} className="space-y-6">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="quests">Quests</TabsTrigger>
          <TabsTrigger value="achievements">Achievements</TabsTrigger>
          <TabsTrigger value="collections">Collections</TabsTrigger>
          <TabsTrigger value="leaderboard">Leaderboard</TabsTrigger>
        </TabsList>

        {/* Quests Tab */}
        <TabsContent value="quests" className="space-y-6">
          {loading ? (
            <div className="text-center py-12 text-muted-foreground animate-pulse">Đang tải nhiệm vụ...</div>
          ) : (
            <div className="space-y-6">
              {/* Daily Goals Card */}
              <Card className="border shadow-sm overflow-hidden">
                <div className="bg-primary/5 px-6 py-4 border-b flex items-center gap-2">
                  <CalendarDays className="text-primary w-5 h-5" />
                  <h3 className="font-semibold text-lg text-primary">Daily Goals</h3>
                </div>
                <CardContent className="p-6">
                  {dailyQuests.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {dailyQuests.map(renderQuestCard)}
                    </div>
                  ) : (
                    <div className="text-center text-muted-foreground py-8">Chưa có nhiệm vụ ngày nào.</div>
                  )}
                </CardContent>
              </Card>

              {/* Weekly Goals Card */}
              <Card className="border shadow-sm overflow-hidden">
                <div className="bg-primary/5 px-6 py-4 border-b flex items-center gap-2">
                  <CalendarRange className="text-primary w-5 h-5" />
                  <h3 className="font-semibold text-lg text-primary">Weekly Goals</h3>
                </div>
                <CardContent className="p-6">
                  {weeklyQuests.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {weeklyQuests.map(renderQuestCard)}
                    </div>
                  ) : (
                    <div className="text-center text-muted-foreground py-8">Chưa có nhiệm vụ tuần nào.</div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* Achievements Tab */}
        <TabsContent value="achievements" className="space-y-6">
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            {categories.map((cat) => (
              <Badge
                key={cat.id}
                variant={activeCategory === cat.id ? "default" : "outline"}
                className="cursor-pointer hover:bg-primary/80"
                onClick={() => setActiveCategory(cat.id)}
              >
                {cat.label}
              </Badge>
            ))}
          </div>

          {loadingAchievements ? (
            <div className="text-center py-12 text-muted-foreground animate-pulse">Đang tải thành tựu...</div>
          ) : filteredAchievements.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" style={{ perspective: "1000px" }}>
              {filteredAchievements.map((ach) => {
                const isUnlocked = ach.is_unlocked === 1;
                const isFreshlyUnlocked = isUnlocked && newlyUnlockedIds.has(ach.achievement_id);
                const targetVal = Math.max(1, Number(ach.target_value || 1));
                const progressPercent = Math.min(100, (Number(ach.current_progress || 0) / targetVal) * 100);

                return (
                  <motion.div
                    key={ach.achievement_id}
                    initial={isFreshlyUnlocked ? { rotateY: 180, opacity: 0.4, scale: 0.94 } : false}
                    animate={{ rotateY: 0, opacity: 1, scale: 1 }}
                    transition={isFreshlyUnlocked ? { duration: 0.6, ease: "easeOut" } : undefined}
                    className="h-full"
                  >
                    <Card
                      className={`h-full transition-all duration-300 hover:shadow-lg ${
                        isUnlocked
                          ? "border-emerald-500/45 bg-emerald-500/[0.04] shadow-[0_0_22px_-8px_rgba(16,185,129,0.32)]"
                          : "border-border bg-card"
                      }`}
                    >
                      <CardContent className="p-5 flex flex-col h-full justify-between gap-4">
                        <div className="flex items-start justify-between gap-3">
                          {/* Icon frame: grayscale + subtle blur ONLY on icon when locked, crisp text preserved */}
                          <div className="relative shrink-0">
                            <div
                              className={`inline-flex items-center justify-center p-3 rounded-xl transition-all ${
                                isUnlocked
                                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-500/25"
                                  : "bg-secondary/90 text-muted-foreground grayscale blur-[0.4px] opacity-75"
                              }`}
                            >
                              {getIcon(ach.icon)}
                            </div>
                            {!isUnlocked && (
                              <span
                                title="Chưa mở khóa"
                                className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-background border border-border flex items-center justify-center shadow-xs"
                              >
                                <Lock className="w-3 h-3 text-muted-foreground" />
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2.5">
                            {isUnlocked ? (
                              <Badge className="bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-500/25">
                                Đã mở khóa
                              </Badge>
                            ) : (
                              <AchievementProgressRing percent={progressPercent} size={48} strokeWidth={4} />
                            )}
                          </div>
                        </div>

                        <div>
                          <h3
                            className={`font-semibold mb-1 leading-tight ${
                              isUnlocked ? "text-emerald-700 dark:text-emerald-400" : "text-foreground"
                            }`}
                          >
                            {ach.title}
                          </h3>
                          <p className="text-xs text-muted-foreground line-clamp-2 min-h-[32px]">{ach.description}</p>
                        </div>

                        {isUnlocked ? (
                          <div className="space-y-3 mt-auto">
                            <div className="flex items-center text-xs text-muted-foreground gap-1.5">
                              <CheckCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              <span>
                                Đạt được ngày{" "}
                                {ach.unlocked_at ? new Date(ach.unlocked_at).toLocaleDateString("vi-VN") : "Gần đây"}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5 text-xs font-bold pt-2 border-t border-border/60">
                              {ach.reward_coin > 0 && (
                                <span className="flex items-center text-amber-600 bg-amber-500/10 dark:text-amber-400 px-2 py-1 rounded-md">
                                  <Coins className="w-3.5 h-3.5 mr-1" /> {ach.reward_coin}
                                </span>
                              )}
                              {ach.reward_diamond > 0 && (
                                <span className="flex items-center text-fuchsia-600 bg-fuchsia-500/10 dark:text-fuchsia-400 px-2 py-1 rounded-md">
                                  <Gem className="w-3.5 h-3.5 mr-1" /> {ach.reward_diamond}
                                </span>
                              )}
                              {ach.reward_exp > 0 && (
                                <span className="flex items-center text-blue-600 bg-blue-500/10 dark:text-blue-400 px-2 py-1 rounded-md">
                                  <Zap className="w-3.5 h-3.5 mr-1" /> {ach.reward_exp}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between pt-3 border-t border-border/60 text-xs font-medium mt-auto">
                            <span className="text-muted-foreground">Mục tiêu tiến trình</span>
                            <span className="font-bold tabular-nums text-foreground">
                              {ach.current_progress} / {ach.target_value}
                            </span>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </div>
          ) : (
            <div className="text-center text-muted-foreground py-12 bg-secondary/20 rounded-xl border border-dashed">
              Chưa có thành tựu nào trong danh mục này.
            </div>
          )}
        </TabsContent>

        {/* Collections Tab */}
        <TabsContent value="collections" className="space-y-6">
          {selectedCollection ? (
            /* ─── MÀN HÌNH CHI TIẾT BỘ SƯU TẬP ─── */
            <div className="space-y-6 animate-in fade-in duration-300">
              <div>
                <Button
                  variant="ghost"
                  onClick={() => setSelectedCollection(null)}
                  className="gap-2 text-muted-foreground hover:text-foreground -ml-2"
                >
                  <MoveLeft className="w-4 h-4" /> Quay lại danh sách Bộ Sưu Tập
                </Button>
              </div>

              {/* Hero Banner của Collection */}
              {(() => {
                const ownedCount = collectionItems.filter((i) => i.is_owned === 1).length;
                const totalCount = collectionItems.length;
                const pct = totalCount > 0 ? Math.round((ownedCount / totalCount) * 100) : 0;
                const colUnlocked =
                  selectedCollection.is_unlocked === 1 ||
                  (userLevel !== null && userLevel >= Number(selectedCollection.unlock_level || 1));

                return (
                  <div
                    className="relative rounded-2xl overflow-hidden border shadow-sm p-6 sm:p-8 text-white"
                    style={{
                      backgroundColor: selectedCollection.theme_color || "#1e293b",
                      backgroundImage: selectedCollection.image_url
                        ? `linear-gradient(100deg, rgba(0,0,0,0.88) 32%, rgba(0,0,0,0.48) 70%, rgba(0,0,0,0.35)), url(${selectedCollection.image_url})`
                        : undefined,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                  >
                    <div className="max-w-xl space-y-4 relative z-10">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-white/15 text-white backdrop-blur-md border border-white/20">
                          Mở khóa: Cấp {selectedCollection.unlock_level}
                        </span>
                        {colUnlocked ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/25 text-emerald-200 backdrop-blur-md border border-emerald-400/35">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            Đã mở khóa
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/25 text-amber-200 backdrop-blur-md border border-amber-400/35">
                            <Lock className="w-3 h-3" /> Chưa mở khóa
                          </span>
                        )}
                      </div>

                      <div>
                        <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight drop-shadow-md">
                          {selectedCollection.name}
                        </h2>
                        <p className="text-white/85 text-xs sm:text-sm leading-relaxed mt-1.5">
                          {selectedCollection.description}
                        </p>
                      </div>

                      {/* Cohesive Glass Progress Pill */}
                      <div className="bg-black/35 backdrop-blur-md border border-white/15 rounded-xl px-4 py-3 space-y-2 max-w-md shadow-lg">
                        <div className="flex items-center justify-between gap-3 text-xs font-semibold">
                          <span className="text-white/85">Tiến độ thu thập</span>
                          <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-white text-[11px] font-bold tabular-nums">
                            {ownedCount} / {totalCount} vật phẩm ({pct}%)
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
                          <motion.div
                            initial={{ width: "0%" }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.7, ease: "easeOut" }}
                            className="h-full rounded-full"
                            style={{
                              background: `linear-gradient(90deg, ${selectedCollection.theme_color || "#38bdf8"}, #34d399)`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {loadingItems ? (
                <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-2">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                  <p className="text-sm">Đang tải các vật phẩm trong bộ sưu tập...</p>
                </div>
              ) : (
                <div className="space-y-10">
                  {/* ─── PHẦN 1: ẢNH ĐẠI DIỆN (AVATARS) - TỈ LỆ 1:1 ─── */}
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 border-b pb-2.5">
                      <Users className="w-5 h-5 text-primary" />
                      <h3 className="text-lg font-bold">Ảnh Đại Diện (Avatars)</h3>
                      <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground">
                        Tỉ lệ 1:1
                      </Badge>
                      <Badge variant="secondary" className="ml-auto text-xs font-semibold">
                        {collectionItems.filter((i) => i.type === "AVATAR").length} avatar
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                      {collectionItems
                        .filter((i) => i.type === "AVATAR")
                        .map((avatar) => {
                          const { state, requiredLevel } = getCollectionItemState(
                            avatar,
                            selectedCollection,
                            userLevel
                          );
                          const isDiamond = String(avatar.price_type || "COIN").toUpperCase() === "DIAMOND";

                          return (
                            <Card
                              key={avatar.id}
                              className={`overflow-hidden transition-all duration-300 hover:shadow-md flex flex-col justify-between p-3.5 gap-3 ${
                                avatar.is_equipped === 1
                                  ? "border-2 border-emerald-500/60 ring-2 ring-emerald-500/15"
                                  : state === "OWNED"
                                    ? "border-border"
                                    : state === "UNLOCKED_UNOWNED"
                                      ? "border-border/90"
                                      : "border-border/70 bg-muted/20"
                              }`}
                            >
                              {/* Clean 1:1 Artwork */}
                              <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-muted/30 group">
                                <img
                                  src={avatar.image_url}
                                  alt={avatar.name}
                                  referrerPolicy="no-referrer"
                                  className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 ${
                                    state === "LOCKED" ? "grayscale-[75%] opacity-75" : ""
                                  }`}
                                />
                                {state === "LOCKED" && (
                                  <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/65 backdrop-blur-xs text-white px-2 py-0.5 text-[10px] font-semibold">
                                    <Lock className="w-2.5 h-2.5" /> Cấp {requiredLevel}
                                  </span>
                                )}
                              </div>

                              {/* Title + 3-state status */}
                              <div className="text-center space-y-1">
                                <h5 className="font-bold text-sm truncate" title={avatar.name}>
                                  {avatar.name}
                                </h5>
                                {state === "OWNED" ? (
                                  <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                    Đã sở hữu
                                  </p>
                                ) : state === "UNLOCKED_UNOWNED" ? (
                                  <p className="text-[11px] font-medium text-sky-600 dark:text-sky-400 flex items-center justify-center gap-1">
                                    <span>Đã mở khóa •</span>
                                    <span className="inline-flex items-center gap-0.5 font-bold tabular-nums">
                                      {avatar.price.toLocaleString("vi-VN")}{" "}
                                      {isDiamond ? (
                                        <Gem className="w-3 h-3 text-fuchsia-500" />
                                      ) : (
                                        <Coins className="w-3 h-3 text-amber-500" />
                                      )}
                                    </span>
                                  </p>
                                ) : (
                                  <p className="text-[11px] text-muted-foreground">Chưa mở khóa (Cấp {requiredLevel})</p>
                                )}
                              </div>

                              {/* Seamless Action without divider border-t */}
                              {avatar.is_equipped === 1 ? (
                                <Button
                                  size="sm"
                                  disabled
                                  variant="outline"
                                  className="w-full text-xs h-8 rounded-xl opacity-95 border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/30 font-semibold flex items-center justify-center gap-1.5"
                                >
                                  <span className="flex h-2 w-2 relative shrink-0">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                                  </span>
                                  <span>Đang dùng</span>
                                </Button>
                              ) : state === "OWNED" ? (
                                <Button
                                  size="sm"
                                  onClick={() => handleEquipItem(avatar)}
                                  disabled={equippingItemId === avatar.id}
                                  className="w-full text-xs h-8 rounded-xl font-semibold"
                                >
                                  {equippingItemId === avatar.id && <Loader2 className="w-3 h-3 animate-spin mr-1" />}
                                  Trang bị
                                </Button>
                              ) : state === "UNLOCKED_UNOWNED" ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => navigateAppTab("store")}
                                  className="w-full text-xs h-8 rounded-xl font-semibold gap-1.5 border-primary/30 text-primary hover:bg-primary/5"
                                >
                                  <Store className="w-3.5 h-3.5" />
                                  Mua tại Cửa hàng
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled
                                  className="w-full text-xs h-8 rounded-xl text-muted-foreground gap-1"
                                >
                                  <Lock className="w-3 h-3" /> Yêu cầu Cấp {requiredLevel}
                                </Button>
                              )}
                            </Card>
                          );
                        })}
                    </div>
                  </div>

                  {/* ─── PHẦN 2: ẢNH BÌA (COVER PHOTOS) - TỈ LỆ 16:9 ─── */}
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 border-b pb-2.5">
                      <BookImage className="w-5 h-5 text-primary" />
                      <h3 className="text-lg font-bold">Ảnh Bìa Bộ Sưu Tập (Cover Photos)</h3>
                      <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground">
                        Tỉ lệ 16:9
                      </Badge>
                      <Badge variant="secondary" className="ml-auto text-xs font-semibold">
                        {collectionItems.filter((i) => i.type === "COVER_PHOTO").length} ảnh bìa
                      </Badge>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {collectionItems
                        .filter((i) => i.type === "COVER_PHOTO")
                        .map((cover) => {
                          const { state, requiredLevel } = getCollectionItemState(
                            cover,
                            selectedCollection,
                            userLevel
                          );
                          const isDiamond = String(cover.price_type || "COIN").toUpperCase() === "DIAMOND";

                          return (
                            <Card
                              key={cover.id}
                              className={`overflow-hidden transition-all duration-300 hover:shadow-md ${
                                cover.is_equipped === 1
                                  ? "border-2 border-emerald-500/60 ring-2 ring-emerald-500/15"
                                  : "border-border"
                              }`}
                            >
                              {/* 16:9 Clean Artwork (no giant center lock blocking illustration) */}
                              <div className="relative aspect-video w-full overflow-hidden bg-muted group">
                                <img
                                  src={cover.image_url}
                                  alt={cover.name}
                                  referrerPolicy="no-referrer"
                                  className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${
                                    state === "LOCKED" ? "grayscale-[75%] opacity-75" : ""
                                  }`}
                                />
                                {state === "LOCKED" && (
                                  <span className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-black/65 backdrop-blur-xs text-white px-2.5 py-1 text-xs font-semibold shadow-sm">
                                    <Lock className="w-3 h-3" /> Cần Cấp {requiredLevel}
                                  </span>
                                )}
                                {state === "UNLOCKED_UNOWNED" && (
                                  <span className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 backdrop-blur-xs text-white px-2.5 py-1 text-xs font-semibold shadow-sm">
                                    <span>Đã mở khóa •</span>
                                    <span className="tabular-nums font-bold">
                                      {cover.price.toLocaleString("vi-VN")} {isDiamond ? "KC" : "Coin"}
                                    </span>
                                  </span>
                                )}
                              </div>

                              <CardContent className="p-4 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <h4 className="font-bold text-base truncate">{cover.name}</h4>
                                  <p className="text-xs text-muted-foreground truncate">{cover.description}</p>
                                </div>
                                <div className="shrink-0">
                                  {cover.is_equipped === 1 ? (
                                    <Button
                                      size="sm"
                                      disabled
                                      variant="outline"
                                      className="text-xs font-semibold rounded-xl opacity-95 border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/30 flex items-center gap-1.5"
                                    >
                                      <span className="flex h-2 w-2 relative shrink-0">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75"></span>
                                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                                      </span>
                                      <span>Đang dùng</span>
                                    </Button>
                                  ) : state === "OWNED" ? (
                                    <Button
                                      size="sm"
                                      onClick={() => handleEquipItem(cover)}
                                      disabled={equippingItemId === cover.id}
                                      className="text-xs font-semibold rounded-xl shadow-sm"
                                    >
                                      {equippingItemId === cover.id && (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                                      )}
                                      Trang bị
                                    </Button>
                                  ) : state === "UNLOCKED_UNOWNED" ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => navigateAppTab("store")}
                                      className="text-xs font-semibold rounded-xl gap-1.5 border-primary/30 text-primary hover:bg-primary/5"
                                    >
                                      <Store className="w-3.5 h-3.5" />
                                      Mua ở Cửa hàng
                                    </Button>
                                  ) : (
                                    <Badge variant="outline" className="text-xs text-muted-foreground bg-muted/40 gap-1">
                                      <Lock className="w-3 h-3" /> Cấp {requiredLevel}
                                    </Badge>
                                  )}
                                </div>
                              </CardContent>
                            </Card>
                          );
                        })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* ─── DANH SÁCH CÁC BỘ SƯU TẬP ─── */
            <Card className="shadow-sm border">
              <CardContent className="p-6">
                {loadingCollections ? (
                  <div className="text-center py-12 text-muted-foreground animate-pulse">Đang tải bộ sưu tập...</div>
                ) : collections.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {collections.map((col) => {
                      const isUnlocked = col.is_unlocked === 1;
                      const cssVars = { "--theme-color": col.theme_color || "#3b82f6" } as React.CSSProperties;

                      const currentItems = col.current_items || 0;
                      const totalItems = col.total_items || 1;
                      const progressPercent = (currentItems / totalItems) * 100;

                      return (
                        <div
                          key={col.id}
                          style={cssVars}
                          onClick={() => handleOpenCollection(col)}
                          className="group relative overflow-hidden rounded-xl border-2 border-border transition-all duration-300 flex flex-col hover:-translate-y-1 hover:[box-shadow:0_0_20px_var(--theme-color)] hover:border-[color:var(--theme-color)] bg-card cursor-pointer"
                        >
                          <div className="relative aspect-video w-full overflow-hidden">
                            <div
                              className={`w-full h-full bg-cover bg-center transition-transform duration-500 group-hover:scale-105 ${
                                !isUnlocked ? "grayscale opacity-80" : ""
                              }`}
                              style={{
                                backgroundColor: col.theme_color || "#e2e8f0",
                                backgroundImage: col.image_url ? `url(${col.image_url})` : "none",
                              }}
                            >
                              {!col.image_url && (
                                <div className="w-full h-full flex items-center justify-center bg-black/10">
                                  <ImageIcon className="w-16 h-16 text-white/50" />
                                </div>
                              )}
                            </div>

                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent flex flex-col justify-end p-5">
                              <h4 className={`font-bold text-xl text-white leading-tight drop-shadow-md ${!isUnlocked ? "opacity-80" : ""}`}>
                                {col.name}
                              </h4>

                              <div className="absolute top-4 right-4 z-20">
                                <Badge variant="secondary" className="bg-black/50 text-white hover:bg-black/70 border-none backdrop-blur-sm shadow-sm">
                                  Lv.{col.unlock_level}
                                </Badge>
                              </div>
                            </div>

                            {!isUnlocked && (
                              <span className="absolute top-4 left-4 inline-flex items-center gap-1 rounded-full bg-black/60 backdrop-blur-sm text-white px-2.5 py-1 text-xs font-semibold z-10">
                                <Lock className="w-3.5 h-3.5" /> Chưa mở khóa
                              </span>
                            )}
                          </div>

                          <div className={`p-4 border-t ${!isUnlocked ? "opacity-75" : ""}`}>
                            <div className="flex items-center text-xs font-medium text-muted-foreground mb-2">
                              <span className="line-clamp-1">{col.description}</span>
                            </div>
                            <Progress
                              value={progressPercent}
                              className="h-2"
                              indicatorClassName={isUnlocked ? "bg-[color:var(--theme-color)]" : "bg-muted-foreground"}
                            />
                            <div className="flex justify-between items-center text-xs font-medium text-muted-foreground mt-2">
                              <span>
                                Đã thu thập: {currentItems}/{totalItems}
                              </span>
                              <span className="text-primary font-semibold group-hover:underline">Xem chi tiết →</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center text-muted-foreground py-12 bg-secondary/20 rounded-xl border border-dashed">
                    Chưa có bộ sưu tập nào. Vui lòng thêm dữ liệu vào DB.
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Leaderboard Tab */}
        <TabsContent value="leaderboard" className="space-y-6">
          <Card className="shadow-sm border gap-0 overflow-hidden">
            <div className="p-5 sm:px-6 sm:py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-card">
              <div>
                <h3 className="text-xl font-bold flex items-center gap-2">
                  <Trophy className="h-5 w-5 text-amber-500" />
                  <span>Bảng xếp hạng Vinh Danh</span>
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Top 50 học viên có thành tích học tập và điểm mùa giải (LP) cao nhất
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Flame className="h-4 w-4 text-orange-500" />
                <span>Cập nhật liên tục theo tiến độ học tập</span>
              </div>
            </div>

            <CardContent className="p-0">
              {loadingLeaderboard ? (
                <div className="flex flex-col items-center justify-center min-h-[300px] space-y-3">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Đang tải bảng xếp hạng...</p>
                </div>
              ) : leaderboard.length === 0 ? (
                <div className="text-center py-16 text-muted-foreground space-y-2">
                  <Trophy className="h-10 w-10 mx-auto opacity-30" />
                  <p className="font-medium">Chưa có ai trên bảng xếp hạng</p>
                  <p className="text-xs">Hãy tích cực học tập để ghi tên mình lên bảng vàng!</p>
                </div>
              ) : (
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
                    {leaderboard.map((user, index) => {
                      const rank = index + 1;
                      const isTop3 = rank <= 3;

                      let rankBadge = null;
                      if (rank === 1) {
                        rankBadge = <Crown className="w-6 h-6 text-yellow-500 mx-auto drop-shadow-sm" />;
                      } else if (rank === 2) {
                        rankBadge = <Medal className="w-5 h-5 text-slate-400 mx-auto" />;
                      } else if (rank === 3) {
                        rankBadge = <Medal className="w-5 h-5 text-amber-600 mx-auto" />;
                      } else {
                        rankBadge = <span className="font-semibold text-muted-foreground">{rank}</span>;
                      }

                      const rowClass =
                        rank === 1
                          ? "leaderboard-top1-row"
                          : rank === 2
                            ? "leaderboard-top2-row"
                            : rank === 3
                              ? "leaderboard-top3-row"
                              : getEliteRowHighlightClass(user.tier) || "hover:bg-muted/50";

                      const fullName = user.full_name ?? user.fullName ?? "Người dùng";
                      const avatarUrl = user.avatar_url ?? user.avatarUrl ?? null;
                      const arenaRank = user.arena_rank ?? user.arenaRank ?? "BRONZE";
                      const lv = user.level ?? 1;
                      const points = user.leaderboard_point ?? user.leaderboardPoint ?? 0;

                      return (
                        <TableRow key={user.id} className={`transition-colors ${rowClass}`}>
                          <TableCell className="text-center align-middle font-bold">
                            <FloatingRankEmblem active={isTop3}>{rankBadge}</FloatingRankEmblem>
                          </TableCell>

                          <TableCell>
                            <div className="flex items-center gap-3">
                              <Avatar className={`h-9 w-9 border border-border shadow-xs ${getVipAvatarFrameClass(user.tier)}`}>
                                {avatarUrl && (
                                  <AvatarImage src={optimizeAvatarUrl(avatarUrl, 100)} alt={fullName} className="object-cover" />
                                )}
                                <AvatarFallback className="bg-primary/10 text-primary font-bold text-xs">
                                  {fullName.charAt(0).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <p
                                  className={`font-semibold text-sm truncate max-w-[150px] sm:max-w-[220px] ${
                                    getNameGradientClass(user.tier) || "text-foreground"
                                  }`}
                                >
                                  {fullName}
                                </p>
                              </div>
                            </div>
                          </TableCell>

                          <TableCell className="hidden sm:table-cell">
                            <div className="flex items-center gap-2.5">
                              <FloatingRankEmblem active={isTop3}>
                                <div className="w-8 h-8 shrink-0 flex items-center justify-center">
                                  <img
                                    src={getRankBadgeUrl(arenaRank)}
                                    alt={formatRankName(arenaRank)}
                                    className="w-full h-full object-contain drop-shadow-xs"
                                    onError={(e) => {
                                      (e.target as HTMLElement).style.display = "none";
                                    }}
                                  />
                                </div>
                              </FloatingRankEmblem>
                              <span className="font-semibold text-xs text-foreground">{formatRankName(arenaRank)}</span>
                            </div>
                          </TableCell>

                          <TableCell className="text-center hidden sm:table-cell">
                            <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary/10 text-primary border border-primary/20">
                              Lv {lv}
                            </span>
                          </TableCell>

                          <TableCell className="text-right pr-6 sm:pr-8">
                            <span className="font-extrabold text-sm sm:text-base text-primary">
                              {points.toLocaleString()}
                            </span>
                            <span className="text-xs font-semibold text-muted-foreground ml-1">LP</span>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <AchievementUnlockPopup
        item={popupAchievement}
        extraCount={popupExtraCount}
        onClose={() => setPopupAchievement(null)}
      />
    </div>
  );
}
