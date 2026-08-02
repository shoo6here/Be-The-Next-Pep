import WorldCupBackground from "@/components/WorldCupBackground";
import TeamCard from "@/components/TeamCard";
import TeamRosterSidebar from "@/components/TeamRosterSidebar";
import {
  GROUP_NAMES,
  getTeamsByGroup,
  getTeamByCountryCode,
  IMPORTED_TEAM_CODES,
} from "@/lib/national-teams";
import { getRosterByCountryCode } from "@/lib/team-rosters";
import { getTeamTacticsByCountryCode } from "@/lib/team-tactics";
import type { HexStats } from "@/types";

const DEFAULT_HEX: HexStats = { ATK: 50, BLD: 50, WID: 50, LEN: 50, DEF: 50, END: 50 };

export default async function TeamsPage({
  searchParams,
}: {
  searchParams: Promise<{ team?: string }>;
}) {
  const resolvedSearchParams = await searchParams;
  // If no team is selected in the query params, default to ARG so the
  // roster sidebar shows a real roster immediately.
  const selectedCode = resolvedSearchParams.team ?? "ARG";
  const selectedTeam = selectedCode ? getTeamByCountryCode(selectedCode) : null;

  const rosterData = selectedTeam
    ? await getRosterByCountryCode(selectedTeam.countryCode)
    : null;
  const hexStats = selectedTeam
    ? getTeamTacticsByCountryCode(selectedTeam.countryCode) ?? DEFAULT_HEX
    : DEFAULT_HEX;

  return (
    <div className="relative">
      <WorldCupBackground />

      <div className="mx-auto max-w-7xl px-6 py-10">
        <header className="text-center">
          <p className="font-mono text-xs text-flare">2026 FIFA WORLD CUP · 48 NATIONS</p>
          <h1 className="mt-2 font-display text-4xl tracking-wideish text-chalk md:text-5xl">
            NATIONAL TEAM SELECTION
          </h1>
          <p className="mt-2 text-sm text-chalk-dim">
            관리할 국가대표팀을 선택하세요. 카드를 클릭하면 우측에 26인 명단과 팀
            케미스트리가 표시됩니다.
          </p>
        </header>

        <div className="mt-8 flex flex-col gap-6 lg:flex-row lg:items-start">
          {/* 그룹별 카드 그리드 */}
          <div className="flex-1 space-y-8">
            {GROUP_NAMES.map((group) => (
              <section key={group}>
                <h2 className="mb-3 font-display text-lg tracking-wideish text-chalk">
                  GROUP {group}
                </h2>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {getTeamsByGroup(group).map((team) => (
                    <TeamCard
                      key={team.countryCode}
                      team={team}
                      isSelected={team.countryCode === selectedCode}
                      isLocked={!IMPORTED_TEAM_CODES.has(team.countryCode)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>

          {/* 우측 사이드바 */}
          {selectedTeam && rosterData ? (
            <TeamRosterSidebar
              countryCode={selectedTeam.countryCode}
              teamName={selectedTeam.koreanName}
              roster={rosterData.roster}
              hasRosterData={rosterData.hasData}
              hexStats={hexStats}
            />
          ) : (
            <aside className="tactic-panel flex h-fit w-full items-center justify-center p-8 text-center text-sm text-chalk-dim lg:sticky lg:top-6 lg:w-80">
              왼쪽에서 국가대표팀 카드를 클릭하면
              <br />
              26인 명단과 팀 케미스트리가 여기 표시됩니다.
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
