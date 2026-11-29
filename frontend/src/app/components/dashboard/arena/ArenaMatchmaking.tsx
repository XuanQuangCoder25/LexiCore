import React, { useState, useEffect, useRef } from 'react';
import { Button } from '../../ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '../../ui/avatar';
import {
  Hourglass,
  X,
  CheckCircle2,
  AlertCircle,
  Swords,
  VenetianMask,
  BookOpen,
  Gamepad2,
  Users,
  Bot,
} from 'lucide-react';
import { UserArenaProfile, getRankBadgeUrl, formatTopicName } from '../../../services/arena-service';
import { arenaSocketService, MatchedPayload, ArenaPlayerInfo } from '../../../services/arena-socket.service';
import { getNameGradientClass, getVipAvatarFrameClass } from '../../../utils/vipStyling';

export interface ArenaMatchmakingModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserProfile: UserArenaProfile | null;
  matchType?: 'RANK' | 'NORMAL' | 'FRIENDLY';
  initialMatchedData?: MatchedPayload | null;
  onMatchReady?: (matchData: MatchedPayload) => void;
}

type MatchmakingStage = 'SEARCHING' | 'MATCHED';

export const ArenaMatchmakingModal: React.FC<ArenaMatchmakingModalProps> = ({
  isOpen,
  onClose,
  currentUserProfile,
  matchType = 'RANK',
  initialMatchedData = null,
  onMatchReady,
}) => {
  const [stage, setStage] = useState<MatchmakingStage>(initialMatchedData ? 'MATCHED' : 'SEARCHING');
  const [searchSeconds, setSearchSeconds] = useState<number>(0);
  const [matchedData, setMatchedData] = useState<MatchedPayload | null>(initialMatchedData || null);
  const [p1Ready, setP1Ready] = useState<boolean>(false);
  const [p2Ready, setP2Ready] = useState<boolean>(false);
  const [readyCountdown, setReadyCountdown] = useState<number>(15);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [isFlippingBack, setIsFlippingBack] = useState<boolean>(false);
  const [startingDevBot, setStartingDevBot] = useState<boolean>(false);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sử dụng Ref để lưu trữ state mới nhất mà không làm re-run useEffect socket
  const matchedDataRef = useRef<MatchedPayload | null>(null);
  matchedDataRef.current = matchedData;
  const p1ReadyRef = useRef<boolean>(p1Ready);
  p1ReadyRef.current = p1Ready;
  const p2ReadyRef = useRef<boolean>(p2Ready);
  p2ReadyRef.current = p2Ready;
  const onMatchReadyRef = useRef(onMatchReady);
  onMatchReadyRef.current = onMatchReady;
  const hasTriggeredReadyRef = useRef<boolean>(false);

  // Định dạng thời gian đếm giây mm:ss
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Format rank name
  const formatRankName = (rank?: string): string => {
    if (!rank) return 'Bronze';
    return rank.replace(/_/g, ' ');
  };

  // Khởi tạo luồng tìm kiếm và kết nối Socket (CHỈ CHẠY 1 LẦN KHI MODAL MỞ)
  useEffect(() => {
    if (!isOpen) {
      // Reset state khi modal đóng
      setStage('SEARCHING');
      setSearchSeconds(0);
      setMatchedData(null);
      setP1Ready(false);
      setP2Ready(false);
      setReadyCountdown(15);
      setErrorMessage(null);
      setNoticeMessage(null);
      setIsFlippingBack(false);
      setStartingDevBot(false);
      hasTriggeredReadyRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (readyTimerRef.current) clearInterval(readyTimerRef.current);
      return;
    }

    // Bắt đầu đếm giây tìm kiếm
    setSearchSeconds(0);
    hasTriggeredReadyRef.current = false;
    timerRef.current = setInterval(() => {
      setSearchSeconds((prev) => prev + 1);
    }, 1000);

    // Kết nối Socket và gửi yêu cầu tìm trận
    const socket = arenaSocketService.connect();

    // 1. Khi đang trong hàng đợi (hoặc đối thủ cũ không sẵn sàng, hệ thống tiếp tục tìm trận mới)
    const handleSearching = (payload?: { message?: string }) => {
      console.log('[Matchmaking UI] Đang tìm kiếm đối thủ...');
      if (readyTimerRef.current) clearInterval(readyTimerRef.current);

      // Nếu trước đó đang ở MATCHED (đối thủ không sẵn sàng hoặc out):
      // Kích hoạt hiệu ứng lật thẻ ngược lại (flip-back) trước khi đổi về ẩn danh
      if (matchedDataRef.current) {
        setIsFlippingBack(true);
        setTimeout(() => {
          setIsFlippingBack(false);
          setMatchedData(null);
          setP1Ready(false);
          setP2Ready(false);
          setStage('SEARCHING');
          setReadyCountdown(15);
        }, 400);
      } else {
        setMatchedData(null);
        setP1Ready(false);
        setP2Ready(false);
        setStage('SEARCHING');
      }

      if (payload?.message) {
        setNoticeMessage(payload.message);
        setTimeout(() => setNoticeMessage(null), 6000);
      }
    };

    // 2. Khi tìm thấy đối thủ
    const handleMatched = (data: MatchedPayload) => {
      console.log('[Matchmaking UI] Ghép trận thành công:', data);
      setStartingDevBot(false);
      setMatchedData(data);
      setStage('MATCHED');
      setP1Ready(false);
      setP2Ready(false);
      setNoticeMessage(null);
      setIsFlippingBack(false);

      // Bắt đầu đếm ngược 15 giây sẵn sàng
      setReadyCountdown(15);
      if (readyTimerRef.current) clearInterval(readyTimerRef.current);
      readyTimerRef.current = setInterval(() => {
        setReadyCountdown((prev) => {
          if (prev <= 1) {
            if (readyTimerRef.current) clearInterval(readyTimerRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    };

    // 3. Khi có người chơi bấm sẵn sàng
    const handlePlayerReady = ({ userId }: { roomId: string; userId: string }) => {
      const currentMatched = matchedDataRef.current;
      if (currentMatched) {
        const isMe = userId === currentMatched.me.id;
        if (isMe) {
          setP1Ready(true);
          p1ReadyRef.current = true;
        } else {
          setP2Ready(true);
          p2ReadyRef.current = true;
        }

        // Nếu cả hai đã sẵn sàng
        const isBothReady = isMe ? p2ReadyRef.current : p1ReadyRef.current;
        if (isBothReady) {
          if (readyTimerRef.current) clearInterval(readyTimerRef.current);
          if (onMatchReadyRef.current && !hasTriggeredReadyRef.current) {
            hasTriggeredReadyRef.current = true;
            setTimeout(() => {
              onMatchReadyRef.current?.(currentMatched);
            }, 300);
          }
        }
      }
    };

    // 4. Khi server phát event đếm ngược (dùng làm fallback kích hoạt cánh cửa nếu chưa trigger)
    const handleCountdown = () => {
      if (readyTimerRef.current) clearInterval(readyTimerRef.current);
      if (matchedDataRef.current && onMatchReadyRef.current && !hasTriggeredReadyRef.current) {
        hasTriggeredReadyRef.current = true;
        onMatchReadyRef.current(matchedDataRef.current);
      }
    };

    // 5. Khi trận đấu bị hủy hoặc lỗi
    const handleMatchCancelled = (payload?: { message?: string }) => {
      if (readyTimerRef.current) clearInterval(readyTimerRef.current);
      if (payload?.message) {
        setErrorMessage(payload.message);
      }
      setTimeout(() => {
        onClose();
      }, 300);
    };

    const handleMatchError = ({ message }: { message: string }) => {
      setStartingDevBot(false);
      setErrorMessage(message);
    };

    socket.on('arena:searching', handleSearching);
    socket.on('arena:matched', handleMatched);
    socket.on('arena:player_ready', handlePlayerReady);
    socket.on('arena:countdown', handleCountdown);
    socket.on('arena:match_cancelled', handleMatchCancelled);
    socket.on('arena:match_error', handleMatchError);
    socket.on('arena:queue_rejected', handleMatchError);

    // Nếu đã có sẵn dữ liệu trận đấu (ví dụ: vừa chấp nhận đấu giao hữu), không cần emit findMatch
    if (initialMatchedData) {
      setMatchedData(initialMatchedData);
      setStage('MATCHED');
      setReadyCountdown(15);
      if (readyTimerRef.current) clearInterval(readyTimerRef.current);
      readyTimerRef.current = setInterval(() => {
        setReadyCountdown((prev) => {
          if (prev <= 1) {
            if (readyTimerRef.current) clearInterval(readyTimerRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else if (matchType !== 'FRIENDLY') {
      // Bắn event tìm trận thật lên server MỘT LẦN DUY NHẤT theo matchType đã chọn
      arenaSocketService.findMatch(matchType);
    }

    return () => {
      socket.off('arena:searching', handleSearching);
      socket.off('arena:matched', handleMatched);
      socket.off('arena:player_ready', handlePlayerReady);
      socket.off('arena:countdown', handleCountdown);
      socket.off('arena:match_cancelled', handleMatchCancelled);
      socket.off('arena:match_error', handleMatchError);
      socket.off('arena:queue_rejected', handleMatchError);
      if (timerRef.current) clearInterval(timerRef.current);
      if (readyTimerRef.current) clearInterval(readyTimerRef.current);
    };
  }, [isOpen]);

  // Hủy tìm trận
  const handleCancel = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (readyTimerRef.current) clearInterval(readyTimerRef.current);
    arenaSocketService.cancelMatch();
    onClose();
  };

  // Người chơi bấm Sẵn sàng
  const handleReady = () => {
    if (!matchedData || p1Ready) return;
    setP1Ready(true);
    arenaSocketService.ready(matchedData.roomId);
  };

  // Kiểm tra quyền Admin chặt chẽ cho Dev Mode
  let isAdmin = currentUserProfile?.user?.role?.toLowerCase() === 'admin';
  if (!isAdmin) {
    try {
      const rawUser = localStorage.getItem('user');
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        if (parsed?.role?.toLowerCase() === 'admin') {
          isAdmin = true;
        }
      }
    } catch {
      // Bỏ qua lỗi đọc localStorage
    }
  }

  const handleStartDevBotMatch = () => {
    if (!isAdmin || startingDevBot || resolvedMode === 'FRIENDLY') return;
    setErrorMessage(null);
    setStartingDevBot(true);
    arenaSocketService.devFindMatch({
      matchType: resolvedMode === 'NORMAL' ? 'NORMAL' : 'RANK',
      saveToDb: false,
      botSpeedMs: 6000,
      botAccuracy: 75,
    });
  };

  if (!isOpen) return null;

  const myName = currentUserProfile?.user?.fullName || matchedData?.me?.full_name || 'Bạn';
  const myRank = currentUserProfile?.arena?.rank || matchedData?.me?.arena_rank || 'BRONZE';
  const myAvatar = currentUserProfile?.user?.avatarUrl || matchedData?.me?.avatar_url;
  const myLP = currentUserProfile?.arena?.leaderboardPoint ?? matchedData?.me?.leaderboard_point ?? 0;
  const myTier = currentUserProfile?.user?.tier || currentUserProfile?.dailyQuota?.tier || matchedData?.me?.tier;

  const opponent = matchedData?.opponent;
  const oppTier = opponent?.tier;
  const resolvedMode = matchedData?.matchType || matchType;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-background/90 backdrop-blur-xl animate-in fade-in duration-300 select-none">
      {/* Background Decorator ánh sáng */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-primary/20 rounded-full blur-[120px]" />
        <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-amber-500/15 rounded-full blur-[120px]" />
      </div>

      <div className="relative w-full max-w-4xl flex flex-col items-center justify-between min-h-[580px] py-6 z-10">
        {/* ── HEADER ── */}
        <div className="text-center space-y-1">
          <div
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-black tracking-widest uppercase ${
              resolvedMode === 'FRIENDLY'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : resolvedMode === 'NORMAL'
                  ? 'border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400'
                  : 'border-purple-500/30 bg-purple-500/10 text-purple-600 dark:text-purple-400'
            }`}
          >
            {resolvedMode === 'FRIENDLY' ? (
              <>
                <Users className="w-3.5 h-3.5" />
                <span>Đấu Giao Hữu 1v1</span>
              </>
            ) : resolvedMode === 'NORMAL' ? (
              <>
                <Gamepad2 className="w-3.5 h-3.5" />
                <span>Đấu Thường 1v1</span>
              </>
            ) : (
              <>
                <Swords className="w-3.5 h-3.5" />
                <span>Đấu Xếp Hạng 1v1</span>
              </>
            )}
          </div>

          <h2 className="text-2xl sm:text-3xl font-black tracking-wider uppercase text-foreground drop-shadow-sm">
            {stage === 'SEARCHING' && 'ĐANG TÌM KIẾM ĐỐI THỦ'}
            {stage === 'MATCHED' && 'ĐÃ TÌM THẤY ĐỐI THỦ!'}
          </h2>

          <p className="text-xs text-muted-foreground font-medium">
            {stage === 'SEARCHING' &&
              (resolvedMode === 'NORMAL'
                ? 'Hệ thống đang ghép ngẫu nhiên đối thủ ở chế độ Đấu Thường...'
                : 'Hệ thống đang quét các chiến binh có cùng đẳng cấp Elo...')}
            {stage === 'MATCHED' && 'Cả hai người chơi cần bấm Sẵn sàng để mở cửa Đấu trường.'}
          </p>

          {errorMessage && (
            <div className="mt-2 mx-auto max-w-md px-3.5 py-2 rounded-xl bg-destructive/15 border border-destructive/30 text-destructive text-xs font-semibold flex items-center justify-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {noticeMessage && !errorMessage && (
            <div className="mt-2 mx-auto max-w-md px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 text-xs font-semibold">
              {noticeMessage}
            </div>
          )}

          {stage === 'MATCHED' && matchedData?.topic && (
            <div className="pt-1.5 flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-bold tracking-wide">
                <BookOpen className="w-3.5 h-3.5" />
                Chủ đề: {formatTopicName(matchedData.topic)}
              </span>
            </div>
          )}
        </div>

        {/* ── KHU VỰC TRUNG TÂM: CARD P1 - VS - CARD P2 ── */}
        <div className="w-full flex flex-col md:flex-row items-center justify-center gap-6 sm:gap-10 my-6">
          {/* ── 1. CARD PLAYER 1 ── */}
          <div className="w-64 sm:w-72 rounded-2xl border-2 border-primary/50 bg-card shadow-[0_0_30px_rgba(var(--primary),0.15)] p-5 flex flex-col items-center text-center justify-between min-h-[360px] relative transition-transform duration-200 hover:scale-105">
            <div className="w-full flex items-center justify-between text-[11px] font-bold text-muted-foreground">
              <span className="text-primary font-black uppercase">P1 (Bạn)</span>
              <span>{myLP} LP</span>
            </div>

            {/* Avatar & Badge */}
            <div className="my-2 relative flex flex-col items-center">
              <Avatar className={`w-24 h-24 rounded-2xl border-2 border-primary/60 shadow-md overflow-hidden ${getVipAvatarFrameClass(myTier)}`}>
                {myAvatar && <AvatarImage src={myAvatar} alt={myName} className="object-cover" />}
                <AvatarFallback className="bg-primary/15 text-primary font-black text-2xl">
                  {myName.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>

              {/* Huy hiệu Rank P1 */}
              <div className="w-14 h-14 -mt-5 relative z-10">
                <img
                  src={getRankBadgeUrl(myRank)}
                  alt={myRank}
                  className="w-full h-full object-contain drop-shadow-md select-none"
                />
              </div>
            </div>

            {/* Tên & Rank */}
            <div className="space-y-0.5">
              <h3 className={`font-extrabold text-base truncate max-w-[200px] ${getNameGradientClass(myTier) || 'text-foreground'}`} title={myName}>
                {myName}
              </h3>
              <p className="text-xs font-bold text-primary uppercase tracking-wide">
                {formatRankName(myRank)}
              </p>
            </div>

            {/* Trạng thái / Nút Sẵn sàng */}
            <div className="w-full pt-3">
              {stage === 'SEARCHING' ? (
                <div className="py-2 px-3 rounded-xl bg-primary/10 border border-primary/20 text-xs font-bold text-primary flex items-center justify-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-primary animate-ping" />
                  <span>SẴN SÀNG TÌM TRẬN</span>
                </div>
              ) : p1Ready ? (
                <div className="py-2.5 px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-extrabold flex items-center justify-center gap-2 shadow-xs">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>ĐÃ SẴN SÀNG!</span>
                </div>
              ) : (
                <Button
                  onClick={handleReady}
                  size="default"
                  className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black tracking-wider uppercase shadow-lg shadow-emerald-600/30 animate-pulse"
                >
                  SẴN SÀNG
                </Button>
              )}
            </div>
          </div>

          {/* ── 2. TRUNG TÂM: EMBLEM VS & THỜI GIAN ── */}
          <div className="flex flex-col items-center justify-center px-2 z-10 space-y-3">
            {/* Emblem VS */}
            <div className="w-20 sm:w-28 relative flex items-center justify-center">
              <img
                src="/assets/emblems/emblem-vs.png"
                alt="VS"
                className="w-full object-contain drop-shadow-[0_0_20px_rgba(255,200,0,0.45)] select-none animate-pulse"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                  const fallback = (e.target as HTMLElement).nextElementSibling;
                  if (fallback) (fallback as HTMLElement).style.display = 'block';
                }}
              />
              <span
                style={{ display: 'none' }}
                className="text-4xl sm:text-5xl font-black italic text-amber-400 drop-shadow-[0_0_15px_rgba(251,191,36,0.5)]"
              >
                VS
              </span>
            </div>

            {/* Đồng hồ đếm thời gian tìm trận hoặc đếm ngược 15s sẵn sàng */}
            {stage === 'SEARCHING' && (
              <div className="flex flex-col items-center space-y-1">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-muted/60 border text-xs font-mono font-bold text-foreground">
                  <Hourglass className="w-3.5 h-3.5 text-amber-500 animate-spin" />
                  <span>Đã tìm: {formatTime(searchSeconds)}</span>
                </div>
              </div>
            )}

            {stage === 'MATCHED' && (
              <div className="flex flex-col items-center space-y-2 animate-in fade-in zoom-in-95 duration-200">
                {/* Pill đếm ngược 15s */}
                <div
                  className={`flex items-center gap-2 px-4 py-1.5 rounded-full border shadow-sm transition-all duration-300 ${readyCountdown <= 5
                      ? 'bg-rose-500/20 border-rose-500/50 text-rose-400 animate-pulse'
                      : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                    }`}
                >
                  <Hourglass
                    className={`w-3.5 h-3.5 ${readyCountdown <= 5 ? 'animate-bounce text-rose-400' : 'animate-spin text-amber-400'
                      }`}
                  />
                  <span className="text-xs font-black tracking-wide">
                    SẴN SÀNG: <span className="font-mono text-sm">{readyCountdown}s</span>
                  </span>
                </div>

                {/* Thanh Progress bar thời gian sẵn sàng 15s */}
                <div className="w-28 sm:w-32 h-1.5 bg-muted/60 rounded-full overflow-hidden border border-border/40">
                  <div
                    className={`h-full transition-all duration-1000 ease-linear rounded-full ${readyCountdown <= 5 ? 'bg-rose-500' : 'bg-amber-500'
                      }`}
                    style={{ width: `${Math.max(0, (readyCountdown / 15) * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* ── 3. CARD PLAYER 2 ── */}
          {stage === 'SEARCHING' && !isFlippingBack ? (
            /* Card P2: Ẩn danh khi chưa ghép được (VenetianMask thở phập phồng) */
            <div className="w-64 sm:w-72 rounded-2xl border-2 border-dashed border-muted-foreground/30 bg-muted/15 p-5 flex flex-col items-center text-center justify-between min-h-[360px] relative animate-in fade-in duration-300">
              <div className="w-full flex items-center justify-between text-[11px] font-bold text-muted-foreground/60">
                <span>P2 (Đối thủ)</span>
                <span>??? LP</span>
              </div>

              {/* Avatar ẩn danh VenetianMask */}
              <div className="my-6 relative flex flex-col items-center justify-center">
                <div className="w-24 h-24 rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 flex items-center justify-center relative overflow-hidden shadow-inner">
                  <VenetianMask className="w-12 h-12 text-primary/80 animate-[maskBreath_2.5s_ease-in-out_infinite] drop-shadow-[0_0_12px_rgba(var(--primary),0.35)]" />
                </div>
              </div>

              {/* Chờ ghép */}
              <div className="space-y-1">
                <h3 className="font-bold text-sm text-muted-foreground animate-pulse">
                  Đang tìm đối thủ...
                </h3>
                <p className="text-[11px] text-muted-foreground/60 italic">
                  Chờ ghép người chơi
                </p>
              </div>

              <div className="w-full pt-3">
                <div className="py-2 px-3 rounded-xl bg-muted/40 border text-xs font-medium text-muted-foreground flex items-center justify-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50 animate-ping" />
                  <span>Đang dò tìm...</span>
                </div>
              </div>
            </div>
          ) : (
            /* Card P2: Flip-In Animation khi tìm thấy đối thủ HOẶC Flip-Out khi đối thủ bị hủy */
            <div
              style={{
                animation: isFlippingBack
                  ? 'flipOut 0.4s cubic-bezier(0.23, 1, 0.32, 1) forwards'
                  : 'flipIn 0.6s cubic-bezier(0.23, 1, 0.32, 1) forwards',
              }}
              className="w-64 sm:w-72"
            >
              <div className="w-full rounded-2xl border-2 border-amber-500/50 bg-card shadow-[0_0_30px_rgba(245,158,11,0.15)] p-5 flex flex-col items-center text-center justify-between min-h-[360px] relative transition-transform duration-200 hover:scale-105">
                <div className="w-full flex items-center justify-between text-[11px] font-bold text-muted-foreground">
                  <span className="text-amber-500 font-black uppercase">
                    {matchedData?.isDevBot ? 'P2 (Bot Dev)' : 'P2 (Đối thủ)'}
                  </span>
                  <span>{opponent?.leaderboard_point ?? opponent?.rank_point ?? 0} LP</span>
                </div>

                {/* Avatar & Badge Đối thủ */}
                <div className="my-2 relative flex flex-col items-center">
                  <Avatar className={`w-24 h-24 rounded-2xl border-2 border-amber-500/60 shadow-md overflow-hidden ${getVipAvatarFrameClass(oppTier)}`}>
                    {opponent?.avatar_url && (
                      <AvatarImage src={opponent.avatar_url} alt={opponent.full_name} className="object-cover" />
                    )}
                    <AvatarFallback className="bg-amber-500/15 text-amber-500 font-black text-2xl">
                      {opponent?.full_name?.charAt(0).toUpperCase() || 'E'}
                    </AvatarFallback>
                  </Avatar>

                  {/* Huy hiệu Rank P2 */}
                  <div className="w-14 h-14 -mt-5 relative z-10">
                    <img
                      src={getRankBadgeUrl(opponent?.arena_rank || 'BRONZE')}
                      alt={opponent?.arena_rank}
                      className="w-full h-full object-contain drop-shadow-md select-none"
                    />
                  </div>
                </div>

                {/* Tên & Rank */}
                <div className="space-y-0.5">
                  <h3 className={`font-extrabold text-base truncate max-w-[200px] ${getNameGradientClass(oppTier) || 'text-foreground'}`} title={opponent?.full_name}>
                    {opponent?.full_name || 'Đối thủ'}
                  </h3>
                  <p className="text-xs font-bold text-amber-500 uppercase tracking-wide">
                    {formatRankName(opponent?.arena_rank)}
                  </p>
                </div>

                {/* Trạng thái của P2 */}
                <div className="w-full pt-3">
                  {p2Ready ? (
                    <div className="py-2.5 px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-extrabold flex items-center justify-center gap-2 shadow-xs">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>ĐỐI THỦ ĐÃ SẴN SÀNG!</span>
                    </div>
                  ) : (
                    <div className="py-2 px-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs font-bold text-amber-400 flex items-center justify-center gap-2">
                      <Hourglass className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang chờ đối thủ...</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

        </div>

        {/* ── FOOTER: NÚT HỦY TÌM TRẬN & ADMIN DEV MODE ── */}
        <div className="flex flex-col items-center gap-2.5 w-full max-w-md pt-2">
          {stage === 'SEARCHING' && (
            <Button
              onClick={handleCancel}
              variant="outline"
              size="default"
              className="w-full sm:w-auto px-8 border-rose-500/40 text-rose-500 hover:bg-rose-500/10 hover:border-rose-500 font-bold rounded-xl transition-all"
            >
              <X className="w-4 h-4 mr-1.5" />
              {errorMessage ? 'ĐÓNG' : 'HỦY TÌM TRẬN'}
            </Button>
          )}

          {isAdmin && stage === 'SEARCHING' && resolvedMode !== 'FRIENDLY' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={startingDevBot}
              onClick={handleStartDevBotMatch}
              className="h-9 px-4 rounded-xl border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold text-xs transition-all"
            >
              <Bot className="w-3.5 h-3.5 mr-1.5" />
              {startingDevBot
                ? 'Dev Mode: Đang khởi tạo...'
                : `Dev Mode: Đấu Bot (${resolvedMode === 'NORMAL' ? 'Đấu Thường' : 'Xếp Hạng'})`}
            </Button>
          )}
        </div>
      </div>

      {/* Style nhúng keyframes flipIn, flipOut 3D & breathing effect */}
      <style>{`
        @keyframes flipIn {
          0% {
            transform: perspective(800px) rotateY(90deg);
            opacity: 0;
          }
          70% {
            transform: perspective(800px) rotateY(-6deg);
            opacity: 1;
          }
          100% {
            transform: perspective(800px) rotateY(0deg);
            opacity: 1;
          }
        }

        @keyframes flipOut {
          0% {
            transform: perspective(800px) rotateY(0deg);
            opacity: 1;
          }
          100% {
            transform: perspective(800px) rotateY(90deg);
            opacity: 0;
          }
        }

        @keyframes maskBreath {
          0%, 100% {
            transform: scale(0.9);
            opacity: 0.55;
          }
          50% {
            transform: scale(1.18);
            opacity: 1;
          }
        }
      `}</style>
    </div>
  );
};
