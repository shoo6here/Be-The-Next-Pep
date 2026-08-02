"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormationName, Player, PositionSlot } from "@/types";
import { FORMATION_PRESETS, SAMPLE_STARTERS, SAMPLE_BENCH } from "@/lib/sample-data";
import { detectFormationLabel } from "@/lib/formation-detect";

type Lineup = Record<string, Player | null>;

interface PitchBoardProps {
  initialFormation?: FormationName;
  initialLineup?: Lineup;
  initialBench?: Player[];
  onChange?: (lineup: Lineup, formation: FormationName) => void;
}

function normalizePosition(position: Player["position"]): "GK" | "FB" | "DF" | "MF" | "AMF" | "FW" {
  if (position === "GK") return "GK";
  if (["FB", "LB", "RB"].includes(position)) return "FB";
  if (position === "DF" || position === "CB") return "DF";
  if (["MF", "DM", "CM", "LM", "RM"].includes(position)) return "MF";
  if (position === "AMF" || position === "AM") return "AMF";
  return "FW";
}

function rolePriority(slotId: string, formation: FormationName): Array<"GK" | "FB" | "DF" | "MF" | "AMF" | "FW"> {
  const isThreeBack = formation.startsWith("3-");

  if (slotId === "GK") return ["GK"];
  if (slotId.startsWith("CB")) return ["DF", "FB", "MF", "AMF", "FW"];

  if (["LB", "RB", "LWB", "RWB"].includes(slotId)) {
    return ["FB", "DF", "MF", "AMF", "FW"];
  }

  if (["LM", "RM"].includes(slotId)) {
    return isThreeBack
      ? ["FB", "MF", "AMF", "FW", "DF"]
      : ["MF", "AMF", "FW", "FB", "DF"];
  }

  if (slotId.startsWith("DM")) return ["MF", "DF", "AMF", "FB", "FW"];
  if (slotId.startsWith("CM")) return ["MF", "AMF", "FW", "DF", "FB"];

  if (slotId === "AM" || slotId.startsWith("AM_")) {
    return ["AMF", "FW", "MF", "FB", "DF"];
  }

  if (slotId === "LW" || slotId === "RW") {
    return ["FW", "AMF", "MF", "FB", "DF"];
  }

  if (slotId === "ST" || slotId === "ST_L" || slotId === "ST_R") {
    return ["FW", "AMF", "MF", "FB", "DF"];
  }

  return ["MF", "AMF", "FW", "DF", "FB"];
}

function slotPhase(slotId: string): number {
  if (slotId === "GK") return 0;
  if (slotId.startsWith("CB") || ["LB", "RB", "LWB", "RWB"].includes(slotId)) return 1;
  if (slotId.startsWith("DM") || slotId.startsWith("CM") || ["LM", "RM"].includes(slotId) || slotId === "AM" || slotId.startsWith("AM_")) return 2;
  return 3;
}

function assignLineupByPriority(players: Player[], formation: FormationName): Lineup {
  const lineup: Lineup = {};
  const slots = FORMATION_PRESETS[formation].slots;
  const orderedSlots = [...slots].sort((a, b) => slotPhase(a.id) - slotPhase(b.id));

  const sortedPlayers = [...players].sort((a, b) => {
    const ovrDiff = b.overall - a.overall;
    if (ovrDiff !== 0) return ovrDiff;
    const numA = a.number ?? 999;
    const numB = b.number ?? 999;
    if (numA !== numB) return numA - numB;
    return a.name.localeCompare(b.name, "ko");
  });

  const used = new Set<string>();

  for (const slot of orderedSlots) {
    const priorities = rolePriority(slot.id, formation);
    let picked: Player | null = null;

    for (const pos of priorities) {
      const candidate = sortedPlayers.find(
        (p) => !used.has(p.id) && normalizePosition(p.position) === pos
      );
      if (candidate) {
        picked = candidate;
        break;
      }
    }

    if (!picked) {
      picked = sortedPlayers.find((p) => !used.has(p.id)) ?? null;
    }

    lineup[slot.id] = picked;
    if (picked) used.add(picked.id);
  }

  return lineup;
}

