import type { FormationName, HexStats, TacticalSettings } from "@/types";

/**
 * database/schema.sql의 team_tactics INSERT 값과 반드시 동일하게 유지할 것.
 * (schema.sql은 실제 Postgres에 이 값을 넣는 스크립트일 뿐이고, 아직 그 DB에
 *  붙어있지 않은 프론트엔드 단계라서 우선 같은 값을 여기 직접 들고 있는다.)
 *
 * 나중에 실제 Postgres를 붙이게 되면:
 *   1) pg, server-only 패키지 설치
 *   2) 이 파일을 team_tactics 테이블을 쿼리하는 함수로 교체
 *   3) app/page.tsx의 import 경로만 바꾸면 나머지 코드는 그대로 동작함
 *      (getTeamTacticsByCountryCode 함수 시그니처를 유지하면 됨)
 */
export interface TeamSimulationProfile {
  formation: FormationName;
  coach: string;
  tacticalTraits: string[];
  baseStats: HexStats;
}

const TEAM_SIMULATION_PROFILES: Record<string, TeamSimulationProfile> = {
  ARG: {
    formation: "4-3-3",
    coach: "리오넬 스칼로니",
    tacticalTraits: [
      "중원 하이브리드 블록 (데 폴·엔소·맥 알리스터 스위칭)",
      "메시 프리롤 + 비대칭 빌드업",
    ],
    baseStats: { ATK: 88, BLD: 90, WID: 82, LEN: 85, DEF: 84, END: 88 },
  },
  MEX: {
    formation: "4-2-3-1",
    coach: "하비에르 아기레",
    tacticalTraits: [
      "안정적 2선 블록 + 빠른 공수 전환",
      "측면 1대1 돌파 기반 전개",
    ],
    baseStats: { ATK: 75, BLD: 72, WID: 74, LEN: 68, DEF: 71, END: 73 },
  },
  KOR: {
    formation: "3-4-3",
    coach: "홍명보",
    tacticalTraits: [
      "수비 시 5백 전환으로 박스 보호",
      "윙백 전진 + 3톱 스위칭 역습",
    ],
    baseStats: { ATK: 58, BLD: 60, WID: 52, LEN: 34, DEF: 40, END: 55 },
  },
  RSA: {
    formation: "4-2-3-1",
    coach: "휴고 브로스",
    tacticalTraits: [
      "짧은 패스 기반 지공 빌드업",
      "콤팩트 블록 후 테크니컬 카운터",
    ],
    baseStats: { ATK: 65, BLD: 70, WID: 60, LEN: 75, DEF: 62, END: 70 },
  },
  CZE: {
    formation: "3-4-1-2",
    coach: "이반 하세크",
    tacticalTraits: [
      "피지컬·세트피스 강점",
      "윙백 전진 + 다이렉트 크로스",
    ],
    baseStats: { ATK: 74, BLD: 66, WID: 76, LEN: 62, DEF: 72, END: 78 },
  },
  ALG: {
    formation: "4-3-3",
    coach: "블라디미르 페트코비치",
    tacticalTraits: [
      "중원 피지컬 압박 차단",
      "측면 크랙 1대1 + 컷백 패턴",
    ],
    baseStats: { ATK: 78, BLD: 71, WID: 80, LEN: 64, DEF: 69, END: 76 },
  },
  AUT: {
    formation: "4-2-3-1",
    coach: "랄프 랑닉",
    tacticalTraits: [
      "극단적 게겐프레싱",
      "탈취 후 수직 전개 고템포",
    ],
    baseStats: { ATK: 79, BLD: 74, WID: 68, LEN: 82, DEF: 77, END: 75 },
  },
  JOR: {
    formation: "3-4-2-1",
    coach: "자말 셀라미",
    tacticalTraits: [
      "5-4-1 밀집 블록",
      "알 타마리 중심 롱카운터",
    ],
    baseStats: { ATK: 63, BLD: 58, WID: 66, LEN: 42, DEF: 74, END: 62 },
  },
};

export function getTeamTacticsByCountryCode(countryCode: string): HexStats | null {
  return TEAM_SIMULATION_PROFILES[countryCode]?.baseStats ?? null;
}

export function getTeamSimulationProfileByCountryCode(countryCode: string): TeamSimulationProfile | null {
  return TEAM_SIMULATION_PROFILES[countryCode] ?? null;
}

/**
 * baseStats(HexStats)로부터 그 팀의 전술 슬라이더 값을 역산한다.
 * "CPU가 팀 전술 특성에 맞춰 스스로 전술을 구성"하는 로직 — 사용자가 상대팀
 * 슬라이더를 직접 조작할 필요 없이, 저장된 baseStats만으로 자동 결정된다.
 *
 * 매핑 근거 (types/tactics.ts의 설계 원칙과 반대 방향으로 역산):
 *   WID(폭) = width 슬라이더 그대로였으니 역으로 width = WID
 *   LEN(공수간격) = defensiveLine 슬라이더 그대로였으니 역으로 defensiveLine = LEN
 *   BLD(빌드업)는 passing+buildUpSpeed 합성이었으니 buildUpSpeed ≈ BLD
 *   DEF(수비)는 defending+physical+pressingIntensity 합성이었으니 pressingIntensity ≈ DEF
 *   ATK/END(슈팅 빈도)는 tempo가 같이 들어갔으니 tempo ≈ (ATK+END)/2
 * 100% 정밀한 역함수는 아니고, 팀 성향을 합리적으로 근사한 값이다.
 */
export function deriveTacticalSettingsFromStats(stats: HexStats): TacticalSettings {
  return {
    width: stats.WID,
    defensiveLine: stats.LEN,
    buildUpSpeed: stats.BLD,
    pressingIntensity: stats.DEF,
    tempo: Math.round((stats.ATK + stats.END) / 2),
  };
}

/** passFrequency/tackleFrequency/lineGap(경기 엔진 전용 값)도 baseStats에서 근사한다. */
export function deriveEngineOptionsFromStats(stats: HexStats): {
  passFrequency: number;
  tackleFrequency: number;
  lineGap: number;
} {
  return {
    passFrequency: stats.BLD,
    tackleFrequency: stats.DEF,
    lineGap: stats.ATK,
  };
}
