import Link from "next/link";
import type { NationalTeamSummary } from "@/lib/national-teams";

interface TeamCardProps {
  team: NationalTeamSummary;
  isSelected: boolean;
  isLocked?: boolean;
}

export default function TeamCard({ team, isSelected, isLocked }: TeamCardProps) {
  return (
    <Link
      href={`/teams?team=${team.countryCode}`}
      scroll={false}
      className={`tactic-panel flex flex-col gap-1 p-3 transition-colors hover:border-turf-bright ${
        isSelected ? "border-turf-bright bg-turf-dim" : ""
      } ${isLocked ? "opacity-90" : ""}`}
    >
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] text-chalk-dim">{team.countryCode}</span>
        {isLocked ? (
          <span className="text-[11px] text-amber-300">🔒 DB 미입력</span>
        ) : null}
      </div>
      <span className="font-display text-sm tracking-wideish text-chalk">
        {team.koreanName}
      </span>
      <span className="font-mono text-[10px] text-chalk-dim/70">
        {isLocked ? "명단 미완료" : team.baseFormation}
      </span>
    </Link>
  );
}