function buildDefaultLineup(formation: FormationName): Lineup {
  return assignLineupByPriority(SAMPLE_STARTERS, formation);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * 드래그 상태를 두 종류로 통합했다:
 *  - "player": 선수를 옮기는 중 (벤치→슬롯, 슬롯→슬롯, 슬롯→벤치)
 *  - "slot-position": 좌표 편집 모드에서 슬롯 자체의 위치를 옮기는 중
 * 예전엔 네이티브 HTML5 드래그(선수)와 포인터 이벤트(좌표 편집)가 같은
 * 엘리먼트 위에 겹쳐 있어서 서로 간섭했다 — 이번엔 포인터 이벤트 하나로
 * 통일해서 그 문제 자체를 없앴다.
 */
type DragState =
  | { kind: "player"; source: "bench"; benchIndex: number }
  | { kind: "player"; source: "slot"; slotId: string }
  | { kind: "slot-position"; slotId: string };

export default function PitchBoard({
  initialFormation = "4-3-3",
  initialLineup,
  initialBench = SAMPLE_BENCH,
  onChange,
}: PitchBoardProps) {
  const [formation, setFormation] = useState<FormationName>(initialFormation);
  const [slots, setSlots] = useState<PositionSlot[]>(FORMATION_PRESETS[initialFormation].slots);
  const [lineup, setLineup] = useState<Lineup>(
    initialLineup ?? buildDefaultLineup(initialFormation)
  );
  const [bench, setBench] = useState<Player[]>(initialBench);
  const [editMode, setEditMode] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pitchRef = useRef<HTMLDivElement>(null);
  const errorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const teamOverall = useMemo(() => {
    const starters = Object.values(lineup).filter(Boolean) as Player[];
    if (starters.length === 0) return 0;
    return Math.round(starters.reduce((sum, p) => sum + p.overall, 0) / starters.length);
  }, [lineup]);

  const detectedLabel = useMemo(() => detectFormationLabel(slots), [slots]);

  function showError(message: string) {
    setError(message);
    if (errorTimeoutRef.current) clearTimeout(errorTimeoutRef.current);
    errorTimeoutRef.current = setTimeout(() => setError(null), 3000);
  }

  function commit(nextLineup: Lineup, nextBench: Player[]) {
    setLineup(nextLineup);
    setBench(nextBench);
    onChange?.(nextLineup, formation);
  }

  function handleFormationChange(next: FormationName) {
    const currentPlayers = Object.values(lineup).filter(Boolean) as Player[];
    const nextSlots = FORMATION_PRESETS[next].slots;
    const nextLineup = assignLineupByPriority(currentPlayers, next);
    setFormation(next);
    setSlots(nextSlots);
    setLineup(nextLineup);
    onChange?.(nextLineup, next);
  }

  /** GK 슬롯에는 GK만, GK는 GK 슬롯에만 배치할 수 있다 (양방향 제한). */
  function isPlacementAllowed(targetSlotId: string, incoming: Player | null): boolean {
    if (!incoming) return true;
    if (targetSlotId === "GK" && incoming.position !== "GK") {
      showError(`${incoming.name}은(는) GK가 아니라서 골키퍼 자리에 배치할 수 없습니다.`);
      return false;
    }
    if (targetSlotId !== "GK" && incoming.position === "GK") {
      showError(`${incoming.name}은(는) 골키퍼라서 필드 포지션에는 배치할 수 없습니다.`);
      return false;
    }
    return true;
  }

  function performPlayerDrop(source: DragState & { kind: "player" }, targetSlotId: string | "BENCH") {
    if (targetSlotId === "BENCH") {
      if (source.source !== "slot") return; // 벤치 카드를 벤치에 놓는 건 아무 의미 없음
      const outgoing = lineup[source.slotId];
      if (!outgoing) return;
      commit({ ...lineup, [source.slotId]: null }, [...bench, outgoing]);
      return;
    }

    if (source.source === "bench") {
      const incoming = bench[source.benchIndex] ?? null;
      if (!incoming) return;
      if (!isPlacementAllowed(targetSlotId, incoming)) return;

      const outgoing = lineup[targetSlotId] ?? null;
      const nextLineup: Lineup = { ...lineup, [targetSlotId]: incoming };
      // 방금 드래그한 그 카드(배열 위치)만 벤치에서 제거하고, 나머지는 전부 유지한다.
      let nextBench = bench.filter((_, i) => i !== source.benchIndex);
      if (outgoing) nextBench = [...nextBench, outgoing];
      commit(nextLineup, nextBench);
    } else {
      const sourceSlotId = source.slotId;
      if (sourceSlotId === targetSlotId) return;

      const incoming = lineup[sourceSlotId] ?? null;
      const outgoing = lineup[targetSlotId] ?? null;
      // 슬롯끼리 맞바꾸는 거라, 두 방향 다 GK 규칙을 확인해야 한다.
      if (!isPlacementAllowed(targetSlotId, incoming)) return;
      if (!isPlacementAllowed(sourceSlotId, outgoing)) return;

      commit(
        { ...lineup, [sourceSlotId]: outgoing, [targetSlotId]: incoming },
        bench
      );
    }
  }

  /** 벤치 안에서 재정렬하거나, 필드에서 뺀 선수를 벤치의 특정 위치에 넣는다. */
  function performBenchTargetDrop(source: DragState & { kind: "player" }, targetIndex: number) {
    if (source.source === "bench") {
      if (source.benchIndex === targetIndex) return;
      const next = [...bench];
      const [moved] = next.splice(source.benchIndex, 1);
      const adjustedTarget = source.benchIndex < targetIndex ? targetIndex - 1 : targetIndex;
      next.splice(adjustedTarget, 0, moved);
      setBench(next);
    } else {
      const outgoing = lineup[source.slotId];
      if (!outgoing) return;
      const nextBench = [...bench];
      nextBench.splice(targetIndex, 0, outgoing);
      commit({ ...lineup, [source.slotId]: null }, nextBench);
    }
  }

  // ── 포인터 드래그 공통 처리 ──
  function startPlayerDrag(source: DragState & { kind: "player" }) {
    if (editMode) return;
    setDrag(source);
  }

  function startSlotPositionDrag(slotId: string) {
    if (!editMode) return;
    setDrag({ kind: "slot-position", slotId });
  }

  useEffect(() => {
    if (!drag) return;

    function handlePointerMove(e: PointerEvent) {
      if (drag?.kind !== "slot-position") return;
      const rect = pitchRef.current?.getBoundingClientRect();
      if (!rect) return;
      const xPct = clamp(((e.clientX - rect.left) / rect.width) * 100, 3, 97);
      const yPct = clamp(((e.clientY - rect.top) / rect.height) * 100, 3, 97);
      setSlots((prev) =>
        prev.map((s) => (s.id === drag.slotId ? { ...s, x: xPct, y: yPct } : s))
      );
    }

    function handlePointerUp(e: PointerEvent) {
      if (drag?.kind === "player") {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const slotEl = el?.closest("[data-slot-id]") as HTMLElement | null;
        const benchItemEl = el?.closest("[data-bench-index]") as HTMLElement | null;
        const benchZoneEl = el?.closest("[data-bench-dropzone]") as HTMLElement | null;

        if (slotEl) {
          performPlayerDrop(drag, slotEl.dataset.slotId as string);
        } else if (benchItemEl) {
          // 벤치의 특정 카드 위에 놓으면 그 자리로 재정렬/삽입
          performBenchTargetDrop(drag, Number(benchItemEl.dataset.benchIndex));
        } else if (benchZoneEl) {
          // 벤치 패널의 빈 공간에 놓으면 기존처럼 맨 끝에 추가
          performPlayerDrop(drag, "BENCH");
        }
      }
      setDrag(null);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag, lineup, bench]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
      {/* 필드 */}
      <div className="tactic-panel col-span-3 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <label className="font-mono text-xs text-chalk-dim">FORMATION</label>
            <select
              value={formation}
              onChange={(e) => handleFormationChange(e.target.value as FormationName)}
              className="rounded-sm border border-pitch-line bg-pitch-ink px-2 py-1 font-display text-sm tracking-wideish text-chalk"
            >
              {Object.keys(FORMATION_PRESETS).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-chalk-dim">
              감지된 포메이션{" "}
              <span className={detectedLabel === formation ? "text-turf-bright" : "text-flare"}>
                {detectedLabel}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setEditMode((v) => !v)}
              className={`rounded-sm px-2.5 py-1 font-mono text-[11px] transition-colors ${
                editMode ? "bg-flare text-pitch-ink" : "bg-pitch-ink text-chalk-dim hover:text-chalk"
              }`}
            >
              {editMode ? "좌표 편집 중 (끝내기)" : "좌표 편집"}
            </button>
            <span className="font-mono text-xs text-chalk-dim">
              TEAM OVR <span className="text-turf-bright">{teamOverall}</span>
            </span>
          </div>
        </div>

        {editMode ? (
          <p className="mb-2 font-mono text-[11px] text-flare">
            선수 마커를 드래그하면 위치가 이동합니다. 다른 줄로 넘어갈 만큼 옮기면
            "감지된 포메이션"이 바뀝니다.
          </p>
        ) : (
          error && <p className="mb-2 font-mono text-[11px] text-whistle">⚠️ {error}</p>
        )}

        <div
          ref={pitchRef}
          className="relative aspect-[2/3] w-full touch-none select-none overflow-hidden rounded-sm border border-pitch-line bg-turf-dim"
          style={{
            backgroundImage:
              "linear-gradient(rgba(237,234,224,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(237,234,224,0.05) 1px, transparent 1px)",
            backgroundSize: "10% 10%",
          }}
        >
          <div className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border border-chalk/20" />
          <div className="absolute left-0 right-0 top-1/2 border-t border-chalk/20" />

          {slots.map((slot) => {
            const player = lineup[slot.id];
            const isBeingDraggedAway =
              drag?.kind === "player" && drag.source === "slot" && drag.slotId === slot.id;
            return (
              <div
                key={slot.id}
                data-slot-id={slot.id}
                style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
                className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center ${
                  editMode ? "cursor-move" : ""
                }`}
                onPointerDown={(e) => {
                  if (!editMode) return;
                  e.preventDefault();
                  startSlotPositionDrag(slot.id);
                }}
              >
                <div
                  onPointerDown={(e) => {
                    if (editMode || !player) return;
                    e.preventDefault();
                    e.stopPropagation();
                    startPlayerDrag({ kind: "player", source: "slot", slotId: slot.id });
                  }}
                  className={`flex h-12 w-14 flex-col items-center justify-center rounded-md border-2 text-xs font-semibold shadow-panel transition-opacity ${
                    player
                      ? "border-turf-bright bg-turf text-chalk"
                      : "border-dashed border-chalk-dim/50 bg-pitch-ink/60 text-chalk-dim"
                  } ${!editMode && player ? "cursor-grab active:cursor-grabbing" : ""} ${
                    isBeingDraggedAway ? "opacity-40" : ""
                  }`}
                  title={player ? `${player.name} (OVR ${player.overall})` : slot.label}
                >
                  {player ? (
                    <>
                      <span className="leading-none">{player.number}</span>
                      <span className="mt-0.5 font-mono text-[9px] leading-none text-chalk-dim">
                        OVR {player.overall}
                      </span>
                    </>
                  ) : (
                    <span>{slot.label}</span>
                  )}
                </div>
                <span className="mt-1 max-w-[64px] truncate font-mono text-[10px] text-chalk-dim">
                  {player ? player.name : "빈 자리"}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 벤치 패널 */}
      <div data-bench-dropzone className="tactic-panel col-span-1 p-4">
        <h3 className="mb-3 font-display text-sm tracking-wideish text-chalk">
          교체 선수 및 후보 명단
        </h3>
        <div className="space-y-2">
          {bench.map((player, benchIndex) => (
            <div
              key={player.id ?? `${player.number}-${player.name}-${benchIndex}`}
              data-bench-index={benchIndex}
              onPointerDown={(e) => {
                if (editMode) return;
                e.preventDefault();
                startPlayerDrag({ kind: "player", source: "bench", benchIndex });
              }}
              className={`flex items-center justify-between rounded-sm border border-pitch-line bg-pitch-ink px-3 py-2 text-sm text-chalk select-none ${
                editMode ? "opacity-50" : "cursor-grab active:cursor-grabbing"
              } ${
                drag?.kind === "player" &&
                drag.source === "bench" &&
                drag.benchIndex === benchIndex
                  ? "opacity-40"
                  : ""
              }`}
            >
              <span>
                <span className="font-mono text-xs text-chalk-dim">#{player.number}</span>{" "}
                {player.name}
              </span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-chalk-dim">{player.position}</span>
                <span className="font-mono text-xs text-turf-bright">{player.overall}</span>
              </span>
            </div>
          ))}
          {bench.length === 0 && (
            <p className="text-xs text-chalk-dim">벤치가 비어 있습니다.</p>
          )}
        </div>
      </div>
    </div>
  );
}
