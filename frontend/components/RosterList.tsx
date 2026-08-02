"use client";

import { useState } from "react";
import { sortByPosition, sortByNumber, type RosterEntry } from "@/lib/team-rosters";

interface RosterListProps {
  roster: RosterEntry[];
}

type SortMode = "position" | "number";

export default function RosterList({ roster }: RosterListProps) {
  const [sortMode, setSortMode] = useState<SortMode>("position");

  const sorted = sortMode === "position" ? sortByPosition(roster) : sortByNumber(roster);

  return (
    <div>
      <div className="mb-2 flex gap-1.5">
        <button
          onClick={() => setSortMode("position")}
          className={`rounded-sm px-2 py-1 font-mono text-[11px] transition-colors ${
            sortMode === "position"
              ? "bg-turf-bright text-pitch-ink"
              : "bg-pitch-ink text-chalk-dim hover:text-chalk"
          }`}
        >
          포지션순
        </button>
        <button
          onClick={() => setSortMode("number")}
          className={`rounded-sm px-2 py-1 font-mono text-[11px] transition-colors ${
            sortMode === "number"
              ? "bg-turf-bright text-pitch-ink"
              : "bg-pitch-ink text-chalk-dim hover:text-chalk"
          }`}
        >
          등번호순
        </button>
      </div>

      <div className="max-h-64 overflow-y-auto pr-1">
        <ul className="space-y-1">
          {sorted.map((p, i) => (
            <li
              key={`${p.name}-${i}`}
              className="flex items-center justify-between rounded-sm px-2 py-1.5 text-sm text-chalk hover:bg-turf-dim"
            >
              <span className="flex items-center gap-2">
                <span className="w-6 shrink-0 font-mono text-xs text-turf-bright">
                  {p.number ?? "-"}
                </span>
                {p.name}
              </span>
              <span className="font-mono text-xs text-chalk-dim">{p.position}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
