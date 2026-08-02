"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  getRosterByCountryCode,
  sortByNumber,
  type RosterEntry,
} from "@/lib/team-rosters";
import { getSelectedTeamCode } from "@/lib/selected-team-client";
import { getTeamByCountryCode } from "@/lib/national-teams";
import PlayerDetailCard from "@/components/PlayerDetailCard";

export default function SquadPage() {
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [teamName, setTeamName] = useState<string | null>(null);
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [hasData, setHasData] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const stored = getSelectedTeamCode();
    if (!stored) return;
    setSelectedCode(stored);
    setTeamName(getTeamByCountryCode(stored)?.koreanName ?? null);

    getRosterByCountryCode(stored).then((result) => {
      const sorted = sortByNumber(result.roster);
      setRoster(sorted);
      setHasData(result.hasData);
      setSelectedIndex(0);
    });
  }, []);

  const selectedPlayer = roster[selectedIndex] ?? null;

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      {/* 헤더 */}
      <div className="tactic-panel flex items-center justify-between gap-6 p-6">
        <div className="border-l-4 border-turf-bright pl-4">
          <p className="font-mono text-xs text-chalk-dim">SQUAD ANALYSIS</p>
          <h1 className="mt-1 font-display text-3xl tracking-wideish text-chalk md:text-4xl">
            선수단 분석 및 스쿼드 매니지먼트
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-chalk-dim">
            선택한 대표팀의 26인 명단을 기반으로 선수별 장점/단점을 분석하고,
            현재 라인업에 어울리는 전술 스탯을 확인하세요.
          </p>
        </div>
        <div className="flex shrink-0 items-start gap-4">
          {teamName && (
            <div className="text-right">
              <p className="font-mono text-[11px] text-chalk-dim">CURRENT TEAM</p>
              <p className="mt-1 font-display text-lg tracking-wideish text-chalk">
                {teamName}
              </p>
            </div>
          )}
          <Link
            href="/simulation"
            className="rounded-sm bg-turf px-3 py-1.5 text-center font-mono text-xs text-chalk transition-colors hover:bg-turf-bright"
          >
            다음 →
          </Link>
        </div>
      </div>

      {!selectedCode ? (
        <div className="tactic-panel mt-6 p-10 text-center text-sm text-chalk-dim">
          먼저 국가대표팀 선택 페이지로 돌아가서 대표팀을 선택해주세요.
        </div>
      ) : !hasData ? (
        <div className="tactic-panel mt-6 p-10 text-center text-sm text-chalk-dim">
          {teamName ?? selectedCode} 팀의 선수단 데이터가 아직 없습니다.
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start">
          {/* 명단 테이블 */}
          <div className="tactic-panel flex-1 overflow-x-auto p-4">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-pitch-line text-left font-mono text-xs text-chalk-dim">
                  <th className="px-3 py-2">등번호</th>
                  <th className="px-3 py-2">이름</th>
                  <th className="px-3 py-2">포지션</th>
                  <th className="px-3 py-2">나이</th>
                  <th className="px-3 py-2">소속팀</th>
                  <th className="px-2 py-2 text-center">PAC</th>
                  <th className="px-2 py-2 text-center">SHO</th>
                  <th className="px-2 py-2 text-center">PAS</th>
                  <th className="px-2 py-2 text-center">DRI</th>
                  <th className="px-2 py-2 text-center">DEF</th>
                  <th className="px-2 py-2 text-center">PHY</th>
                </tr>
              </thead>
              <tbody>
                {roster.map((player, i) => (
                  <tr
                    key={`${player.number}-${player.name}-${i}`}
                    onClick={() => setSelectedIndex(i)}
                    className={`cursor-pointer border-b border-pitch-line/60 transition-colors ${
                      i === selectedIndex
                        ? "bg-turf-dim"
                        : "hover:bg-pitch-panel"
                    }`}
                  >
                    <td className="px-3 py-2 font-mono text-turf-bright">
                      {player.number ?? "-"}
                    </td>
                    <td className="px-3 py-2 text-chalk">{player.name}</td>
                    <td className="px-3 py-2 font-mono text-xs text-chalk-dim">
                      {player.position}
                    </td>
                    <td className="px-3 py-2 text-chalk-dim">{player.age ?? "-"}</td>
                    <td className="px-3 py-2 text-chalk-dim">{player.club ?? "-"}</td>
                    <td className="px-2 py-2 text-center text-chalk-dim">{player.pac ?? "-"}</td>
                    <td className="px-2 py-2 text-center text-chalk-dim">{player.sho ?? "-"}</td>
                    <td className="px-2 py-2 text-center text-chalk-dim">{player.pas ?? "-"}</td>
                    <td className="px-2 py-2 text-center text-chalk-dim">{player.dri ?? "-"}</td>
                    <td className="px-2 py-2 text-center text-chalk-dim">{player.def ?? "-"}</td>
                    <td className="px-2 py-2 text-center text-chalk-dim">{player.phy ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 우측 선수 상세 패널 */}
          <div className="w-full shrink-0 lg:sticky lg:top-6 lg:w-80">
            {selectedPlayer ? (
              <PlayerDetailCard player={selectedPlayer} />
            ) : (
              <div className="tactic-panel p-5 text-sm text-chalk-dim">
                선수를 선택하면 상세 분석이 표시됩니다.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
