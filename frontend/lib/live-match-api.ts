import type { FormationName, Player } from "@/types";
import { FORMATION_PRESETS } from "@/lib/sample-data";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export interface LivePlayerIn {
  id: string;
  name: string;
  number: number;
  role: string;
  ovr: number;
  homeX: number;
  homeY: number;
  isGk: boolean;
  sho: number;
  pas: number;
  dri: number;
  pac: number;
  defn: number;
  phy: number;
  ref: number;
}

export interface SnapshotPlayer {
  id: string;
  name: string;
  number: number;
  team: "HOME" | "AWAY";
  x: number;
  y: number;
  is_gk: boolean;
  is_marking: string | null;
}

export interface MatchSnapshot {
  state: string;
  half: number;
  score: { home: number; away: number };
  ball: { x: number; y: number };
  players: SnapshotPlayer[];
}

export interface TickResponse {
  snapshot: MatchSnapshot;
  stats: Record<string, unknown>;
  events: string[];
  score: { home: number; away: number };
}

export interface SubstituteLivePlayerResponse {
  ok: boolean;
  outName: string;
  inName: string;
}

/** GK/CB/CM 등 프론트 포지션 문자열 -> 백엔드 role(GK/DF/FB/MF/AMF/FW) 근사 매핑. */
function toEngineRole(position: string): string {
  if (position === "GK") return "GK";
  if (["FB", "LB", "RB"].includes(position)) return "FB";
  if (position === "DF" || position === "CB") return "DF";
  if (["MF", "DM", "CM", "LM", "RM"].includes(position)) return "MF";
  if (position === "AMF" || position === "AM") return "AMF";
  return "FW";
}

/** 프론트 슬롯 %좌표(0~100) -> 엔진 미터 좌표. team이 home이면 y%가 낮을수록(상대 골문
 *  쪽) x가 +52.5쪽, away면 반대. x%(좌우)는 그대로 폭(-34~34)으로 변환. */
function toEnginePosition(slotXPercent: number, slotYPercent: number, isHome: boolean): { x: number; y: number } {
  const engineY = ((slotXPercent - 50) / 50) * 34;
  const depthFactor = (50 - slotYPercent) / 50; // 1=상대 골문 쪽, -1=자기 골문 쪽
  const engineX = (isHome ? depthFactor : -depthFactor) * 52.5;
  return { x: engineX, y: engineY };
}

/** lineup(Record<slotId, Player|null>) + 포메이션 -> live-match API에 보낼 선수 목록. */
export function buildLivePlayerList(
  lineup: Record<string, Player | null>,
  formation: FormationName,
  isHome: boolean
): LivePlayerIn[] {
  const slots = FORMATION_PRESETS[formation].slots;
  const list: LivePlayerIn[] = [];
  slots.forEach((slot) => {
    const player = lineup[slot.id];
    if (!player) return;
    const pos = toEnginePosition(slot.x, slot.y, isHome);
    list.push({
      id: player.id,
      name: player.name,
      number: player.number ?? 0,
      role: toEngineRole(player.position),
      ovr: player.overall,
      homeX: pos.x,
      homeY: pos.y,
      isGk: player.position === "GK",
      sho: player.attributes.shooting,
      pas: player.attributes.passing,
      dri: player.attributes.dribbling,
      pac: player.attributes.pace,
      defn: player.attributes.defending,
      phy: player.attributes.physical,
      ref: player.attributes.shooting, // GK 전용 능력치 없으면 근사치로 대체
    });
  });
  return list;
}

/** bench(Player[]) -> live-match API용 벤치 리스트. 좌표는 실제 교체 시 선발의 위치를 물려받으므로 더미값으로 충분. */
export function buildLiveBenchList(bench: Player[], isHome: boolean): LivePlayerIn[] {
  return bench.map((player, idx) => ({
    id: player.id,
    name: player.name,
    number: player.number ?? 0,
    role: toEngineRole(player.position),
    ovr: player.overall,
    homeX: isHome ? -46 + (idx % 6) * 2 : 46 - (idx % 6) * 2,
    homeY: -30 + (idx % 10) * 6,
    isGk: player.position === "GK",
    sho: player.attributes.shooting,
    pas: player.attributes.passing,
    dri: player.attributes.dribbling,
    pac: player.attributes.pace,
    defn: player.attributes.defending,
    phy: player.attributes.physical,
    ref: player.attributes.shooting,
  }));
}

export async function startLiveMatch(
  homePlayers: LivePlayerIn[],
  awayPlayers: LivePlayerIn[],
  homeBench: LivePlayerIn[] = [],
  awayBench: LivePlayerIn[] = []
): Promise<{ matchId: string } & TickResponse> {
  const res = await fetch(`${API_BASE_URL}/api/live-match/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ home: homePlayers, away: awayPlayers, homeBench, awayBench }),
  });
  if (!res.ok) throw new Error(`live-match start 실패: ${res.status}`);
  return res.json();
}

export async function substituteLivePlayer(
  matchId: string,
  team: "home" | "away",
  outId: string,
  inId: string
): Promise<SubstituteLivePlayerResponse> {
  const res = await fetch(`${API_BASE_URL}/api/live-match/${matchId}/substitute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ team, outId, inId }),
  });
  if (!res.ok) throw new Error(`live-match substitute 실패: ${res.status}`);
  return res.json();
}

export async function tickLiveMatch(matchId: string): Promise<TickResponse> {
  const res = await fetch(`${API_BASE_URL}/api/live-match/${matchId}/tick`, { method: "POST" });
  if (!res.ok) throw new Error(`live-match tick 실패: ${res.status}`);
  return res.json();
}

export async function endLiveMatch(matchId: string): Promise<void> {
  await fetch(`${API_BASE_URL}/api/live-match/${matchId}`, { method: "DELETE" });
}

/** 엔진 미터 좌표(x:-52.5~52.5, y:-34~34) -> 화면 %좌표(0~100). */
export function engineToScreenPos(mx: number, my: number): { x: number; y: number } {
  return {
    x: ((my + 34) / 68) * 100,
    y: ((mx + 52.5) / 105) * 100,
  };
}
