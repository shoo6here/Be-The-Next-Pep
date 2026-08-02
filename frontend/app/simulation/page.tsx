"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSelectedTeamCode } from "@/lib/selected-team-client";
import { getTeamByCountryCode } from "@/lib/national-teams";
import {
  getTeamSimulationProfileByCountryCode,
  deriveTacticalSettingsFromStats,
  deriveEngineOptionsFromStats,
} from "@/lib/team-tactics";
import { getRosterByCountryCode } from "@/lib/team-rosters";
import { rosterToPlayers } from "@/lib/roster-to-player";
import { buildBestElevenLineup } from "@/lib/lineup-builder";
import {
  getMatchesByCountryCode,
  getTacticPresets,
  stageLabel,
  type MatchSummary,
  type TacticPresetOut,
} from "@/lib/match-history";
import LiveMatchBoard from "@/components/LiveMatchBoard";
import LivePollingBoard from "@/components/LivePollingBoard";
import { buildLivePlayerList, buildLiveBenchList } from "@/lib/live-match-api";
import type { FormationName, Player, TacticalSettings } from "@/types";

function scoreLine(m: MatchSummary, ourCode: string) {
  const isHome = m.homeCountryCode === ourCode;
  const us = isHome ? m.homeScore : m.awayScore;
  const opp = isHome ? m.awayScore : m.homeScore;
  const oppCode = isHome ? m.awayCountryCode : m.homeCountryCode;
  let line = `${ourCode} ${us} - ${opp} ${oppCode}`;
  if (m.wentToPenalties && m.penaltyHomeScore != null && m.penaltyAwayScore != null) {
    const usPk = isHome ? m.penaltyHomeScore : m.penaltyAwayScore;
    const oppPk = isHome ? m.penaltyAwayScore : m.penaltyHomeScore;
    line += ` (승부차기 ${usPk}-${oppPk})`;
  } else if (m.wentToExtraTime) {
    line += " (연장)";
  }
  return line;
}

