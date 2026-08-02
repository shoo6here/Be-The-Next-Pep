/**
 * 공수 밸런스 육각형 지표 (레이더 차트에 사용)
 *
 * ⚠️ 설계 원칙 (중요 — 계산 로직 작성 시 반드시 지킬 것):
 *   - WID(폭), LEN(수비 라인 높이) → "순수 전술 값". TacticalSettings의
 *     width / defensiveLine 슬라이더 값이 선수단 능력치와 무관하게 그대로 반영된다.
 *     즉 HexStats.WID === TacticalSettings.width, HexStats.LEN === TacticalSettings.defensiveLine.
 *   - ATK, BLD(빌드업), DEF, END → "합성 지표". 슬라이더 값(pressingIntensity,
 *     buildUpSpeed, tempo 등)과 선수단 능력치(PlayerAttributes의 pace/shooting/
 *     passing/dribbling/defending/physical 평균)가 함께 계산에 들어간다.
 *     예: ATK = f(squad.pace, squad.shooting, squad.dribbling, tempo, buildUpSpeed)
 *         BLD = f(squad.passing, buildUpSpeed)
 *         DEF = f(squad.defending, squad.physical, pressingIntensity)
 *         END = f(squad.physical, tempo)
 *   따라서 WID/LEN은 라인업을 바꿔도 변하지 않고 슬라이더만 움직여야 변한다.
 *   반대로 ATK/BLD/DEF/END는 슬라이더를 그대로 둬도 라인업(선수 교체)이
 *   바뀌면 같이 변해야 한다.
 */
export type StatKey = "ATK" | "BLD" | "WID" | "LEN" | "DEF" | "END";

export type HexStats = Record<StatKey, number>;

/** 육각형 차트에 표시되는 축 순서 (시계 방향, 12시부터 시작) */
export const HEX_AXES: StatKey[] = ["ATK", "BLD", "WID", "LEN", "DEF", "END"];

export const STAT_LABELS: Record<StatKey, string> = {
  ATK: "공격",
  BLD: "빌드업",
  WID: "폭",
  LEN: "공수 간격",
  DEF: "수비",
  END: "슈팅 빈도/효율성",
};

/** 순수 전술 값 — 슬라이더 값이 그대로 반영되는 축 (선수단 능력치 영향 없음) */
export const TACTIC_ONLY_AXES: StatKey[] = ["WID", "LEN"];

/** 합성 지표 — 슬라이더 값 + 선수단 능력치가 함께 반영되는 축 */
export const COMPOSITE_AXES: StatKey[] = ["ATK", "BLD", "DEF", "END"];

export type FormationName =
  | "4-3-3"
  | "4-2-3-1"
  | "4-4-2"
  | "3-4-3"
  | "3-4-1-2"
  | "3-5-2"
  | "3-4-2-1"
  | "5-3-2"
  | "5-4-1"
  | "3-2-4-1"
  | "4-1-2-3"
  | "4-2-1-3"
  | "4-3-1-2";

/** 포메이션 위 개별 포지션 슬롯 (필드 좌표는 % 기준, 0~100) */
export interface PositionSlot {
  id: string; // e.g. "GK", "CB_L", "CB_R", "CM", "ST" ...
  label: string; // 화면에 표시할 한글 라벨
  x: number; // 0(좌측 터치라인) ~ 100(우측 터치라인)
  y: number; // 0(공격 방향 골라인) ~ 100(자책 골라인)
}

export interface FormationLayout {
  name: FormationName;
  slots: PositionSlot[];
}

/**
 * 슬라이더로 조작하는 세부 전술 지시 값 (0~100)
 * - width → HexStats.WID 로 그대로 매핑 (순수 전술 값)
 * - defensiveLine → HexStats.LEN 으로 그대로 매핑 (순수 전술 값)
 * - pressingIntensity / buildUpSpeed / tempo → 전용 축은 없고, 선수단 능력치와
 *   합쳐져 ATK / BLD / DEF / END 합성 지표 계산에 투입된다.
 */
export interface TacticalSettings {
  defensiveLine: number; // 수비 라인 높이 → HexStats.LEN 에 그대로 매핑
  pressingIntensity: number; // 전방 압박 강도 → DEF/END 합성 지표 계산에 투입
  buildUpSpeed: number; // 빌드업 속도 → BLD/ATK 합성 지표 계산에 투입
  width: number; // 공격 전개 폭 → HexStats.WID 에 그대로 매핑
  tempo: number; // 경기 템포 → ATK/END 합성 지표 계산에 투입
}

export const DEFAULT_TACTICAL_SETTINGS: TacticalSettings = {
  defensiveLine: 50,
  pressingIntensity: 50,
  buildUpSpeed: 50,
  width: 50,
  tempo: 50,
};

/** 유저가 저장한 전술 템플릿 (전술 템플릿 DB 페이지에서 사용) */
export interface TacticPreset {
  id: string;
  name: string;
  formation: FormationName;
  lineup: Record<string, string | null>; // slotId -> playerId
  settings: TacticalSettings;
  stats: HexStats;
  createdAt: string; // ISO date string
  note?: string;
}
