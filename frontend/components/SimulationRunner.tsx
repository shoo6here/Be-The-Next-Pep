"use client";

import { useState } from "react";
import type { HexStats, SimulationResult } from "@/types";
import ResultModal from "@/components/ResultModal";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

interface SimulationRunnerProps {
  homeStats: HexStats;
  awayStats: HexStats;
  opponentLabel?: string;
}

export default function SimulationRunner({
  homeStats,
  awayStats,
  opponentLabel = "상대팀",
}: SimulationRunnerProps) {
  const [trials, setTrials] = useState(2000);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [open, setOpen] = useState(false);

  async function runSimulation() {
    setRunning(true);
    setError(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/simulate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          homeStats,
          awayStats,
          trials,
        }),
      });

      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const payload = await res.json();
          if (payload?.detail) detail = String(payload.detail);
        } catch {
          // ignore JSON parse errors for fallback message
        }
        throw new Error(detail);
      }

      const data = (await res.json()) as SimulationResult;
      setResult(data);
      setOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "시뮬레이션 실행 중 오류가 발생했습니다.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[11px] text-chalk-dim">반복 횟수</span>
          <select
            value={trials}
            onChange={(e) => setTrials(Number(e.target.value))}
            className="rounded-sm border border-pitch-line bg-pitch-ink px-2 py-1 font-mono text-xs text-chalk"
            disabled={running}
          >
            <option value={1000}>1000</option>
            <option value={2000}>2000</option>
            <option value={5000}>5000</option>
            <option value={10000}>10000</option>
          </select>
        </label>

        <button
          type="button"
          onClick={runSimulation}
          disabled={running}
          className="rounded-sm bg-turf px-4 py-2 font-mono text-xs text-chalk transition-colors hover:bg-turf-bright disabled:cursor-not-allowed disabled:opacity-60"
        >
          {running ? "시뮬레이션 실행 중..." : "시뮬레이션 실행"}
        </button>
      </div>

      {error && <p className="mt-3 text-sm text-whistle">⚠️ {error}</p>}

      {result && (
        <div className="mt-3 rounded-sm border border-pitch-line bg-pitch-ink p-3 text-sm text-chalk-dim">
          최근 결과: {result.predictedScore.home} - {result.predictedScore.away} ({opponentLabel}) · 승률 {result.winProbability.win}%
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="ml-3 rounded-sm border border-pitch-line px-2 py-1 font-mono text-[11px] text-chalk transition-colors hover:border-turf-bright"
          >
            상세 보기
          </button>
        </div>
      )}

      {result && (
        <ResultModal
          isOpen={open}
          onClose={() => setOpen(false)}
          result={result}
        />
      )}
    </div>
  );
}
