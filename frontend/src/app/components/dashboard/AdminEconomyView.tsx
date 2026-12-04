import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Tabs, TabsContent } from "../ui/tabs";
import { SegmentedTabBar, UnderlineTabBar } from "../ui/segmented-tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";
import { Switch } from "../ui/switch";
import {
  Zap,
  Image as ImageIcon,
  Store,
  Eye,
  Pencil,
  Loader2,
  Package,
  ImageUp,
  Trophy,
  Target,
  BookImage,
  CircleDollarSign,
  Gem,
  CheckCircle2,
  Trash2,
  Swords,
  BookOpen,
  Mic,
  PenTool,
  Flame,
  CalendarDays,
  Medal,
  Crown,
  Award,
  Users,
  Plus,
  Search,
  X,
} from "lucide-react";
import { ItemThumbnail, ItemTypeBadge, isFramedItemType } from "../shared/ItemVisual";
import {
  ITEM_TYPE_META,
  STORE_FILTER_CATEGORIES,
  getItemTypeMeta,
  type ItemCategoryKey,
} from "../../utils/itemTypeMeta";

const API_BASE = "";

interface AdminItem {
  id: string;
  name: string;
  description: string;
  price: number;
  price_type: "COIN" | "DIAMOND";
  type: string;
  is_active: boolean | number;
  image_url?: string;
  collection_id?: string;
  collection_name?: string;
  required_level?: number;
  discount_percent?: number;
  duration_days?: number;
}

interface AdminCollection {
  id: string;
  name: string;
  description: string;
  unlock_level: number;
  theme_color: string;
  is_deleted: boolean | number;
  total_items: number;
  image_url?: string;
}

export interface AdminGoal {
  id: string;
  title: string;
  description: string;
  icon: string;
  metric_key: string;
  target_value: number;
  reward_coin: number;
  reward_exp: number;
  type: "DAILY" | "WEEKLY";
  is_active: boolean | number;
}

export interface AdminAchievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  category: "LEARNING" | "STREAK" | "PVP" | "COLLECTION";
  target_value: number;
  metric_key: string;
  reward_coin: number;
  reward_diamond: number;
  reward_exp: number;
  is_deleted: boolean | number;
}

const ITEM_TYPE_OPTIONS = Object.entries(ITEM_TYPE_META).map(([value, meta]) => ({
  value,
  label: meta.label !== meta.adminLabel ? `${meta.adminLabel} (${meta.label})` : meta.adminLabel,
}));

interface MetricOption {
  key: string;
  label: string;
  group?: string;
}

const DEFAULT_GOAL_METRICS: MetricOption[] = [
  { key: "pvp_match_played", label: "Số trận PvP hoàn thành (Arena)", group: "Hoạt động học & thi đấu" },
  { key: "pvp_win", label: "Số trận thắng PvP (Arena)", group: "Hoạt động học & thi đấu" },
  { key: "vocab_studied", label: "Lượt ôn tập từ vựng (SRS)", group: "Hoạt động học & thi đấu" },
  { key: "shadowing_sentences", label: "Số câu luyện nói Shadowing", group: "Hoạt động học & thi đấu" },
  { key: "shadowing_high_score", label: "Số câu Shadowing đạt từ 90% trở lên", group: "Hoạt động học & thi đấu" },
  { key: "shadowing_minutes_studied", label: "Thời lượng luyện Shadowing (giây)", group: "Hoạt động học & thi đấu" },
  { key: "lessons_completed", label: "Số bài học khóa học hoàn thành", group: "Hoạt động học & thi đấu" },
  { key: "total_coin_spent", label: "Tổng LexiCoin chi tiêu trong cửa hàng", group: "Hoạt động học & thi đấu" },
];

const DEFAULT_ACHIEVEMENT_METRICS: MetricOption[] = [
  ...DEFAULT_GOAL_METRICS,
  { key: "current_streak", label: "Chuỗi ngày học liên tiếp (Streak)", group: "Cột mốc dài hạn (Chỉ Thành tựu)" },
  { key: "total_active_days", label: "Tổng số ngày có hoạt động học tập", group: "Cột mốc dài hạn (Chỉ Thành tựu)" },
  { key: "user_level", label: "Đạt cấp độ học viên (Level)", group: "Cột mốc dài hạn (Chỉ Thành tựu)" },
  { key: "pvp_win_streak", label: "Chuỗi thắng PvP dài nhất (Win Streak)", group: "Cột mốc dài hạn (Chỉ Thành tựu)" },
  { key: "collection_completed", label: "Tổng số Bộ sưu tập hoàn thiện", group: "Cột mốc dài hạn (Chỉ Thành tựu)" },
];

const COLLECTION_ITEMS_METRIC_PREFIX = "collection_items:";

const GAMIFICATION_ICON_OPTIONS = [
  { value: "Target", label: "Target (Mục tiêu)" },
  { value: "Swords", label: "Swords (Đấu trường PvP)" },
  { value: "BookOpen", label: "BookOpen (Từ vựng)" },
  { value: "Mic", label: "Mic (Luyện nói Shadowing)" },
  { value: "PenTool", label: "PenTool (Khóa học)" },
  { value: "Flame", label: "Flame (Chuỗi ngày Streak)" },
  { value: "CalendarDays", label: "CalendarDays (Lịch học tập)" },
  { value: "Trophy", label: "Trophy (Cúp vàng)" },
  { value: "Medal", label: "Medal (Huy chương)" },
  { value: "Crown", label: "Crown (Vương miện)" },
  { value: "Award", label: "Award (Thành tựu)" },
  { value: "BookImage", label: "BookImage (Bộ sưu tập)" },
  { value: "Gem", label: "Gem (Kim cương)" },
  { value: "Users", label: "Users (Cộng đồng)" },
];

function renderGamificationIcon(iconStr: string | undefined, className = "w-5 h-5") {
  switch (iconStr) {
    case "Swords":
      return <Swords className={className} />;
    case "BookOpen":
      return <BookOpen className={className} />;
    case "Mic":
      return <Mic className={className} />;
    case "PenTool":
      return <PenTool className={className} />;
    case "Flame":
      return <Flame className={className} />;
    case "CalendarDays":
      return <CalendarDays className={className} />;
    case "Trophy":
      return <Trophy className={className} />;
    case "Medal":
      return <Medal className={className} />;
    case "Crown":
      return <Crown className={className} />;
    case "Award":
      return <Award className={className} />;
    case "BookImage":
      return <BookImage className={className} />;
    case "Gem":
      return <Gem className={className} />;
    case "Users":
      return <Users className={className} />;
    default:
      return <Target className={className} />;
  }
}

function getGamificationIconTheme(iconStr: string | undefined, groupHint: string | undefined, active: boolean): string {
  if (!active) {
    return "bg-muted text-muted-foreground border-border";
  }
  if (iconStr === "Swords" || iconStr === "Crown" || groupHint === "PVP") {
    return "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20";
  }
  if (iconStr === "Mic") {
    return "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20";
  }
  if (iconStr === "Flame" || iconStr === "CalendarDays" || groupHint === "STREAK") {
    return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
  }
  if (iconStr === "BookImage" || iconStr === "Gem" || groupHint === "COLLECTION") {
    return "bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400 border-fuchsia-500/20";
  }
  if (iconStr === "BookOpen" || iconStr === "PenTool" || groupHint === "LEARNING") {
    return "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20";
  }
  if (groupHint === "WEEKLY") {
    return "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20";
  }
  return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
}

function renderGroupedMetricOptions(metrics: MetricOption[], includeCollectionTargets = false) {
  const groups = new Map<string, MetricOption[]>();
  for (const m of metrics) {
    const groupName = m.group || "Khác";
    if (!groups.has(groupName)) groups.set(groupName, []);
    groups.get(groupName)!.push(m);
  }
  return (
    <>
      {Array.from(groups.entries()).map(([groupLabel, list]) => (
        <optgroup key={groupLabel} label={groupLabel}>
          {list.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {opt.label}
            </option>
          ))}
        </optgroup>
      ))}
      {includeCollectionTargets && (
        <optgroup label="Bộ sưu tập cụ thể (Tự động theo Collection)">
          <option value="__COLLECTION_ITEMS__">Tiến độ sở hữu Collection cụ thể</option>
        </optgroup>
      )}
    </>
  );
}

function getMetricDisplayLabel(
  metricKey: string | undefined,
  collections: AdminCollection[],
  metricCatalog: MetricOption[]
): string {
  if (!metricKey) return "Chưa chọn chỉ số";
  if (metricKey.startsWith(COLLECTION_ITEMS_METRIC_PREFIX)) {
    const colId = metricKey.slice(COLLECTION_ITEMS_METRIC_PREFIX.length);
    const col = collections.find((c) => c.id === colId);
    return col ? `Sở hữu BST: ${col.name}` : `Sở hữu BST (${colId})`;
  }
  const found = metricCatalog.find((m) => m.key === metricKey)
    || DEFAULT_ACHIEVEMENT_METRICS.find((m) => m.key === metricKey);
  return found ? found.label : metricKey;
}