export default function SimulationPage() {
  const [teamCode, setTeamCode] = useState<string | null>(null);
  const [teamName, setTeamName] = useState<string | null>(null);
  const [roster, setRoster] = useState<Player[]>([]);
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [presets, setPresets] = useState<TacticPresetOut[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<number | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [matchStarted, setMatchStarted] = useState(false);
  const [useLivePolling, setUseLivePolling] = useState(false);
  const [opponentRoster, setOpponentRoster] = useState<Player[]>([]);

  // 실시간 경기 중 전술 변경에 쓰이는 상태 (LiveMatchBoard가 갱신함)
  const [liveFormation, setLiveFormation] = useState<FormationName | null>(null);
  const [liveSettings, setLiveSettings] = useState<TacticalSettings | null>(null);

  useEffect(() => {
    const code = getSelectedTeamCode();
    if (!code) {
      setLoading(false);
      return;
    }
    setTeamCode(code);
    setTeamName(getTeamByCountryCode(code)?.koreanName ?? code);

    Promise.all([
      getMatchesByCountryCode(code),
      getTacticPresets(code),
      getRosterByCountryCode(code),
    ]).then(([matchList, presetList, rosterResult]) => {
      setMatches(matchList);
      setPresets(presetList);
      setRoster(rosterToPlayers(rosterResult.roster));
      setSelectedMatchId(matchList[0]?.id ?? null);
      setSelectedPresetId(presetList[0]?.id ?? null);
      setLoading(false);
    });
  }, []);

  const selectedMatch = matches.find((m) => m.id === selectedMatchId) ?? null;
  const selectedPreset = presets.find((p) => p.id === selectedPresetId) ?? null;
  const opponentCode = selectedMatch
    ? selectedMatch.homeCountryCode === teamCode
      ? selectedMatch.awayCountryCode
      : selectedMatch.homeCountryCode
    : null;

  const opponentProfile = opponentCode ? getTeamSimulationProfileByCountryCode(opponentCode) : null;
  // 상대 포메이션은 "AI 프로필"(team-tactics.ts)을 우선으로, 없으면 national-teams.ts의
  // 실제 baseFormation을 쓴다 — 어느 쪽이든 유저가 직접 고르지 않는다.
  const opponentFormation: FormationName =
    opponentProfile?.formation ??
    (getTeamByCountryCode(opponentCode ?? "")?.baseFormation as FormationName) ??
    "4-4-2";

  // 상대팀 로스터 로드 (있으면 실제 능력치로 대결 판정, 없으면 근사치 사용)
  useEffect(() => {
    if (!opponentCode) {
      setOpponentRoster([]);
      return;
    }
    getRosterByCountryCode(opponentCode).then((result) => {
      setOpponentRoster(result.hasData ? rosterToPlayers(result.roster) : []);
    });
  }, [opponentCode]);

  // 선택된 전술 프리셋(slotId -> playerId)을 실제 Player 객체 라인업으로 복원
  function buildLineupFromPreset(preset: TacticPresetOut): {
    lineup: Record<string, Player | null>;
    bench: Player[];
  } {
    const lineup: Record<string, Player | null> = {};
    const usedIds = new Set<string>();
    Object.entries(preset.lineup).forEach(([slotId, playerId]) => {
      const player = playerId ? roster.find((p) => p.id === playerId) ?? null : null;
      lineup[slotId] = player;
      if (player) usedIds.add(player.id);
    });
    const bench = roster.filter((p) => !usedIds.has(p.id));
    return { lineup, bench };
  }

  function handleStartMatch() {
    if (!selectedPreset) return;
    setLiveFormation(selectedPreset.formation);
    setLiveSettings(selectedPreset.settings);
    setMatchStarted(true);
  }

  const engineOptions = opponentProfile ? deriveEngineOptionsFromStats(opponentProfile.baseStats) : null;
  const opponentSettings = opponentProfile ? deriveTacticalSettingsFromStats(opponentProfile.baseStats) : null;
  const opponentLineup =
    opponentRoster.length > 0 ? buildBestElevenLineup(opponentRoster, opponentFormation) : undefined;

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <header>
        <p className="font-mono text-xs text-flare">2026 FIFA WORLD CUP · 시뮬레이션</p>
        <h1 className="mt-2 font-display text-3xl tracking-wideish text-chalk md:text-4xl">
          {teamName ? `${teamName} 리매치 시뮬레이션` : "리매치 시뮬레이션"}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-chalk-dim">
          실제로 치른 경기 중 하나를 골라서, 저장해둔 전술 중 하나로 다시 시뮬레이션해보세요.
        </p>
      </header>

      {!teamCode ? (
        <div className="tactic-panel mt-6 p-10 text-center text-sm text-chalk-dim">
          먼저 국가대표팀을 선택해주세요.
        </div>
      ) : loading ? (
        <div className="tactic-panel mt-6 p-10 text-center text-sm text-chalk-dim">불러오는 중...</div>
      ) : matchStarted && selectedPreset && liveFormation && liveSettings && opponentCode ? (
        <div className="mt-6">
          {useLivePolling && opponentLineup ? (
            <LivePollingBoard
              homePlayers={buildLivePlayerList(
                buildLineupFromPreset(selectedPreset).lineup,
                liveFormation,
                true
              )}
              awayPlayers={buildLivePlayerList(opponentLineup, opponentFormation, false)}
              homeBench={buildLiveBenchList(buildLineupFromPreset(selectedPreset).bench, true)}
              ourTeamLabel={teamName ?? teamCode}
              opponentTeamLabel={getTeamByCountryCode(opponentCode)?.koreanName ?? opponentCode}
            />
          ) : (
            <LiveMatchBoard
              ourFormation={liveFormation}
              initialLineup={buildLineupFromPreset(selectedPreset).lineup}
              initialBench={buildLineupFromPreset(selectedPreset).bench}
              settings={liveSettings}
              onSettingsChange={setLiveSettings}
              onFormationChange={setLiveFormation}
              ourTeamLabel={teamName ?? teamCode}
              opponentTeamLabel={getTeamByCountryCode(opponentCode)?.koreanName ?? opponentCode}
              opponentFormation={opponentFormation}
              opponentLinePosition={opponentSettings?.defensiveLine ?? 30}
              opponentLineGap={engineOptions?.lineGap ?? 50}
              opponentLineup={opponentLineup}
              initialPassFrequency={selectedPreset.passFrequency}
              initialTackleFrequency={selectedPreset.tackleFrequency}
            />
          )}
          {opponentLineup && (
            <button
              type="button"
              onClick={() => setUseLivePolling((v) => !v)}
              className="mt-3 mr-3 rounded-sm border border-pitch-line px-3 py-1.5 font-mono text-xs text-chalk-dim transition-colors hover:border-turf-bright hover:text-chalk"
            >
              {useLivePolling ? "← 기존 각본 시각화로 전환" : "⚡ 실시간 폴링 모드로 전환 (match_engine.py 직결)"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMatchStarted(false)}
            className="mt-4 font-mono text-xs text-chalk-dim underline hover:text-chalk"
          >
            ← 경기/전술 다시 선택
          </button>
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            {/* 실제 경기 선택 */}
            <div className="tactic-panel p-5">
              <h2 className="font-display text-sm tracking-wideish text-chalk">① 실제 경기 선택</h2>
              {matches.length === 0 ? (
                <p className="mt-4 text-sm text-chalk-dim">
                  이 팀의 저장된 실제 경기 기록이 아직 없습니다. (database/matches.xlsx 확인 필요)
                </p>
              ) : (
                <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
                  {matches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMatchId(m.id)}
                      className={`w-full rounded-sm border px-3 py-2 text-left text-sm transition-colors ${
                        selectedMatchId === m.id
                          ? "border-turf-bright bg-turf/10 text-chalk"
                          : "border-pitch-line bg-pitch-ink text-chalk-dim hover:border-turf-bright hover:text-chalk"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] text-chalk-dim">
                          {stageLabel(m.stage)} {m.groupName ? `· ${m.groupName}조` : ""}
                        </span>
                        <span className="font-mono text-[11px] text-chalk-dim">{m.matchDate ?? ""}</span>
                      </div>
                      <p className="mt-1 font-display text-base tracking-wideish">
                        {teamCode && scoreLine(m, teamCode)}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 전술 프리셋 선택 or 새로 짜기 */}
            <div className="tactic-panel p-5">
              <h2 className="font-display text-sm tracking-wideish text-chalk">② 전술 선택</h2>
              {presets.length === 0 ? (
                <div className="mt-4 text-sm text-chalk-dim">
                  저장된 전술이 아직 없습니다. 전술 보드에서 라인업을 짜고 저장해보세요.
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {presets.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPresetId(p.id)}
                      className={`w-full rounded-sm border px-3 py-2 text-left text-sm transition-colors ${
                        selectedPresetId === p.id
                          ? "border-turf-bright bg-turf/10 text-chalk"
                          : "border-pitch-line bg-pitch-ink text-chalk-dim hover:border-turf-bright hover:text-chalk"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span>{p.name}</span>
                        <span className="font-mono text-[11px] text-turf-bright">{p.formation}</span>
                      </div>
                      {p.note && <p className="mt-1 text-xs text-chalk-dim">{p.note}</p>}
                    </button>
                  ))}
                </div>
              )}

              <Link
                href={`/tactics${teamCode ? `?team=${teamCode}` : ""}`}
                className="mt-4 block rounded-sm border border-pitch-line px-3 py-2 text-center font-mono text-xs text-chalk-dim transition-colors hover:border-turf-bright hover:text-chalk"
              >
                전술 보드에서 새로 짜기 →
              </Link>
            </div>
          </div>

          {selectedMatch && selectedPreset && opponentCode && (
            <section className="tactic-panel mt-6 p-6">
              <h2 className="font-display text-sm tracking-wideish text-chalk">
                선택 완료 — 경기 시작 준비
              </h2>
              <p className="mt-2 text-sm text-chalk-dim">
                {stageLabel(selectedMatch.stage)} · {teamCode && scoreLine(selectedMatch, teamCode)} 경기를
                "{selectedPreset.name}" 전술로 다시 시뮬레이션합니다.
              </p>
              {opponentCode && (
                <div className="mt-3 rounded-sm border border-pitch-line bg-pitch-ink p-3 text-sm text-chalk-dim">
                  <p className="font-mono text-[11px] text-turf-bright">
                    상대팀 프로필 (AI가 자동 구성 — 직접 안 고름)
                  </p>
                  <p className="mt-1 text-chalk">
                    {getTeamByCountryCode(opponentCode)?.koreanName ?? opponentCode}
                    {opponentProfile ? ` · ${opponentFormation} · ${opponentProfile.coach} 감독` : ` · ${opponentFormation}`}
                  </p>
                  {opponentProfile?.tacticalTraits?.length ? (
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-chalk-dim">
                      {opponentProfile.tacticalTraits.map((trait) => (
                        <li key={trait}>{trait}</li>
                      ))}
                    </ul>
                  ) : null}
                  <p className="mt-2 font-mono text-[10px] text-chalk-dim">
                    {opponentRoster.length > 0
                      ? `실제 선수 능력치 ${opponentRoster.length}명 반영됨`
                      : "실제 명단 데이터 없음 — 능력치는 70 근사치로 대체됩니다"}
                  </p>
                </div>
              )}
              <button
                type="button"
                onClick={handleStartMatch}
                className="mt-4 w-full rounded-sm bg-turf px-4 py-3 font-display text-base tracking-wideish text-chalk transition-colors hover:bg-turf-bright"
              >
                경기 시작 (실시간 3분 시뮬레이션)
              </button>
            </section>
          )}
        </>
      )}
    </div>
  );
}
