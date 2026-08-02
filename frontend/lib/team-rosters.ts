/**
 * "/teams" 페이지 우측 사이드바에 쓰이는 26인 명단 데이터 소스.
 *
 * ⚠️ 이제 하드코딩된 배열이 아니라 backend(FastAPI)의
 *    GET /api/teams/{country_code}/roster 를 실제로 호출한다.
 *    backend가 database/schema.sql이 적용된 Postgres에 붙어 있어야 값이 나온다.
 *    (backend가 꺼져 있거나 DB 연결이 안 되어 있으면 hasData: false로 처리됨)
 *
 * 정렬(sortByPosition/sortByNumber)은 backend/queries/roster_sort.sql의
 * 쿼리 로직과 동일하게 유지할 것 — 매 토글마다 재요청하지 않기 위해
 * 정렬 자체는 여기 프론트에서 한다.
 */
const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export type RosterPosition = "GK" | "FB" | "DF" | "MF" | "AMF" | "FW";

export interface RosterEntry {
  name: string;
  position: RosterPosition;
  number: number | null; // schema.sql의 back_number — 미확인 국가(예: 한국)는 null
  age: number | null;
  club: string | null;
  height: number | null; // 신장(cm)
  weight: number | null; // 몸무게(kg)
  pac: number | null;
  sho: number | null;
  pas: number | null;
  dri: number | null;
  def: number | null;
  phy: number | null;
  strengths: string[];
  weaknesses: string[];
  overall: number | null; // squad.xlsx의 OVR 값 그대로 (프론트에서 재계산 안 함)
}

/** RadarChart의 axes/series.values로 바로 쓸 수 있는 형태로 변환 */
export function playerStatAxes(entry: RosterEntry): Record<string, number> {
  return {
    PAC: entry.pac ?? 0,
    SHO: entry.sho ?? 0,
    PAS: entry.pas ?? 0,
    DRI: entry.dri ?? 0,
    DEF: entry.def ?? 0,
    PHY: entry.phy ?? 0,
  };
}

export const PLAYER_STAT_AXES = ["PAC", "SHO", "PAS", "DRI", "DEF", "PHY"];

const POSITION_ORDER: RosterPosition[] = ["GK", "FB", "DF", "MF", "AMF", "FW"];

/** null(미확인 등번호)은 항상 뒤로 보낸다 */
function compareNumber(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

/** backend/queries/roster_sort.sql의 쿼리 1)과 동일한 정렬 */
export function sortByPosition(roster: RosterEntry[]): RosterEntry[] {
  return [...roster].sort((a, b) => {
    const posDiff = POSITION_ORDER.indexOf(a.position) - POSITION_ORDER.indexOf(b.position);
    return posDiff !== 0 ? posDiff : compareNumber(a.number, b.number);
  });
}

/** backend/queries/roster_sort.sql의 쿼리 2)와 동일한 정렬 */
export function sortByNumber(roster: RosterEntry[]): RosterEntry[] {
  return [...roster].sort((a, b) => compareNumber(a.number, b.number));
}

/**
 * country_code로 26인 명단을 backend API에서 가져온다.
 * - backend가 정상 응답하면: schema.sql의 players 테이블 기준 실제 데이터
 * - backend가 꺼져있거나 에러가 나면: hasData:false로 안전하게 폴백
 *   (화면에는 "선수단 데이터가 아직 없습니다"로 보이므로, 실제로는 서버가
 *   꺼져있는 건지 진짜 데이터가 없는 건지 콘솔 로그로 구분해야 함)
 */
export async function getRosterByCountryCode(countryCode: string): Promise<{
  roster: RosterEntry[];
  hasData: boolean;
}> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/teams/${countryCode}/roster`, {
      cache: "no-store",
    });
    if (!res.ok) {
      console.error(`[team-rosters] ${countryCode} 조회 실패: HTTP ${res.status}`);
      return { roster: [], hasData: false };
    }
    const data = (await res.json()) as { hasData: boolean; roster: RosterEntry[] };
    return data;
  } catch (err) {
    console.error(`[team-rosters] backend(${API_BASE_URL}) 연결 실패`, err);
    return { roster: [], hasData: false };
  }
}
