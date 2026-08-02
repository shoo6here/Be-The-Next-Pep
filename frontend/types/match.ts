import type { HexStats } from "./tactics";

export type MatchEventType =
  | "goal"
  | "chance"
  | "card"
  | "substitution"
  | "tacticalShift";

export interface MatchEvent {
  minute: number;
  type: MatchEventType;
  team: "home" | "away";
  description: string;
}

export interface WinProbability {
  win: number; // 0~100
  draw: number; // 0~100
  lose: number; // 0~100
}

/** [남아공전 전술 실행] 버튼 클릭 시 생성되는 시뮬레이션 결과 */
export interface SimulationResult {
  winProbability: WinProbability;
  predictedScore: { home: number; away: number };
  homeStats: HexStats;
  awayStats: HexStats;
  events: MatchEvent[];
  /** AI 코치 패널에 노출되는 종합 피드백 텍스트 */
  aiFeedback: string;
}
