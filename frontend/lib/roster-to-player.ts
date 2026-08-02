import type { RosterEntry } from "@/lib/team-rosters";
import type { Player } from "@/types";

/**
 * backend에서 오는 RosterEntry(평평한 pac/sho/pas/dri/def/phy 구조)를
 * PitchBoard/tactics-utils가 기대하는 Player(중첩된 attributes 구조) 타입으로 변환한다.
 *
 * ⚠️ RosterEntry에는 고유 id가 없어서, 등번호가 있으면 그걸로("p-7"),
 *    없으면 이름으로 임시 id를 만든다. 실제 백엔드에 id 컬럼이 생기면 그걸 그대로 쓰도록 바꿀 것.
 * ⚠️ position도 체계가 다르다 — RosterEntry는 GK/FB/DF/MF/AMF/FW 6분류,
 *    Player는 GK/CB/LB/RB/DM/RM/CM/LM/AM/LW/RW/ST 세부 분류. 세부 포지션 정보가
 *    없어서 그대로 캐스팅한다 (PitchBoard는 "GK"인지 아닌지만 확인하므로 문제없음 —
 *    단, CB/LB처럼 세부 포지션을 구분해서 쓰는 다른 로직이 있다면 별도로 손봐야 함).
 */
export function rosterEntryToPlayer(entry: RosterEntry): Player {
  return {
    id: entry.number != null ? `p-${entry.number}` : `p-${entry.name}`,
    name: entry.name,
    number: entry.number ?? 0,
    position: entry.position as unknown as Player["position"],
    age: entry.age ?? 0,
    club: entry.club ?? undefined,
    attributes: {
      pace: entry.pac ?? 70,
      shooting: entry.sho ?? 70,
      passing: entry.pas ?? 70,
      dribbling: entry.dri ?? 70,
      defending: entry.def ?? 70,
      physical: entry.phy ?? 70,
    },
    strengths: entry.strengths,
    weaknesses: entry.weaknesses,
    overall: entry.overall ?? 70,
  };
}

export function rosterToPlayers(roster: RosterEntry[]): Player[] {
  return roster.map(rosterEntryToPlayer);
}
