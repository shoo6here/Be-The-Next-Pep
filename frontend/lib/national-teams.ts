import type { FormationName } from "@/types";

export interface NationalTeamSummary {
  countryCode: string; // FIFA 3자리 코드
  name: string; // 영문 국가명
  koreanName: string;
  group: string; // A~L
  baseFormation: FormationName;
}

/**
 * database/schema_corrected.sql의 teams INSERT 값과 동일하게 유지할 것.
 * (2026 FIFA 월드컵 실제 최종 확정 조 편성 기준)
 */
export const NATIONAL_TEAMS: NationalTeamSummary[] = [
  // Group A
  { countryCode: "MEX", name: "Mexico", koreanName: "멕시코", group: "A", baseFormation: "4-2-3-1" },
  { countryCode: "RSA", name: "South Africa", koreanName: "남아프리카공화국", group: "A", baseFormation: "4-2-3-1" },
  { countryCode: "KOR", name: "South Korea", koreanName: "대한민국", group: "A", baseFormation: "3-4-3" },
  { countryCode: "CZE", name: "Czech Republic", koreanName: "체코", group: "A", baseFormation: "3-4-1-2" },
  // Group B
  { countryCode: "CAN", name: "Canada", koreanName: "캐나다", group: "B", baseFormation: "3-4-3" },
  { countryCode: "BIH", name: "Bosnia and Herzegovina", koreanName: "보스니아 헤르체고비나", group: "B", baseFormation: "4-2-3-1" },
  { countryCode: "QAT", name: "Qatar", koreanName: "카타르", group: "B", baseFormation: "4-2-3-1" },
  { countryCode: "SUI", name: "Switzerland", koreanName: "스위스", group: "B", baseFormation: "4-2-3-1" },
  // Group C
  { countryCode: "BRA", name: "Brazil", koreanName: "브라질", group: "C", baseFormation: "4-2-3-1" },
  { countryCode: "MAR", name: "Morocco", koreanName: "모로코", group: "C", baseFormation: "4-3-3" },
  { countryCode: "HAI", name: "Haiti", koreanName: "아이티", group: "C", baseFormation: "4-4-2" },
  { countryCode: "SCO", name: "Scotland", koreanName: "스코틀랜드", group: "C", baseFormation: "4-3-3" },
  // Group D
  { countryCode: "USA", name: "United States", koreanName: "미국", group: "D", baseFormation: "4-3-3" },
  { countryCode: "PAR", name: "Paraguay", koreanName: "파라과이", group: "D", baseFormation: "4-4-2" },
  { countryCode: "AUS", name: "Australia", koreanName: "호주", group: "D", baseFormation: "4-2-3-1" },
  { countryCode: "TUR", name: "Turkey", koreanName: "튀르키예", group: "D", baseFormation: "4-2-3-1" },
  // Group E
  { countryCode: "GER", name: "Germany", koreanName: "독일", group: "E", baseFormation: "4-2-3-1" },
  { countryCode: "CUW", name: "Curacao", koreanName: "퀴라소", group: "E", baseFormation: "4-4-2" },
  { countryCode: "CIV", name: "Ivory Coast", koreanName: "코트디부아르", group: "E", baseFormation: "4-3-3" },
  { countryCode: "ECU", name: "Ecuador", koreanName: "에콰도르", group: "E", baseFormation: "4-4-2" },
  // Group F
  { countryCode: "NED", name: "Netherlands", koreanName: "네덜란드", group: "F", baseFormation: "4-3-3" },
  { countryCode: "JPN", name: "Japan", koreanName: "일본", group: "F", baseFormation: "3-4-2-1" },
  { countryCode: "SWE", name: "Sweden", koreanName: "스웨덴", group: "F", baseFormation: "4-4-2" },
  { countryCode: "TUN", name: "Tunisia", koreanName: "튀니지", group: "F", baseFormation: "4-3-3" },
  // Group G
  { countryCode: "BEL", name: "Belgium", koreanName: "벨기에", group: "G", baseFormation: "3-4-3" },
  { countryCode: "EGY", name: "Egypt", koreanName: "이집트", group: "G", baseFormation: "4-3-3" },
  { countryCode: "IRN", name: "Iran", koreanName: "이란", group: "G", baseFormation: "4-4-2" },
  { countryCode: "NZL", name: "New Zealand", koreanName: "뉴질랜드", group: "G", baseFormation: "4-4-2" },
  // Group H
  { countryCode: "ESP", name: "Spain", koreanName: "스페인", group: "H", baseFormation: "4-3-3" },
  { countryCode: "CPV", name: "Cape Verde", koreanName: "카보베르데", group: "H", baseFormation: "4-4-2" },
  { countryCode: "KSA", name: "Saudi Arabia", koreanName: "사우디아라비아", group: "H", baseFormation: "3-4-3" },
  { countryCode: "URU", name: "Uruguay", koreanName: "우루과이", group: "H", baseFormation: "4-3-3" },
  // Group I
  { countryCode: "FRA", name: "France", koreanName: "프랑스", group: "I", baseFormation: "4-3-3" },
  { countryCode: "SEN", name: "Senegal", koreanName: "세네갈", group: "I", baseFormation: "4-3-3" },
  { countryCode: "IRQ", name: "Iraq", koreanName: "이라크", group: "I", baseFormation: "4-2-3-1" },
  { countryCode: "NOR", name: "Norway", koreanName: "노르웨이", group: "I", baseFormation: "4-3-3" },
  // Group J
  { countryCode: "ARG", name: "Argentina", koreanName: "아르헨티나", group: "J", baseFormation: "4-3-3" },
  { countryCode: "ALG", name: "Algeria", koreanName: "알제리", group: "J", baseFormation: "4-3-3" },
  { countryCode: "AUT", name: "Austria", koreanName: "오스트리아", group: "J", baseFormation: "4-2-3-1" },
  { countryCode: "JOR", name: "Jordan", koreanName: "요르단", group: "J", baseFormation: "3-4-2-1" },
  // Group K
  { countryCode: "POR", name: "Portugal", koreanName: "포르투갈", group: "K", baseFormation: "4-3-3" },
  { countryCode: "COD", name: "DR Congo", koreanName: "콩고민주공화국", group: "K", baseFormation: "4-4-2" },
  { countryCode: "UZB", name: "Uzbekistan", koreanName: "우즈베키스탄", group: "K", baseFormation: "3-4-3" },
  { countryCode: "COL", name: "Colombia", koreanName: "콜롬비아", group: "K", baseFormation: "4-2-3-1" },
  // Group L
  { countryCode: "ENG", name: "England", koreanName: "잉글랜드", group: "L", baseFormation: "4-3-3" },
  { countryCode: "CRO", name: "Croatia", koreanName: "크로아티아", group: "L", baseFormation: "4-3-3" },
  { countryCode: "GHA", name: "Ghana", koreanName: "가나", group: "L", baseFormation: "4-2-3-1" },
  { countryCode: "PAN", name: "Panama", koreanName: "파나마", group: "L", baseFormation: "5-4-1" },
];

export const GROUP_NAMES = Array.from(
  new Set(NATIONAL_TEAMS.map((t) => t.group))
).sort();

// database에 실제로 import된 팀 코드 목록입니다.
// 다른 팀들은 아직 players 테이블에 명단이 없어서 잠금 표시를 유지합니다.
export const IMPORTED_TEAM_CODES = new Set(["ARG", "KOR", "RSA", "MEX", "CZE"]);

export function getTeamsByGroup(group: string): NationalTeamSummary[] {
  return NATIONAL_TEAMS.filter((t) => t.group === group);
}

export function getTeamByCountryCode(
  countryCode: string
): NationalTeamSummary | null {
  return NATIONAL_TEAMS.find((t) => t.countryCode === countryCode) ?? null;
}
