import { HEX_AXES } from "@/types";

interface RadarSeries {
  label: string;
  /** 키는 axes 배열의 값과 일치해야 함 (기본은 팀 전술 6축 ATK/BLD/WID/LEN/DEF/END) */
  values: Record<string, number>;
  color: string; // tailwind가 아닌 실제 hex — SVG fill/stroke에 직접 사용
}

interface RadarChartProps {
  /** 최대 2개 권장 (예: 실제 기록 vs 재구성 목표, 혹은 홈 vs 원정) */
  series: RadarSeries[];
  /** 육각형의 6개 축 이름. 생략하면 팀 전술 6축(ATK/BLD/WID/LEN/DEF/END) 사용.
   *  선수 개인 능력치에 쓰려면 ["PAC","SHO","PAS","DRI","DEF","PHY"] 등을 넘기면 됨. */
  axes?: string[];
  size?: number;
}

function pointFor(index: number, value: number, size: number) {
  const angle = (Math.PI / 3) * index - Math.PI / 2;
  const radius = (value / 100) * (size / 2 - 28);
  const cx = size / 2;
  const cy = size / 2;
  return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
}

function polygonPoints(values: Record<string, number>, axes: string[], size: number) {
  return axes
    .map((axis, i) => pointFor(i, values[axis] ?? 0, size).join(","))
    .join(" ");
}

export default function RadarChart({ series, axes = HEX_AXES, size = 320 }: RadarChartProps) {
  const rings = [30, 55, 80, 100];

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full">
      {/* 배경 격자 - 필드 라인 느낌의 동심 육각형 */}
      {rings.map((r) => (
        <polygon
          key={r}
          points={polygonPoints(
            Object.fromEntries(axes.map((a) => [a, r])),
            axes,
            size
          )}
          fill="none"
          stroke="#22322A"
          strokeWidth={1}
        />
      ))}

      {/* 축 라인 */}
      {axes.map((axis, index) => {
        const [x, y] = pointFor(index, 100, size);
        return (
          <line
            key={axis}
            x1={size / 2}
            y1={size / 2}
            x2={x}
            y2={y}
            stroke="#22322A"
            strokeWidth={1}
          />
        );
      })}

      {/* 데이터 시리즈 (최대 2개 권장) */}
      {series.map((s) => (
        <polygon
          key={s.label}
          points={polygonPoints(s.values, axes, size)}
          fill={s.color}
          fillOpacity={0.16}
          stroke={s.color}
          strokeWidth={1.75}
        />
      ))}

      {/* 축 라벨 */}
      {axes.map((axis, i) => {
        const [x, y] = pointFor(i, 118, size);
        return (
          <text
            key={axis}
            x={x}
            y={y}
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-chalk-dim font-mono"
            fontSize={13}
            letterSpacing={1}
          >
            {axis}
          </text>
        );
      })}
    </svg>
  );
}
