"use client";

import type { SimulationResult } from "@/types";
import RadarChart from "./RadarChart";

interface ResultModalProps {
  isOpen: boolean;
  onClose: () => void;
  result: SimulationResult;
}

export default function ResultModal({ isOpen, onClose, result }: ResultModalProps) {
  if (!isOpen) return null;

  const { winProbability, predictedScore, homeStats, awayStats, events, aiFeedback } = result;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-pitch-ink/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="tactic-panel max-h-[90vh] w-full max-w-3xl overflow-y-auto p-6"
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="font-mono text-xs text-flare">SIMULATION RESULT</p>
            <h2 className="mt-1 font-display text-2xl tracking-wideish text-chalk">
              리벤지 매치 결과 리포트
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="닫기"
            className="rounded-sm border border-pitch-line px-2.5 py-1 font-mono text-xs text-chalk-dim transition-colors hover:border-turf-bright hover:text-chalk"
          >
            ESC ✕
          </button>
        </div>

        {/* 스코어 & 승률 */}
        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div className="tactic-panel p-5 text-center">
            <p className="font-mono text-xs text-chalk-dim">예상 스코어</p>
            <p className="mt-2 font-display text-4xl tracking-wideish text-chalk">
              KOR {predictedScore.home} – {predictedScore.away} RSA
            </p>
          </div>

          <div className="tactic-panel space-y-2 p-5">
            <p className="font-mono text-xs text-chalk-dim">승부 예측</p>
            {[
              { label: "승", value: winProbability.win, color: "bg-turf-bright" },
              { label: "무", value: winProbability.draw, color: "bg-line-blue" },
              { label: "패", value: winProbability.lose, color: "bg-whistle" },
            ].map((row) => (
              <div key={row.label} className="flex items-center gap-3">
                <span className="w-4 font-mono text-xs text-chalk-dim">{row.label}</span>
                <div className="h-2 flex-1 rounded-full bg-pitch-line">
                  <div
                    className={`h-2 rounded-full ${row.color}`}
                    style={{ width: `${row.value}%` }}
                  />
                </div>
                <span className="w-10 text-right font-mono text-xs text-chalk">
                  {row.value}%
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 육각 지표 비교 */}
        <div className="mt-6 tactic-panel p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base tracking-wideish text-chalk">
              전술 지표 비교
            </h3>
            <div className="flex gap-4 font-mono text-xs">
              <span className="flex items-center gap-1.5 text-turf-bright">
                <span className="h-2 w-2 rounded-full bg-turf-bright" /> 대한민국
              </span>
              <span className="flex items-center gap-1.5 text-whistle">
                <span className="h-2 w-2 rounded-full bg-whistle" /> 남아공
              </span>
            </div>
          </div>
          <div className="mx-auto mt-3 aspect-square max-w-xs">
            <RadarChart
              series={[
                { label: "대한민국", values: homeStats, color: "#4C9A66" },
                { label: "남아공", values: awayStats, color: "#C1483D" },
              ]}
            />
          </div>
        </div>

        {/* AI 코치 피드백 */}
        <div className="mt-6 tactic-panel p-5">
          <p className="font-mono text-xs text-flare">AI COACH</p>
          <p className="mt-2 text-sm leading-relaxed text-chalk">{aiFeedback}</p>
        </div>

        {/* 주요 이벤트 타임라인 */}
        {events.length > 0 && (
          <div className="mt-6">
            <h3 className="font-display text-base tracking-wideish text-chalk">
              주요 장면
            </h3>
            <div className="mt-3 space-y-2">
              {events.map((event, i) => (
                <div key={i} className="yard-divider flex gap-3 pt-2 text-sm">
                  <span className="w-10 shrink-0 font-mono text-xs text-chalk-dim">
                    {event.minute}&apos;
                  </span>
                  <span className="text-chalk-dim">{event.description}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <button
          onClick={onClose}
          className="mt-6 w-full rounded-sm bg-turf px-5 py-2.5 font-display text-sm tracking-wideish text-chalk transition-colors hover:bg-turf-bright"
        >
          전술 다시 구성하기
        </button>
      </div>
    </div>
  );
}
