"use client";

import { useEffect, useRef, useState } from "react";
import {
  startLiveMatch,
  tickLiveMatch,
  endLiveMatch,
  substituteLivePlayer,
  engineToScreenPos,
  type LivePlayerIn,
  type MatchSnapshot,
} from "@/lib/live-match-api";

interface LivePollingBoardProps {
  homePlayers: LivePlayerIn[];
  awayPlayers: LivePlayerIn[];
  homeBench?: LivePlayerIn[];
  ourTeamLabel: string;
  opponentTeamLabel: string;
  /** 폴링 주기(ms). 너무 짧으면 백엔드 부하, 너무 길면 뚝뚝 끊겨 보인다. 기본 400ms. */
  tickIntervalMs?: number;
}

const MAX_SUB_WINDOWS = 3;
const MAX_SUB_PLAYERS = 5;

/** 필드 마킹(하프라인/센터서클/페널티박스/6야드박스/골대). engineToScreenPos와
 *  같은 좌표계(percent)로 직접 계산해서 겹치지 않게 맞춘다. */
function PitchMarkings() {
  return (
    <>
      {/* 하프라인 */}
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-chalk/30" />
      {/* 센터서클 + 센터마크 */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-[17.4%] w-[17.4%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-chalk/30" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-chalk/30" />
      {/* 상단 페널티박스 (AWAY 골문) */}
      <div className="pointer-events-none absolute left-[20.35%] top-0 h-[15.71%] w-[59.3%] border border-t-0 border-chalk/30" />
      <div className="pointer-events-none absolute left-[36.53%] top-0 h-[5.24%] w-[26.94%] border border-t-0 border-chalk/30" />
      {/* 하단 페널티박스 (HOME 골문) */}
      <div className="pointer-events-none absolute bottom-0 left-[20.35%] h-[15.71%] w-[59.3%] border border-b-0 border-chalk/30" />
      <div className="pointer-events-none absolute bottom-0 left-[36.53%] h-[5.24%] w-[26.94%] border border-b-0 border-chalk/30" />
      {/* 골대 */}
      <div className="pointer-events-none absolute -top-1 left-[45.6%] h-1 w-[8.8%] border border-chalk/50" />
      <div className="pointer-events-none absolute -bottom-1 left-[45.6%] h-1 w-[8.8%] border border-chalk/50" />
      {/* 필드 바깥 테두리 */}
      <div className="pointer-events-none absolute inset-0 border border-chalk/30" />
    </>
  );
}

/**
 * match_engine.py를 실제로 폴링해서 그리는 실시간 보드.
 * TacticalAnimationBoard(각본 기반 CSS 애니메이션)와는 완전히 별개의, 훨씬 단순한 렌더러다.
 * 화려한 보간은 안 쓰고 CSS transition(0.3~0.4초)만 걸어서, 폴링 간격만큼만 부드럽게 이어붙인다.
 */
export default function LivePollingBoard({
  homePlayers,
  awayPlayers,
  homeBench = [],
  ourTeamLabel,
  opponentTeamLabel,
  tickIntervalMs = 400,
}: LivePollingBoardProps) {
  const [matchId, setMatchId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<MatchSnapshot | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matchStats, setMatchStats] = useState<Record<string, { home: number; away: number }> | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── 벤치/교체 상태 ──
  const [bench, setBench] = useState<LivePlayerIn[]>(homeBench);
  const [subWindowsUsed, setSubWindowsUsed] = useState(0);
  const [subPlayersUsed, setSubPlayersUsed] = useState(0);
  const [subOutId, setSubOutId] = useState<string>("");
  const [subInId, setSubInId] = useState<string>("");
  const [subFlash, setSubFlash] = useState<string | null>(null);

  async function handleStart() {
    setError(null);
    try {
      const data = await startLiveMatch(homePlayers, awayPlayers, homeBench, []);
      setMatchId(data.matchId);
      setSnapshot(data.snapshot);
      setMatchStats(data.stats as Record<string, { home: number; away: number }>);
      setRunning(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "경기 시작 실패");
    }
  }

  function handlePause() {
    setRunning(false);
  }
  function handleResume() {
    setRunning(true);
  }

  async function handleSubstitute() {
    if (!matchId || !subOutId || !subInId) return;
    if (subWindowsUsed >= MAX_SUB_WINDOWS) {
      setSubFlash("⚠️ 교체 기회(3회)를 모두 사용했습니다.");
      return;
    }
    if (subPlayersUsed >= MAX_SUB_PLAYERS) {
      setSubFlash("⚠️ 교체 가능 인원(5명)을 모두 사용했습니다.");
      return;
    }
    try {
      const result = await substituteLivePlayer(matchId, "home", subOutId, subInId);
      setBench((prev) => prev.filter((p) => p.id !== subInId));
      setSubWindowsUsed((w) => w + 1);
      setSubPlayersUsed((n) => n + 1);
      setSubFlash(`🔁 ${result.outName} → ${result.inName} 교체 완료`);
      setSubOutId("");
      setSubInId("");
    } catch (e) {
      setSubFlash(e instanceof Error ? e.message : "교체 실패");
    }
  }

  useEffect(() => {
    if (!running || !matchId) return;
    intervalRef.current = setInterval(async () => {
      try {
        const data = await tickLiveMatch(matchId);
        setSnapshot(data.snapshot);
        setMatchStats(data.stats as Record<string, { home: number; away: number }>);
        if (data.events.length > 0) {
          setEvents((prev) => [...data.events, ...prev].slice(0, 40));
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "폴링 실패");
        setRunning(false);
      }
    }, tickIntervalMs);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [running, matchId, tickIntervalMs]);

  useEffect(() => {
    return () => {
      if (matchId) endLiveMatch(matchId).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  const ballPos = snapshot ? engineToScreenPos(snapshot.ball.x, snapshot.ball.y) : null;
  const homeOnField = snapshot ? snapshot.players.filter((p) => p.team === "HOME") : [];

  return (
    <div className="tactic-panel p-4">
      {error && (
        <p className="mb-2 font-mono text-xs text-whistle">
          ⚠️ {error} — backend에 <code>live_match_router</code>가 등록됐는지, uvicorn이 켜져 있는지
          확인하세요.
        </p>
      )}

      {!snapshot ? (
        <div className="py-10 text-center">
          <p className="mb-4 text-sm text-chalk-dim">
            match_engine.py를 실시간으로 폴링하는 진짜 백엔드 연동 보드입니다.
          </p>
          <button
            type="button"
            onClick={handleStart}
            className="rounded-sm bg-turf px-6 py-3 font-display text-base tracking-wideish text-chalk transition-colors hover:bg-turf-bright"
          >
            킥오프 (실시간 폴링 시작)
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pitch-line pb-4">
            <div className="font-display text-2xl tracking-wideish text-chalk">
              {ourTeamLabel} <span className="text-turf-bright">{snapshot.score.home}</span> -{" "}
              <span className="text-whistle">{snapshot.score.away}</span> {opponentTeamLabel}
            </div>
            <div className="flex items-center gap-3 font-mono text-xs text-chalk-dim">
              <span>{snapshot.half}반전</span>
              <span className="text-turf-bright">{snapshot.state}</span>
              <button
                type="button"
                onClick={running ? handlePause : handleResume}
                className="rounded-sm border border-pitch-line px-2 py-1 transition-colors hover:border-turf-bright hover:text-chalk"
              >
                {running ? "⏸ 정지" : "▶ 재개"}
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[220px_1fr]">
            {/* 좌측 통계 패널 — 백엔드가 이미 계산해준 MatchStats를 그대로 표시 */}
            <div className="rounded-sm border border-pitch-line bg-pitch-ink/60 p-4">
              <h3 className="mb-3 font-display text-sm tracking-wideish text-chalk">주요 통계</h3>
              <div className="space-y-2 font-mono text-xs">
                {matchStats &&
                  (
                    [
                      ["점유율", "possession", "%"],
                      ["슈팅", "shots", ""],
                      ["유효슈팅", "shotsOnTarget", ""],
                      ["빅찬스", "bigChances", ""],
                      ["태클", "tackles", ""],
                      ["파울", "fouls", ""],
                      ["옐로카드", "yellowCards", ""],
                      ["레드카드", "redCards", ""],
                    ] as [string, string, string][]
                  ).map(([label, key, unit]) => {
                    const row = matchStats[key];
                    if (!row) return null;
                    return (
                      <div key={key} className="flex items-center justify-between text-chalk-dim">
                        <span className="text-turf-bright">
                          {row.home}
                          {unit}
                        </span>
                        <span>{label}</span>
                        <span className="text-whistle">
                          {row.away}
                          {unit}
                        </span>
                      </div>
                    );
                  })}
              </div>

              {homeBench.length > 0 && (
                <div className="mt-4 border-t border-pitch-line pt-3 font-mono text-xs text-chalk-dim">
                  <p className="mb-1 text-chalk">선수 교체</p>
                  <p>
                    기회 <span className="text-turf-bright">{subWindowsUsed}/{MAX_SUB_WINDOWS}</span> · 인원{" "}
                    <span className="text-turf-bright">{subPlayersUsed}/{MAX_SUB_PLAYERS}</span>
                  </p>
                  {!running && (
                    <div className="mt-2 space-y-2">
                      <select
                        value={subOutId}
                        onChange={(e) => setSubOutId(e.target.value)}
                        className="w-full rounded-sm border border-pitch-line bg-pitch-ink px-1 py-1 text-chalk"
                      >
                        <option value="">교체 아웃(선발)</option>
                        {homeOnField
                          .filter((p) => !p.is_gk)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.number}. {p.name}
                            </option>
                          ))}
                      </select>
                      <select
                        value={subInId}
                        onChange={(e) => setSubInId(e.target.value)}
                        className="w-full rounded-sm border border-pitch-line bg-pitch-ink px-1 py-1 text-chalk"
                      >
                        <option value="">교체 인(벤치)</option>
                        {bench.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.number}. {p.name} ({p.role})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleSubstitute}
                        disabled={!subOutId || !subInId}
                        className="w-full rounded-sm bg-turf px-2 py-1 text-chalk transition-colors hover:bg-turf-bright disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        교체 확정
                      </button>
                      {subFlash && <p className="text-[10px] text-flare">{subFlash}</p>}
                    </div>
                  )}
                  {running && <p className="mt-1 text-[10px]">⏸ 정지 상태에서만 교체할 수 있습니다.</p>}
                </div>
              )}
            </div>

            {/* 필드 */}
            <div className="relative aspect-[68/105] w-full overflow-hidden rounded-sm bg-turf-dim">
              <PitchMarkings />
              {snapshot.players.map((p) => {
                const pos = engineToScreenPos(p.x, p.y);
                const isHome = p.team === "HOME";
                return (
                  <div
                    key={p.id}
                    className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-all ease-linear"
                    style={{ left: `${pos.x}%`, top: `${pos.y}%`, transitionDuration: `${tickIntervalMs}ms` }}
                  >
                    <div
                      className={`flex h-6 w-6 items-center justify-center rounded-full border-2 text-[9px] font-semibold text-chalk ${
                        p.is_gk
                          ? "border-flare bg-flare/70"
                          : isHome
                          ? "border-turf-bright bg-turf"
                          : "border-whistle bg-whistle-dim"
                      }`}
                    >
                      {p.number}
                    </div>
                  </div>
                );
              })}
              {ballPos && (
                <div
                  className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-flare shadow-[0_0_8px_2px_rgba(226,165,77,0.6)] transition-all ease-linear"
                  style={{ left: `${ballPos.x}%`, top: `${ballPos.y}%`, transitionDuration: `${tickIntervalMs}ms` }}
                />
              )}
            </div>
          </div>

          {events.length > 0 && (
            <div className="mt-3 max-h-40 space-y-0.5 overflow-y-auto rounded-sm bg-pitch-ink/60 p-3 font-mono text-xs text-chalk-dim">
              {events.map((e, i) => (
                <p key={i}>{e}</p>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
