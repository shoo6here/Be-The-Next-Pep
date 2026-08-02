"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getRosterByCountryCode } from "@/lib/team-rosters";
import { rosterToPlayers } from "@/lib/roster-to-player";
import { getSelectedTeamCode } from "@/lib/selected-team-client";
import { getTeamByCountryCode } from "@/lib/national-teams";
import PitchBoard from "@/components/PitchBoard";
import TacticalAnimationBoard from "@/components/TacticalAnimationBoard";
import TacticalSlider, { TACTICAL_SLIDER_DEFS } from "@/components/TacticalSlider";
import { FORMATION_PRESETS } from "@/lib/sample-data";
import { buildBestElevenLineup } from "@/lib/lineup-builder";
import { calculateHexStats, averagePlayerAttributes } from "@/lib/tactics-utils";
import { saveTacticPreset } from "@/lib/match-history";
import { DEFAULT_TACTICAL_SETTINGS } from "@/types";
import type { FormationName, HexStats, Player, TacticalSettings } from "@/types";

export default function TacticsPage() {
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [teamName, setTeamName] = useState<string | null>(null);
  const [roster, setRoster] = useState<Player[]>([]);
  const [hasData, setHasData] = useState(false);
  const [tacticalSettings, setTacticalSettings] = useState<TacticalSettings>(DEFAULT_TACTICAL_SETTINGS);
  const [formation, setFormation] = useState<FormationName>("4-3-3");
  const [lineup, setLineup] = useState<Record<string, Player | null>>({});
  // ① 라인업 구성(PitchBoard) / ② 전술 시각화(TacticalAnimationBoard) 탭 전환
  const [boardView, setBoardView] = useState<"lineup" | "visual">("lineup");

  useEffect(() => {
    const stored = getSelectedTeamCode();
    if (!stored) return;
    setSelectedCode(stored);
    const team = getTeamByCountryCode(stored);
    setTeamName(team?.koreanName ?? null);
    setFormation((team?.baseFormation ?? "4-3-3") as FormationName);

    getRosterByCountryCode(stored).then((result) => {
      const players = rosterToPlayers(result.roster);
      setRoster(players);
      setHasData(result.hasData);
      if (players.length) {
        const initialLineup = buildBestElevenLineup(players, (team?.baseFormation ?? "4-3-3") as FormationName);
        setLineup(initialLineup);
      }
    });
  }, []);

  const currentHex: HexStats = useMemo(() => {
    if (!roster.length) {
      return calculateHexStats(averagePlayerAttributes([]), DEFAULT_TACTICAL_SETTINGS);
    }
    const lineupPlayers = Object.values(lineup).filter(Boolean) as Player[];
    const relevant = lineupPlayers.length ? lineupPlayers : roster.slice(0, 11);
    return calculateHexStats(averagePlayerAttributes(relevant), tacticalSettings);
  }, [lineup, roster, tacticalSettings]);

  const initialBench = useMemo(() => {
    const starterIds = new Set(
      Object.values(lineup)
        .filter((player): player is Player => player !== null)
        .map((player) => player.id)
    );
    return roster.filter((player) => !starterIds.has(player.id));
  }, [lineup, roster]);

  // ── 전술 저장 ──
  const [tacticName, setTacticName] = useState("");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [savedPassFrequency, setSavedPassFrequency] = useState(50);
  const [savedTackleFrequency, setSavedTackleFrequency] = useState(50);

  async function handleSaveTactic() {
    if (!selectedCode || !tacticName.trim()) return;
    setSaveStatus("saving");
    // Record<string, Player|null> -> Record<string, string|null> (선수 id만 저장)
    const lineupIds: Record<string, string | null> = {};
    Object.entries(lineup).forEach(([slotId, player]) => {
      lineupIds[slotId] = player?.id ?? null;
    });

    const saved = await saveTacticPreset(selectedCode, {
      name: tacticName.trim(),
      formation,
      lineup: lineupIds,
      settings: tacticalSettings,
      stats: currentHex,
      passFrequency: savedPassFrequency,
      tackleFrequency: savedTackleFrequency,
    });

    if (saved) {
      setSaveStatus("saved");
      setTacticName("");
      setTimeout(() => setSaveStatus("idle"), 2000);
    } else {
      setSaveStatus("error");
    }
  }

  return (
    <div className="relative">
      <div className="mx-auto max-w-7xl px-6 py-10">
        <div className="mb-8 rounded-sm border border-pitch-line bg-pitch-ink/80 p-6">
          <p className="font-mono text-xs text-chalk-dim">TACTICAL BOARD</p>
          <h1 className="mt-2 font-display text-4xl tracking-wideish text-chalk md:text-5xl">
            전술 보드 및 라인업 구성
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-chalk-dim">
            드래그 앤 드롭으로 선발/벤치를 조정하고, 전술 슬라이더를 바꾸면서
            팀 전술 지표 변화를 바로 확인하세요.
          </p>
        </div>

        {!selectedCode ? (
          <div className="tactic-panel p-8 text-center text-chalk-dim">
            먼저 팀 선택 페이지로 돌아가서 대표팀을 선택해주세요.
          </div>
        ) : hasData ? (
          <>
            <div className="mb-6 flex items-center justify-between gap-4 rounded-sm border border-pitch-line bg-pitch-ink/80 p-4 text-sm text-chalk">
              <div>
                <span className="font-mono text-[11px] uppercase tracking-[0.3em] text-turf-bright">
                  Current Team
                </span>
                <p className="mt-2 text-lg font-semibold text-chalk">
                  {teamName ?? selectedCode}
                </p>
              </div>
              <Link
                href="/simulation"
                className="rounded-sm bg-turf px-4 py-2 font-display text-sm tracking-wideish text-chalk transition-colors hover:bg-turf-bright"
              >
                시뮬레이션 진행 →
              </Link>
            </div>
            <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
              <div className="space-y-6">
                <div className="tactic-panel p-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="font-mono text-xs text-chalk-dim">SELECTED TEAM</p>
                      <h2 className="font-display text-2xl tracking-wideish text-chalk">
                        {teamName ?? selectedCode}
                      </h2>
                      <p className="mt-2 text-sm text-chalk-dim">
                        기본 포메이션: {formation}
                      </p>
                    </div>
                    <div className="rounded-sm bg-pitch-ink px-3 py-2 text-right text-sm text-chalk-dim">
                      {hasData ? "데이터 로드 완료" : "로딩 또는 없음"}
                    </div>
                  </div>
                </div>

                <div className="tactic-panel p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm tracking-wideish text-chalk">
                      라인업 전환 및 교체
                    </h3>
                    {/* ① / ② 탭 전환 버튼 */}
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBoardView("lineup")}
                        className={`rounded-sm px-3 py-1 font-mono text-[11px] transition-colors ${
                          boardView === "lineup"
                            ? "bg-turf-bright text-pitch-ink"
                            : "bg-pitch-ink text-chalk-dim hover:text-chalk"
                        }`}
                      >
                        ① 라인업 구성
                      </button>
                      <button
                        type="button"
                        onClick={() => setBoardView("visual")}
                        className={`rounded-sm px-3 py-1 font-mono text-[11px] transition-colors ${
                          boardView === "visual"
                            ? "bg-turf-bright text-pitch-ink"
                            : "bg-pitch-ink text-chalk-dim hover:text-chalk"
                        }`}
                      >
                        ② 전술 시각화
                      </button>
                    </div>
                  </div>

                  {hasData ? (
                    boardView === "lineup" ? (
                      <PitchBoard
                        initialFormation={formation}
                        initialLineup={lineup}
                        initialBench={initialBench}
                        onChange={(nextLineup, nextFormation) => {
                          setLineup(nextLineup);
                          setFormation(nextFormation);
                        }}
                      />
                    ) : (
                      <div className="mt-4">
                        <TacticalAnimationBoard
                          ourFormation={formation}
                          settings={tacticalSettings}
                        />
                      </div>
                    )
                  ) : (
                    <div className="mt-4 rounded-sm border border-dashed border-pitch-line px-4 py-8 text-center text-sm text-chalk-dim">
                      선수단 데이터가 없습니다. backend가 roster API를 반환하는지 확인하세요.
                    </div>
                  )}
                </div>
              </div>

              <aside className="space-y-6 lg:col-span-1">
                <div className="tactic-panel p-5">
                  <h3 className="font-display text-sm tracking-wideish text-chalk">
                    전술 슬라이더
                  </h3>
                  <div className="mt-4 space-y-4">
                    {TACTICAL_SLIDER_DEFS.map((slider) => (
                      <TacticalSlider
                        key={slider.key}
                        label={slider.label}
                        description={slider.description}
                        value={tacticalSettings[slider.key]}
                        onChange={(next) =>
                          setTacticalSettings((current) => ({
                            ...current,
                            [slider.key]: next,
                          }))
                        }
                      />
                    ))}
                  </div>
                </div>

                <div className="tactic-panel p-5">
                  <h3 className="font-display text-sm tracking-wideish text-chalk">
                    예상 팀 전력
                  </h3>
                  <div className="mt-4 grid gap-3 text-sm text-chalk-dim">
                    <div className="flex items-center justify-between border-b border-pitch-line pb-2">
                      <span>공격</span>
                      <span>{currentHex.ATK}</span>
                    </div>
                    <div className="flex items-center justify-between border-b border-pitch-line pb-2">
                      <span>빌드업</span>
                      <span>{currentHex.BLD}</span>
                    </div>
                    <div className="flex items-center justify-between border-b border-pitch-line pb-2">
                      <span>폭</span>
                      <span>{currentHex.WID}</span>
                    </div>
                    <div className="flex items-center justify-between border-b border-pitch-line pb-2">
                      <span>수비 간격</span>
                      <span>{currentHex.LEN}</span>
                    </div>
                    <div className="flex items-center justify-between border-b border-pitch-line pb-2">
                      <span>수비</span>
                      <span>{currentHex.DEF}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>슈팅 효율</span>
                      <span>{currentHex.END}</span>
                    </div>
                  </div>
                  <div className="mt-4 rounded-sm bg-pitch-ink/80 p-4 text-sm text-chalk-dim">
                    선발 라인업과 전술 슬라이더가 결합되어 팀 케미스트리 지표가
                    실시간으로 변합니다.
                  </div>
                </div>

                <div className="tactic-panel p-5">
                  <h3 className="font-display text-sm tracking-wideish text-chalk">전술 저장</h3>
                  <p className="mt-2 text-xs text-chalk-dim">
                    지금 라인업·포메이션·슬라이더 값을 이름 붙여서 저장합니다. 나중에 시뮬레이션
                    페이지에서 골라 쓸 수 있습니다.
                  </p>
                  <input
                    type="text"
                    value={tacticName}
                    onChange={(e) => setTacticName(e.target.value)}
                    placeholder="예: 남아공전 대비 - 하이프레스"
                    className="mt-3 w-full rounded-sm border border-pitch-line bg-pitch-ink px-3 py-2 text-sm text-chalk placeholder:text-chalk-dim/50"
                  />
                  <div className="mt-3 space-y-3">
                    <div>
                      <label className="flex justify-between font-mono text-[11px] text-chalk-dim">
                        <span>패스 빈도 (실시간 경기용)</span>
                        <span className="text-turf-bright">{savedPassFrequency}</span>
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={savedPassFrequency}
                        onChange={(e) => setSavedPassFrequency(Number(e.target.value))}
                        className="tactical-range mt-1 w-full"
                      />
                    </div>
                    <div>
                      <label className="flex justify-between font-mono text-[11px] text-chalk-dim">
                        <span>강한 태클(파울) 빈도 (실시간 경기용)</span>
                        <span className="text-turf-bright">{savedTackleFrequency}</span>
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={savedTackleFrequency}
                        onChange={(e) => setSavedTackleFrequency(Number(e.target.value))}
                        className="tactical-range mt-1 w-full"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveTactic}
                    disabled={!tacticName.trim() || saveStatus === "saving"}
                    className="mt-3 w-full rounded-sm bg-turf px-4 py-2 font-display text-sm tracking-wideish text-chalk transition-colors hover:bg-turf-bright disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {saveStatus === "saving" ? "저장 중..." : "전술 저장"}
                  </button>
                  {saveStatus === "saved" && (
                    <p className="mt-2 font-mono text-xs text-turf-bright">✓ 저장 완료</p>
                  )}
                  {saveStatus === "error" && (
                    <p className="mt-2 font-mono text-xs text-whistle">
                      ⚠️ 저장 실패 — backend가 켜져 있는지 확인하세요.
                    </p>
                  )}
                </div>
              </aside>
            </div>
          </>
        ) : (
          <div className="tactic-panel p-8 text-center text-sm text-chalk-dim">
            {teamName ? `${teamName} 팀을 선택했지만 선수단 데이터가 아직 로드되지 않았습니다.` : "선택된 팀 정보가 없습니다."}
            <br />
            데이터 업로드가 완료될 때까지 기다리거나 다른 팀을 선택해주세요.
          </div>
        )}
      </div>
    </div>
  );
}
