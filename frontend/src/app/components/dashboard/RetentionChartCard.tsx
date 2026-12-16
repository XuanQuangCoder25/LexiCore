import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Brain, CalendarClock } from "lucide-react";
import { RetentionPoint } from "./hooks/useDashboardData";
import { ForecastDayItem } from "../../services/srs-service";

interface RetentionChartProps {
  data: RetentionPoint[];
  dueCardsToday?: number;
  forecastData?: ForecastDayItem[];
}

/**
 * Biểu đồ 7 ngày trong tuần (Tuần này) kèm Interactive Tooltip & Active Dots
 */
function WeeklyRetentionSVG({ data }: { data: RetentionPoint[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const W = 680;
  const H = 250;
  const pl = 44;
  const pr = 26;
  const pt = 28;
  const pb = 46;
  const cw = W - pl - pr;
  const ch = H - pt - pb;

  if (data.length === 0) return null;

  const divisor = Math.max(1, data.length - 1);
  const x = (i: number) => (data.length === 1 ? cw / 2 : (i / divisor) * cw);
  const y = (v: number) => ch - (Math.min(100, Math.max(0, v)) / 100) * ch;

  const retPath = data
    .map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(d.retention).toFixed(1)}`)
    .join(" ");
  const revPath = data
    .map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(d.withReview).toFixed(1)}`)
    .join(" ");

  const areaPath =
    data.length > 1
      ? `${revPath} L${x(data.length - 1).toFixed(1)},${ch} L${x(0).toFixed(1)},${ch} Z`
      : "";

  const hoveredPoint = hoveredIdx !== null ? data[hoveredIdx] : null;
  const colWidth = data.length > 1 ? cw / (data.length - 1) : cw;

  const extractDateShort = (dayStr: string, dateStr?: string) => {
    const match = dayStr.match(/\(([^)]+)\)/);
    if (match) return match[1];
    if (dateStr) {
      const parts = dateStr.split("-");
      if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
    }
    return dayStr;
  };

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto max-h-[290px] overflow-visible select-none"
        aria-label="Weekly memory retention chart"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id="retentionAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#18181b" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#18181b" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        <g transform={`translate(${pl},${pt})`}>
          {/* Lưới ngang */}
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line
                x1={0}
                y1={y(v)}
                x2={cw}
                y2={y(v)}
                stroke="#e4e4e7"
                strokeWidth={1}
                strokeDasharray={v === 0 ? undefined : "4 4"}
              />
              <text
                x={-10}
                y={y(v) + 4}
                textAnchor="end"
                fontSize={11}
                fontWeight={500}
                className="font-mono"
                fill="#71717a"
              >
                {v}%
              </text>
            </g>
          ))}

          {/* Đường gióng dọc khi Hover */}
          {hoveredIdx !== null && (
            <line
              x1={x(hoveredIdx)}
              y1={0}
              x2={x(hoveredIdx)}
              y2={ch}
              stroke="#18181b"
              strokeWidth={1.25}
              strokeDasharray="3 3"
            />
          )}

          {/* Nhãn trục X (Ngày & Số lượt ôn) */}
          {data.map((d, i) => {
            const hasRev = (d.reviewsCount ?? 0) > 0;
            const isHovered = hoveredIdx === i;
            return (
              <g key={`${d.day}-${i}`}>
                <text
                  x={x(i)}
                  y={ch + 20}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={isHovered || hasRev ? 700 : 500}
                  fill={isHovered || hasRev ? "#18181b" : "#52525b"}
                >
                  {d.day}
                </text>
                <text
                  x={x(i)}
                  y={ch + 35}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontWeight={hasRev ? 700 : 500}
                  className="font-mono"
                  fill={hasRev ? "#18181b" : "#a1a1aa"}
                >
                  {hasRev ? `${d.reviewsCount} lượt ôn` : "0 lượt ôn"}
                </text>
              </g>
            );
          })}

          {/* Vùng đổ bóng dưới đường SRS */}
          {areaPath && <path d={areaPath} fill="url(#retentionAreaGrad)" />}

          {/* Đường nét đứt - Without Review (Forgetting Curve) */}
          <path
            d={retPath}
            fill="none"
            stroke="#a1a1aa"
            strokeWidth={2.25}
            strokeDasharray="6 5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Điểm trên đường Without Review */}
          {data.map((d, i) => (
            <circle
              key={`ret-dot-${d.day}-${i}`}
              cx={x(i)}
              cy={y(d.retention)}
              r={hoveredIdx === i ? 4.5 : 3.5}
              fill="#ffffff"
              stroke="#a1a1aa"
              strokeWidth={2}
            />
          ))}

          {/* Đường liền đậm - With SRS Review */}
          <path
            d={revPath}
            fill="none"
            stroke="#18181b"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Các điểm neo (Active Dots cho ngày có lượt ôn > 0) */}
          {data.map((d, i) => {
            const hasRev = (d.reviewsCount ?? 0) > 0;
            const isHovered = hoveredIdx === i;
            return (
              <g key={`dot-${d.day}-${i}`}>
                {hasRev && (
                  <circle
                    cx={x(i)}
                    cy={y(d.withReview)}
                    r={9}
                    fill="#18181b"
                    fillOpacity={isHovered ? 0.18 : 0.08}
                  />
                )}
                <circle
                  cx={x(i)}
                  cy={y(d.withReview)}
                  r={hasRev ? 6 : isHovered ? 5.5 : 4.5}
                  fill={hasRev ? "#18181b" : "#ffffff"}
                  stroke={hasRev ? "#ffffff" : "#18181b"}
                  strokeWidth={2.5}
                />
                <text
                  x={x(i)}
                  y={y(d.withReview) - 12}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={700}
                  className="font-mono"
                  fill="#18181b"
                >
                  {d.withReview}%
                </text>
              </g>
            );
          })}

          {/* Vùng tương tác Hover cho từng cột ngày */}
          {data.map((d, i) => (
            <rect
              key={`hit-${d.day}-${i}`}
              x={x(i) - colWidth / 2}
              y={0}
              width={colWidth}
              height={ch + 40}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(i)}
            />
          ))}
        </g>
      </svg>

      {/* Interactive Tooltip nền đen chữ trắng chuẩn Monochrome */}
      {hoveredPoint && hoveredIdx !== null && (
        <div className="mt-2 flex justify-center animate-in fade-in duration-150">
          <div className="bg-zinc-900 text-white rounded-xl shadow-lg font-mono text-xs px-3.5 py-2 border border-zinc-800 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
            <span className="font-bold text-white">
              Ngày {extractDateShort(hoveredPoint.day, hoveredPoint.date)}:
            </span>
            <span>
              Ôn <strong className="text-white">{hoveredPoint.reviewsCount ?? 0}</strong> thẻ
              {(hoveredPoint.reviewsCount ?? 0) > 0 && (
                <>
                  {" "}
                  (<strong className="text-zinc-100">{hoveredPoint.correctCount ?? hoveredPoint.reviewsCount}</strong> Đúng
                  {" · "}
                  <strong className="text-zinc-300">{hoveredPoint.wrongCount ?? 0}</strong> Sai/Khó)
                </>
              )}
            </span>
            <span className="text-zinc-500">·</span>
            <span>
              Retention trung bình: <strong className="text-white">{hoveredPoint.withReview}%</strong>
            </span>
            <span className="text-zinc-500">·</span>
            <span className="text-zinc-400">
              Không ôn: {hoveredPoint.retention}%
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export function RetentionChartCard({
  data,
  dueCardsToday = 0,
  forecastData = [],
}: RetentionChartProps) {
  const maxForecastCount = Math.max(1, ...forecastData.map((f) => f.count));

  return (
    <Card className="overflow-hidden border border-zinc-200/80 bg-white rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
      <CardHeader className="bg-zinc-50/70 border-b border-zinc-200/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-4">
        <div className="space-y-0.5">
          <CardTitle className="flex items-center gap-2 text-lg font-bold text-zinc-900">
            <Brain className="h-5 w-5 text-zinc-900 shrink-0" />
            Memory Retention Rate — This Week
          </CardTitle>
          <p className="text-xs text-zinc-500">
            Tỷ lệ duy trì trí nhớ thực tế 7 ngày qua so với đường cong quên lãng Ebbinghaus
          </p>
        </div>

        {/* Nhãn chế độ hiển thị tĩnh chuẩn Monochrome */}
        <span className="inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-900 text-white shadow-sm self-start sm:self-auto">
          Tuần này
        </span>
      </CardHeader>

      <CardContent className="pt-6 space-y-6">
        {data.length === 0 ? (
          <div className="text-center py-10 text-zinc-500 border border-dashed border-zinc-200 rounded-xl bg-zinc-50/50 text-sm">
            Chưa có lịch sử ôn tập thẻ nhớ (SRS) để tính toán đường cong ghi nhớ. Hãy ôn tập bộ thẻ đầu tiên của bạn.
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 text-xs sm:text-sm">
              <div className="flex flex-wrap items-center gap-6">
                <div className="flex items-center gap-2">
                  <span className="inline-block w-6 border-t-2 border-dashed border-zinc-400" />
                  <span className="text-zinc-500">Without review (forgetting curve)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-block w-6 h-1 rounded-full bg-zinc-900" />
                  <span className="text-zinc-900 font-semibold">With SRS review (your retention)</span>
                </div>
              </div>
              <span className="text-[11px] font-mono text-zinc-500">
                Di chuột vào từng điểm ngày để xem chi tiết Đúng / Sai
              </span>
            </div>

            <div className="px-1 sm:px-2 w-full mt-1">
              <WeeklyRetentionSVG data={data} />
            </div>
          </>
        )}

        {/* BẢNG LỊCH TRÌNH ÔN TẬP 7 NGÀY TỚI (REVIEW FORECAST) */}
        <div className="pt-5 border-t border-zinc-200/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-zinc-900" />
              <h4 className="text-sm font-bold text-zinc-900">
                Lịch trình ôn tập 7 ngày tới (Review Forecast)
              </h4>
            </div>
            <div className="text-xs text-zinc-600">
              Thẻ cần ôn tập hôm nay:{" "}
              <strong className="font-bold text-zinc-900 font-mono bg-zinc-100 border border-zinc-200 px-2 py-0.5 rounded-md">
                {dueCardsToday} cards due today
              </strong>
            </div>
          </div>

          {forecastData.length > 0 && (
            <div className="grid grid-cols-7 gap-2 sm:gap-3 pt-2 px-1">
              {forecastData.map((item) => {
                const heightPct = item.count > 0 ? Math.max(18, Math.round((item.count / maxForecastCount) * 100)) : 8;
                return (
                  <div
                    key={item.date}
                    className="group flex flex-col items-center justify-end p-2 rounded-xl border border-zinc-200/70 bg-zinc-50/50 hover:border-zinc-300 transition-all"
                  >
                    <span
                      className={`font-mono text-xs font-bold mb-1.5 ${
                        item.isToday
                          ? "text-zinc-900"
                          : item.count > 0
                            ? "text-zinc-800"
                            : "text-zinc-400"
                      }`}
                    >
                      {item.count}
                    </span>

                    <div className="w-full h-16 flex items-end justify-center px-1.5">
                      <div
                        style={{ height: `${heightPct}%` }}
                        className={`w-full max-w-[32px] rounded-t-md transition-all duration-200 ${
                          item.isToday
                            ? "bg-zinc-900"
                            : item.count > 0
                              ? "bg-zinc-300 group-hover:bg-zinc-600"
                              : "bg-zinc-200/70"
                        }`}
                      />
                    </div>

                    <div className="mt-2 text-center">
                      <div
                        className={`text-[11px] leading-tight ${
                          item.isToday ? "font-bold text-zinc-900" : "font-medium text-zinc-600"
                        }`}
                      >
                        {item.label}
                      </div>
                      <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
                        {item.dateLabel}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
