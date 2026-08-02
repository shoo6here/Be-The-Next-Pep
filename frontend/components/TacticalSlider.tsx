"use client";

import type { TacticalSettings } from "@/types";

interface TacticalSliderProps {
  label: string;
  description?: string;
  value: number; // 0~100
  onChange: (next: number) => void;
  /** 남아공전 당시 취약했던 지표를 표시할 때 참고용 기준선 (선택) */
  referenceValue?: number;
}

export default function TacticalSlider({
  label,
  description,
  value,
  onChange,
  referenceValue,
}: TacticalSliderProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="font-display text-sm tracking-wideish text-chalk">
          {label}
        </span>
        <span className="font-mono text-sm text-turf-bright">{value}</span>
      </div>
      {description && (
        <p className="text-xs leading-relaxed text-chalk-dim">{description}</p>
      )}
      <div className="relative">
        <input
          type="range"
          min={0}
          max={100}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="tactical-range w-full"
          aria-label={label}
        />
        {typeof referenceValue === "number" && (
          <div
            className="pointer-events-none absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-flare"
            style={{ left: `${referenceValue}%` }}
            title={`남아공전 당시: ${referenceValue}`}
          />
        )}
      </div>
    </div>
  );
}

/** 전술 구성 보드에서 매핑해 렌더링할 슬라이더 정의 목록 */
export const TACTICAL_SLIDER_DEFS: {
  key: keyof TacticalSettings;
  label: string;
  description: string;
}[] = [
  {
    key: "defensiveLine",
    label: "수비 라인 높이",
    description: "낮을수록 안전하지만 압박 회수 거리가 길어집니다.",
  },
  {
    key: "pressingIntensity",
    label: "전방 압박 강도",
    description: "남아공전 당시 가장 낮았던 지표 — 상대 빌드업 저지력에 직결됩니다.",
  },
  {
    key: "buildUpSpeed",
    label: "빌드업 속도",
    description: "느릴수록 점유율은 높아지나 역습 대응이 늦어집니다.",
  },
  {
    key: "width",
    label: "공격 전개 폭",
    description: "넓을수록 측면 크로스 기회가, 좁을수록 중앙 침투가 늘어납니다.",
  },
  {
    key: "tempo",
    label: "경기 템포",
    description: "팀 전체의 플레이 속도를 조절합니다.",
  },
];
