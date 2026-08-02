import type { FormationName, Player } from "@/types";
import { FORMATION_PRESETS } from "@/lib/sample-data";

type CorePos = "GK" | "FB" | "DF" | "MF" | "AMF" | "FW";

export function normalizePosition(position: Player["position"]): CorePos {
  if (position === "GK") return "GK";
  if (["FB", "LB", "RB"].includes(position)) return "FB";
  if (position === "DF" || position === "CB") return "DF";
  if (["MF", "DM", "CM", "LM", "RM"].includes(position)) return "MF";
  if (position === "AMF" || position === "AM") return "AMF";
  return "FW";
}

/** 슬롯 id + 포메이션에 따라 "이 자리에 우선적으로 앉힐 수 있는 포지션군" 순서. */
export function rolePriority(slotId: string, formation: FormationName): CorePos[] {
  const isThreeBack = formation.startsWith("3-");

  if (slotId === "GK") return ["GK"];
  if (slotId.startsWith("CB")) return ["DF", "FB", "MF", "AMF", "FW"];

  if (["LB", "RB", "LWB", "RWB"].includes(slotId)) {
    return ["FB", "DF", "MF", "AMF", "FW"];
  }

  // 3백에서는 LM/RM을 윙백 성격으로 사용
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
  if (
    slotId.startsWith("DM") ||
    slotId.startsWith("CM") ||
    ["LM", "RM"].includes(slotId) ||
    slotId === "AM" ||
    slotId.startsWith("AM_")
  ) {
    return 2;
  }
  return 3;
}

/**
 * 로스터 + 포메이션만으로 "포지션에 맞는 베스트 11"을 자동 구성한다.
 * 우리 팀/상대 팀 둘 다 이 함수 하나로 통일해서 써야 한다 — 안 그러면 상대팀만
 * 단순 OVR 나열이 되어 골키퍼가 미드필더 자리에 들어가는 등의 버그가 생긴다.
 *
 * 규칙:
 *   1) GK는 완전히 별도 풀로 분리한다 (백업 GK가 절대 아웃필드에 안 섞이게).
 *   2) 나머지 슬롯은 GK -> 수비 -> 미드필더 -> 공격 순서로 채우되, 각 슬롯마다
 *      rolePriority()가 정한 순서대로 "그 포지션군 중 아직 안 뽑힌 최고 OVR
 *      선수"를 찾는다 (같은 포지션군 안에서는 OVR 높은 순).
 *   3) 딱 맞는 포지션이 하나도 안 남았으면(포지션 뎁스 부족), 아직 안 뽑힌
 *      아무 선수나(OVR 높은 순) 채운다 — 완전히 빈 자리가 안 생기게 하는
 *      최후의 안전장치.
 */
export function buildBestElevenLineup(
  roster: Player[],
  formation: FormationName
): Record<string, Player | null> {
  const lineup: Record<string, Player | null> = {};
  const slots = FORMATION_PRESETS[formation].slots;
  const orderedSlots = [...slots].sort((a, b) => slotPhase(a.id) - slotPhase(b.id));

  const gks = roster
    .filter((p) => normalizePosition(p.position) === "GK")
    .sort((a, b) => b.overall - a.overall);
  const outfieldRoster = roster.filter((p) => normalizePosition(p.position) !== "GK");

  const sortedOutfield = [...outfieldRoster].sort((a, b) => {
    const ovrDiff = b.overall - a.overall;
    if (ovrDiff !== 0) return ovrDiff;
    const numA = a.number ?? 999;
    const numB = b.number ?? 999;
    if (numA !== numB) return numA - numB;
    return a.name.localeCompare(b.name, "ko");
  });

  const used = new Set<string>();

  for (const slot of orderedSlots) {
    if (slot.id === "GK") {
      const gk = gks[0] ?? null;
      lineup[slot.id] = gk;
      if (gk) used.add(gk.id);
      continue;
    }

    let picked: Player | null = null;
    for (const pos of rolePriority(slot.id, formation)) {
      const candidate = sortedOutfield.find(
        (p) => !used.has(p.id) && normalizePosition(p.position) === pos
      );
      if (candidate) {
        picked = candidate;
        break;
      }
    }
    if (!picked) picked = sortedOutfield.find((p) => !used.has(p.id)) ?? null;

    lineup[slot.id] = picked;
    if (picked) used.add(picked.id);
  }

  return lineup;
}
