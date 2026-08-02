export type PlayerPosition =
  | "GK"
  | "FB"
  | "DF"
  | "MF"
  | "AMF"
  | "FW"
  | "CB"
  | "LB"
  | "RB"
  | "DM"
  | "RM"
  | "CM"
  | "LM"
  | "AM"
  | "LW"
  | "RW"
  | "ST";

export const POSITION_LABELS: Partial<Record<PlayerPosition, string>> = {
  GK: "골키퍼",
  FB: "풀백",
  CB: "센터백",
  LB: "레프트백",
  RB: "라이트백",
  DM: "수비형 미드필더",
  RM: "우측 미드필더",
  CM: "중앙 미드필더",
  LM: "좌측 미드필더",
  AM: "공격형 미드필더",
  AMF: "공격형 미드필더",
  LW: "레프트윙",
  RW: "라이트윙",
  ST: "스트라이커",
  DF: "수비수",
  MF: "미드필더",
  FW: "공격수",
};

/** 선수 개인 능력치 (0~100) */
export interface PlayerAttributes {
  pace: number; // 스피드
  shooting: number; // 슈팅
  passing: number; // 패스
  dribbling: number; // 드리블
  defending: number; // 수비
  physical: number; // 피지컬
}

export interface Player {
  id: string;
  name: string;
  number: number | null;
  position: PlayerPosition;
  age: number | null;
  club?: string;
  attributes: PlayerAttributes;
  /** 선수단 분석 보드에서 노출되는 장점 요약 */
  strengths: string[];
  /** 선수단 분석 보드에서 노출되는 단점/주의사항 요약 */
  weaknesses: string[];
  /** 종합 능력치 (0~100) — attributes 평균 또는 스카우팅 보정값 */
  overall: number;
}

export interface NationalTeam {
  id: string;
  name: string;
  koreanName: string;
  flagCode: string; // ISO 3166-1 alpha-2, 국기 아이콘/이모지 렌더링에 사용
  fifaRanking?: number;
  players: Player[];
}
