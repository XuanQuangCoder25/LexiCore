import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Timer,
  X,
  Flame,
  Check,
  Flag,
  AlertTriangle,
  Hourglass,
  BookOpen,
  CheckCircle2,
  Bot,
  Wrench,
  Pause,
  Play,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  SkipForward,
} from 'lucide-react';
import {
  MatchedPayload,
  GameOverPayload,
  arenaSocketService,
} from '../../../services/arena-socket.service';
import { toast } from 'sonner';
import { getRankBadgeUrl, formatTopicName } from '../../../services/arena-service';
import { getNameGradientClass, getVipAvatarFrameClass } from '../../../utils/vipStyling';

interface QuestionItem {
  id: string;
  meaning: string; // Nghĩa tiếng Việt (Đề bài)
  word: string; // Từ/Cụm từ tiếng Anh (Đáp án)
  wordType: string; // Loại từ
  topic: string; // Chủ đề
  example?: string; // Câu ví dụ gợi ý
}

export interface ArenaGameplayProps {
  matchData: MatchedPayload | null;
  isAdmin?: boolean;
  onExitMatch: () => void;
  onMatchCancelled?: () => void;
  onFinishMatch?: () => void;
  onGameOver?: (gameOverData: GameOverPayload) => void;
}

export const ArenaGameplay: React.FC<ArenaGameplayProps> = ({
  matchData,
  isAdmin = false,
  onExitMatch,
  onMatchCancelled,
  onFinishMatch,
  onGameOver,
}) => {
  // Trận đấu thời gian & tiến trình
  const [timeLeft, setTimeLeft] = useState<number>(
    matchData?.timeLimitSec || 360
  );
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);

  // Điểm số & Streak
  const [myScore, setMyScore] = useState<number>(0);
  const [opponentScore, setOpponentScore] = useState<number>(0);
  const [opponentCurrentQuestion, setOpponentCurrentQuestion] = useState<number>(0);
  const [myStreak, setMyStreak] = useState<number>(0);
  const [myAnswerRecords, setMyAnswerRecords] = useState<Record<number, { isCorrect: boolean; userAnswer: string }>>({});

  // Trạng thái thông báo đối thủ & trạng thái kết thúc trận
  const [opponentNotice, setOpponentNotice] = useState<string | null>(null);
  const [isWaitingOpponent, setIsWaitingOpponent] = useState<boolean>(false);
  const [matchEndingOverlay, setMatchEndingOverlay] = useState<{
    show: boolean;
    type: 'WIN' | 'LOSS' | 'DRAW';
    noticeText?: string;
  } | null>(null);

  // Trạng thái modal xác nhận đầu hàng
  const [showSurrenderDialog, setShowSurrenderDialog] =
    useState<boolean>(false);

  // Trạng thái phản hồi đáp án: 'idle' | 'correct' | 'wrong'
  const [feedbackState, setFeedbackState] = useState<
    'idle' | 'correct' | 'wrong'
  >('idle');
  const [streakNotice, setStreakNotice] = useState<string | null>(null);

  // Admin Dev Mode Console State (chỉ bật khi Admin đấu giả lập với Bot)
  let hasAdminLocalRole = Boolean(isAdmin);
  if (!hasAdminLocalRole) {
    try {
      const rawUser = localStorage.getItem('user');
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        if (parsed?.role?.toLowerCase() === 'admin') {
          hasAdminLocalRole = true;
        }
      }
    } catch {
      // ignore
    }
  }
  const isDevBotMatch = Boolean(
    hasAdminLocalRole && (matchData?.isDevBot || matchData?.opponent?.id === 'bot-lexi-ai')
  );
  const [devPanelOpen, setDevPanelOpen] = useState<boolean>(true);
  const [botPaused, setBotPaused] = useState<boolean>(false);
  const [botSpeedMs, setBotSpeedMs] = useState<number>(matchData?.botSpeedMs || 6000);
  const [showAnswerHint, setShowAnswerHint] = useState<boolean>(false);
  const [riggingOutcome, setRiggingOutcome] = useState<'WIN' | 'LOSS' | 'DRAW' | null>(null);
  const [jumpingWaiting, setJumpingWaiting] = useState<boolean>(false);
  const devCountdownTimeoutRef = useRef<boolean>(false);

  // Danh sách câu hỏi (nhận trực tiếp từ máy chủ thi đấu)
  const questions: QuestionItem[] =
    matchData?.questions && matchData.questions.length > 0
      ? matchData.questions.map((q: any, idx: number) => ({
        id: q.id || `q-${idx}`,
        meaning: q.meaning || 'Nghĩa tiếng Việt',
        word: (q.word || q.mask?.replace(/\s+/g, '') || '').toUpperCase(),
        wordType: q.word_type || 'Từ vựng',
        topic: q.topic || 'Đấu trường',
        example: q.example,
      }))
      : [];

  const currentQ = questions[currentQuestionIndex % (questions.length || 1)] || {
    id: 'loading',
    meaning: 'Đang chuẩn bị câu hỏi...',
    word: '',
    wordType: '',
    topic: '',
    example: '',
  };

  const myCorrectCount = Object.values(myAnswerRecords).filter((r) => r.isCorrect).length;

  // ─── STATE CÁC Ô CHỮ WORDLE (HỖ TRỢ NHIỀU TỪ / PHRASE) ───
  // wordsArray: Tách cụm từ thành danh sách các từ: ví dụ ['ENVIRONMENT', 'CONSERVATION']
  const targetWords = currentQ.word.trim().split(/\s+/);

  // userInputs: mảng 2 chiều lưu từng ký tự người dùng gõ vào: userInputs[lineIdx][charIdx]
  const [userInputs, setUserInputs] = useState<string[][]>(() => {
    return targetWords.map((w) => {
      // Ô đầu tiên có sẵn chữ cái đầu, các ô còn lại rỗng
      return w.split('').map((char, idx) => (idx === 0 ? char : ''));
    });
  });

  // Cell đang được active / focus: { line: number, char: number }
  const [focusedCell, setFocusedCell] = useState<{
    line: number;
    char: number;
  }>({
    line: 0,
    char: targetWords[0]?.length > 1 ? 1 : 0,
  });

  // Đếm số lần gõ sai trong câu hiện tại (Tối đa 2 lần sai, lần thứ 3 tính là SAI luôn)
  const [wrongAttemptsCount, setWrongAttemptsCount] = useState<number>(0);

  const questionStartTimeRef = useRef<number>(Date.now());

  // Khi chuyển câu hỏi mới: Reset bảng ô chữ và focus vào ô thứ 2 của từ đầu tiên
  useEffect(() => {
    const newWords = currentQ.word.trim().split(/\s+/);
    setUserInputs(
      newWords.map((w) =>
        w.split('').map((char, idx) => (idx === 0 ? char : ''))
      )
    );
    setFocusedCell({
      line: 0,
      char: newWords[0]?.length > 1 ? 1 : 0,
    });
    setFeedbackState('idle');
    setWrongAttemptsCount(0);
    questionStartTimeRef.current = Date.now();
  }, [currentQuestionIndex, currentQ.word]);

  // Tự động căn chỉnh cỡ chữ của đề bài:
  // - Nếu ngắn (<= 35 ký tự): Chữ to rõ ràng
  // - Nếu dài vừa (36 - 55 ký tự): Thu nhỏ nhẹ để nằm vừa 1 dòng, không bị rớt chữ xuống dòng 2
  // - Nếu rất dài (> 55 ký tự): Chữ nhỏ, line-height gọn để 2 dòng bằng chiều cao 1 dòng to
  const getMeaningTypographyClass = (text: string) => {
    const len = text.trim().length;
    if (len <= 35) {
      return 'text-xl sm:text-2xl md:text-3xl font-black leading-snug';
    }
    if (len <= 55) {
      return 'text-base sm:text-lg md:text-xl font-black leading-tight max-w-xl mx-auto';
    }
    return 'text-xs sm:text-sm md:text-base font-bold leading-snug max-w-lg mx-auto';
  };

  // Tính kích thước ô Wordle linh hoạt theo độ dài từ, số từ và tổng số ký tự
  const maxWordLength = Math.max(...targetWords.map((w) => w.length), 0);
  const totalChars = targetWords.reduce((acc, w) => acc + w.length, 0);

  const getCellSizeClass = (maxLen: number, totalLen: number, wordCount: number) => {
    // Trường hợp cụm từ dài/nhiều chữ (ví dụ cụm 4 từ như TIP OF THE ICEBERG hoặc từ đơn >= 11 ký tự)
    if (maxLen >= 11 || totalLen >= 15 || wordCount >= 4) {
      return 'w-7 h-9 sm:w-8 sm:h-11 md:w-9 md:h-12 text-sm sm:text-base md:text-lg rounded-lg sm:rounded-xl';
    }
    // Trường hợp cụm từ dài vừa hoặc từ dài 8-10 ký tự
    if (maxLen >= 8 || totalLen >= 9 || wordCount >= 2) {
      return 'w-8 h-10 sm:w-10 sm:h-12 md:w-11 md:h-14 text-base sm:text-xl md:text-2xl rounded-xl sm:rounded-2xl';
    }
    // Từ đơn ngắn dưới 8 ký tự (to rõ rực rỡ)
    return 'w-10 h-12 sm:w-12 sm:h-15 md:w-13 md:h-16 text-lg sm:text-2xl md:text-3xl rounded-xl sm:rounded-2xl';
  };
  const cellSizeClass = getCellSizeClass(maxWordLength, totalChars, targetWords.length);

  // Đếm ngược đồng hồ trận đấu
  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          if (isDevBotMatch && devCountdownTimeoutRef.current && matchData?.roomId) {
            devCountdownTimeoutRef.current = false;
            arenaSocketService.sendDevControl(matchData.roomId, 'FORCE_TIMEOUT');
          }
          onFinishMatch?.();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [onFinishMatch, isDevBotMatch, matchData?.roomId]);

  // Lắng nghe điểm số thật của đối thủ từ Socket trong trận PvP thời gian thực
  useEffect(() => {
    const socket = arenaSocketService.getSocket();
    if (!socket) return;

    // 1. Tiến trình điểm đối thủ
    const handleOpponentProgress = (data: any) => {
      console.log('[Arena Gameplay] Nhận arena:opponent_progress:', data);
      const count =
        typeof data?.opponentCorrectCount === 'number'
          ? data.opponentCorrectCount
          : typeof data?.opponentCorrect === 'number'
            ? data.opponentCorrect
            : typeof data?.currentCorrect === 'number'
              ? data.currentCorrect
              : 0;
      const score =
        typeof data?.opponentScore === 'number'
          ? data.opponentScore
          : count * 10;
      setOpponentScore(score);
      if (typeof data?.questionIndex === 'number') {
        setOpponentCurrentQuestion(data.questionIndex);
      }
    };

    // 2. Đối thủ đã hoàn thành 25 câu
    const handleOpponentFinished = (data: any) => {
      console.log('[Arena Gameplay] Nhận arena:opponent_finished:', data);
      if (typeof data?.opponentScore === 'number') {
        setOpponentScore(data.opponentScore);
      } else if (typeof data?.opponentCorrect === 'number') {
        setOpponentScore(data.opponentCorrect * 10);
      }
      setOpponentCurrentQuestion(25);
      setOpponentNotice('Đối thủ đã hoàn thành xong 25 câu!');
      setTimeout(() => setOpponentNotice(null), 4000);
    };

    // 3. Mình đã hoàn thành 25 câu, đang chờ đối thủ
    const handleWaitingOpponent = () => {
      setIsWaitingOpponent(true);
    };

    // 4. Đối thủ đầu hàng
    const handleOpponentSurrendered = () => {
      setOpponentNotice('Đối thủ đã tuyên bố đầu hàng!');
      // 1.2s sau: kích hoạt Banner Victory to dần đập vào mặt
      setTimeout(() => {
        setMatchEndingOverlay({
          show: true,
          type: 'WIN',
          noticeText: 'Đối thủ đã tuyên bố đầu hàng!',
        });
      }, 1200);
    };

    // 5. Đối thủ ngắt kết nối / mất kết nối
    const handleOpponentDisconnected = () => {
      setOpponentNotice('Đối thủ đã mất kết nối!');
      // 1.2s sau: kích hoạt Banner Victory to dần đập vào mặt
      setTimeout(() => {
        setMatchEndingOverlay({
          show: true,
          type: 'WIN',
          noticeText: 'Đối thủ đã mất kết nối!',
        });
      }, 1200);
    };

    // 6. Kết quả ván đấu chính thức (arena:game_over)
    const handleGameOver = (data: GameOverPayload) => {
      console.log('[Arena Gameplay] Nhận kết quả game_over:', data);
      setRiggingOutcome(null);
      if (typeof data?.myStats?.correct === 'number') {
        setMyScore(data.myStats.correct * 10);
      }
      if (typeof data?.opponentStats?.correct === 'number') {
        setOpponentScore(data.opponentStats.correct * 10);
      }
      const resType = data.myResult; // 'WIN' | 'LOSS' | 'DRAW'

      setMatchEndingOverlay({
        show: true,
        type: resType,
        noticeText:
          data.reason === 'SURRENDER'
            ? resType === 'WIN'
              ? 'Đối thủ đã đầu hàng!'
              : 'Bạn đã đầu hàng'
            : data.reason === 'TIMEOUT'
            ? 'Hết thời gian thi đấu!'
            : undefined,
      });

      // Hiện banner to dần đập vào mặt 2.2 giây rồi chuyển sang màn hình kết quả
      setTimeout(() => {
        onGameOver?.(data);
      }, 2200);
    };

    const handleDevState = (payload?: { roomId?: string; botPaused?: boolean; botSpeedMs?: number }) => {
      if (matchData?.roomId && payload?.roomId && payload.roomId !== matchData.roomId) return;
      if (typeof payload?.botPaused === 'boolean') setBotPaused(payload.botPaused);
      if (typeof payload?.botSpeedMs === 'number') setBotSpeedMs(payload.botSpeedMs);
    };

    const handleDevJumpSynced = (payload?: {
      roomId?: string;
      records?: Array<{ questionIndex: number; isCorrect: boolean; answer: string }>;
      myScore?: number;
      totalQuestions?: number;
    }) => {
      if (matchData?.roomId && payload?.roomId && payload.roomId !== matchData.roomId) return;
      setJumpingWaiting(false);
      if (Array.isArray(payload?.records)) {
        const mapped: Record<number, { isCorrect: boolean; userAnswer: string }> = {};
        for (const r of payload.records) {
          mapped[r.questionIndex] = {
            isCorrect: Boolean(r.isCorrect),
            userAnswer: r.answer || '',
          };
        }
        setMyAnswerRecords(mapped);
      }
      if (typeof payload?.myScore === 'number') {
        setMyScore(payload.myScore);
      }
      if (typeof payload?.totalQuestions === 'number') {
        setCurrentQuestionIndex(payload.totalQuestions);
      }
      setIsWaitingOpponent(true);
    };

    const handleMatchCancelled = (payload?: { roomId?: string; reason?: string; message?: string }) => {
      if (matchData?.roomId && payload?.roomId && payload.roomId !== matchData.roomId) return;
      toast.info(
        payload?.message ||
          'Trận đấu đã được hủy an toàn (không tính kết quả, giữ nguyên điểm Rank).'
      );
      onMatchCancelled?.();
    };

    socket.on('arena:opponent_progress', handleOpponentProgress);
    socket.on('arena:opponent_finished', handleOpponentFinished);
    socket.on('arena:waiting_opponent', handleWaitingOpponent);
    socket.on('arena:opponent_surrendered', handleOpponentSurrendered);
    socket.on('arena:opponent_disconnected', handleOpponentDisconnected);
    socket.on('arena:game_over', handleGameOver);
    socket.on('arena:dev_state', handleDevState);
    socket.on('arena:dev_jump_synced', handleDevJumpSynced);
    socket.on('arena:match_cancelled', handleMatchCancelled);

    return () => {
      socket.off('arena:opponent_progress', handleOpponentProgress);
      socket.off('arena:opponent_finished', handleOpponentFinished);
      socket.off('arena:waiting_opponent', handleWaitingOpponent);
      socket.off('arena:opponent_surrendered', handleOpponentSurrendered);
      socket.off('arena:opponent_disconnected', handleOpponentDisconnected);
      socket.off('arena:game_over', handleGameOver);
      socket.off('arena:dev_state', handleDevState);
      socket.off('arena:dev_jump_synced', handleDevJumpSynced);
      socket.off('arena:match_cancelled', handleMatchCancelled);
    };
  }, [onGameOver, onMatchCancelled, matchData?.roomId]);

  // Format mm:ss
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs
      .toString()
      .padStart(2, '0')}`;
  };

  // ─── XỬ LÝ NHẬP LIỆU BÀN PHÍM WORDLE ───
  const handleCellClick = (lineIdx: number, charIdx: number) => {
    if (feedbackState !== 'idle') return;
    setFocusedCell({ line: lineIdx, char: charIdx });
  };

  // Di chuyển con trỏ focus sang ô tiếp theo
  const advanceFocus = useCallback(
    (currentLine: number, currentChar: number) => {
      const currentWordLen = targetWords[currentLine]?.length || 0;
      if (currentChar + 1 < currentWordLen) {
        // Cùng từ: sang ô kế tiếp
        setFocusedCell({ line: currentLine, char: currentChar + 1 });
      } else if (currentLine + 1 < targetWords.length) {
        // Chuyển sang từ tiếp theo (bỏ qua ô 0 có sẵn chữ cái đầu, focus ô 1)
        const nextWordLen = targetWords[currentLine + 1]?.length || 0;
        setFocusedCell({
          line: currentLine + 1,
          char: nextWordLen > 1 ? 1 : 0,
        });
      }
    },
    [targetWords]
  );

  // Di chuyển con trỏ lùi về ô trước
  const retreatFocus = useCallback(
    (currentLine: number, currentChar: number) => {
      if (currentChar > 1) {
        // Cùng từ: lùi lại
        setFocusedCell({ line: currentLine, char: currentChar - 1 });
      } else if (currentChar === 1) {
        // Về sát ô đầu
        setFocusedCell({ line: currentLine, char: 1 });
      } else if (currentLine > 0) {
        // Lùi về từ phía trước
        const prevWordLen = targetWords[currentLine - 1]?.length || 1;
        setFocusedCell({
          line: currentLine - 1,
          char: Math.max(1, prevWordLen - 1),
        });
      }
    },
    [targetWords]
  );

  // Cập nhật giá trị ô khi gõ ký tự (Hỗ trợ overwrite ngay lập tức khi click chọn ô)
  const setCharValue = useCallback(
    (lineIdx: number, charIdx: number, char: string) => {
      setUserInputs((prev) => {
        const next = prev.map((line) => [...line]);
        if (next[lineIdx]) {
          next[lineIdx][charIdx] = char.toUpperCase();
        }
        return next;
      });
      advanceFocus(lineIdx, charIdx);
    },
    [advanceFocus]
  );

  // ─── XÁC NHẬN NỘP ĐÁP ÁN (SUBMIT / ENTER) ───
  const handleConfirmAnswer = useCallback(() => {
    if (feedbackState !== 'idle') return;

    // Ghép toàn bộ ký tự thành đáp án người dùng
    const userWords = userInputs.map((line) => line.join(''));
    const fullUserAnswer = userWords.join(' ').trim().toUpperCase();
    const fullTargetAnswer = targetWords.join(' ').trim().toUpperCase();

    const isCorrect = fullUserAnswer === fullTargetAnswer;
    const timeSpentMs = Date.now() - questionStartTimeRef.current;

    if (isCorrect) {
      // 1. Khi trả lời đúng: gửi lên server, tăng điểm và cộng chuỗi
      setWrongAttemptsCount(0);
      if (matchData?.roomId) {
        arenaSocketService.submitAnswer(
          matchData.roomId,
          currentQuestionIndex,
          fullUserAnswer,
          timeSpentMs
        );
      }

      setFeedbackState('correct');
      // Ghi nhận câu trả lời đúng vào lịch sử ván đấu của bản thân
      setMyAnswerRecords((prev) => ({
        ...prev,
        [currentQuestionIndex]: { isCorrect: true, userAnswer: fullUserAnswer },
      }));

      // Mỗi câu đúng nhận đúng 10 điểm, 25 câu = 250 điểm
      const gainedScore = 10;
      setMyScore((s) => Math.min(250, s + gainedScore));
      setMyStreak((s) => s + 1);

      if (myStreak + 1 > 1) {
        setStreakNotice(`+10 ĐIỂM (x${myStreak + 1} STREAK!)`);
      } else {
        setStreakNotice(`+10 ĐIỂM`);
      }

      setTimeout(() => {
        setStreakNotice(null);
        setCurrentQuestionIndex((prev) => {
          const next = prev + 1;
          if (next >= questions.length) {
            setIsWaitingOpponent(true);
          }
          return next;
        });
      }, 800);
    } else {
      // 2. Cơ chế tối đa 2 lần sai (lần thứ 3 tính là SAI luôn và chuyển câu)
      const nextWrongCount = wrongAttemptsCount + 1;

      if (nextWrongCount < 3) {
        // Lần sai 1 hoặc 2: Rung đỏ cảnh báo, báo số lượt còn lại, cho phép người chơi sửa lại
        setWrongAttemptsCount(nextWrongCount);
        setFeedbackState('wrong');
        const remainingAttempts = 3 - nextWrongCount;
        setStreakNotice(`Chưa chính xác! (Còn ${remainingAttempts} lượt thử)`);

        setTimeout(() => {
          setFeedbackState('idle');
        }, 700);

        setTimeout(() => {
          setStreakNotice(null);
        }, 1800);
      } else {
        // Lần sai thứ 3: TÍNH LÀ CÂU SAI CHÍNH THỨC! Mất streak, gửi từ sai lên server và qua câu tiếp theo
        setWrongAttemptsCount(0);
        setMyStreak(0);
        setFeedbackState('wrong');
        setStreakNotice(`Sai lần 3/3! Tính là câu sai.`);

        if (matchData?.roomId) {
          arenaSocketService.submitAnswer(
            matchData.roomId,
            currentQuestionIndex,
            fullUserAnswer,
            timeSpentMs
          );
        }

        // Ghi nhận câu sai cùng từ người chơi đã gõ vào lịch sử
        setMyAnswerRecords((prev) => ({
          ...prev,
          [currentQuestionIndex]: { isCorrect: false, userAnswer: fullUserAnswer },
        }));

        setTimeout(() => {
          setStreakNotice(null);
          setFeedbackState('idle');
          setCurrentQuestionIndex((prev) => {
            const next = prev + 1;
            if (next >= questions.length) {
              setIsWaitingOpponent(true);
            }
            return next;
          });
        }, 800);
      }
    }
  }, [
    feedbackState,
    userInputs,
    targetWords,
    myStreak,
    matchData,
    currentQuestionIndex,
    wrongAttemptsCount,
    questions.length,
  ]);

  // ─── BỎ QUA CÂU HỎI (SKIP) ───
  const handleSkipQuestion = useCallback(() => {
    if (feedbackState !== 'idle') return;

    // Reset lượt sai cho câu tiếp theo
    setWrongAttemptsCount(0);

    // Chỉ khi chủ động bỏ qua câu hỏi thì MỚI BỊ MẤT CHUỖI STREAK
    setMyStreak(0);

    // Gửi socket lên server ghi nhận câu này là Bỏ qua (sai) để cập nhật tiến độ
    if (matchData?.roomId) {
      const timeSpentMs = Date.now() - questionStartTimeRef.current;
      arenaSocketService.submitAnswer(
        matchData.roomId,
        currentQuestionIndex,
        '', // Đáp án rỗng -> server tính là không đúng
        timeSpentMs
      );
    }

    // Ghi nhận câu trả lời bỏ qua (sai) vào lịch sử ván đấu của bản thân
    setMyAnswerRecords((prev) => ({
      ...prev,
      [currentQuestionIndex]: { isCorrect: false, userAnswer: '' },
    }));

    setCurrentQuestionIndex((prev) => {
      const next = prev + 1;
      if (next >= questions.length) {
        setIsWaitingOpponent(true);
      }
      return next;
    });
  }, [feedbackState, matchData?.roomId, currentQuestionIndex, questions.length]);

  // Lắng nghe bàn phím toàn cục (Keyboard Event Listener)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Nếu đang mở dialog đầu hàng thì không bắt phím gõ chữ
      if (showSurrenderDialog) return;

      // Phím Enter -> Xác nhận đáp án
      if (e.key === 'Enter') {
        e.preventDefault();
        handleConfirmAnswer();
        return;
      }

      // Phím Backspace -> Xoá và lùi ô
      if (e.key === 'Backspace') {
        e.preventDefault();
        const currentLine = focusedCell.line;
        const currentChar = focusedCell.char;

        // Không xoá ô gợi ý đầu tiên (index 0)
        if (currentChar === 0) return;

        const currentVal = userInputs[currentLine]?.[currentChar] || '';
        if (currentVal !== '') {
          // Xoá ô hiện tại
          setUserInputs((prev) => {
            const next = prev.map((l) => [...l]);
            next[currentLine][currentChar] = '';
            return next;
          });
        } else {
          // Lùi về ô trước và xoá
          retreatFocus(currentLine, currentChar);
          setUserInputs((prev) => {
            const next = prev.map((l) => [...l]);
            const targetChar = Math.max(1, currentChar - 1);
            next[currentLine][targetChar] = '';
            return next;
          });
        }
        return;
      }

      // Phím mũi tên Left / Right
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        retreatFocus(focusedCell.line, focusedCell.char);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        advanceFocus(focusedCell.line, focusedCell.char);
        return;
      }

      // Gõ chữ cái [a-zA-Z]
      if (/^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        // Không cho sửa đè ô gợi ý đầu tiên nếu ô 0
        if (focusedCell.char === 0) {
          advanceFocus(focusedCell.line, 0);
          return;
        }
        setCharValue(focusedCell.line, focusedCell.char, e.key.toUpperCase());
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    showSurrenderDialog,
    focusedCell,
    userInputs,
    handleConfirmAnswer,
    retreatFocus,
    advanceFocus,
    setCharValue,
  ]);

  // Xác nhận đầu hàng
  const handleConfirmSurrender = () => {
    if (matchData?.roomId) {
      arenaSocketService.surrender(matchData.roomId);
      arenaSocketService.leaveRoom(matchData.roomId);
    }
    setShowSurrenderDialog(false);
    onExitMatch();
  };

  // Trả lời nhanh câu hiện tại trong Admin Dev Mode (vẫn đi qua luồng socket submit thật)
  const handleDevAnswerCurrent = (isCorrect: boolean) => {
    if (!isDevBotMatch || feedbackState !== 'idle' || isWaitingOpponent || matchEndingOverlay?.show) return;
    if (!questions[currentQuestionIndex]) return;

    const timeSpentMs = Date.now() - questionStartTimeRef.current;
    const fullTargetAnswer = targetWords.join(' ').trim().toUpperCase();

    if (isCorrect) {
      setWrongAttemptsCount(0);
      setUserInputs(targetWords.map((w) => w.split('')));
      if (matchData?.roomId) {
        arenaSocketService.submitAnswer(matchData.roomId, currentQuestionIndex, fullTargetAnswer, timeSpentMs);
      }
      setFeedbackState('correct');
      setMyAnswerRecords((prev) => ({
        ...prev,
        [currentQuestionIndex]: { isCorrect: true, userAnswer: fullTargetAnswer },
      }));
      setMyScore((s) => Math.min(250, s + 10));
      setMyStreak((s) => {
        const nextStreak = s + 1;
        setStreakNotice(nextStreak > 1 ? `+10 ĐIỂM (x${nextStreak} STREAK!)` : `+10 ĐIỂM`);
        return nextStreak;
      });
    } else {
      setWrongAttemptsCount(0);
      setMyStreak(0);
      setFeedbackState('wrong');
      setStreakNotice('Dev: Đánh dấu sai câu này');
      if (matchData?.roomId) {
        arenaSocketService.submitAnswer(matchData.roomId, currentQuestionIndex, 'DEV_WRONG', timeSpentMs);
      }
      setMyAnswerRecords((prev) => ({
        ...prev,
        [currentQuestionIndex]: { isCorrect: false, userAnswer: 'DEV_WRONG' },
      }));
    }

    setTimeout(() => {
      setStreakNotice(null);
      setFeedbackState('idle');
      setCurrentQuestionIndex((prev) => {
        const next = prev + 1;
        if (next >= questions.length) {
          setIsWaitingOpponent(true);
        }
        return next;
      });
    }, 450);
  };

  const handleDevRigOutcome = (outcome: 'WIN' | 'LOSS' | 'DRAW') => {
    if (!isDevBotMatch || !matchData?.roomId || riggingOutcome || matchEndingOverlay?.show) return;
    setRiggingOutcome(outcome);
    arenaSocketService.sendDevControl(matchData.roomId, 'FORCE_OUTCOME', { outcome });
  };

  const handleDevJumpToWaiting = () => {
    if (!isDevBotMatch || !matchData?.roomId || jumpingWaiting || isWaitingOpponent || matchEndingOverlay?.show) return;
    setJumpingWaiting(true);
    arenaSocketService.sendDevControl(matchData.roomId, 'JUMP_TO_WAITING');
  };

  const handleDevFastForward10s = () => {
    if (!isDevBotMatch || matchEndingOverlay?.show) return;
    devCountdownTimeoutRef.current = true;
    setTimeLeft(10);
  };

  const handleDevForceTimeout = () => {
    if (!isDevBotMatch || !matchData?.roomId || riggingOutcome || matchEndingOverlay?.show) return;
    setRiggingOutcome('DRAW');
    arenaSocketService.sendDevControl(matchData.roomId, 'FORCE_TIMEOUT');
  };

  const p1 = matchData?.me;
  const p2 = matchData?.opponent;

  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-xl flex flex-col justify-between overflow-y-auto select-none p-3 sm:p-5 lg:p-7 animate-in fade-in zoom-in-95 duration-200">
      {/* ── BACKGROUND GLOW PHONG CÁCH ĐẤU TRƯỜNG ── */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute top-0 left-1/4 w-[500px] h-[300px] bg-primary/10 rounded-full blur-[130px]" />
        <div className="absolute bottom-0 right-1/4 w-[500px] h-[300px] bg-amber-500/10 rounded-full blur-[130px]" />
      </div>

      <div
        className={`relative z-10 w-full mx-auto flex-1 flex flex-col justify-between min-h-full ${
          isDevBotMatch ? 'max-w-[1480px] xl:flex-row xl:items-stretch xl:justify-center xl:gap-5' : 'max-w-5xl'
        }`}
      >
        {/* ── SIDEBAR TRÁI DEV MODE (DESKTOP XL+): THAO TÁC CÂU & TIỆN ÍCH TEST ── */}
        {isDevBotMatch && !matchEndingOverlay && (
          <aside className="hidden xl:flex flex-col justify-center w-48 shrink-0">
            <div className="rounded-2xl border border-amber-500/35 bg-card/90 backdrop-blur-md p-3.5 shadow-lg space-y-3">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  <Wrench className="w-3.5 h-3.5 shrink-0" />
                  <span>Thao tác câu</span>
                </div>

                <div className="flex flex-col gap-1.5 text-xs">
                  <button
                    type="button"
                    disabled={feedbackState !== 'idle' || isWaitingOpponent}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      handleDevAnswerCurrent(true);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Đúng câu này</span>
                  </button>
                  <button
                    type="button"
                    disabled={feedbackState !== 'idle' || isWaitingOpponent}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      handleDevAnswerCurrent(false);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    <X className="w-3.5 h-3.5 shrink-0" />
                    <span>Sai câu này</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setShowAnswerHint((v) => !v);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-background/80 hover:bg-background text-foreground font-bold cursor-pointer transition-colors"
                  >
                    {showAnswerHint ? <EyeOff className="w-3.5 h-3.5 shrink-0" /> : <Eye className="w-3.5 h-3.5 shrink-0" />}
                    <span className="truncate">
                      {showAnswerHint && !isWaitingOpponent ? targetWords.join(' ') : 'Gợi ý đáp án'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="pt-2.5 border-t border-amber-500/25 space-y-1.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground text-center">
                  Tiện ích test
                </p>
                <button
                  type="button"
                  disabled={jumpingWaiting || isWaitingOpponent}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleDevJumpToWaiting();
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black disabled:opacity-45 cursor-pointer transition-colors"
                >
                  {jumpingWaiting ? 'Đang chuyển...' : 'Màn chờ 25 từ'}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleDevFastForward10s();
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 border border-amber-500/35 text-xs font-black cursor-pointer transition-colors"
                >
                  Đếm ngược 10s
                </button>
                <button
                  type="button"
                  disabled={riggingOutcome !== null}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleDevForceTimeout();
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-600 hover:bg-slate-700 text-white text-xs font-black disabled:opacity-45 cursor-pointer transition-colors"
                >
                  Test Hết giờ
                </button>
              </div>
            </div>
          </aside>
        )}

        {/* ── CỘT CHÍNH GIỮA: TOP BAR + SCOREBOARD + WORDLE ── */}
        <div className="w-full max-w-5xl mx-auto flex-1 min-w-0 flex flex-col justify-between min-h-full space-y-4 sm:space-y-6">
          {/* ── 1. TOP BAR: NÚT ĐẦU HÀNG - ĐỒNG HỒ 6 PHÚT - TIẾN ĐỘ CÂU HỎI ── */}
          <div className="flex items-center justify-between bg-card/70 backdrop-blur-md border border-border/80 rounded-2xl px-4 py-2.5 sm:px-5 sm:py-3 shadow-md">
            {/* Nút Đầu hàng */}
            <button
              onClick={() => setShowSurrenderDialog(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-bold transition-all active:scale-95 shadow-xs"
              title="Đầu hàng ván đấu"
            >
              <Flag className="w-3.5 h-3.5 fill-rose-500/20" />
              <span>Đầu hàng</span>
            </button>

            {/* Đồng hồ trận đấu */}
            <div className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/10 border border-primary/30 text-primary shadow-inner">
              <Timer className="w-4 h-4 animate-spin [animation-duration:10s]" />
              <span
                className={`font-mono text-base sm:text-lg font-black tracking-widest ${timeLeft <= 60 ? 'text-rose-500 animate-pulse' : ''
                  }`}
              >
                {formatTime(timeLeft)}
              </span>
            </div>

            {/* Tiến độ câu hỏi */}
            <div className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground bg-muted/60 px-3 py-1.5 rounded-xl border border-border/60">
              <span>Câu</span>
              <span className="text-foreground font-black text-sm">
                {currentQuestionIndex + 1}
              </span>
              <span>/ {questions.length}</span>
            </div>
          </div>

          {/* ── FALLBACK COMPACT CHO MÀN HÌNH NHỎ (< XL) ── */}
          {isDevBotMatch && !matchEndingOverlay && (
            <div className="xl:hidden rounded-2xl border border-amber-500/40 bg-amber-500/10 backdrop-blur-md px-3.5 py-2 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    <Wrench className="w-3.5 h-3.5" />
                    Dev Mode
                  </span>
                  {showAnswerHint && !isWaitingOpponent && (
                    <span className="text-[11px] font-mono font-black px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35">
                      {targetWords.join(' ')}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setDevPanelOpen((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                >
                  {devPanelOpen ? 'Thu gọn' : 'Mở rộng'}
                  {devPanelOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>

              {devPanelOpen && (
                <div className="mt-2 pt-2 border-t border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={feedbackState !== 'idle' || isWaitingOpponent}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleDevAnswerCurrent(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-45 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Đúng
                    </button>
                    <button
                      type="button"
                      disabled={feedbackState !== 'idle' || isWaitingOpponent}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleDevAnswerCurrent(false);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-45 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Sai
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        setShowAnswerHint((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-background/80 text-foreground font-bold cursor-pointer"
                    >
                      {showAnswerHint ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      Gợi ý
                    </button>
                    <button
                      type="button"
                      disabled={jumpingWaiting || isWaitingOpponent}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleDevJumpToWaiting();
                      }}
                      className="px-2 py-1 rounded-lg bg-indigo-600 text-white font-bold disabled:opacity-45 cursor-pointer"
                    >
                      Màn chờ 25 từ
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleDevFastForward10s();
                      }}
                      className="px-2 py-1 rounded-lg bg-amber-500/20 border border-amber-500/35 text-amber-700 dark:text-amber-300 font-bold cursor-pointer"
                    >
                      Còn 10s
                    </button>
                    <button
                      type="button"
                      disabled={riggingOutcome !== null}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleDevForceTimeout();
                      }}
                      className="px-2 py-1 rounded-lg bg-slate-600 text-white font-bold disabled:opacity-45 cursor-pointer"
                    >
                      Hết giờ
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        if (matchData?.roomId) arenaSocketService.sendDevControl(matchData.roomId, 'TOGGLE_PAUSE_BOT');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-background/80 text-foreground font-bold cursor-pointer"
                    >
                      {botPaused ? <Play className="w-3 h-3 text-emerald-500" /> : <Pause className="w-3 h-3 text-amber-500" />}
                      {botPaused ? 'Chạy Bot' : 'Dừng Bot'}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        if (matchData?.roomId) arenaSocketService.sendDevControl(matchData.roomId, 'BOT_STEP', { forcedCorrect: true });
                      }}
                      className="px-2 py-1 rounded-lg border border-border bg-background/80 text-foreground font-bold cursor-pointer"
                    >
                      +1 Bot
                    </button>
                    {[
                      { label: '10s', ms: 10000 },
                      { label: '6s', ms: 6000 },
                      { label: '2.5s', ms: 2500 },
                    ].map((sp) => (
                      <button
                        key={sp.ms}
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setBotSpeedMs(sp.ms);
                          if (matchData?.roomId) arenaSocketService.sendDevControl(matchData.roomId, 'SET_BOT_SPEED', { botSpeedMs: sp.ms });
                        }}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                          botSpeedMs === sp.ms ? 'bg-amber-500 text-white' : 'bg-background/80 border border-border text-muted-foreground'
                        }`}
                      >
                        {sp.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={riggingOutcome !== null}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleDevRigOutcome('WIN');
                      }}
                      className="px-2 py-1 rounded-lg bg-amber-500 text-white font-black disabled:opacity-45 cursor-pointer"
                    >
                      Thắng
                    </button>
                    <button
                      type="button"
                      disabled={riggingOutcome !== null}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleDevRigOutcome('DRAW');
                      }}
                      className="px-2 py-1 rounded-lg bg-sky-600 text-white font-black disabled:opacity-45 cursor-pointer"
                    >
                      Hòa
                    </button>
                    <button
                      type="button"
                      disabled={riggingOutcome !== null}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleDevRigOutcome('LOSS');
                      }}
                      className="px-2 py-1 rounded-lg bg-slate-600 text-white font-black disabled:opacity-45 cursor-pointer"
                    >
                      Thua
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

        {/* ── BANNER THÔNG BÁO ĐẶC BIỆT TỪ ĐỐI THỦ HOẶC ĐỢI ĐỐI THỦ ── */}
        {opponentNotice && (
          <div className="w-full py-2.5 px-4 rounded-2xl bg-amber-500/20 border-2 border-amber-500 text-amber-300 text-xs sm:text-sm font-black flex items-center justify-center gap-2 animate-bounce shadow-lg">
            <Flag className="w-4 h-4 text-amber-400" />
            <span>{opponentNotice}</span>
          </div>
        )}

        {isWaitingOpponent && !matchEndingOverlay && (
          <div className="w-full py-2.5 px-4 rounded-2xl bg-amber-500/15 border-2 border-amber-500/30 text-amber-500 text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-lg">
            <Hourglass className="w-4 h-4 text-amber-500 animate-spin" />
            <span>Bạn đã hoàn thành 25 câu hỏi! Đang chờ đối thủ để phân định kết quả...</span>
          </div>
        )}

        {/* ── 2. VS SCOREBOARD: ĐỐI ĐẦU ĐIỂM SỐ GIỮA BẠN & ĐỐI THỦ ── */}
        <div className="grid grid-cols-2 gap-3 sm:gap-5">
          {/* Player 1 (Bạn) */}
          <div className="bg-gradient-to-r from-primary/15 via-card to-card border-2 border-primary/40 rounded-2xl p-3 sm:p-4 flex items-center justify-between shadow-md relative overflow-hidden">
            <div className="flex items-center gap-2.5 sm:gap-3.5">
              <div className={`w-11 h-11 sm:w-14 sm:h-14 rounded-2xl border-2 border-primary/50 overflow-hidden bg-primary/10 flex items-center justify-center relative shrink-0 shadow-sm ${getVipAvatarFrameClass(p1?.tier)}`}>
                {p1?.avatar_url ? (
                  <img
                    src={p1.avatar_url}
                    alt={p1.full_name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-black text-lg text-primary">
                    {p1?.full_name?.charAt(0) || 'B'}
                  </span>
                )}
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className={`font-black text-xs sm:text-sm truncate max-w-[90px] sm:max-w-[150px] ${getNameGradientClass(p1?.tier) || 'text-foreground'}`}>
                    {p1?.full_name || 'Bạn'}
                  </span>
                  <span className="text-[9px] sm:text-[10px] px-1.5 py-0.2 rounded bg-primary/20 text-primary font-black uppercase">
                    BẠN
                  </span>
                </div>
                <div className="flex items-center gap-1 mt-0.5">
                  <img
                    src={getRankBadgeUrl(p1?.arena_rank || 'BRONZE')}
                    alt={p1?.arena_rank}
                    className="w-4 h-4 object-contain"
                  />
                  <span className="text-[10px] sm:text-[11px] font-bold text-muted-foreground">
                    {p1?.leaderboard_point ?? p1?.rank_point ?? 0} LP
                  </span>
                </div>
              </div>
            </div>

            {/* Điểm số & Streak Bạn */}
            <div className="text-right">
              <div className="text-2xl sm:text-3xl font-black text-primary font-mono tracking-tight drop-shadow-sm">
                {myScore}
              </div>
              {myStreak > 1 ? (
                <div className="flex items-center justify-end gap-1 text-[10px] sm:text-[11px] font-black text-amber-500 animate-bounce">
                  <Flame className="w-3.5 h-3.5 fill-amber-500" />
                  <span>x{myStreak} STREAK</span>
                </div>
              ) : (
                <div className="text-[10px] font-bold text-muted-foreground uppercase">
                  ĐIỂM CỦA BẠN
                </div>
              )}
            </div>
          </div>

          {/* Player 2 (Đối thủ) */}
          <div className="bg-gradient-to-l from-rose-500/15 via-card to-card border-2 border-rose-500/30 rounded-2xl p-3 sm:p-4 flex items-center justify-between shadow-md relative overflow-hidden">
            {/* Điểm số đối thủ */}
            <div className="text-left">
              <div className="text-2xl sm:text-3xl font-black text-rose-500 font-mono tracking-tight drop-shadow-sm">
                {opponentScore}
              </div>
              <div className="text-[10px] font-bold text-muted-foreground uppercase">
                ĐIỂM ĐỐI THỦ
              </div>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3.5 text-right">
              <div>
                <div className="flex items-center justify-end gap-1.5">
                  <span className="text-[9px] sm:text-[10px] px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-400 font-black uppercase">
                    ĐỐI THỦ
                  </span>
                  <span className={`font-black text-xs sm:text-sm truncate max-w-[90px] sm:max-w-[150px] ${getNameGradientClass(p2?.tier) || 'text-foreground'}`}>
                    {p2?.full_name || 'Đối thủ'}
                  </span>
                </div>
                <div className="flex items-center justify-end gap-1 mt-0.5">
                  <span className="text-[10px] sm:text-[11px] font-bold text-muted-foreground">
                    {p2?.leaderboard_point ?? p2?.rank_point ?? 0} LP
                  </span>
                  <img
                    src={getRankBadgeUrl(p2?.arena_rank || 'BRONZE')}
                    alt={p2?.arena_rank}
                    className="w-4 h-4 object-contain"
                  />
                </div>
              </div>

              <div className={`w-11 h-11 sm:w-14 sm:h-14 rounded-2xl border-2 border-rose-500/40 overflow-hidden bg-rose-500/10 flex items-center justify-center relative shrink-0 shadow-sm ${getVipAvatarFrameClass(p2?.tier)}`}>
                {p2?.avatar_url ? (
                  <img
                    src={p2.avatar_url}
                    alt={p2.full_name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-black text-lg text-rose-400">
                    {p2?.full_name?.charAt(0) || 'E'}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ── 3. KHU VỰC THI ĐẤU CHÍNH HOẶC KHU VỰC CHỜ & ÔN TẬP 25 TỪ VỰNG ── */}
        <div className="bg-card border-2 border-border/80 rounded-3xl p-4 sm:p-6 md:p-7 shadow-2xl relative flex flex-col flex-1 min-h-[380px] overflow-hidden">
          {isWaitingOpponent ? (
            /* ── GIAO DIỆN CHỜ ĐỐI THỦ & ÔN TẬP 25 TỪ VỰNG RỘNG RÃI ── */
            <div className="flex-1 flex flex-col space-y-4 min-h-0 w-full animate-in fade-in duration-200">
              {/* Header trạng thái chờ và Live Opponent Tracker */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/40 border border-border/60">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
                    <Hourglass className="w-5 h-5 text-amber-500" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm sm:text-base text-foreground tracking-tight">
                      BẠN ĐÃ HOÀN THÀNH 25 CÂU HỎI
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Điểm của bạn: <strong className="text-primary font-bold">{myScore} điểm</strong> ({myCorrectCount}/25 đúng)
                    </p>
                  </div>
                </div>

                {/* Live Opponent Tracker */}
                <div className="flex flex-col sm:items-end space-y-1 sm:min-w-[220px]">
                  <div className="flex items-center justify-between sm:justify-end gap-2 text-xs">
                    <span className="text-muted-foreground font-medium">Tiến độ đối thủ:</span>
                    <span className="font-mono font-bold text-rose-500">
                      Câu {Math.min(25, opponentCurrentQuestion + 1)} / 25
                    </span>
                  </div>
                  {/* Progress bar */}
                  <div className="w-full h-2 rounded-full bg-muted overflow-hidden border border-border/50">
                    <div
                      className="h-full bg-rose-500 transition-all duration-500 rounded-full"
                      style={{ width: `${Math.min(100, Math.round(((opponentCurrentQuestion + 1) / 25) * 100))}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-muted-foreground italic">
                    {opponentScore >= 250
                      ? 'Đối thủ đã xong, hệ thống đang tổng kết kết quả...'
                      : 'Đang theo dõi tiến trình trực tiếp của đối thủ...'}
                  </span>
                </div>
              </div>

              {/* Danh sách 25 câu hỏi rộng rãi để ôn tập */}
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                  <BookOpen className="w-4 h-4 text-primary" />
                  <span>ÔN TẬP 25 TỪ VỰNG CỦA VÁN ĐẤU</span>
                </div>
                <span className="text-[11px] text-muted-foreground">
                  (Cuộn để xem lại nghĩa và câu ví dụ hoàn chỉnh)
                </span>
              </div>

              {/* Lưới từ vựng 2 cột to, thoáng, thoải mái */}
              <div className="flex-1 overflow-y-auto max-h-[380px] sm:max-h-[440px] pr-1.5 grid grid-cols-1 md:grid-cols-2 gap-2.5 [scrollbar-width:thin]">
                {questions.map((q, idx) => {
                  const record = myAnswerRecords[idx];
                  const hasAnswered = record !== undefined;
                  const isCorrect = record?.isCorrect ?? false;
                  const userAnswer = record?.userAnswer || '';

                  return (
                    <div
                      key={q.id || idx}
                      className="flex flex-col p-3 rounded-2xl bg-card border border-border/60 hover:border-primary/40 transition-colors shadow-xs gap-1.5"
                    >
                      {/* Dòng 1: Số thứ tự, Từ tiếng Anh, Icon đúng/sai, Nghĩa tiếng Việt */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="text-xs font-mono font-bold text-muted-foreground shrink-0 w-6">
                            {(idx + 1).toString().padStart(2, '0')}.
                          </span>

                          {hasAnswered ? (
                            isCorrect ? (
                              <div className="flex items-center gap-1.5 truncate text-emerald-500 font-black text-sm">
                                <span className="truncate">{q.word}</span>
                                <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 truncate text-xs">
                                <span className="text-rose-500 font-semibold truncate">
                                  {userAnswer || 'Bỏ qua'}
                                </span>
                                <X className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                <span className="text-muted-foreground font-normal shrink-0 flex items-center gap-0.5">
                                  (
                                  <span className="text-emerald-500 font-bold">{q.word}</span>
                                  <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                                  )
                                </span>
                              </div>
                            )
                          ) : (
                            <span className="font-bold text-sm text-foreground truncate">
                              {q.word}
                            </span>
                          )}
                        </div>

                        {/* Nghĩa tiếng Việt */}
                        <span
                          className="text-xs font-semibold text-foreground text-right shrink-0 max-w-[130px] truncate"
                          title={q.meaning}
                        >
                          {q.meaning}
                        </span>
                      </div>

                      {/* Dòng 2: Badges Loại từ & Chủ đề */}
                      <div className="flex items-center gap-1.5 pl-8 text-[10px]">
                        <span className="px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary font-bold">
                          {formatTopicName(q.topic)}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-muted border border-border/50 text-muted-foreground">
                          {q.wordType}
                        </span>
                      </div>

                      {/* Dòng 3: Câu ví dụ ngữ cảnh thực tế */}
                      {q.example && (
                        <p className="text-[11px] text-muted-foreground italic pl-8 pr-1 line-clamp-2 border-t border-border/30 pt-1.5 mt-0.5">
                          "{q.example}"
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* ── GIAO DIỆN THI ĐẤU HIỆN TẠI (ĐỀ BÀI + BÀN CỜ + BÀN PHÍM) ── */
            <>
              {/* Thông báo điểm streak nổi lên khi trả lời đúng */}
              {streakNotice && (
                <div className="absolute top-4 right-6 px-3 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 text-xs font-black animate-[bounce_0.6s_ease_infinite] shadow-lg flex items-center gap-1.5 z-20">
                  <Flame className="w-3.5 h-3.5 fill-emerald-400" />
                  <span>{streakNotice}</span>
                </div>
              )}

              {/* ĐỀ BÀI: NGHĨA TIẾNG VIỆT & CHỦ ĐỀ */}
              <div className="text-center space-y-2 max-w-2xl mx-auto w-full">
                <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold">
                  <span className="px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary font-bold tracking-wide">
                    {formatTopicName(currentQ.topic)}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-muted/80 border border-border/50 text-muted-foreground">
                    {currentQ.wordType}
                  </span>
                </div>

                {/* Nghĩa tiếng Việt (Tự động co giãn cỡ chữ theo độ dài để nằm vừa 1 dòng hoặc 2 dòng thanh mảnh) */}
                <h2 className={`${getMeaningTypographyClass(currentQ.meaning)} text-foreground tracking-tight`}>
                  "{currentQ.meaning}"
                </h2>
              </div>

              {/* BÀN CỜ Ô CHỮ WORDLE (CÁC TỪ TRONG CỤM NẰM CHUNG HÀNG TỰ NHIÊN, CÁCH NHAU KHOẢNG TRẮNG) */}
              <div
                className={`my-2 sm:my-3 flex flex-wrap items-center justify-center gap-y-2.5 sm:gap-y-3.5 gap-x-3.5 sm:gap-x-5 max-w-3xl mx-auto w-full transition-all duration-200 ${
                  feedbackState === 'wrong' ? 'animate-[shake_0.4s_ease-in-out]' : ''
                }`}
              >
                {targetWords.map((word, lineIdx) => (
                  <div
                    key={`word-${lineIdx}`}
                    className="flex items-center justify-center gap-1 sm:gap-1.5 shrink-0"
                  >
                    {word.split('').map((_char, charIdx) => {
                      const isFirstChar = charIdx === 0;
                      const value = userInputs[lineIdx]?.[charIdx] || '';
                      const isFocused =
                        focusedCell.line === lineIdx &&
                        focusedCell.char === charIdx;

                      let cellStyle =
                        'border-border/80 bg-background/80 text-foreground hover:border-primary/50';

                      if (isFirstChar) {
                        cellStyle =
                          'bg-primary/15 border-primary/50 text-primary font-black shadow-inner';
                      }

                      if (isFocused) {
                        cellStyle =
                          'border-primary bg-primary/10 ring-2 ring-primary/50 shadow-[0_0_15px_rgba(var(--primary),0.35)] scale-105';
                      }

                      if (feedbackState === 'correct') {
                        cellStyle =
                          'border-emerald-500 bg-emerald-500 text-white shadow-[0_0_20px_rgba(16,185,129,0.5)] scale-105';
                      } else if (feedbackState === 'wrong') {
                        cellStyle =
                          'border-rose-500 bg-rose-500/15 text-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.3)]';
                      }

                      return (
                        <div
                          key={`cell-${lineIdx}-${charIdx}`}
                          onClick={() => handleCellClick(lineIdx, charIdx)}
                          className={`${cellSizeClass} border-2 flex items-center justify-center font-mono font-black uppercase cursor-pointer transition-all duration-150 select-none ${cellStyle}`}
                        >
                          {value}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* ── 4. 2 BUTTON HÀNH ĐỘNG: BỎ QUA & XÁC NHẬN (ENTER) ── */}
              <div className="flex items-center justify-center gap-4 sm:gap-6 w-full max-w-md mx-auto mt-2 sm:mt-3 mb-1">
                {/* Nút Bỏ qua */}
                <button
                  onClick={handleSkipQuestion}
                  disabled={feedbackState !== 'idle'}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 sm:py-3 px-5 rounded-2xl border-2 border-border/80 hover:bg-muted/80 text-muted-foreground hover:text-foreground text-xs sm:text-sm font-bold transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  <span>Bỏ qua</span>
                  <X className="w-4 h-4" />
                </button>
                {/* Nút Xác nhận (Enter) */}
                <button
                  onClick={handleConfirmAnswer}
                  disabled={feedbackState !== 'idle'}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 sm:py-3 px-6 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs sm:text-sm font-black transition-all active:scale-95 shadow-lg shadow-emerald-500/20 hover:shadow-emerald-500/35 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Xác nhận</span>
                </button>
              </div>

              {/* ── 5. CHỈ BÁO LƯỢT THỬ NẰM Ở GIỮA KHOẢNG KHÔNG TỪ BUTTON ĐẾN ĐÁY CARD ── */}
              <div className="mt-auto pt-6 sm:pt-8 pb-1 text-center select-none">
                <span className="text-xs font-semibold text-muted-foreground/80 tracking-wide">
                  Lượt thử:{' '}
                  <span
                    className={`font-mono font-bold ${
                      wrongAttemptsCount >= 2 ? 'text-rose-500 font-extrabold' : 'text-foreground'
                    }`}
                  >
                    {3 - wrongAttemptsCount}/3
                  </span>
                </span>
              </div>
            </>
          )}
        </div>
        </div>

        {/* ── SIDEBAR PHẢI DEV MODE (DESKTOP XL+): ĐIỀU KHIỂN BOT & DÀN XẾP KẾT QUẢ ── */}
        {isDevBotMatch && !matchEndingOverlay && (
          <aside className="hidden xl:flex flex-col justify-center w-48 shrink-0">
            <div className="rounded-2xl border border-amber-500/35 bg-card/90 backdrop-blur-md p-3.5 shadow-lg space-y-3">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  <Bot className="w-3.5 h-3.5 shrink-0" />
                  <span>Thuật toán Bot</span>
                </div>

                <div className="flex flex-col gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      if (matchData?.roomId) {
                        arenaSocketService.sendDevControl(matchData.roomId, 'TOGGLE_PAUSE_BOT');
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-background/80 hover:bg-background text-foreground font-bold cursor-pointer transition-colors"
                  >
                    {botPaused ? <Play className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> : <Pause className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                    <span>{botPaused ? 'Tiếp tục Bot' : 'Tạm dừng Bot'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      if (matchData?.roomId) {
                        arenaSocketService.sendDevControl(matchData.roomId, 'BOT_STEP', { forcedCorrect: true });
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-background/80 hover:bg-background text-foreground font-bold cursor-pointer transition-colors"
                  >
                    <SkipForward className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    <span>+1 Bot đúng</span>
                  </button>

                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-background/70 p-1">
                    {[
                      { label: '10s', ms: 10000 },
                      { label: '6s', ms: 6000 },
                      { label: '2.5s', ms: 2500 },
                    ].map((sp) => (
                      <button
                        key={sp.ms}
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setBotSpeedMs(sp.ms);
                          if (matchData?.roomId) {
                            arenaSocketService.sendDevControl(matchData.roomId, 'SET_BOT_SPEED', { botSpeedMs: sp.ms });
                          }
                        }}
                        className={`py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                          botSpeedMs === sp.ms ? 'bg-amber-500 text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-2.5 border-t border-amber-500/25 space-y-1.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground text-center">
                  Dàn xếp kết quả
                </p>
                <button
                  type="button"
                  disabled={riggingOutcome !== null}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleDevRigOutcome('WIN');
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black disabled:opacity-45 cursor-pointer transition-colors"
                >
                  {riggingOutcome === 'WIN' ? 'Đang chốt...' : 'Chốt Thắng'}
                </button>
                <button
                  type="button"
                  disabled={riggingOutcome !== null}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleDevRigOutcome('DRAW');
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black disabled:opacity-45 cursor-pointer transition-colors"
                >
                  {riggingOutcome === 'DRAW' ? 'Đang chốt...' : 'Chốt Hòa'}
                </button>
                <button
                  type="button"
                  disabled={riggingOutcome !== null}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleDevRigOutcome('LOSS');
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-600 hover:bg-slate-700 text-white text-xs font-black disabled:opacity-45 cursor-pointer transition-colors"
                >
                  {riggingOutcome === 'LOSS' ? 'Đang chốt...' : 'Chốt Thua'}
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* ── MODAL / DIALOG XÁC NHẬN ĐẦU HÀNG ── */}
      {showSurrenderDialog && (
        <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-card border-2 border-rose-500/40 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-5 text-center animate-in zoom-in-95 duration-150">
            <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border-2 border-rose-500/30 text-rose-500 mx-auto flex items-center justify-center shadow-inner">
              <Flag className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h3 className="text-xl sm:text-2xl font-black text-foreground">
                Xác nhận đầu hàng?
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Nếu đầu hàng giữa chừng, trận đấu sẽ kết thúc ngay lập tức. Bạn
                sẽ bị xử thua và bị trừ điểm Rank (RP) trên bảng xếp hạng!
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                onClick={() => setShowSurrenderDialog(false)}
                className="py-3 px-4 rounded-xl border border-border bg-muted/60 hover:bg-muted text-foreground font-bold text-xs sm:text-sm transition-colors"
              >
                Ở lại chiến đấu
              </button>
              <button
                onClick={handleConfirmSurrender}
                className="py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs sm:text-sm shadow-lg shadow-rose-600/30 transition-all active:scale-95"
              >
                Chấp nhận đầu hàng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── LỚP PHỦ BANNER VICTORY / DEFEAT / DRAW TO DẦN ĐẬP VÀO MẶT NGƯỜI CHƠI ── */}
      {matchEndingOverlay && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/85 backdrop-blur-xl animate-in fade-in duration-300 select-none p-4">
          {/* Ánh hào quang tỏa ra từ trung tâm */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div
              className={`w-[500px] h-[500px] sm:w-[650px] sm:h-[650px] rounded-full blur-[140px] opacity-40 animate-pulse ${
                matchEndingOverlay.type === 'WIN'
                  ? 'bg-amber-400'
                  : matchEndingOverlay.type === 'LOSS'
                  ? 'bg-rose-500'
                  : 'bg-sky-400'
              }`}
            />
          </div>

          {/* Thông báo phụ nếu có (VD: Đối thủ đã đầu hàng / Đối thủ đã mất kết nối) */}
          {matchEndingOverlay.noticeText && (
            <div className="mb-4 sm:mb-6 px-5 py-2 rounded-full bg-white/10 border border-white/20 text-white text-xs sm:text-base font-black tracking-widest uppercase animate-in slide-in-from-top-4 duration-300 shadow-lg">
              {matchEndingOverlay.noticeText}
            </div>
          )}

          {/* Banner to dần đập vào mặt người chơi (Punch-In Animation) */}
          <div className="relative z-10 w-[340px] sm:w-[500px] md:w-[620px] animate-[punchIn_0.75s_cubic-bezier(0.175,0.885,0.32,1.275)_forwards]">
            <img
              src={
                matchEndingOverlay.type === 'WIN'
                  ? '/assets/banners/banner-victory.png'
                  : matchEndingOverlay.type === 'LOSS'
                  ? '/assets/banners/banner-defeat.png'
                  : '/assets/banners/banner-draw.png'
              }
              alt="Match Result Banner"
              className="w-full h-auto object-contain drop-shadow-[0_0_50px_rgba(255,215,0,0.6)]"
            />
          </div>

          {/* Emblem nổi bật phía dưới */}
          <div className="w-24 h-24 sm:w-32 sm:h-32 -mt-6 sm:-mt-8 relative z-20 animate-in zoom-in-75 duration-700 delay-150">
            <img
              src={
                matchEndingOverlay.type === 'WIN'
                  ? '/assets/emblems/emblem-victory.png'
                  : matchEndingOverlay.type === 'LOSS'
                  ? '/assets/emblems/emblem-defeat.png'
                  : '/assets/emblems/emblem-draw.png'
              }
              alt="Emblem"
              className="w-full h-full object-contain drop-shadow-[0_0_30px_rgba(0,0,0,0.8)]"
            />
          </div>

          <p className="mt-4 sm:mt-6 text-xs sm:text-sm font-extrabold text-muted-foreground uppercase tracking-widest animate-pulse">
            Đang chuẩn bị bảng kết quả tổng kết...
          </p>
        </div>
      )}

      {/* CSS Animation Rung lắc khi trả lời sai & Banner Punch-In */}
      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-8px); }
          40% { transform: translateX(8px); }
          60% { transform: translateX(-5px); }
          80% { transform: translateX(5px); }
        }

        @keyframes punchIn {
          0% {
            transform: scale(0.12);
            opacity: 0;
          }
          65% {
            transform: scale(1.15);
            opacity: 1;
          }
          100% {
            transform: scale(1);
            opacity: 1;
          }
        }
      `}</style>
    </div>
  );
};

export default ArenaGameplay;