export function AdminView() {
  const [activeTab, setActiveTab] = useState("items");
  const [itemFilterTab, setItemFilterTab] = useState<ItemCategoryKey>("all");
  const [itemSearch, setItemSearch] = useState("");
  const [itemStatusFilter, setItemStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [itemSort, setItemSort] = useState<"default" | "price_asc" | "price_desc" | "level_asc" | "level_desc">("default");
  const [items, setItems] = useState<AdminItem[]>([]);
  const [collections, setCollections] = useState<AdminCollection[]>([]);
  const [goals, setGoals] = useState<AdminGoal[]>([]);
  const [achievements, setAchievements] = useState<AdminAchievement[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Item state
  const [selectedItem, setSelectedItem] = useState<AdminItem | null>(null);
  const [editFields, setEditFields] = useState<Partial<AdminItem>>({});
  const [isEditing, setIsEditing] = useState<Record<string, boolean>>({});
  const [isCreatingItem, setIsCreatingItem] = useState(false);

  // Collection state
  const [selectedCollection, setSelectedCollection] = useState<AdminCollection | null>(null);
  const [editCollectionFields, setEditCollectionFields] = useState<Partial<AdminCollection>>({});
  const [isEditingCollection, setIsEditingCollection] = useState<Record<string, boolean>>({});
  const [isCreatingCollection, setIsCreatingCollection] = useState(false);

  // Goal state
  const [selectedGoal, setSelectedGoal] = useState<AdminGoal | null>(null);
  const [editGoalFields, setEditGoalFields] = useState<Partial<AdminGoal>>({});
  const [isEditingGoal, setIsEditingGoal] = useState<Record<string, boolean>>({});
  const [isCreatingGoal, setIsCreatingGoal] = useState(false);
  const [goalTab, setGoalTab] = useState("DAILY");

  // Achievement state
  const [selectedAchievement, setSelectedAchievement] = useState<AdminAchievement | null>(null);
  const [editAchieveFields, setEditAchieveFields] = useState<Partial<AdminAchievement>>({});
  const [isEditingAchieve, setIsEditingAchieve] = useState<Record<string, boolean>>({});
  const [isCreatingAchieve, setIsCreatingAchieve] = useState(false);
  const [achieveTab, setAchieveTab] = useState("LEARNING");

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<{ kind: "goal" | "achievement"; id: string; title: string } | null>(null);

  // Metric catalogs fetched from backend registry
  const [goalMetrics, setGoalMetrics] = useState<MetricOption[]>(DEFAULT_GOAL_METRICS);
  const [achievementMetrics, setAchievementMetrics] = useState<MetricOption[]>(DEFAULT_ACHIEVEMENT_METRICS);

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [resItems, resColls, resGoals, resAchieves, resMetrics] = await Promise.all([
        fetch(`${API_BASE}/api/admin/gamification/items`, { credentials: "include" }),
        fetch(`${API_BASE}/api/admin/gamification/collections`, { credentials: "include" }),
        fetch(`${API_BASE}/api/admin/gamification/goals`, { credentials: "include" }),
        fetch(`${API_BASE}/api/admin/gamification/achievements`, { credentials: "include" }),
        fetch(`${API_BASE}/api/admin/gamification/metrics`, { credentials: "include" }),
      ]);
      const dataItems = await resItems.json();
      const dataColls = await resColls.json();
      const dataGoals = await resGoals.json();
      const dataAchieves = await resAchieves.json();
      const dataMetrics = resMetrics.ok ? await resMetrics.json() : null;
      setItems(Array.isArray(dataItems.data) ? dataItems.data : []);
      setCollections(Array.isArray(dataColls.data) ? dataColls.data : []);
      setGoals(Array.isArray(dataGoals.data) ? dataGoals.data : []);
      setAchievements(Array.isArray(dataAchieves.data) ? dataAchieves.data : []);
      if (Array.isArray(dataMetrics?.data?.goalMetrics) && dataMetrics.data.goalMetrics.length > 0) {
        setGoalMetrics(dataMetrics.data.goalMetrics);
      }
      if (Array.isArray(dataMetrics?.data?.achievementMetrics) && dataMetrics.data.achievementMetrics.length > 0) {
        setAchievementMetrics(dataMetrics.data.achievementMetrics);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const openDetail = (item: AdminItem) => {
    setSelectedItem(item);
    setEditFields({ ...item });
    setIsEditing({});
  };

  const closeDetail = () => {
    setSelectedItem(null);
    setEditFields({});
    setIsEditing({});
  };

  const openCollectionDetail = (coll: AdminCollection) => {
    setSelectedCollection(coll);
    setEditCollectionFields({ ...coll });
    setIsEditingCollection({});
  };

  const closeCollectionDetail = () => {
    setSelectedCollection(null);
    setEditCollectionFields({});
    setIsEditingCollection({});
  };

  const handleToggleActive = async (item: AdminItem) => {
    try {
      await fetch(`${API_BASE}/api/admin/gamification/items/${item.id}/toggle`, {
        method: "PUT",
        credentials: "include",
      });
      const newActive = !(item.is_active == 1 || item.is_active === true);
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, is_active: newActive } : i));
      if (selectedItem?.id === item.id) {
        const updated = { ...selectedItem, is_active: newActive };
        setSelectedItem(updated);
        setEditFields(f => ({ ...f, is_active: newActive }));
      }
      showSuccess(newActive ? `Đã mở bán "${item.name}".` : `Đã ngưng bán "${item.name}".`);
    } catch {
      alert("Lỗi kết nối.");
    }
  };

  const handleSaveField = async () => {
    if (!selectedItem) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/gamification/items/${selectedItem.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: editFields.name,
          type: editFields.type,
          price: editFields.price,
          price_type: editFields.price_type,
          description: editFields.description,
          image_url: editFields.image_url,
          required_level: editFields.required_level,
          discount_percent: editFields.discount_percent ?? 0,
          duration_days: editFields.duration_days ?? 14,
          collection_id: editFields.collection_id || null,
          is_active: editFields.is_active !== undefined ? editFields.is_active : selectedItem.is_active,
        }),
      });
      if (res.ok) {
        await fetchData();
        setIsEditing({});
        const merged = { ...selectedItem, ...editFields } as AdminItem;
        setSelectedItem(merged);
        showSuccess("Đã lưu thay đổi.");
        closeDetail();
      } else {
        const d = await res.json();
        alert(d.message || "Lỗi lưu.");
      }
    } catch {
      alert("Lỗi kết nối.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateItemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: editFields.name,
        type: editFields.type || 'AVATAR',
        price: (editFields.price !== undefined && !isNaN(editFields.price)) ? Math.max(0, editFields.price) : 0,
        price_type: editFields.price_type || 'COIN',
        description: editFields.description || '',
        image_url: editFields.image_url || '',
        required_level: (editFields.required_level && !isNaN(editFields.required_level) && editFields.required_level > 0)
          ? editFields.required_level
          : 1,
        discount_percent:
          editFields.type === "SHOP_VOUCHER" || editFields.type === "PAYMENT_VOUCHER"
            ? (editFields.discount_percent ?? 10)
            : 0,
        duration_days:
          editFields.type === "SHOP_VOUCHER" || editFields.type === "PAYMENT_VOUCHER"
            ? (editFields.duration_days ?? 14)
            : 14,
        collection_id: editFields.collection_id || null,
      };

      const res = await fetch(`${API_BASE}/api/admin/gamification/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const d = await res.json();
      if (res.ok && d.success) {
        showSuccess("Đã thêm vật phẩm.");
        setIsCreatingItem(false);
        setEditFields({});
        fetchData();
      } else {
        alert(d.message || "Lỗi tạo vật phẩm.");
      }
    } catch {
      alert("Lỗi kết nối.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCollectionField = async () => {
    if (!selectedCollection) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/gamification/collections/${selectedCollection.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: editCollectionFields.name,
          description: editCollectionFields.description,
          unlock_level: editCollectionFields.unlock_level,
          theme_color: editCollectionFields.theme_color,
          image_url: editCollectionFields.image_url ?? selectedCollection.image_url ?? null,
          is_deleted: editCollectionFields.is_deleted !== undefined ? editCollectionFields.is_deleted : selectedCollection.is_deleted,
        }),
      });
      if (res.ok) {
        await fetchData();
        setIsEditingCollection({});
        const merged = { ...selectedCollection, ...editCollectionFields } as AdminCollection;
        setSelectedCollection(merged);
        showSuccess("Đã lưu bộ sưu tập.");
        closeCollectionDetail();
      } else {
        const d = await res.json();
        alert(d.message || "Lỗi lưu.");
      }
    } catch {
      alert("Lỗi kết nối.");
    } finally {
      setSaving(false);
    }
  };
  const handleCreateCollectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/gamification/collections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: editCollectionFields.name,
          description: editCollectionFields.description,
          unlock_level: (editCollectionFields.unlock_level && !isNaN(editCollectionFields.unlock_level) && editCollectionFields.unlock_level > 0)
            ? editCollectionFields.unlock_level
            : 1,
          theme_color: editCollectionFields.theme_color || "#3b82f6",
        }),
      });
      if (res.ok) {
        showSuccess("Đã thêm bộ sưu tập.");
        setIsCreatingCollection(false);
        setEditCollectionFields({});
        fetchData();
      } else {
        const d = await res.json();
        alert(d.message || "Lỗi tạo.");
      }
    } catch {
      alert("Lỗi kết nối.");
    } finally {
      setSaving(false);
    }
  };

  const openGoalDetail = (goal: AdminGoal) => {
    setSelectedGoal(goal);
    setEditGoalFields({ ...goal });
    setIsEditingGoal({});
  };

  const closeGoalDetail = () => {
    setSelectedGoal(null);
    setEditGoalFields({});
    setIsEditingGoal({});
  };

  const handleToggleGoalActive = async (goal: AdminGoal) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/gamification/goals/${goal.id}/toggle`, {
        method: "PUT",
        credentials: "include"
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || "Đã cập nhật trạng thái nhiệm vụ.");
        await fetchData();
      } else {
        toast.error(data.message || "Không thể thay đổi trạng thái nhiệm vụ.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    }
  };

  const handleSaveGoalField = async () => {
    if (!selectedGoal) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/gamification/goals/${selectedGoal.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          title: editGoalFields.title,
          description: editGoalFields.description,
          icon: editGoalFields.icon,
          metric_key: editGoalFields.metric_key,
          target_value: editGoalFields.target_value,
          reward_coin: editGoalFields.reward_coin,
          reward_exp: editGoalFields.reward_exp,
          type: editGoalFields.type,
        }),
      });
      const d = await res.json();
      if (res.ok) {
        await fetchData();
        setIsEditingGoal({});
        const merged = { ...selectedGoal, ...editGoalFields } as AdminGoal;
        setSelectedGoal(merged);
        showSuccess("Đã lưu nhiệm vụ.");
        closeGoalDetail();
      } else {
        toast.error(d.message || "Lỗi lưu nhiệm vụ.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateGoalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/gamification/goals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          title: editGoalFields.title,
          description: editGoalFields.description,
          icon: editGoalFields.icon || 'Target',
          metric_key: editGoalFields.metric_key || 'pvp_match_played',
          target_value: editGoalFields.target_value || 1,
          reward_coin: editGoalFields.reward_coin || 0,
          reward_exp: editGoalFields.reward_exp || 0,
          type: editGoalFields.type || goalTab,
        }),
      });
      const d = await res.json();
      if (res.ok) {
        if (d.is_active === false) {
          toast.info(d.message || "Đã tạo nhiệm vụ ở trạng thái Đã tắt do đã đủ 3 nhiệm vụ đang bật.");
        } else {
          showSuccess(d.message || "Đã thêm nhiệm vụ.");
        }
        setIsCreatingGoal(false);
        setEditGoalFields({});
        fetchData();
      } else {
        toast.error(d.message || "Lỗi tạo nhiệm vụ.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const openAchieveDetail = (achieve: AdminAchievement) => {
    setSelectedAchievement(achieve);
    setEditAchieveFields({ ...achieve });
    setIsEditingAchieve({});
  };

  const closeAchieveDetail = () => {
    setSelectedAchievement(null);
    setEditAchieveFields({});
    setIsEditingAchieve({});
  };

  const handleToggleAchieveActive = async (achieve: AdminAchievement) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/gamification/achievements/${achieve.id}/toggle`, {
        method: "PUT",
        credentials: "include"
      });
      const data = await res.json();
      if (res.ok) {
        await fetchData();
      } else {
        alert(data.message || "Lỗi kết nối.");
      }
    } catch {
      alert("Lỗi kết nối.");
    }
  };

  const handleSaveAchieveField = async () => {
    if (!selectedAchievement) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/gamification/achievements/${selectedAchievement.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          title: editAchieveFields.title,
          description: editAchieveFields.description,
          icon: editAchieveFields.icon,
          category: editAchieveFields.category,
          target_value: editAchieveFields.target_value,
          metric_key: editAchieveFields.metric_key,
          reward_coin: editAchieveFields.reward_coin,
          reward_diamond: editAchieveFields.reward_diamond,
          reward_exp: editAchieveFields.reward_exp,
        }),
      });
      if (res.ok) {
        await fetchData();
        setIsEditingAchieve({});
        const merged = { ...selectedAchievement, ...editAchieveFields } as AdminAchievement;
        setSelectedAchievement(merged);
        showSuccess("Đã lưu thành tựu.");
        closeAchieveDetail();
      } else {
        const d = await res.json();
        alert(d.message || "Lỗi lưu.");
      }
    } catch {
      alert("Lỗi kết nối.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAchieveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/gamification/achievements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          title: editAchieveFields.title,
          description: editAchieveFields.description,
          icon: editAchieveFields.icon || 'Trophy',
          category: editAchieveFields.category || achieveTab,
          target_value: editAchieveFields.target_value || 1,
          metric_key: editAchieveFields.metric_key || 'vocab_studied',
          reward_coin: editAchieveFields.reward_coin ?? 0,
          reward_diamond: editAchieveFields.reward_diamond ?? 10,
          reward_exp: editAchieveFields.reward_exp ?? 0,
        }),
      });
      if (res.ok) {
        showSuccess("Đã thêm thành tựu.");
        setIsCreatingAchieve(false);
        setEditAchieveFields({});
        fetchData();
      } else {
        const d = await res.json();
        alert(d.message || "Lỗi tạo.");
      }
    } catch {
      alert("Lỗi kết nối.");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const endpoint =
        deleteTarget.kind === "goal"
          ? `${API_BASE}/api/admin/gamification/goals/${deleteTarget.id}`
          : `${API_BASE}/api/admin/gamification/achievements/${deleteTarget.id}`;
      const res = await fetch(endpoint, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showSuccess(deleteTarget.kind === "goal" ? "Đã xóa nhiệm vụ." : "Đã xóa thành tựu.");
        setDeleteTarget(null);
        await fetchData();
      } else {
        alert(data.message || "Không thể xóa mục này.");
      }
    } catch {
      alert("Lỗi kết nối.");
    } finally {
      setSaving(false);
    }
  };

  const isActive = (item: AdminItem) => item.is_active == 1 || item.is_active === true;

  const getStatusBadge = (item: AdminItem) => isActive(item)
    ? <Badge variant="outline" className="text-emerald-500 border-emerald-500 bg-emerald-500/10">Đang bán</Badge>
    : <Badge variant="outline" className="text-destructive border-destructive bg-destructive/10">Ngưng bán</Badge>;

  // Các type không có khái niệm "yêu cầu level" (Booster, Voucher, Mystery Box)
  const isLevellessType = (type: string) =>
    ["STREAK_FREEZE", "STREAK_RESTORE", "EXP_BOOSTER", "COIN_BOOSTER",
     "RANK_BOOST", "RANK_SHIELD", "MYSTERY_BOX", "SHOP_VOUCHER", "PAYMENT_VOUCHER"].includes(type);

  // Helper: giá chuẩn hoá sang đơn vị quy đổi (Diamond > Coin, 1 Diamond = 100 Coin)
  const normalizedPrice = (item: AdminItem) =>
    item.price_type === "DIAMOND" ? item.price * 100 : item.price;

  // Helper: level chuẩn hoá — type không có level => Infinity (xếp sau cùng)
  const normalizedLevel = (item: AdminItem) =>
    isLevellessType(item.type) ? Infinity : (item.required_level ?? 1);

  const filteredItems = (() => {
    let result = itemFilterTab === "all"
      ? items
      : items.filter((item) => getItemTypeMeta(item.type).category === itemFilterTab);

    // Tìm kiếm theo tên hoặc mô tả
    const q = itemSearch.trim().toLowerCase();
    if (q) result = result.filter(item =>
      item.name.toLowerCase().includes(q) || (item.description ?? "").toLowerCase().includes(q)
    );

    // Lọc trạng thái
    if (itemStatusFilter === "active") result = result.filter(item => isActive(item));
    if (itemStatusFilter === "inactive") result = result.filter(item => !isActive(item));

    // Sắp xếp
    if (itemSort === "price_asc")
      result = [...result].sort((a, b) => normalizedPrice(a) - normalizedPrice(b));
    else if (itemSort === "price_desc")
      result = [...result].sort((a, b) => normalizedPrice(b) - normalizedPrice(a));
    else if (itemSort === "level_asc") {
      // Có level: thấp → cao; không level (Infinity): xếp sau cùng
      const hasLevel = result.filter(i => normalizedLevel(i) !== Infinity);
      const noLevel  = result.filter(i => normalizedLevel(i) === Infinity);
      result = [
        ...hasLevel.sort((a, b) => normalizedLevel(a) - normalizedLevel(b)),
        ...noLevel,
      ];
    }
    else if (itemSort === "level_desc") {
      // Có level: cao → thấp; không level: vẫn xếp sau cùng (không phải đầu)
      const hasLevel = result.filter(i => normalizedLevel(i) !== Infinity);
      const noLevel  = result.filter(i => normalizedLevel(i) === Infinity);
      result = [
        ...hasLevel.sort((a, b) => normalizedLevel(b) - normalizedLevel(a)),
        ...noLevel,
      ];
    }

    return result;
  })();

  const itemCategoryTabs = STORE_FILTER_CATEGORIES.map((cat) => ({
    value: cat.value,
    label: cat.adminLabel,
    badge:
      cat.value === "all"
        ? items.length
        : items.filter((item) => getItemTypeMeta(item.type).category === cat.value).length,
  }));

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-6 p-6 rounded-2xl border bg-card shadow-sm flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Shop & Gamification</h1>
          <p className="text-muted-foreground mt-1">Quản lý cửa hàng vật phẩm ảo, bộ sưu tập, nhiệm vụ và thành tựu trong hệ thống.</p>
        </div>
        <div className="flex gap-3">
          {activeTab === "collections" && (
            <Button onClick={() => setIsCreatingCollection(true)}>
              <Plus className="w-4 h-4 mr-1.5" /> Thêm Bộ Sưu Tập
            </Button>
          )}
          {activeTab === "items" && (
            <Button onClick={() => { setEditFields({}); setIsCreatingItem(true); }}>
              <Plus className="w-4 h-4 mr-1.5" /> Thêm Vật Phẩm
            </Button>
          )}
          {activeTab === "quests" && (
            <Button
              onClick={() => {
                setEditGoalFields({
                  type: goalTab as "DAILY" | "WEEKLY",
                  icon: "Swords",
                  metric_key: goalMetrics[0]?.key || "pvp_match_played",
                  target_value: goalTab === "DAILY" ? 1 : 5,
                  reward_coin: goalTab === "DAILY" ? 60 : 500,
                  reward_exp: goalTab === "DAILY" ? 50 : 450,
                });
                setIsCreatingGoal(true);
              }}
            >
              <Plus className="w-4 h-4 mr-1.5" /> Thêm Nhiệm Vụ
            </Button>
          )}
          {activeTab === "achievements" && (
            <Button
              onClick={() => {
                const defaultMetric =
                  achieveTab === "COLLECTION"
                    ? collections[0]
                      ? `${COLLECTION_ITEMS_METRIC_PREFIX}${collections[0].id}`
                      : "collection_completed"
                    : achieveTab === "PVP"
                      ? "pvp_match_played"
                      : achieveTab === "STREAK"
                        ? "current_streak"
                        : "vocab_studied";
                const defaultTarget =
                  achieveTab === "COLLECTION" && collections[0]
                    ? Math.max(1, Number(collections[0].total_items || 1))
                    : 10;
                setEditAchieveFields({
                  category: achieveTab as AdminAchievement["category"],
                  icon: achieveTab === "COLLECTION" ? "BookImage" : achieveTab === "PVP" ? "Swords" : achieveTab === "STREAK" ? "Flame" : "BookOpen",
                  metric_key: defaultMetric,
                  target_value: defaultTarget,
                  reward_coin: 200,
                  reward_diamond: 10,
                  reward_exp: 150,
                });
                setIsCreatingAchieve(true);
              }}
            >
              <Plus className="w-4 h-4 mr-1.5" /> Thêm Thành Tựu
            </Button>
          )}
        </div>
      </div>

      {successMsg && (
        <div className="mb-4 px-4 py-3 rounded-xl text-sm font-medium bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 inline-flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>{successMsg}</span>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <SegmentedTabBar
          layoutId="admin-economy-main-tabs"
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            { value: "items", label: "Cửa hàng", icon: Store, badge: items.length },
            { value: "collections", label: "Bộ sưu tập", icon: BookImage, badge: collections.length },
            { value: "quests", label: "Nhiệm vụ", icon: Target, badge: goals.length },
            { value: "achievements", label: "Thành tựu", icon: Trophy, badge: achievements.length },
          ]}
        />

        {/* ── STORE ITEMS TAB ── */}
        <TabsContent value="items">
          <div className="bg-card border rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 pt-1 border-b bg-muted/15">
              <UnderlineTabBar
                layoutId="admin-economy-items-subtabs"
                value={itemFilterTab}
                onChange={setItemFilterTab}
                className="border-b-0"
                tabs={itemCategoryTabs}
              />
            </div>

            {/* ── Search + Filter bar ── */}
            <div className="px-4 py-2.5 border-b bg-muted/5 flex flex-wrap items-center gap-2">
              {/* Search */}
              <div className="relative flex-1 min-w-[180px]">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
                <input
                  type="text"
                  placeholder="Tìm theo tên, mô tả..."
                  value={itemSearch}
                  onChange={e => setItemSearch(e.target.value)}
                  className="w-full pl-8 pr-7 py-1.5 text-sm bg-background border rounded-md outline-none focus:ring-1 focus:ring-primary"
                />
                {itemSearch && (
                  <button
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    onClick={() => setItemSearch("")}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Status filter */}
              <select
                className="text-sm bg-background border rounded-md px-2 py-1.5 outline-none focus:ring-1 focus:ring-primary"
                value={itemStatusFilter}
                onChange={e => setItemStatusFilter(e.target.value as "all" | "active" | "inactive")}
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="active">Đang bán</option>
                <option value="inactive">Ngưng bán</option>
              </select>

              {/* Sort */}
              <select
                className="text-sm bg-background border rounded-md px-2 py-1.5 outline-none focus:ring-1 focus:ring-primary"
                value={itemSort}
                onChange={e => setItemSort(e.target.value as typeof itemSort)}
              >
                <option value="default">Sắp xếp mặc định</option>
                <option value="price_asc">Giá tăng dần</option>
                <option value="price_desc">Giá giảm dần</option>
                <option value="level_asc">Level tăng dần</option>
                <option value="level_desc">Level giảm dần</option>
              </select>

              {/* Reset badge */}
              {(itemSearch || itemStatusFilter !== "all" || itemSort !== "default") && (
                <button
                  className="text-xs text-muted-foreground hover:text-destructive flex items-center gap-1 transition-colors"
                  onClick={() => { setItemSearch(""); setItemStatusFilter("all"); setItemSort("default"); }}
                >
                  <X className="w-3 h-3" /> Xoá bộ lọc
                </button>
              )}

              {/* Result count */}
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                {filteredItems.length}/{items.length} vật phẩm
              </span>
            </div>

            {items.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">
                <Package className="w-12 h-12 mx-auto mb-3 opacity-20" />
                <p>Chưa có vật phẩm nào trong hệ thống.</p>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="text-center py-14 text-muted-foreground">
                <Search className="w-10 h-10 mx-auto mb-2.5 opacity-25" />
                <p>{itemSearch ? `Không tìm thấy vật phẩm nào khớp với "${itemSearch}".` : "Không có vật phẩm nào phù hợp với bộ lọc."}</p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Vật phẩm</TableHead>
                    <TableHead>Loại</TableHead>
                    <TableHead>Giá</TableHead>
                    <TableHead>Trạng thái</TableHead>
                    <TableHead>Bộ sưu tập</TableHead>
                    <TableHead>Level</TableHead>
                    <TableHead className="text-right pr-6">Hành động</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((item) => {
                    const isCover = item.type === "COVER_PHOTO";
                    const isAvatar = item.type === "AVATAR";
                    const isFramed = isFramedItemType(item.type);
                    return (
                    <TableRow key={item.id} className="hover:bg-muted/50 transition-colors">
                      <TableCell className="font-medium pl-6 py-3">
                        <div className="flex items-center gap-3.5">
                          <div
                            className={`h-14 shrink-0 flex items-center justify-center ${
                              isCover
                                ? "w-24 rounded-lg border bg-muted/40 shadow-xs overflow-hidden"
                                : isAvatar
                                  ? "w-14 rounded-full border bg-muted/40 shadow-xs overflow-hidden"
                                  : "w-14"
                            }`}
                          >
                            <ItemThumbnail
                              imageUrl={item.image_url}
                              name={item.name}
                              type={item.type}
                              width={isCover ? 220 : 140}
                              contourSize="sm"
                              fallbackIconClassName="w-5 h-5 text-muted-foreground/50"
                              useTintedFallback={isFramed}
                            />
                          </div>
                          <div>
                            <p className="font-semibold text-sm text-foreground">{item.name}</p>
                            {(item.type === "SHOP_VOUCHER" || item.type === "PAYMENT_VOUCHER") && (
                              <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                                Giảm {item.discount_percent || 10}% | HSD {item.duration_days || 14} ngày
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground truncate max-w-[220px] mt-0.5">{item.description || ""}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="py-3">
                        <ItemTypeBadge type={item.type} />
                      </TableCell>
                      <TableCell className="font-semibold py-3">
                        <span className="inline-flex items-center gap-1.5 tabular-nums">
                          <span
                            className={
                              item.price_type === "DIAMOND"
                                ? "text-fuchsia-600 dark:text-fuchsia-400 font-bold"
                                : "text-emerald-600 dark:text-emerald-400 font-bold"
                            }
                          >
                            {item.price.toLocaleString("vi-VN")}
                          </span>
                          {item.price_type === "DIAMOND" ? (
                            <Gem className="w-4 h-4 text-fuchsia-500 shrink-0" />
                          ) : (
                            <CircleDollarSign className="w-4 h-4 text-emerald-500 shrink-0" />
                          )}
                        </span>
                      </TableCell>
                      <TableCell className="py-3">{getStatusBadge(item)}</TableCell>
                      <TableCell className="py-3">
                        {(item.type === "AVATAR" || item.type === "COVER_PHOTO") && item.collection_name ? (() => {
                          const col = collections.find(c => c.id === item.collection_id);
                          const color = col?.theme_color || "#6366f1";
                          return (
                            <span
                              className="inline-flex items-center text-xs font-semibold px-2 py-0.5 rounded-full max-w-[160px] truncate"
                              style={{
                                background: `${color}22`,
                                border: `1px solid ${color}55`,
                                color: color,
                              }}
                            >
                              <span className="truncate">{item.collection_name}</span>
                            </span>
                          );
                        })() : (item.type === "AVATAR" || item.type === "COVER_PHOTO") ? (
                          <span className="text-xs text-muted-foreground/50 italic">Tự do</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="py-3">
                        {(item.type === "AVATAR" || item.type === "COVER_PHOTO") ? (
                          <span className="text-xs font-semibold text-muted-foreground">Lv. {item.required_level ?? 1}</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right pr-6 py-3">
                        <Button variant="secondary" size="sm" onClick={() => openDetail(item)}>
                          <Eye className="w-4 h-4 mr-1.5" /> Chi tiết
                        </Button>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        </TabsContent>

        {/* ── COLLECTIONS TAB ── */}
        <TabsContent value="collections" className="bg-card border rounded-xl shadow-sm overflow-hidden">
          {collections.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <BookImage className="w-12 h-12 mx-auto mb-3 opacity-20" />
              <p>Chưa có bộ sưu tập nào.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Bộ sưu tập</TableHead>
                  <TableHead>Mô tả</TableHead>
                  <TableHead>Level yêu cầu</TableHead>
                  <TableHead>Vật phẩm</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead className="text-right pr-6">Hành động</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {collections.map((coll) => (
                  <TableRow key={coll.id} className="hover:bg-muted/50 transition-colors">
                    <TableCell className="font-medium pl-6 py-3">
                      <div className="flex items-center gap-3.5">
                        {coll.image_url ? (
                          <div className="w-24 h-14 rounded-lg overflow-hidden border shadow-xs shrink-0 bg-muted flex items-center justify-center">
                            <ItemThumbnail
                              imageUrl={coll.image_url}
                              name={coll.name}
                              type="COVER_PHOTO"
                              width={220}
                              aspectRatio="16:9"
                              fallbackIconClassName="w-5 h-5"
                              useTintedFallback
                            />
                          </div>
                        ) : (
                          <div className="w-24 h-14 rounded-lg flex items-center justify-center text-white font-bold text-lg shadow-xs shrink-0" style={{ backgroundColor: coll.theme_color || "#3b82f6" }}>
                            {coll.name.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="font-semibold text-sm text-foreground">{coll.name}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{coll.total_items} vật phẩm</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[220px] truncate text-muted-foreground py-3">{coll.description}</TableCell>
                    <TableCell className="py-3 font-semibold">Lv. {coll.unlock_level}</TableCell>
                    <TableCell className="py-3">{coll.total_items} món</TableCell>
                    <TableCell className="py-3">
                      {coll.is_deleted ? (
                        <Badge variant="outline" className="text-destructive border-destructive bg-destructive/10">Ngưng phát hành</Badge>
                      ) : (
                        <Badge variant="outline" className="text-emerald-500 border-emerald-500 bg-emerald-500/10">Đang phát hành</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right pr-6 py-3">
                      <Button variant="secondary" size="sm" onClick={() => openCollectionDetail(coll)}>
                        <Eye className="w-4 h-4 mr-1.5" /> Chi tiết
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>

        {/* ── QUESTS TAB ── */}
        <TabsContent value="quests">
          <div className="bg-card border rounded-xl shadow-sm overflow-hidden">
            <div className="px-6 pt-1 border-b bg-muted/15 flex flex-wrap items-center justify-between gap-3">
              <UnderlineTabBar
                layoutId="admin-economy-goal-subtabs"
                value={goalTab}
                onChange={setGoalTab}
                className="border-b-0"
                tabs={[
                  { value: "DAILY", label: "Hàng ngày", badge: goals.filter(g => g.type === "DAILY").length },
                  { value: "WEEKLY", label: "Hàng tuần", badge: goals.filter(g => g.type === "WEEKLY").length },
                ]}
              />
              <span className="text-xs font-medium text-muted-foreground pb-1">
                Đang bật (tối đa 3):{" "}
                <span className={`font-bold tabular-nums ${goals.filter(g => g.type === goalTab && g.is_active).length >= 3 ? "text-emerald-600 dark:text-emerald-400" : "text-foreground"}`}>
                  {goals.filter(g => g.type === goalTab && g.is_active).length} / 3
                </span>
              </span>
            </div>

            <div className="p-6">
              <Tabs value={goalTab} onValueChange={setGoalTab} className="w-full">
                {(["DAILY", "WEEKLY"] as const).map(type => {
                  const scopedGoals = goals.filter(g => g.type === type);
                  return (
                    <TabsContent key={type} value={type} className="mt-0">
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                        {scopedGoals.map(goal => {
                          const active = Boolean(goal.is_active);
                          const iconTheme = getGamificationIconTheme(goal.icon, goal.type, active);
                          return (
                            <div
                              key={goal.id}
                              className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all duration-200 ${active
                                ? "bg-card border-border/80 shadow-xs hover:shadow-md hover:border-primary/35"
                                : "bg-muted/20 border-dashed border-border/80 opacity-75"
                                }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-3.5 min-w-0">
                                  <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${iconTheme}`}>
                                    {renderGamificationIcon(goal.icon, "w-5 h-5")}
                                  </div>
                                  <div className="min-w-0">
                                    <h3 className="font-bold text-base leading-snug text-foreground truncate" title={goal.title}>
                                      {goal.title}
                                    </h3>
                                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2 min-h-[32px]">
                                      {goal.description || "Chưa có mô tả"}
                                    </p>
                                  </div>
                                </div>

                                <div className="shrink-0">
                                  {active ? (
                                    <Badge variant="outline" className="text-emerald-600 border-emerald-500/40 bg-emerald-500/10 font-semibold">
                                      Đang bật
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className="text-muted-foreground border-border bg-muted/60 font-medium">
                                      Đã tắt
                                    </Badge>
                                  )}
                                </div>
                              </div>

                              <div className="rounded-xl bg-muted/45 border border-border/50 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                                <span className="text-muted-foreground font-medium truncate" title={getMetricDisplayLabel(goal.metric_key, collections, goalMetrics)}>
                                  {getMetricDisplayLabel(goal.metric_key, collections, goalMetrics)}
                                </span>
                                <span className="font-bold text-foreground bg-background border border-border/70 rounded-md px-2 py-0.5 tabular-nums shrink-0">
                                  Mục tiêu: {goal.target_value}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                                <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 tabular-nums">
                                  <CircleDollarSign className="w-3.5 h-3.5 shrink-0" /> {goal.reward_coin} Coin
                                </span>
                                <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400 tabular-nums">
                                  <Zap className="w-3.5 h-3.5 shrink-0" /> {goal.reward_exp} EXP
                                </span>
                              </div>

                              <div className="flex items-center gap-2 pt-3 border-t border-border/60 mt-auto">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="flex-1 text-xs h-9 rounded-xl font-medium"
                                  onClick={() => openGoalDetail(goal)}
                                >
                                  <Eye className="w-3.5 h-3.5 mr-1.5" /> Chi tiết
                                </Button>
                                {active ? (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="flex-1 text-xs h-9 rounded-xl font-medium text-rose-600 border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-700"
                                    onClick={() => handleToggleGoalActive(goal)}
                                  >
                                    Gỡ xuống
                                  </Button>
                                ) : (
                                  <Button
                                    size="sm"
                                    className="flex-1 text-xs h-9 rounded-xl font-medium bg-emerald-600 hover:bg-emerald-700 text-white"
                                    onClick={() => handleToggleGoalActive(goal)}
                                  >
                                    Kích hoạt
                                  </Button>
                                )}
                                <Button
                                  variant="outline"
                                  size="icon"
                                  className="h-9 w-9 rounded-xl shrink-0 text-muted-foreground hover:text-destructive hover:border-destructive/40 hover:bg-destructive/10"
                                  title="Xóa nhiệm vụ"
                                  onClick={() => setDeleteTarget({ kind: "goal", id: goal.id, title: goal.title })}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                        {scopedGoals.length === 0 && (
                          <div className="col-span-full text-center py-12 border border-dashed rounded-xl text-muted-foreground">
                            Không có nhiệm vụ nào.
                          </div>
                        )}
                      </div>
                    </TabsContent>
                  );
                })}
              </Tabs>
            </div>
          </div>
        </TabsContent>

        {/* ── ACHIEVEMENTS TAB ── */}
        <TabsContent value="achievements">
          <div className="bg-card border rounded-xl shadow-sm overflow-hidden">
            <div className="px-6 pt-1 border-b bg-muted/15 flex flex-wrap items-center justify-between gap-3">
              <UnderlineTabBar
                layoutId="admin-economy-achieve-subtabs"
                value={achieveTab}
                onChange={setAchieveTab}
                className="border-b-0"
                tabs={[
                  { value: "LEARNING", label: "Học tập", badge: achievements.filter(a => a.category === "LEARNING").length },
                  { value: "STREAK", label: "Chuỗi ngày", badge: achievements.filter(a => a.category === "STREAK").length },
                  { value: "PVP", label: "Thách đấu", badge: achievements.filter(a => a.category === "PVP").length },
                  { value: "COLLECTION", label: "Bộ sưu tập", badge: achievements.filter(a => a.category === "COLLECTION").length },
                ]}
              />
              <span className="text-xs font-medium text-muted-foreground pb-1">
                Đang phát hành:{" "}
                <span className="font-bold text-foreground tabular-nums">
                  {achievements.filter(a => a.category === achieveTab && !a.is_deleted).length} / {achievements.filter(a => a.category === achieveTab).length}
                </span>
              </span>
            </div>

            <div className="p-6">
              <Tabs value={achieveTab} onValueChange={setAchieveTab} className="w-full">
                {(["LEARNING", "STREAK", "PVP", "COLLECTION"] as const).map(cat => {
                  const scopedAchieves = achievements.filter(a => a.category === cat);
                  return (
                    <TabsContent key={cat} value={cat} className="mt-0">
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                        {scopedAchieves.map(achieve => {
                          const published = !achieve.is_deleted;
                          const iconTheme = getGamificationIconTheme(achieve.icon, achieve.category, published);
                          return (
                            <div
                              key={achieve.id}
                              className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all duration-200 ${published
                                ? "bg-card border-border/80 shadow-xs hover:shadow-md hover:border-primary/35"
                                : "bg-muted/20 border-dashed border-border/80 opacity-75"
                                }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-3.5 min-w-0">
                                  <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${iconTheme}`}>
                                    {renderGamificationIcon(achieve.icon, "w-5 h-5")}
                                  </div>
                                  <div className="min-w-0">
                                    <h3 className="font-bold text-base leading-snug text-foreground truncate" title={achieve.title}>
                                      {achieve.title}
                                    </h3>
                                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2 min-h-[32px]">
                                      {achieve.description || "Chưa có mô tả"}
                                    </p>
                                  </div>
                                </div>

                                <div className="shrink-0">
                                  {published ? (
                                    <Badge variant="outline" className="text-emerald-600 border-emerald-500/40 bg-emerald-500/10 font-semibold">
                                      Phát hành
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className="text-muted-foreground border-border bg-muted/60 font-medium">
                                      Đã ẩn
                                    </Badge>
                                  )}
                                </div>
                              </div>

                              <div className="rounded-xl bg-muted/45 border border-border/50 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                                <span className="text-muted-foreground font-medium truncate" title={getMetricDisplayLabel(achieve.metric_key, collections, achievementMetrics)}>
                                  {getMetricDisplayLabel(achieve.metric_key, collections, achievementMetrics)}
                                </span>
                                <span className="font-bold text-foreground bg-background border border-border/70 rounded-md px-2 py-0.5 tabular-nums shrink-0">
                                  Mục tiêu: {achieve.target_value}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                                <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl border border-fuchsia-500/20 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400 tabular-nums">
                                  <Gem className="w-3.5 h-3.5 shrink-0" /> {achieve.reward_diamond}
                                </span>
                                <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 tabular-nums">
                                  <CircleDollarSign className="w-3.5 h-3.5 shrink-0" /> {achieve.reward_coin}
                                </span>
                                <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl border border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400 tabular-nums">
                                  <Zap className="w-3.5 h-3.5 shrink-0" /> {achieve.reward_exp} EXP
                                </span>
                              </div>

                              <div className="flex items-center gap-2 pt-3 border-t border-border/60 mt-auto">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="flex-1 text-xs h-9 rounded-xl font-medium"
                                  onClick={() => openAchieveDetail(achieve)}
                                >
                                  <Eye className="w-3.5 h-3.5 mr-1.5" /> Chi tiết
                                </Button>
                                {published ? (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="flex-1 text-xs h-9 rounded-xl font-medium text-rose-600 border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-700"
                                    onClick={() => handleToggleAchieveActive(achieve)}
                                  >
                                    Ngưng phát hành
                                  </Button>
                                ) : (
                                  <Button
                                    size="sm"
                                    className="flex-1 text-xs h-9 rounded-xl font-medium bg-emerald-600 hover:bg-emerald-700 text-white"
                                    onClick={() => handleToggleAchieveActive(achieve)}
                                  >
                                    Phát hành
                                  </Button>
                                )}
                                <Button
                                  variant="outline"
                                  size="icon"
                                  className="h-9 w-9 rounded-xl shrink-0 text-muted-foreground hover:text-destructive hover:border-destructive/40 hover:bg-destructive/10"
                                  title="Xóa thành tựu"
                                  onClick={() => setDeleteTarget({ kind: "achievement", id: achieve.id, title: achieve.title })}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                        {scopedAchieves.length === 0 && (
                          <div className="col-span-full text-center py-12 border border-dashed rounded-xl text-muted-foreground">
                            Không có thành tựu nào.
                          </div>
                        )}
                      </div>
                    </TabsContent>
                  );
                })}
              </Tabs>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* ── ITEM DETAIL MODAL ── */}
      <Dialog open={selectedItem !== null} onOpenChange={(open) => { if (!open) closeDetail(); }}>
        {selectedItem && (
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl flex items-center gap-2">
                Chi tiết Vật phẩm
                {getStatusBadge(selectedItem)}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-5 py-2">
              {/* Image preview adapting accurately to item type */}
              {(() => {
                const previewType = String(editFields.type ?? selectedItem.type ?? "AVATAR");
                const isCover = previewType === "COVER_PHOTO";
                const isAvatar = previewType === "AVATAR";

                if (isCover) {
                  return (
                    <div className="space-y-1.5">
                      <div className="aspect-video w-full overflow-hidden rounded-xl border bg-muted shadow-sm flex items-center justify-center">
                        <ItemThumbnail
                          imageUrl={editFields.image_url}
                          name={selectedItem.name}
                          type={previewType}
                          width={520}
                          aspectRatio="16:9"
                          imgClassName="w-full h-full object-cover"
                          fallbackIconClassName="w-8 h-8"
                          useTintedFallback
                        />
                      </div>
                      <p className="text-[11px] text-center text-muted-foreground">Xem trước khung Ảnh bìa (16:9)</p>
                    </div>
                  );
                }

                return (
                  <div className="rounded-2xl border bg-gradient-to-b from-muted/45 to-muted/15 py-5 px-4 flex flex-col items-center justify-center gap-2.5">
                    <div
                      className={`flex items-center justify-center transition-all ${
                        isAvatar
                          ? "w-32 h-32 rounded-full border-4 border-background shadow-md ring-2 ring-sky-500/25 bg-muted overflow-hidden"
                          : "w-32 h-32"
                      }`}
                    >
                      <ItemThumbnail
                        imageUrl={editFields.image_url}
                        name={selectedItem.name}
                        type={previewType}
                        width={280}
                        aspectRatio="1:1"
                        fallbackIconClassName="w-8 h-8 text-muted-foreground/50"
                        useTintedFallback={isAvatar}
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {isAvatar ? "Xem trước khung Avatar (1:1)" : "Xem trước vật phẩm"}
                    </p>
                  </div>
                );
              })()}

              {/* Editable fields */}
              {([
                { label: "Tên vật phẩm", field: "name", type: "text" },
                { label: "Mô tả", field: "description", type: "text" },
                { label: "Loại", field: "type", type: "select_type" },
                ...((editFields.type === "SHOP_VOUCHER" || editFields.type === "PAYMENT_VOUCHER" || selectedItem.type === "SHOP_VOUCHER" || selectedItem.type === "PAYMENT_VOUCHER")
                  ? [
                      { label: "Phần trăm giảm giá (%)", field: "discount_percent" as keyof AdminItem, type: "number" },
                      { label: "Thời hạn sử dụng (ngày)", field: "duration_days" as keyof AdminItem, type: "number" },
                    ]
                  : []),
                { label: "Loại tiền tệ", field: "price_type", type: "select_currency" },
                { label: "Giá", field: "price", type: "number" },
                { label: "URL ảnh", field: "image_url", type: "text" },
                { label: "Level yêu cầu", field: "required_level", type: "number" },
              ] as { label: string; field: keyof AdminItem; type: string }[]).map(({ label, field, type }) => (
                <div key={String(field)} className="flex flex-col gap-1.5 border-b pb-4 last:border-0">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</span>
                  <div className="flex items-center gap-3">
                    {isEditing[String(field)] ? (
                      type === "select_type" ? (
                        <select
                          className="flex-1 bg-background border rounded-md px-2 py-1 text-sm font-medium outline-none"
                          value={String(editFields.type ?? "AVATAR")}
                          onChange={(e) => setEditFields(f => ({ ...f, type: e.target.value }))}
                          autoFocus
                        >
                          {ITEM_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      ) : type === "select_currency" ? (
                        <select
                          className="flex-1 bg-background border rounded-md px-2 py-1 text-sm font-medium outline-none"
                          value={String(editFields.price_type ?? "COIN")}
                          onChange={(e) => setEditFields(f => ({ ...f, price_type: e.target.value as "COIN" | "DIAMOND" }))}
                          autoFocus
                        >
                          <option value="COIN">LexiCoin</option>
                          <option value="DIAMOND">Kim cương (Diamond)</option>
                        </select>
                      ) : (
                        <input
                          type={type}
                          className="flex-1 bg-transparent border-b border-primary outline-none py-1 focus:border-primary text-sm font-medium"
                          value={String(editFields[field] ?? "")}
                          onChange={(e) => setEditFields(f => ({
                            ...f,
                            [field]: type === "number" ? Number(e.target.value) : e.target.value
                          }))}
                          autoFocus
                        />
                      )
                    ) : field === "type" ? (
                      <div className="flex-1">
                        <ItemTypeBadge type={String(editFields.type ?? selectedItem.type)} />
                      </div>
                    ) : field === "price_type" ? (
                      <div className="flex-1">
                        {String(editFields.price_type ?? selectedItem.price_type).toUpperCase() === "DIAMOND" ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300">
                            <Gem className="w-3.5 h-3.5 text-fuchsia-500" />
                            Kim cương
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                            <CircleDollarSign className="w-3.5 h-3.5 text-emerald-500" />
                            LexiCoin
                          </span>
                        )}
                      </div>
                    ) : field === "price" ? (
                      <div className="flex-1 inline-flex items-center gap-1.5 text-sm font-bold tabular-nums">
                        {String(editFields.price_type ?? selectedItem.price_type).toUpperCase() === "DIAMOND" ? (
                          <>
                            <span className="text-fuchsia-600 dark:text-fuchsia-400">
                              {Number(editFields.price ?? 0).toLocaleString("vi-VN")}
                            </span>
                            <Gem className="w-4 h-4 text-fuchsia-500" />
                          </>
                        ) : (
                          <>
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {Number(editFields.price ?? 0).toLocaleString("vi-VN")}
                            </span>
                            <CircleDollarSign className="w-4 h-4 text-emerald-500" />
                          </>
                        )}
                      </div>
                    ) : (
                      <p className="flex-1 text-sm font-medium break-all">
                        {String(editFields[field] ?? "")}
                      </p>
                    )}
                    <button
                      className="text-muted-foreground hover:text-primary transition-colors"
                      onClick={() => setIsEditing(e => ({ ...e, [String(field)]: !e[String(field)] }))}>
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}

              {/* Toggle bán / ngưng bán */}
              <div className="pt-4 border-t">
                {/* Collection selector - chỉ hiện cho Avatar và Ảnh bìa */}
                {(String(editFields.type ?? selectedItem.type) === "AVATAR" || String(editFields.type ?? selectedItem.type) === "COVER_PHOTO") && (
                  <div className="mb-4 flex flex-col gap-1.5 border-b pb-4">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Thuộc bộ sưu tập</span>
                    <select
                      className="bg-background border rounded-md px-2 py-1.5 text-sm font-medium outline-none focus:ring-1 focus:ring-primary overflow-y-auto"
                      size={1}
                      style={{ maxHeight: "200px" }}
                      value={editFields.collection_id !== undefined ? editFields.collection_id : (selectedItem.collection_id ?? "")}
                      onChange={(e) => setEditFields(f => ({ ...f, collection_id: e.target.value }))}
                    >
                      <option value="">— Tự do (không thuộc bộ sưu tập nào) —</option>
                      {[...collections]
                        .sort((a, b) => (a.unlock_level ?? 0) - (b.unlock_level ?? 0))
                        .map(c => (
                          <option key={c.id} value={c.id}>
                            {c.unlock_level ?? 1}. {c.name}
                          </option>
                        ))}
                    </select>
                    <p className="text-[11px] text-muted-foreground">Thay đổi sẽ được lưu khi nhấn "Lưu thay đổi".</p>
                  </div>
                )}
                <h3 className="text-sm font-semibold mb-3 text-muted-foreground uppercase tracking-wider">Trạng thái kinh doanh</h3>
                <div className="flex items-center justify-between bg-muted/40 border rounded-xl p-4">
                  <div>
                    <p className="font-medium">Đang bán trong cửa hàng</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Tắt để ẩn vật phẩm. Người dùng đã mua vẫn giữ được.</p>
                  </div>
                  <Switch
                    checked={editFields.is_active !== undefined ? (editFields.is_active == 1 || editFields.is_active === true) : isActive(selectedItem)}
                    onCheckedChange={(val) => setEditFields(f => ({ ...f, is_active: val }))}
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="ghost" onClick={closeDetail}>Huỷ</Button>
              <Button onClick={handleSaveField} disabled={saving}>
                {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Lưu thay đổi
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>

      {/* ── COLLECTION DETAIL MODAL ── */}
      <Dialog open={selectedCollection !== null} onOpenChange={(open) => { if (!open) closeCollectionDetail(); }}>
        {selectedCollection && (
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl flex items-center gap-2">
                Chi tiết Bộ sưu tập
                {selectedCollection.is_deleted ? (
                  <Badge variant="outline" className="text-destructive border-destructive bg-destructive/10">Ngưng phát hành</Badge>
                ) : (
                  <Badge variant="outline" className="text-emerald-500 border-emerald-500 bg-emerald-500/10">Đang phát hành</Badge>
                )}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-5 py-2">
              <div className="flex items-center gap-4">
                {(() => {
                  const headerPreviewUrl =
                    editCollectionFields.image_url !== undefined
                      ? editCollectionFields.image_url
                      : (selectedCollection.image_url ?? "");
                  return headerPreviewUrl ? (
                    <div className="w-28 h-16 rounded-xl overflow-hidden border shadow-sm shrink-0 bg-muted flex items-center justify-center">
                      <ItemThumbnail
                        imageUrl={headerPreviewUrl}
                        name={selectedCollection.name}
                        type="COVER_PHOTO"
                        width={280}
                        aspectRatio="16:9"
                        fallbackIconClassName="w-6 h-6"
                        useTintedFallback
                      />
                    </div>
                  ) : (
                    <div className="w-16 h-16 rounded-xl shadow-sm border flex items-center justify-center font-bold text-white text-xl shrink-0" style={{ backgroundColor: selectedCollection.theme_color || "#3b82f6" }}>
                      {selectedCollection.name.charAt(0).toUpperCase()}
                    </div>
                  );
                })()}
                <div>
                  <h3 className="font-bold text-lg">{selectedCollection.name}</h3>
                  <p className="text-sm text-muted-foreground">{selectedCollection.total_items} vật phẩm</p>
                </div>
              </div>

              {([
                { label: "Tên bộ sưu tập", field: "name", type: "text" },
                { label: "Mô tả", field: "description", type: "text" },
                { label: "Level yêu cầu", field: "unlock_level", type: "number" },
                { label: "Mã màu chủ đề", field: "theme_color", type: "text" },
              ] as { label: string; field: keyof AdminCollection; type: string }[]).map(({ label, field, type }) => (
                <div key={field} className="flex flex-col gap-1.5 border-b pb-4 last:border-0">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</span>
                  <div className="flex items-center gap-3">
                    {isEditingCollection[field] ? (
                      <input
                        className="flex-1 bg-transparent border-b border-primary outline-none py-1 focus:border-primary text-sm font-medium"
                        type={type}
                        value={editCollectionFields[field] as any || ""}
                        onChange={(e) => setEditCollectionFields(f => ({
                          ...f,
                          [field]: type === "number" ? Number(e.target.value) : e.target.value
                        }))}
                        autoFocus
                      />
                    ) : (
                      <div className="flex-1 flex items-center gap-2">
                        {field === "theme_color" && (
                          <div className="w-4 h-4 rounded-full border shadow-sm" style={{ backgroundColor: String(editCollectionFields[field]) }} />
                        )}
                        <p className="text-sm font-medium break-all">{String(editCollectionFields[field] ?? "")}</p>
                      </div>
                    )}
                    <button
                      className="text-muted-foreground hover:text-primary transition-colors"
                      onClick={() => setIsEditingCollection(e => ({ ...e, [String(field)]: !e[String(field)] }))}>
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}

              {/* ── Ảnh đại diện bộ sưu tập ── */}
              {(() => {
                const currentUrl = editCollectionFields.image_url !== undefined
                  ? editCollectionFields.image_url
                  : (selectedCollection.image_url ?? "");
                // Các ảnh bìa trong chính collection này
                const coverPhotos = items.filter(
                  i => i.type === "COVER_PHOTO" && i.collection_id === selectedCollection.id && i.image_url
                );
                return (
                  <div className="flex flex-col gap-3 border-b pb-4">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Ảnh đại diện bộ sưu tập</span>

                    {/* Preview hiện tại */}
                    <div className="flex items-center gap-3">
                      {currentUrl ? (
                        <div className="w-28 h-16 rounded-lg overflow-hidden border shadow-sm shrink-0 bg-muted flex items-center justify-center">
                          <ItemThumbnail
                            imageUrl={currentUrl}
                            name={selectedCollection.name}
                            type="COVER_PHOTO"
                            width={280}
                            aspectRatio="16:9"
                            fallbackIconClassName="w-6 h-6"
                            useTintedFallback
                          />
                        </div>
                      ) : (
                        <div
                          className="w-28 h-16 rounded-lg border shadow-sm shrink-0 flex items-center justify-center font-bold text-white text-xl"
                          style={{ backgroundColor: editCollectionFields.theme_color || selectedCollection.theme_color || "#3b82f6" }}
                        >
                          {selectedCollection.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-muted-foreground mb-1">Nhập URL Cloudinary hoặc chọn ảnh bìa bên dưới</p>
                        <input
                          type="text"
                          placeholder="https://res.cloudinary.com/..."
                          className="w-full bg-background border rounded-md px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                          value={currentUrl}
                          onChange={e => setEditCollectionFields(f => ({ ...f, image_url: e.target.value }))}
                        />
                        {currentUrl && (
                          <button
                            type="button"
                            className="text-[11px] text-destructive/70 hover:text-destructive mt-1"
                            onClick={() => setEditCollectionFields(f => ({ ...f, image_url: "" }))}
                          >
                            Xoá ảnh đại diện
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Chọn từ ảnh bìa trong collection */}
                    {coverPhotos.length > 0 && (
                      <div>
                        <p className="text-[11px] text-muted-foreground mb-2">Chọn nhanh từ ảnh bìa trong bộ sưu tập:</p>
                        <div className="flex flex-wrap gap-2">
                          {coverPhotos.map(cover => (
                            <button
                              key={cover.id}
                              type="button"
                              title={cover.name}
                              onClick={() => setEditCollectionFields(f => ({ ...f, image_url: cover.image_url }))}
                              className={`w-20 h-12 rounded-md overflow-hidden border-2 transition-all shrink-0 bg-muted flex items-center justify-center ${
                                currentUrl === cover.image_url
                                  ? "border-primary shadow-md scale-105"
                                  : "border-transparent hover:border-muted-foreground/40"
                              }`}
                            >
                              <ItemThumbnail
                                imageUrl={cover.image_url}
                                name={cover.name}
                                type="COVER_PHOTO"
                                width={200}
                                aspectRatio="16:9"
                                fallbackIconClassName="w-4 h-4"
                                useTintedFallback
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Toggle bán / ngưng bán */}
              <div className="pt-4 border-t">
                <h3 className="text-sm font-semibold mb-3 text-muted-foreground uppercase tracking-wider">Trạng thái phát hành</h3>
                <div className="flex items-center justify-between bg-muted/40 border rounded-xl p-4">
                  <div>
                    <p className="font-medium">Đang phát hành</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Tắt để ngưng phát hành bộ sưu tập này.</p>
                  </div>
                  <Switch
                    checked={editCollectionFields.is_deleted !== undefined ? !editCollectionFields.is_deleted : !selectedCollection.is_deleted}
                    onCheckedChange={(val) => setEditCollectionFields(f => ({ ...f, is_deleted: !val }))}
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-2 pt-2 border-t mt-2">
              <Button variant="ghost" onClick={closeCollectionDetail}>Huỷ</Button>
              <Button onClick={handleSaveCollectionField} disabled={saving}>
                {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Lưu thay đổi
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>

      {/* ── CREATE COLLECTION MODAL ── */}
      <Dialog open={isCreatingCollection} onOpenChange={(open) => {
        setIsCreatingCollection(open);
        if (!open) setEditCollectionFields({});
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Thêm Bộ Sưu Tập Mới</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateCollectionSubmit} className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Tên bộ sưu tập <span className="text-red-500">*</span></label>
              <input
                required
                className="w-full p-2 rounded-md border bg-background text-sm"
                value={editCollectionFields.name || ""}
                onChange={e => setEditCollectionFields(f => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Mô tả</label>
              <textarea
                className="w-full p-2 rounded-md border bg-background text-sm"
                value={editCollectionFields.description || ""}
                onChange={e => setEditCollectionFields(f => ({ ...f, description: e.target.value }))}
                rows={3}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Level yêu cầu</label>
                <input
                  type="number"
                  min="1"
                  placeholder="1 (Mặc định)"
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editCollectionFields.unlock_level !== undefined ? editCollectionFields.unlock_level : ""}
                  onChange={e => {
                    const val = e.target.value;
                    setEditCollectionFields(f => ({ ...f, unlock_level: val === "" ? undefined : parseInt(val, 10) }));
                  }}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Mã màu chủ đề</label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    className="w-10 h-10 rounded-md border bg-background cursor-pointer"
                    value={editCollectionFields.theme_color || "#3b82f6"}
                    onChange={e => setEditCollectionFields(f => ({ ...f, theme_color: e.target.value }))}
                  />
                  <input
                    type="text"
                    className="flex-1 p-2 rounded-md border bg-background text-sm uppercase"
                    value={editCollectionFields.theme_color || "#3b82f6"}
                    onChange={e => setEditCollectionFields(f => ({ ...f, theme_color: e.target.value }))}
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end pt-4 gap-2">
              <Button type="button" variant="ghost" onClick={() => setIsCreatingCollection(false)}>Hủy</Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Tạo mới
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── GOAL DETAIL MODAL ── */}
      <Dialog open={selectedGoal !== null} onOpenChange={(open) => { if (!open) closeGoalDetail(); }}>
        {selectedGoal && (
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl flex items-center gap-2">
                Chi tiết Nhiệm vụ
                {selectedGoal.is_active ? (
                  <Badge variant="outline" className="text-emerald-500 border-emerald-500 bg-emerald-500/10">Hoạt động</Badge>
                ) : (
                  <Badge variant="outline" className="text-destructive border-destructive bg-destructive/10">Đã tắt</Badge>
                )}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-5 py-2">
              <div className="flex items-center gap-4">
                <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 ${getGamificationIconTheme(editGoalFields.icon || selectedGoal.icon, editGoalFields.type || selectedGoal.type, Boolean(selectedGoal.is_active))}`}>
                  {renderGamificationIcon(String(editGoalFields.icon || selectedGoal.icon), "w-7 h-7")}
                </div>
                <div>
                  <h3 className="font-bold text-lg">{selectedGoal.title}</h3>
                  <p className="text-sm text-muted-foreground">{selectedGoal.type === "DAILY" ? "Nhiệm vụ hàng ngày" : "Nhiệm vụ hàng tuần"}</p>
                </div>
              </div>

              {([
                { label: "Tên nhiệm vụ", field: "title", type: "text" },
                { label: "Mô tả", field: "description", type: "text" },
                { label: "Loại nhiệm vụ", field: "type", type: "select_goal_type" },
                { label: "Icon (Lucide)", field: "icon", type: "select_icon" },
                { label: "Chỉ số theo dõi (Metric Key)", field: "metric_key", type: "select_goal_metric" },
                { label: "Mục tiêu (Target)", field: "target_value", type: "number" },
                { label: "Thưởng Coin", field: "reward_coin", type: "number" },
                { label: "Thưởng EXP", field: "reward_exp", type: "number" },
              ] as { label: string; field: keyof AdminGoal; type: string }[]).map(({ label, field, type }) => (
                <div key={field} className="flex flex-col gap-1.5 border-b pb-4 last:border-0">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</span>
                  <div className="flex items-center gap-3">
                    {isEditingGoal[field] ? (
                      type === "select_goal_type" ? (
                        <select
                          className="flex-1 bg-background border rounded-md px-2 py-1 text-sm font-medium outline-none"
                          value={String(editGoalFields.type ?? "DAILY")}
                          onChange={(e) => setEditGoalFields(f => ({ ...f, type: e.target.value as "DAILY" | "WEEKLY" }))}
                          autoFocus
                        >
                          <option value="DAILY">Nhiệm vụ hàng ngày (DAILY)</option>
                          <option value="WEEKLY">Nhiệm vụ hàng tuần (WEEKLY)</option>
                        </select>
                      ) : type === "select_icon" ? (
                        <select
                          className="flex-1 bg-background border rounded-md px-2 py-1 text-sm font-medium outline-none"
                          value={String(editGoalFields.icon ?? "Target")}
                          onChange={(e) => setEditGoalFields(f => ({ ...f, icon: e.target.value }))}
                          autoFocus
                        >
                          {GAMIFICATION_ICON_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      ) : type === "select_goal_metric" ? (
                        <select
                          className="flex-1 bg-background border rounded-md px-2 py-1 text-sm font-medium outline-none"
                          value={String(editGoalFields.metric_key ?? "pvp_match_played")}
                          onChange={(e) => setEditGoalFields(f => ({ ...f, metric_key: e.target.value }))}
                          autoFocus
                        >
                          {renderGroupedMetricOptions(goalMetrics, false)}
                          {editGoalFields.metric_key && !goalMetrics.some((o) => o.key === editGoalFields.metric_key) && (
                            <option value={editGoalFields.metric_key}>{editGoalFields.metric_key}</option>
                          )}
                        </select>
                      ) : (
                        <input
                          className="flex-1 bg-transparent border-b border-primary outline-none py-1 focus:border-primary text-sm font-medium"
                          type={type}
                          value={editGoalFields[field] as any ?? ""}
                          onChange={(e) => setEditGoalFields(f => ({
                            ...f,
                            [field]: type === "number" ? Number(e.target.value) : e.target.value
                          }))}
                          autoFocus
                        />
                      )
                    ) : (
                      <p className="flex-1 text-sm font-medium break-all">
                        {field === "metric_key"
                          ? getMetricDisplayLabel(editGoalFields.metric_key, collections, goalMetrics)
                          : field === "type"
                            ? (editGoalFields.type === "WEEKLY" ? "Hàng tuần (WEEKLY)" : "Hàng ngày (DAILY)")
                            : String(editGoalFields[field] ?? "")}
                      </p>
                    )}
                    <button
                      className="text-muted-foreground hover:text-primary transition-colors"
                      onClick={() => setIsEditingGoal(e => ({ ...e, [String(field)]: !e[String(field)] }))}>
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-2 pt-2 border-t mt-2">
              <Button variant="ghost" onClick={closeGoalDetail}>Huỷ</Button>
              <Button onClick={handleSaveGoalField} disabled={saving}>
                {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Lưu thay đổi
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>

      {/* ── CREATE GOAL MODAL ── */}
      <Dialog open={isCreatingGoal} onOpenChange={(open) => {
        setIsCreatingGoal(open);
        if (!open) setEditGoalFields({});
      }}>
        <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Thêm Nhiệm Vụ Mới</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateGoalSubmit} className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Loại nhiệm vụ</label>
              <select
                className="w-full p-2 rounded-md border bg-background text-sm"
                value={editGoalFields.type || goalTab}
                onChange={e => setEditGoalFields(f => ({ ...f, type: e.target.value as "DAILY" | "WEEKLY" }))}
              >
                <option value="DAILY">Nhiệm vụ hàng ngày (DAILY)</option>
                <option value="WEEKLY">Nhiệm vụ hàng tuần (WEEKLY)</option>
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Tên nhiệm vụ <span className="text-red-500">*</span></label>
              <input
                required
                className="w-full p-2 rounded-md border bg-background text-sm"
                value={editGoalFields.title || ""}
                onChange={e => setEditGoalFields(f => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Mô tả</label>
              <textarea
                className="w-full p-2 rounded-md border bg-background text-sm"
                value={editGoalFields.description || ""}
                onChange={e => setEditGoalFields(f => ({ ...f, description: e.target.value }))}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Chỉ số theo dõi (Metric Key) <span className="text-red-500">*</span></label>
              <select
                required
                className="w-full p-2 rounded-md border bg-background text-sm"
                value={editGoalFields.metric_key || "pvp_match_played"}
                onChange={e => setEditGoalFields(f => ({ ...f, metric_key: e.target.value }))}
              >
                {renderGroupedMetricOptions(goalMetrics, false)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Mục tiêu (Target) <span className="text-red-500">*</span></label>
                <input
                  type="number"
                  required
                  min="1"
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editGoalFields.target_value || 1}
                  onChange={e => setEditGoalFields(f => ({ ...f, target_value: Number(e.target.value) }))}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Icon (Lucide)</label>
                <div className="flex items-center gap-2">
                  <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${getGamificationIconTheme(editGoalFields.icon || "Swords", editGoalFields.type || goalTab, true)}`}>
                    {renderGamificationIcon(editGoalFields.icon || "Swords", "w-4 h-4")}
                  </div>
                  <select
                    className="flex-1 p-2 rounded-md border bg-background text-sm min-w-0"
                    value={editGoalFields.icon || "Swords"}
                    onChange={e => setEditGoalFields(f => ({ ...f, icon: e.target.value }))}
                  >
                    {GAMIFICATION_ICON_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Thưởng Coin</label>
                <input
                  type="number"
                  min="0"
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editGoalFields.reward_coin ?? 0}
                  onChange={e => setEditGoalFields(f => ({ ...f, reward_coin: Number(e.target.value) }))}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Thưởng EXP</label>
                <input
                  type="number"
                  min="0"
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editGoalFields.reward_exp ?? 0}
                  onChange={e => setEditGoalFields(f => ({ ...f, reward_exp: Number(e.target.value) }))}
                />
              </div>
            </div>
            <div className="flex justify-end pt-4 gap-2">
              <Button type="button" variant="ghost" onClick={() => setIsCreatingGoal(false)}>Hủy</Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Tạo mới
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── ACHIEVEMENT DETAIL MODAL ── */}
      <Dialog open={selectedAchievement !== null} onOpenChange={(open) => { if (!open) closeAchieveDetail(); }}>
        {selectedAchievement && (
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl flex items-center gap-2">
                Chi tiết Thành Tựu
                {!selectedAchievement.is_deleted ? (
                  <Badge variant="outline" className="text-emerald-500 border-emerald-500 bg-emerald-500/10">Đang phát hành</Badge>
                ) : (
                  <Badge variant="outline" className="text-destructive border-destructive bg-destructive/10">Đã ẩn</Badge>
                )}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-5 py-2">
              <div className="flex items-center gap-4">
                <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 ${getGamificationIconTheme(editAchieveFields.icon || selectedAchievement.icon, editAchieveFields.category || selectedAchievement.category, !selectedAchievement.is_deleted)}`}>
                  {renderGamificationIcon(String(editAchieveFields.icon || selectedAchievement.icon), "w-7 h-7")}
                </div>
                <div>
                  <h3 className="font-bold text-lg">{selectedAchievement.title}</h3>
                  <p className="text-sm text-muted-foreground">Nhóm: {selectedAchievement.category}</p>
                </div>
              </div>

              {([
                { label: "Tên thành tựu", field: "title", type: "text" },
                { label: "Mô tả", field: "description", type: "text" },
                { label: "Nhóm thành tựu", field: "category", type: "select_category" },
                { label: "Icon (Lucide)", field: "icon", type: "select_icon" },
                { label: "Chỉ số theo dõi (Metric Key)", field: "metric_key", type: "select_ach_metric" },
                { label: "Mục tiêu (Target)", field: "target_value", type: "number" },
              ] as { label: string; field: keyof AdminAchievement; type: string }[]).map(({ label, field, type }) => {
                const metricVal = String(editAchieveFields.metric_key || "");
                const isCollectionSpecificMetric = metricVal.startsWith(COLLECTION_ITEMS_METRIC_PREFIX);
                const selectedColId = isCollectionSpecificMetric
                  ? metricVal.slice(COLLECTION_ITEMS_METRIC_PREFIX.length)
                  : (collections[0]?.id || "");

                return (
                  <div key={field} className="flex flex-col gap-1.5 border-b pb-4 last:border-0">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</span>
                    <div className="flex items-center gap-3">
                      {isEditingAchieve[field] ? (
                        type === "select_category" ? (
                          <select
                            className="flex-1 bg-background border rounded-md px-2 py-1 text-sm font-medium outline-none"
                            value={String(editAchieveFields.category ?? "LEARNING")}
                            onChange={(e) => setEditAchieveFields(f => ({ ...f, category: e.target.value as AdminAchievement["category"] }))}
                            autoFocus
                          >
                            <option value="LEARNING">Học tập (LEARNING)</option>
                            <option value="STREAK">Chuỗi ngày (STREAK)</option>
                            <option value="PVP">Thách đấu (PVP)</option>
                            <option value="COLLECTION">Bộ sưu tập (COLLECTION)</option>
                          </select>
                        ) : type === "select_icon" ? (
                          <select
                            className="flex-1 bg-background border rounded-md px-2 py-1 text-sm font-medium outline-none"
                            value={String(editAchieveFields.icon ?? "Trophy")}
                            onChange={(e) => setEditAchieveFields(f => ({ ...f, icon: e.target.value }))}
                            autoFocus
                          >
                            {GAMIFICATION_ICON_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        ) : type === "select_ach_metric" ? (
                          <div className="flex-1 flex flex-col gap-2">
                            <select
                              className="w-full bg-background border rounded-md px-2 py-1 text-sm font-medium outline-none"
                              value={isCollectionSpecificMetric ? "__COLLECTION_ITEMS__" : (metricVal || "vocab_studied")}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === "__COLLECTION_ITEMS__") {
                                  const firstCol = collections[0];
                                  setEditAchieveFields(f => ({
                                    ...f,
                                    metric_key: firstCol ? `${COLLECTION_ITEMS_METRIC_PREFIX}${firstCol.id}` : "collection_completed",
                                    target_value: firstCol ? Math.max(1, Number(firstCol.total_items || 1)) : f.target_value,
                                  }));
                                } else {
                                  setEditAchieveFields(f => ({ ...f, metric_key: val }));
                                }
                              }}
                              autoFocus
                            >
                              {renderGroupedMetricOptions(achievementMetrics, true)}
                              {metricVal && !isCollectionSpecificMetric && !achievementMetrics.some((o) => o.key === metricVal) && (
                                <option value={metricVal}>{metricVal}</option>
                              )}
                            </select>
                            {isCollectionSpecificMetric && (
                              <select
                                className="w-full bg-background border rounded-md px-2 py-1 text-sm font-medium outline-none"
                                value={selectedColId}
                                onChange={(e) => {
                                  const col = collections.find((c) => c.id === e.target.value);
                                  setEditAchieveFields(f => ({
                                    ...f,
                                    metric_key: `${COLLECTION_ITEMS_METRIC_PREFIX}${e.target.value}`,
                                    target_value: col ? Math.max(1, Number(col.total_items || 1)) : f.target_value,
                                  }));
                                }}
                              >
                                {collections.map((c) => (
                                  <option key={c.id} value={c.id}>{c.name} ({c.total_items} vật phẩm)</option>
                                ))}
                              </select>
                            )}
                          </div>
                        ) : (
                          <input
                            className="flex-1 bg-transparent border-b border-primary outline-none py-1 focus:border-primary text-sm font-medium"
                            type={type}
                            value={editAchieveFields[field] as any ?? ""}
                            onChange={(e) => setEditAchieveFields(f => ({
                              ...f,
                              [field]: type === "number" ? Number(e.target.value) : e.target.value
                            }))}
                            autoFocus
                          />
                        )
                      ) : (
                        <p className="flex-1 text-sm font-medium break-all">
                          {field === "metric_key"
                            ? getMetricDisplayLabel(editAchieveFields.metric_key, collections, achievementMetrics)
                            : String(editAchieveFields[field] ?? "")}
                        </p>
                      )}
                      <button
                        className="text-muted-foreground hover:text-primary transition-colors"
                        onClick={() => setIsEditingAchieve(e => ({ ...e, [String(field)]: !e[String(field)] }))}>
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}

              <div className="grid grid-cols-3 gap-6 border-b pb-4 last:border-0">
                {([
                  { label: "Coin", field: "reward_coin", type: "number", icon: <CircleDollarSign className="w-4 h-4 text-emerald-600" /> },
                  { label: "EXP", field: "reward_exp", type: "number", icon: <Zap className="w-4 h-4 text-blue-500" /> },
                  { label: "Kim cương", field: "reward_diamond", type: "number", icon: <Gem className="w-4 h-4 text-fuchsia-500" /> },
                ] as const).map(({ label, field, type, icon }) => (
                  <div key={field} className="flex flex-col gap-1.5">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      {icon} {label}
                    </span>
                    <div className="flex items-center gap-10">
                      {isEditingAchieve[field] ? (
                        <input
                          className="w-16 bg-transparent border-b border-primary outline-none py-1 focus:border-primary text-sm font-medium"
                          type={type}
                          value={editAchieveFields[field as keyof AdminAchievement] as any ?? 0}
                          onChange={(e) => setEditAchieveFields(f => ({
                            ...f,
                            [field]: Number(e.target.value)
                          }))}
                          autoFocus
                        />
                      ) : (
                        <p className="w-16 text-sm font-medium">{String(editAchieveFields[field as keyof AdminAchievement] ?? "0")}</p>
                      )}
                      <button
                        className="text-muted-foreground hover:text-primary transition-colors"
                        onClick={() => setIsEditingAchieve(e => ({ ...e, [String(field)]: !e[String(field)] }))}>
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t mt-2">
              <Button variant="ghost" onClick={closeAchieveDetail}>Huỷ</Button>
              <Button onClick={handleSaveAchieveField} disabled={saving}>
                {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Lưu thay đổi
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>

      {/* ── CREATE ACHIEVEMENT MODAL ── */}
      <Dialog open={isCreatingAchieve} onOpenChange={(open) => {
        setIsCreatingAchieve(open);
        if (!open) setEditAchieveFields({});
      }}>
        <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Thêm Thành Tựu Mới</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateAchieveSubmit} className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Nhóm thành tựu</label>
              <select
                className="w-full p-2 rounded-md border bg-background text-sm"
                value={editAchieveFields.category || achieveTab}
                onChange={e => setEditAchieveFields(f => ({ ...f, category: e.target.value as AdminAchievement["category"] }))}
              >
                <option value="LEARNING">Học tập (LEARNING)</option>
                <option value="STREAK">Chuỗi ngày (STREAK)</option>
                <option value="PVP">Thách đấu (PVP)</option>
                <option value="COLLECTION">Bộ sưu tập (COLLECTION)</option>
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Tên thành tựu <span className="text-red-500">*</span></label>
              <input
                required
                className="w-full p-2 rounded-md border bg-background text-sm"
                value={editAchieveFields.title || ""}
                onChange={e => setEditAchieveFields(f => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Mô tả</label>
              <textarea
                className="w-full p-2 rounded-md border bg-background text-sm"
                value={editAchieveFields.description || ""}
                onChange={e => setEditAchieveFields(f => ({ ...f, description: e.target.value }))}
                rows={2}
              />
            </div>
            {(() => {
              const rawMetric = editAchieveFields.metric_key || "vocab_studied";
              const isColSpecific = rawMetric.startsWith(COLLECTION_ITEMS_METRIC_PREFIX);
              const colId = isColSpecific
                ? rawMetric.slice(COLLECTION_ITEMS_METRIC_PREFIX.length)
                : (collections[0]?.id || "");
              return (
                <div className="space-y-2">
                  <label className="text-sm font-medium">Chỉ số theo dõi (Metric Key) <span className="text-red-500">*</span></label>
                  <select
                    required
                    className="w-full p-2 rounded-md border bg-background text-sm"
                    value={isColSpecific ? "__COLLECTION_ITEMS__" : rawMetric}
                    onChange={e => {
                      const val = e.target.value;
                      if (val === "__COLLECTION_ITEMS__") {
                        const firstCol = collections[0];
                        setEditAchieveFields(f => ({
                          ...f,
                          metric_key: firstCol ? `${COLLECTION_ITEMS_METRIC_PREFIX}${firstCol.id}` : "collection_completed",
                          target_value: firstCol ? Math.max(1, Number(firstCol.total_items || 1)) : f.target_value,
                        }));
                      } else {
                        setEditAchieveFields(f => ({ ...f, metric_key: val }));
                      }
                    }}
                  >
                    {renderGroupedMetricOptions(achievementMetrics, true)}
                  </select>
                  {isColSpecific && collections.length > 0 && (
                    <select
                      className="w-full p-2 rounded-md border bg-background text-sm mt-2"
                      value={colId}
                      onChange={e => {
                        const col = collections.find((c) => c.id === e.target.value);
                        setEditAchieveFields(f => ({
                          ...f,
                          metric_key: `${COLLECTION_ITEMS_METRIC_PREFIX}${e.target.value}`,
                          target_value: col ? Math.max(1, Number(col.total_items || 1)) : f.target_value,
                        }));
                      }}
                    >
                      {collections.map((c) => (
                        <option key={c.id} value={c.id}>{c.name} ({c.total_items} vật phẩm)</option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })()}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Mục tiêu (Target) <span className="text-red-500">*</span></label>
                <input
                  type="number"
                  required
                  min="1"
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editAchieveFields.target_value || 1}
                  onChange={e => setEditAchieveFields(f => ({ ...f, target_value: Number(e.target.value) }))}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Icon (Lucide)</label>
                <div className="flex items-center gap-2">
                  <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${getGamificationIconTheme(editAchieveFields.icon || "Trophy", editAchieveFields.category || achieveTab, true)}`}>
                    {renderGamificationIcon(editAchieveFields.icon || "Trophy", "w-4 h-4")}
                  </div>
                  <select
                    className="flex-1 p-2 rounded-md border bg-background text-sm min-w-0"
                    value={editAchieveFields.icon || "Trophy"}
                    onChange={e => setEditAchieveFields(f => ({ ...f, icon: e.target.value }))}
                  >
                    {GAMIFICATION_ICON_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Thưởng Coin</label>
                <input
                  type="number"
                  min="0"
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editAchieveFields.reward_coin ?? 0}
                  onChange={e => setEditAchieveFields(f => ({ ...f, reward_coin: Number(e.target.value) }))}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Kim cương</label>
                <input
                  type="number"
                  min="0"
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editAchieveFields.reward_diamond ?? 10}
                  onChange={e => setEditAchieveFields(f => ({ ...f, reward_diamond: Number(e.target.value) }))}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Thưởng EXP</label>
                <input
                  type="number"
                  min="0"
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editAchieveFields.reward_exp ?? 0}
                  onChange={e => setEditAchieveFields(f => ({ ...f, reward_exp: Number(e.target.value) }))}
                />
              </div>
            </div>
            <div className="flex justify-end pt-4 gap-2">
              <Button type="button" variant="ghost" onClick={() => setIsCreatingAchieve(false)}>Hủy</Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Tạo mới
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── CONFIRM DELETE MODAL (GOAL / ACHIEVEMENT) ── */}
      <Dialog open={deleteTarget !== null} onOpenChange={(open) => { if (!open && !saving) setDeleteTarget(null); }}>
        {deleteTarget && (
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <Trash2 className="w-5 h-5" />
                Xác nhận xóa {deleteTarget.kind === "goal" ? "nhiệm vụ" : "thành tựu"}
              </DialogTitle>
              <DialogDescription>
                Thao tác này sẽ xóa vĩnh viễn mục "{deleteTarget.title}" và dữ liệu tiến độ liên quan của học viên.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={saving}>
                Hủy
              </Button>
              <Button variant="destructive" onClick={handleConfirmDelete} disabled={saving}>
                {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Xóa vĩnh viễn
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
      {/* ── CREATE ITEM MODAL ── */}
      <Dialog open={isCreatingItem} onOpenChange={(open) => {
        setIsCreatingItem(open);
        if (!open) setEditFields({});
      }}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Thêm Vật Phẩm Mới</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateItemSubmit} className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Tên vật phẩm <span className="text-red-500">*</span></label>
                <input
                  required
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editFields.name || ""}
                  onChange={e => setEditFields(f => ({ ...f, name: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Loại <span className="text-red-500">*</span></label>
                <select
                  required
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editFields.type || "AVATAR"}
                  onChange={e => {
                    const nextType = e.target.value;
                    const isNextVoucher = nextType === "SHOP_VOUCHER" || nextType === "PAYMENT_VOUCHER";
                    setEditFields(f => {
                      const prevImg = f.image_url || "";
                      const isOldLocalVoucher =
                        prevImg === "/assets/items/item_shop_voucher.jpg" ||
                        prevImg === "/assets/items/item_payment_voucher.jpg";
                      return {
                        ...f,
                        type: nextType,
                        ...(isNextVoucher
                          ? {
                              discount_percent: f.discount_percent ?? 10,
                              duration_days: f.duration_days ?? 14,
                            }
                          : {}),
                        ...(isOldLocalVoucher ? { image_url: "" } : {}),
                      };
                    });
                  }}
                >
                  {ITEM_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {(editFields.type === "SHOP_VOUCHER" || editFields.type === "PAYMENT_VOUCHER") && (
              <div className="grid grid-cols-2 gap-4 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Phần trăm giảm (%) <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    required
                    min="1"
                    max="95"
                    className="w-full p-2 rounded-md border bg-background text-sm"
                    value={editFields.discount_percent ?? 10}
                    onChange={e => setEditFields(f => ({ ...f, discount_percent: Number(e.target.value) }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Hạn sử dụng (ngày) <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    required
                    min="1"
                    max="365"
                    className="w-full p-2 rounded-md border bg-background text-sm"
                    value={editFields.duration_days ?? 14}
                    onChange={e => setEditFields(f => ({ ...f, duration_days: Number(e.target.value) }))}
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Mô tả</label>
              <textarea
                className="w-full p-2 rounded-md border bg-background text-sm"
                value={editFields.description || ""}
                onChange={e => setEditFields(f => ({ ...f, description: e.target.value }))}
                rows={2}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Thuộc Bộ sưu tập</label>
                <select
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editFields.collection_id || ""}
                  onChange={e => setEditFields(f => ({ ...f, collection_id: e.target.value || undefined }))}
                >
                  <option value="">(Không thuộc bộ nào)</option>
                  {collections.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Yêu cầu Level</label>
                <input
                  type="number"
                  min="1"
                  placeholder="1 (Mặc định)"
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editFields.required_level !== undefined ? editFields.required_level : ""}
                  onChange={e => {
                    const val = e.target.value;
                    setEditFields(f => ({ ...f, required_level: val === "" ? undefined : parseInt(val, 10) }));
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Loại tiền <span className="text-red-500">*</span></label>
                <select
                  required
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editFields.price_type || "COIN"}
                  onChange={e => setEditFields(f => ({ ...f, price_type: e.target.value as "COIN" | "DIAMOND" }))}
                >
                  <option value="COIN">LexiCoin</option>
                  <option value="DIAMOND">Kim cương (Diamond)</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Giá bán <span className="text-red-500">*</span></label>
                <input
                  type="number"
                  min="0"
                  placeholder="0 (Mặc định)"
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  value={editFields.price !== undefined ? editFields.price : ""}
                  onChange={e => {
                    const val = e.target.value;
                    setEditFields(f => ({ ...f, price: val === "" ? undefined : parseInt(val, 10) }));
                  }}
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Image URL</label>
              <div className="flex gap-3 items-start">
                {(() => {
                  const createType = editFields.type || "AVATAR";
                  const isCreateFramed = isFramedItemType(createType);
                  const hasCreateImage = Boolean(editFields.image_url?.trim());
                  return (
                    <div
                      className={`shrink-0 flex items-center justify-center transition-all ${
                        createType === "COVER_PHOTO"
                          ? "w-36 h-20 aspect-video rounded-lg border bg-muted/40 shadow-xs overflow-hidden"
                          : isCreateFramed
                            ? "w-20 h-20 aspect-square rounded-full border bg-muted/40 shadow-xs overflow-hidden"
                            : hasCreateImage
                              ? "w-20 h-20 aspect-square"
                              : "w-20 h-20 aspect-square rounded-xl border border-dashed bg-muted/20"
                      }`}
                    >
                      <ItemThumbnail
                        imageUrl={editFields.image_url}
                        name={editFields.name || "Preview"}
                        type={createType}
                        width={createType === "COVER_PHOTO" ? 320 : 160}
                        contourSize="sm"
                        fallbackIconClassName="w-7 h-7 text-muted-foreground/50"
                        useTintedFallback={isCreateFramed}
                      />
                    </div>
                  );
                })()}
                <div className="flex-1 space-y-2">
                  <input
                    className="w-full p-2 rounded-md border bg-background text-sm"
                    value={editFields.image_url || ""}
                    onChange={e => setEditFields(f => ({ ...f, image_url: e.target.value }))}
                    placeholder="https://..."
                  />
                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer">
                      <div className="flex items-center gap-1.5 px-3 py-1.5 bg-secondary text-secondary-foreground text-xs font-semibold rounded-md hover:bg-secondary/80 transition-colors">
                        <ImageUp className="w-3.5 h-3.5" />
                        Tải ảnh lên
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const formData = new FormData();
                          formData.append("image", file);
                          try {
                            setSaving(true);
                            const res = await fetch(`${API_BASE}/api/upload/image`, {
                              method: "POST",
                              body: formData,
                              credentials: "include"
                            });
                            const data = await res.json();
                            if (res.ok && data.success) {
                              setEditFields(f => ({ ...f, image_url: data.data.url }));
                              showSuccess("Tải ảnh lên thành công!");
                            } else {
                              alert(data.message || "Lỗi tải ảnh.");
                            }
                          } catch {
                            alert("Lỗi kết nối.");
                          } finally {
                            setSaving(false);
                            e.target.value = '';
                          }
                        }}
                      />
                    </label>
                    <span className="text-xs text-muted-foreground">Tự động tải lên Cloudinary</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-4 gap-2">
              <Button type="button" variant="ghost" onClick={() => setIsCreatingItem(false)}>Hủy</Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Tạo mới
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
