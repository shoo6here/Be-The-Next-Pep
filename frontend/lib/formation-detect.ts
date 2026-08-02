import type { FormationName, PositionSlot } from "@/types";

/** 같은 "줄(라인)"로 묶을 y좌표 최대 간격. 이 값보다 더 벌어지면 다른 줄로 취급한다. */
const LINE_GAP_THRESHOLD = 10;

/**
 * 현재 슬롯 좌표(GK 제외 10명)를 골문에서 먼 순서(y 내림차순)로 정렬한 뒤,
 * y좌표 간격이 LINE_GAP_THRESHOLD보다 벌어지는 지점마다 새 "줄"로 나누고,
 * 각 줄의 인원수를 이어붙여서 포메이션 이름을 직접 만든다.
 *
 * 예: 뒷줄 4명 - 중간줄 3명 - 앞줄 3명 이면 "4-3-3"이 나온다.
 * 슬롯을 살짝 움직여도(줄 소속이 안 바뀌면) 같은 이름이 유지되고,
 * 다른 줄로 넘어갈 만큼 크게 움직이면 이름이 바뀐다.
 *
 * 결과 문자열이 우리가 아는 12개 프리셋 이름과 일치하면 그 FormationName을
 * 반환하고, 새로운 조합(프리셋에 없는 모양)이면 그 문자열을 "커스텀 포메이션"
 * 이름으로 그대로 반환한다 (타입상 FormationName이 아닐 수 있어 string으로 반환).
 */
export function detectFormationLabel(slots: PositionSlot[]): string {
  const ys = slots
    .filter((s) => s.id !== "GK")
    .map((s) => s.y)
    .sort((a, b) => b - a); // 골문(자기 진영)에서 먼 순서 = y 큰 값부터

  if (ys.length === 0) return "-";

  const groups: number[][] = [[ys[0]]];
  for (let i = 1; i < ys.length; i++) {
    const lastGroup = groups[groups.length - 1];
    const prevY = lastGroup[lastGroup.length - 1];
    if (prevY - ys[i] > LINE_GAP_THRESHOLD) {
      groups.push([ys[i]]);
    } else {
      lastGroup.push(ys[i]);
    }
  }

  return groups.map((g) => g.length).join("-");
}

/** detectFormationLabel의 결과가 우리가 알고 있는 프리셋 이름 중 하나인지 확인 */
export function isKnownFormation(
  label: string,
  presetNames: FormationName[]
): label is FormationName {
  return (presetNames as string[]).includes(label);
}
