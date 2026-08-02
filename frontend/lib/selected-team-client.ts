/**
 * 지금은 실제 로그인/세션/서버 저장 기능이 없는 단계라서, 브라우저 localStorage로
 * "현재 선택한 국가대표팀"을 임시로 기억해둔다.
 * ⚠️ 이 파일은 반드시 "use client" 컴포넌트 안에서만 호출할 것 (window 사용).
 * 나중에 실제 "저장된 게임 불러오기" 기능을 만들 때는 이 부분을 서버 세션/DB 기반으로 교체해야 함.
 */
const KEY = "betnp:selectedTeamCode";

export function getSelectedTeamCode(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(KEY);
}

export function setSelectedTeamCode(countryCode: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, countryCode);
}
