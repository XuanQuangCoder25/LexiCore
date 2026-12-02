import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { ShieldCheck, Lightbulb, Flame, Loader2, Hash, Check } from 'lucide-react';
import { communityService } from '../../services/community-service';

interface RightWidgetSidebarProps {
  onSelectTag?: (tag: string) => void;
}

export const RightWidgetSidebar: React.FC<RightWidgetSidebarProps> = ({ onSelectTag }) => {
  const [trendingTags, setTrendingTags] = useState<Array<{ tag: string; count: number }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    communityService
      .getTrending()
      .then((data) => {
        setTrendingTags(data);
      })
      .catch((err) => {
        console.error('Lỗi nạp chủ đề thịnh hành:', err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  return (
    <div className="space-y-4">
      {/* Widget 1: Xu hướng thảo luận */}
      <Card className="border-border/60 bg-card/80 backdrop-blur-sm">
        <CardHeader className="pb-2 pt-4 px-4">
          <CardTitle className="text-sm font-semibold inline-flex items-center gap-2">
            <Flame className="w-4 h-4 shrink-0 text-zinc-900 dark:text-zinc-100" strokeWidth={1.75} />
            <span>Chủ đề thịnh hành</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4 space-y-1.5">
          {loading ? (
            <div className="py-4 flex justify-center text-muted-foreground">
              <Loader2 className="w-4 h-4 shrink-0 animate-spin" strokeWidth={1.75} />
            </div>
          ) : trendingTags.length === 0 ? (
            <p className="text-xs text-muted-foreground py-2 text-center">
              Chưa có dữ liệu thảo luận
            </p>
          ) : (
            trendingTags.map((item) => (
              <div
                key={item.tag}
                onClick={() => onSelectTag?.(item.tag.replace('#', ''))}
                className="flex items-center justify-between text-xs py-1.5 px-2 rounded-md hover:bg-muted/70 cursor-pointer transition-colors group"
              >
                <span className="font-medium text-foreground/90 group-hover:text-zinc-900 dark:group-hover:text-zinc-100 transition-colors inline-flex items-center gap-1">
                  <Hash className="w-3.5 h-3.5 shrink-0 text-muted-foreground/60 group-hover:text-zinc-900 dark:group-hover:text-zinc-100" strokeWidth={2} />
                  <span>{item.tag.replace('#', '')}</span>
                </span>
                <Badge
                  variant="secondary"
                  className="text-[10px] py-0 h-4 font-normal text-muted-foreground group-hover:text-zinc-900 dark:group-hover:text-zinc-100 group-hover:bg-zinc-200/60"
                >
                  {item.count > 0 ? `${item.count} bài` : 'Mới'}
                </Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Widget 2: Mẹo học tập */}
      <Card className="border-border/60 bg-gradient-to-br from-primary/5 via-card to-card">
        <CardHeader className="pb-2 pt-4 px-4">
          <CardTitle className="text-sm font-semibold inline-flex items-center gap-2 text-foreground">
            <Lightbulb className="w-4 h-4 shrink-0 text-foreground" strokeWidth={1.75} />
            <span>Mẹo học hôm nay</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4 text-xs text-muted-foreground leading-relaxed space-y-2">
          <p>
            Đừng chỉ học từ vựng riêng lẻ! Hãy kèm theo <strong>Collocations</strong> và tự đặt
            1 câu ngắn thực tế vào bộ thẻ Flashcard để tăng khả năng ghi nhớ dài hạn lên 3 lần.
          </p>
        </CardContent>
      </Card>

      {/* Widget 3: Văn hóa cộng đồng */}
      <Card className="border-border/60 bg-card/80">
        <CardHeader className="pb-2 pt-4 px-4">
          <CardTitle className="text-sm font-semibold inline-flex items-center gap-2 text-foreground">
            <ShieldCheck className="w-4 h-4 shrink-0 text-foreground" strokeWidth={1.75} />
            <span>Quy chuẩn cộng đồng</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4 text-xs text-muted-foreground space-y-2">
          <p className="flex items-start gap-2">
            <Check className="w-3.5 h-3.5 shrink-0 text-zinc-500 mt-0.5" strokeWidth={2} />
            <span>Tôn trọng và cùng nhau tiến bộ.</span>
          </p>
          <p className="flex items-start gap-2">
            <Check className="w-3.5 h-3.5 shrink-0 text-zinc-500 mt-0.5" strokeWidth={2} />
            <span>Đặt tiêu đề rõ ràng kèm ngữ cảnh bài tập.</span>
          </p>
          <p className="flex items-start gap-2">
            <Check className="w-3.5 h-3.5 shrink-0 text-zinc-500 mt-0.5" strokeWidth={2} />
            <span>Khuyến khích giải thích chi tiết thay vì chỉ đưa đáp án.</span>
          </p>
        </CardContent>
      </Card>
    </div>
  );
};
