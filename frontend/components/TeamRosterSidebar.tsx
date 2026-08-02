import RadarChart from "./RadarChart";
import SelectTeamButton from "./SelectTeamButton";
import RosterList from "./RosterList";
import type { HexStats } from "@/types";
import type { RosterEntry } from "@/lib/team-rosters";

interface TeamRosterSidebarProps {
  countryCode: string;
  teamName: string;
  roster: RosterEntry[];
  hasRosterData: boolean;
  hexStats: HexStats;
}

export default function TeamRosterSidebar({
  countryCode,
  teamName,
  roster,
  hasRosterData,
  hexStats,
}: TeamRosterSidebarProps) {
  return (
    <aside className="tactic-panel flex h-fit w-full flex-col gap-4 p-5 lg:sticky lg:top-6 lg:w-80">
      <div>
        <p className="font-mono text-xs text-chalk-dim">{countryCode}</p>
        <h2 className="font-display text-xl tracking-wideish text-chalk">
          {teamName}
        </h2>
      </div>

      {/* 26인 명단 - 포지션순/등번호순 토글 가능 */}
      {hasRosterData ? (
        <RosterList roster={roster} />
      ) : (
        <div className="rounded-sm border border-dashed border-pitch-line px-3 py-6 text-center text-sm text-chalk-dim">
          선수단 데이터가 아직 없습니다.
          <br />
          <span className="font-mono text-xs text-chalk-dim/70">
            (schema.sql players 테이블에 미입력)
          </span>
        </div>
      )}

      {/* 팀 케미스트리 6각 지표 */}
      <div className="yard-divider pt-4">
        <h3 className="font-display text-sm tracking-wideish text-chalk">
          팀 케미스트리
        </h3>
        <div className="mx-auto mt-2 aspect-square max-w-[220px]">
          <RadarChart
            series={[{ label: teamName, values: hexStats, color: "#4C9A66" }]}
            size={220}
          />
        </div>
      </div>

      <SelectTeamButton countryCode={countryCode} teamName={teamName} />
    </aside>
  );
}
