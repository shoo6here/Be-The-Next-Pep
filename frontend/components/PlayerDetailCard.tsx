import RadarChart from "./RadarChart";
import { playerStatAxes, PLAYER_STAT_AXES, type RosterEntry } from "@/lib/team-rosters";

interface PlayerDetailCardProps {
  player: RosterEntry;
}

function calcOverall(p: RosterEntry): number {
  // squad.xlsx의 OVR 값을 그대로 쓰는 게 우선이고, 그게 없을 때만
  // 6개 능력치 평균으로 임시 계산한다 (fallback).
  if (p.overall !== null) return p.overall;
  const stats = [p.pac, p.sho, p.pas, p.dri, p.def, p.phy].filter(
    (v): v is number => v !== null
  );
  if (stats.length === 0) return 0;
  return Math.round(stats.reduce((a, b) => a + b, 0) / stats.length);
}

export default function PlayerDetailCard({ player }: PlayerDetailCardProps) {
  const overall = calcOverall(player);

  return (
    <div className="tactic-panel p-5">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-mono text-xs text-chalk-dim">
            #{player.number ?? "--"} · {player.position}
          </p>
          <h3 className="mt-1 font-display text-xl tracking-wideish text-chalk">
            {player.name}
          </h3>
          {player.club && (
            <p className="mt-1 text-xs text-chalk-dim">
              {player.club}
              {player.age ? ` · ${player.age}세` : ""}
            </p>
          )}
        </div>
        <div className="text-right">
          <p className="font-mono text-[11px] text-chalk-dim">OVR</p>
          <p className="font-display text-3xl text-turf-bright">{overall}</p>
        </div>
      </div>

      {(player.height || player.weight) && (
        <div className="mt-4 flex justify-center gap-6 font-mono text-xs text-chalk-dim">
          {player.height && (
            <span>
              신장 <span className="text-chalk">{player.height}cm</span>
            </span>
          )}
          {player.weight && (
            <span>
              몸무게 <span className="text-chalk">{player.weight}kg</span>
            </span>
          )}
        </div>
      )}

      <div className="mx-auto mt-4 aspect-square max-w-[260px]">
        <RadarChart
          axes={PLAYER_STAT_AXES}
          series={[{ label: player.name, values: playerStatAxes(player), color: "#4C9A66" }]}
          size={260}
        />
      </div>

      <div className="yard-divider mt-5 pt-4">
        <h4 className="font-display text-sm tracking-wideish text-chalk">
          선수 장/단점 분석
        </h4>

        <div className="mt-3">
          <p className="font-mono text-[11px] text-turf-bright">(장점)</p>
          {player.strengths.length > 0 ? (
            <ul className="mt-1.5 space-y-1">
              {player.strengths.map((s) => (
                <li key={s} className="flex items-start gap-1.5 text-sm text-chalk">
                  <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-turf-bright" />
                  {s}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-sm text-chalk-dim">분석된 장점이 없습니다.</p>
          )}
        </div>

        <div className="mt-4">
          <p className="font-mono text-[11px] text-whistle">(단점)</p>
          {player.weaknesses.length > 0 ? (
            <ul className="mt-1.5 space-y-1">
              {player.weaknesses.map((w) => (
                <li key={w} className="flex items-start gap-1.5 text-sm text-chalk">
                  <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-whistle" />
                  {w}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-sm text-chalk-dim">분석된 단점이 없습니다.</p>
          )}
        </div>
      </div>
    </div>
  );
}
