import { useState, useEffect, useCallback, useRef } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { ScrollArea } from "../ui/scroll-area";
import {
  Bell,
  BellDot,
  BellOff,
  Swords,
  Brain,
  CheckCheck,
  CheckCircle2,
  X,
  Flame,
  Clock,
  Info,
  Megaphone,
  RefreshCw,
  UserCheck,
  UserPlus,
  Gift,
  Tag,
  type LucideIcon,
} from "lucide-react";
import { notificationService, InAppNotification } from "../../services/notification-service";
import { getChatSocket } from "../../features/social/chat-socket";
import { toast } from "sonner";
import { RewardClaimModal } from "./RewardClaimModal";

// Loại bỏ emoji màu (như 🔥, 🎉, 🎁, 🃏...) trong dữ liệu thông báo trả về từ DB để giữ chuẩn Monochrome
function sanitizeNotificationText(text: string): string {
  if (!text) return "";
  return text
    .replace(/[\p{Extended_Pictographic}\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Hàm tính thời gian hiển thị tương đối
function formatRelativeTime(dateString: string): string {
  if (!dateString) return "Vừa xong";
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return "Vừa xong";
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

  // Nếu vừa tạo trong vòng 2 phút hoặc sai số đồng hồ máy tính
  if (diffSec < 120) return "Vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} ngày trước`;

  return date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

export function NotificationPopover() {
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isOpen, setIsOpen] = useState(false);
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
  const [activeCampaignName, setActiveCampaignName] = useState<string | null>(null);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const isInitialLoadRef = useRef(true);
  const isUnauthorizedRef = useRef(false);

  // Fetch danh sách thông báo từ API
  const fetchNotifications = useCallback(async () => {
    if (isUnauthorizedRef.current) return;
    try {
      const data = await notificationService.getNotifications(25);
      const list = data.notifications || [];
      const newUnreadCount = data.unreadCount || 0;

      // Kiểm tra có thông báo mới tinh chưa đọc không
      if (!isInitialLoadRef.current) {
        const brandNewUnread = list.filter(
          (n) => !n.is_read && !knownIdsRef.current.has(n.id)
        );

        brandNewUnread.forEach((n) => {
          toast(sanitizeNotificationText(n.title), {
            description: sanitizeNotificationText(n.body),
            icon: <Flame className="w-5 h-5 text-zinc-900 dark:text-zinc-100" strokeWidth={1.75} />,
            duration: 8000,
          });
        });
      }

      // Cập nhật tập ID đã biết
      list.forEach((n) => knownIdsRef.current.add(n.id));
      isInitialLoadRef.current = false;

      setNotifications(list);
      setUnreadCount(newUnreadCount);
    } catch (error: any) {
      if (error?.response?.status === 401 || error?.status === 401) {
        isUnauthorizedRef.current = true;
      }
    }
  }, []);

  // Lần đầu mount, lắng nghe Socket /chat real-time & Polling dự phòng mỗi 15 giây
  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 15000);

    const chatSocket = getChatSocket();
    const handleRefreshEvent = () => {
      fetchNotifications();
    };
    chatSocket.on("notifications:refresh", handleRefreshEvent);

    return () => {
      clearInterval(interval);
      chatSocket.off("notifications:refresh", handleRefreshEvent);
    };
  }, [fetchNotifications]);

  // Khi mở Popover thì refresh lại dữ liệu
  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    if (open) {
      fetchNotifications();
    }
  };

  // Đánh dấu 1 thông báo là đã đọc
  const handleMarkRead = async (id: string, isRead: boolean) => {
    if (isRead) return;
    try {
      await notificationService.markAsRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (error) {
      console.error("Không thể đánh dấu đã đọc:", error);
    }
  };

  // Đánh dấu tất cả là đã đọc
  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    try {
      await notificationService.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
      toast.success("Đã đánh dấu tất cả thông báo là đã đọc");
    } catch (error) {
      toast.error("Có lỗi xảy ra khi cập nhật thông báo.");
    }
  };

  // Xóa thông báo
  const handleDismiss = async (e: React.MouseEvent, id: string, wasRead: boolean) => {
    e.stopPropagation();
    try {
      await notificationService.deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      if (!wasRead) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch (error) {
      toast.error("Không thể xóa thông báo này.");
    }
  };

  // Icon theo phân loại thông báo
  const renderIcon = (type: string, isRead: boolean) => {
    const iconClass = "w-4 h-4 shrink-0";
    let Icon: LucideIcon = Bell;

    if (type === "reminder") {
      Icon = Flame;
    } else if (type === "reward") {
      Icon = Gift;
    } else if (type === "sale") {
      Icon = Tag;
    } else if (type === "subscription") {
      Icon = Clock;
    } else if (type === "system") {
      Icon = Megaphone;
    } else if (type === "srs") {
      Icon = Brain;
    } else if (type === "challenge") {
      Icon = Swords;
    } else if (type === "achievement") {
      Icon = CheckCircle2;
    } else if (type === "friend_request") {
      Icon = UserPlus;
    } else if (type === "friend_accepted") {
      Icon = UserCheck;
    } else {
      Icon = Info;
    }

    const activeBg = "bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700";
    const readBg = "bg-muted text-muted-foreground";

    return (
      <div
        className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
          !isRead ? activeBg : readBg
        }`}
      >
        <Icon className={iconClass} strokeWidth={1.75} />
      </div>
    );
  };

  return (
    <>
      <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="relative h-9 w-9 p-0 rounded-lg">
          {unreadCount > 0 ? (
            <BellDot className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          ) : (
            <Bell className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          )}
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center animate-pulse">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent className="w-84 sm:w-96 p-0 shadow-2xl border-border" align="end">
        {/* Header Popover */}
        <div className="flex items-center justify-between px-4 py-3 border-b bg-card">
          <div className="inline-flex items-center gap-2">
            <Bell className="w-4 h-4 shrink-0 text-zinc-900 dark:text-zinc-100" strokeWidth={1.75} />
            <span className="font-semibold text-sm">Thông báo</span>
            {unreadCount > 0 && (
              <Badge variant="default" className="text-[10px] h-4 px-1.5 bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold">
                {unreadCount} mới
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-1">
            {unreadCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="text-xs h-7 px-2 text-muted-foreground hover:text-foreground font-medium inline-flex items-center gap-1.5"
                onClick={handleMarkAllRead}
              >
                <CheckCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                <span>Đã đọc tất cả</span>
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={fetchNotifications}
              title="Làm mới"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
            </Button>
          </div>
        </div>

        {/* Danh sách thông báo */}
        <ScrollArea className="max-h-[380px] overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground space-y-2">
              <div className="w-12 h-12 rounded-full bg-muted/60 flex items-center justify-center mx-auto text-muted-foreground">
                <BellOff className="w-8 h-8 text-zinc-400" strokeWidth={1.5} />
              </div>
              <p className="font-medium">Chưa có thông báo nào</p>
              <p className="text-xs text-muted-foreground/80 max-w-[200px] mx-auto">
                Các nhắc nhở học tập và cập nhật quan trọng sẽ hiển thị ở đây.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {notifications.map((n) => {
                const isRead = n.is_read;
                return (
                  <div
                    key={n.id}
                    className={`flex items-start gap-3 p-3.5 transition-colors cursor-pointer group ${
                      !isRead
                        ? "bg-primary/5 hover:bg-primary/10"
                        : "hover:bg-muted/40 opacity-80 hover:opacity-100"
                    }`}
                    onClick={() => handleMarkRead(n.id, isRead)}
                  >
                    {renderIcon(n.type, isRead)}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-1">
                        <p
                          className={`text-xs leading-snug truncate ${
                            !isRead
                              ? "font-bold text-foreground"
                              : "font-semibold text-foreground/80"
                          }`}
                        >
                          {sanitizeNotificationText(n.title)}
                        </p>
                        <button
                          type="button"
                          className="shrink-0 text-muted-foreground hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity p-0.5"
                          onClick={(e) => handleDismiss(e, n.id, isRead)}
                          title="Xóa thông báo"
                        >
                          <X className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                        </button>
                      </div>

                      <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed line-clamp-2">
                        {sanitizeNotificationText(n.body)}
                      </p>

                      {/* Nút hành động theo loại thông báo (chỉ hiện nút nhận cho thông báo mời nhận quà, không hiện cho biên lai đã nhận) */}
                      {n.type === "reward" && !n.title.toLowerCase().includes("thành công") && (
                        <Button
                          size="sm"
                          className="h-6 px-2.5 mt-2 text-[11px] inline-flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white rounded-md shadow-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMarkRead(n.id, isRead);
                            setIsOpen(false);
                            const extractedName = n.title.replace(/^Quà tặng sự kiện:\s*/i, "").trim();
                            setActiveCampaignId(null);
                            setActiveCampaignName(extractedName || null);
                            setClaimModalOpen(true);
                          }}
                        >
                          <Gift className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                          <span>Nhận quà ngay</span>
                        </Button>
                      )}

                      {(n.type === "sale" || n.type === "subscription") && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-6 px-2.5 mt-2 text-[11px] inline-flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700 rounded-md"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMarkRead(n.id, isRead);
                            setIsOpen(false);
                            window.dispatchEvent(
                              new CustomEvent("navigate-tab", { detail: { tab: "subscription" } })
                            );
                          }}
                        >
                          <Tag className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                          <span>Xem ưu đãi</span>
                        </Button>
                      )}

                      <div className="inline-flex items-center gap-1.5 mt-1.5 text-[11px] text-muted-foreground font-mono">
                        <Clock className="w-3.5 h-3.5 shrink-0 opacity-60" strokeWidth={2} />
                        <span>{formatRelativeTime(n.created_at)}</span>
                      </div>
                    </div>

                    {!isRead && (
                      <div className="h-2 w-2 rounded-full bg-zinc-900 dark:bg-zinc-100 shrink-0 mt-1.5 animate-pulse" />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>

        {/* Footer Popover */}
        <div className="border-t px-4 py-2 bg-muted/20 text-center">
          <p className="text-[11px] text-muted-foreground">
            Thông báo được tự động đồng bộ theo thời gian thực
          </p>
        </div>
      </PopoverContent>
    </Popover>

    <RewardClaimModal
      open={claimModalOpen}
      campaignId={activeCampaignId}
      campaignName={activeCampaignName}
      onClose={() => {
        setClaimModalOpen(false);
        setActiveCampaignId(null);
        setActiveCampaignName(null);
      }}
      onSuccess={fetchNotifications}
    />
    </>
  );
}
