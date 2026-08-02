"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormationName, PositionSlot, TacticalSettings } from "@/types";
import { FORMATION_PRESETS } from "@/lib/sample-data";
import PitchMarkings from "./PitchMarkings";

interface TacticalAnimationBoardProps {
  ourFormation: FormationName;
  settings: TacticalSettings;
  /** 지정하면 내부 탭 대신 이 시나리오로 강제 고정된다 (실시간 경기 엔진에서 사용). */
  forcedScenario?: Scenario;
  /** true면 상단 ①공격/②수비/③코너킥 탭 버튼을 숨긴다 (forcedScenario와 같이 씀). */
  hideTabs?: boolean;
  /** 공격 시나리오에서 우리가 득점하는 순간마다 호출됨. 득점자 등번호/이름 포함. */
  onGoal?: (scorer: { number: number; name: string; isPenalty?: boolean }) => void;
  /** 수비 시나리오에서 상대에게 실점하는 순간마다 호출됨. 득점자 등번호/이름 포함. */
  onConceded?: (scorer: { number: number; name: string; isPenalty?: boolean }) => void;
  /** 우리 슈팅이 수비수 몸에 맞고 코너킥으로 이어지는 순간 호출됨 (상위에서 코너킥
   *  시나리오로 전환시키는 데 사용). */
  onCornerAwarded?: () => void;
  /** 반칙이 일어난 실제 지점(퍼센트 좌표, 0~100). 프리킥/페널티킥 위치 결정에 쓰인다.
   *  x가 박스 안쪽 범위면 자동으로 페널티킥으로 전환된다. */
  foulPosition?: { x: number; y: number; awardedTo: "our" | "opponent" };
  /** 패스 빈도 (0~100): 낮을수록 빌드업 단계를 적게 거치고 빨리 전방으로 넘어간다. */
  passFrequency?: number;
  /** 강한 태클 빈도 (0~100): 높을수록 파울이 잦아진다 (경기 엔진에서 파울 판정에 사용). */
  tackleFrequency?: number;
  /** 상대 포메이션/라인 설정 — 사용자가 직접 고르지 않고 상위 컴포넌트가
   *  (실제 상대팀의 baseFormation/baseStats에서) 자동으로 넘겨준다.
   *  값을 안 주면 "연습용 기본 상대"(4-4-2, 적당히 낮은 라인)로 동작한다. */
  opponentFormation?: FormationName;
  opponentLinePosition?: number;
  opponentLineGap?: number;
  /** 실제 선수 능력치 + 이름/등번호 (slotId -> 정보). 있으면 화면에 실제
   *  등번호/이름을 표시하고, 뒷공간 침투/슈팅 대 GK 선방 판정에도 실제 PAC/SHO/PHY
   *  (GK는 DIV) 값을 쓴다. 없으면 포지션 라벨 + 70 근사치로 대체된다. */
  ourPlayers?: Record<
    string,
    {
      pac?: number;
      sho?: number;
      pas?: number;
      dri?: number;
      def?: number;
      phy?: number;
      name?: string;
      number?: number;
    } | null
  >;
  opponentPlayers?: Record<
    string,
    {
      pac?: number;
      sho?: number;
      pas?: number;
      dri?: number;
      def?: number;
      phy?: number;
      name?: string;
      number?: number;
    } | null
  >;
  /** 체력 비율 (0~1). 경기 후반으로 갈수록 낮아져서 태클 성공률에 반영된다. 기본 1(풀체력). */
  staminaRatio?: number;
  /** true면 "OO 클리어!"/"실점..." 같은 화면 전체 배너를 안 띄운다 (실시간 경기 화면에서 사용). */
  hideResultBanners?: boolean;
  /** 지정하면 내부 슬라이더 대신 이 값으로 측면 편향이 고정된다 (실시간 경기 엔진이 주기적으로 바꿔줌). */
  forcedSideBias?: number;
  /** true면 모든 내부 타이머(빌드업 진행, 앰비언트 이동 등)를 멈추고 "PAUSED" 배너를 띄운다. */
  paused?: boolean;
  /** 값이 바뀔 때마다(0분/45분/득점 직후) 킥오프 장면을 재생한다. */
  kickoffTrigger?: number;
  /** 이번 킥오프를 누가 하는지. "our"면 우리 팀 두 명이 센터서클에서 탭. */
  kickoffTeam?: "our" | "opponent";
}

type Scenario = "attack" | "defense" | "corner-counter" | "freekick" | "penalty";
type AttackPhase = "buildup" | "layoff" | "run" | "link" | "finish" | "drop" | "longball";
type AttackMode = "left-flank" | "right-flank" | "left-half-space" | "right-half-space" | "central-through";
type Vec = { x: number; y: number };

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}
function classifyLine(y: number): "DF" | "MF" | "FW" {
  if (y >= 70) return "DF";
  if (y >= 45) return "MF";
  return "FW";
}
function findSlot(list: PositionSlot[], ids: string[]): PositionSlot | undefined {
  for (const id of ids) {
    const found = list.find((s) => s.id === id);
    if (found) return found;
  }
  return undefined;
}
/**
 * sideBias는 이제 "결정"이 아니라 "확률 가중치"다. -70이면 좌측 공격이 나올 확률이
 * 70%(우측 30%)라는 뜻이지, 매번 무조건 좌측이라는 뜻이 아니다.
 * forceCentral이 true면(측면이 연속으로 막혔을 때) 무조건 중앙 스루패스로 뽑는다.
 */
function rollAttackMode(bias: number, forceCentral: boolean): AttackMode {
  if (forceCentral) return "central-through";
  if (Math.abs(bias) <= 9) return "central-through";

  const magnitude = Math.abs(bias);
  const dominantSideProb = clamp(magnitude, 50, 95) / 100; // -70 -> 0.70
  const dominantSide: "left" | "right" = bias < 0 ? "left" : "right";
  const rolledSide = Math.random() < dominantSideProb ? dominantSide : dominantSide === "left" ? "right" : "left";
  const useFlank = magnitude >= 50; // 편향이 강할수록 측면 크로스, 약하면 하프스페이스

  if (rolledSide === "left") return useFlank ? "left-flank" : "left-half-space";
  return useFlank ? "right-flank" : "right-half-space";
}

/** 역습 주자의 진행률(progress, 0~1)에 따른 좌표. 렌더링과 수비 마킹 로직이 같은 걸 참조한다. */
function runnerPositionAt(slot: PositionSlot, index: number, progress: number, isCounterPhase: boolean): Vec {
  const startY = 40 - index * 4;
  const endY = 90 - index * 4;
  const y = isCounterPhase ? startY + (endY - startY) * progress : startY;
  const x = slot.x + (50 - slot.x) * (isCounterPhase ? progress * 0.4 : 0);
  return { x, y };
}

/**
 * GK에서 시작해서 "가장 가까운 아직 안 거친 선수"에게만 계속 넘기는 현실적인 패스 체인.
 * - LB<->RB, LW<->RW 처럼 거리가 먼 패스는 원칙적으로 안 나오게(최근접 이웃 방식).
 * - 단, 풀백(LB/RB/LWB/RWB)에 있을 때는 20% 확률로 반대편 넓은 쪽으로 전환 패스도 나온다
 *   (실제 축구에서 가끔 나오는 사이드 스위칭).
 * - 가장 전진한 선수(공격 방향 기준 y가 가장 작은=상대 골문에 가장 가까운 선수)는
 *   항상 체인의 마지막(슈터)으로 고정한다 — 그래야 "마지막 선수가 슈팅"이 항상 성립한다.
 */
function buildRealisticPassChain(
  slots: PositionSlot[],
  attackDirection: "toward-zero" | "toward-hundred" = "toward-zero",
  opponentSlotsForMarking?: PositionSlot[],
  mustIncludeId?: string
): PositionSlot[] {
  const gk = slots.find((s) => s.id === "GK");
  const withoutGk = slots.filter((s) => s.id !== "GK");
  if (withoutGk.length === 0) return gk ? [gk] : [];

  const striker = [...withoutGk].sort((a, b) =>
    attackDirection === "toward-zero" ? a.y - b.y : b.y - a.y
  )[0]; // 공격 방향 기준으로 가장 전진한 선수
  const pool = withoutGk.filter((s) => s.id !== striker.id);

  const chain: PositionSlot[] = gk ? [gk] : [];
  let current = chain[0] ?? striker;

  // 스위칭 패스(반대편 전환)는 풀백에서만 나오고, 목적지는 "반대편 윙/윙백/측면MF"까지만
  // 허용한다 (LB->RB, LW->RW, LM->RM처럼 정확히 대칭인 상대에게는 안 감).
  const SWITCH_TARGET_IDS = ["LW", "RW", "LM", "RM", "LWB", "RWB"];
  const MIRROR_OF: Record<string, string> = {
    LB: "RB",
    RB: "LB",
    LW: "RW",
    RW: "LW",
    LM: "RM",
    RM: "LM",
    LWB: "RWB",
    RWB: "LWB",
  };

  function markingDensity(candidate: PositionSlot): number {
    if (!opponentSlotsForMarking) return 0;
    return opponentSlotsForMarking.filter(
      (o) => Math.hypot(o.x - candidate.x, o.y - candidate.y) < 14
    ).length;
  }

  while (pool.length > 0) {
    const isFullback = ["LB", "RB", "LWB", "RWB"].includes(current.id);
    if (isFullback && pool.length > 2 && Math.random() < 0.2) {
      const oppositeWide = pool
        .filter((s) => SWITCH_TARGET_IDS.includes(s.id))
        .filter((s) => (current.x < 50 ? s.x > 50 : s.x < 50))
        .sort((a, b) => Math.abs(b.x - current.x) - Math.abs(a.x - current.x))[0];
      if (oppositeWide) {
        chain.push(oppositeWide);
        current = oppositeWide;
        pool.splice(pool.indexOf(oppositeWide), 1);
        continue;
      }
    }
    // ⚠️ 뒤로(덜 전진한 선수한테) 가는 패스는 어쩔 수 없을 때만 허용한다.
    const isForward = (s: PositionSlot) =>
      attackDirection === "toward-zero" ? s.y <= current.y + 5 : s.y >= current.y - 5;
    const forwardCandidates = pool.filter(isForward);

    // ⚠️ 전진할 후보가 더 없으면(공격이 무르익었으면) 남은 뒷선수들을 억지로
    // 다 거치지 않고 바로 슈터에게 넘어간다 — 슛 직전에 갑자기 CM/CB한테
    // 백패스하는 부자연스러운 장면을 막는다.
    // ⚠️ 전진할 후보가 없어서 끊기기 직전인데, 반드시 거쳐야 할 선수(이번 각본의
    // 주인공)가 아직 안 거쳐졌으면 그 선수를 강제로 다음으로 넣는다. 이걸 안 하면
    // 주인공이 체인에서 통째로 빠질 수 있고, 그러면 "주인공에게 공이 도달하는지"를
    // 감시하는 로직이 영원히 조건을 못 만족해서 공이 그 자리에 멈춰버리는 버그가 생긴다.
    if (forwardCandidates.length === 0) {
      if (mustIncludeId) {
        const forced = pool.find((s) => s.id === mustIncludeId);
        if (forced) {
          chain.push(forced);
          pool.splice(pool.indexOf(forced), 1);
          current = forced;
          continue;
        }
      }
      break;
    }

    // 정확히 좌우 대칭인 상대(LB<->RB, LW<->RW, LM<->RM)는 다른 후보가 있으면 배제한다.
    const nonMirror = forwardCandidates.filter((s) => MIRROR_OF[current.id] !== s.id);
    // ⚠️ "인접 라인끼리만" 패스한다 (DF<->FW 직통 금지). RW(FW라인)가 CB(DF라인)에게
    // 패스하는 것처럼 두 단계를 건너뛰는 비현실적인 연결을 원천 차단한다.
    const LINE_RANK = { DF: 0, MF: 1, FW: 2 } as const;
    const adjacentLine = nonMirror.filter(
      (s) => Math.abs(LINE_RANK[classifyLine(s.y)] - LINE_RANK[classifyLine(current.y)]) <= 1
    );
    const candidates = adjacentLine.length > 0 ? adjacentLine : nonMirror.length > 0 ? nonMirror : forwardCandidates;

    // ── Utility Score: Score = w1*패스성공확률 + w2*전진도 - w3*수비밀집도 ──
    const scored = candidates.map((cand) => {
      const dist = Math.hypot(cand.x - current.x, cand.y - current.y);
      const passSuccessChance = clamp(1 - dist / 70, 0.15, 1);
      const rawProgress =
        attackDirection === "toward-zero" ? current.y - cand.y : cand.y - current.y;
      const progress = clamp(rawProgress / 40, -1, 1);
      const density = markingDensity(cand);
      const score = 0.5 * passSuccessChance + 0.35 * progress - 0.15 * density;
      return { cand, score };
    });
    scored.sort((a, b) => b.score - a.score);
    const next = scored[0].cand;

    chain.push(next);
    pool.splice(pool.indexOf(next), 1);
    current = next;
  }
  chain.push(striker);
  return chain;
}

function computeOurSlots(
  slots: PositionSlot[],
  settings: TacticalSettings,
  lineGap: number,
  sideBias: number,
  pushForward: number,
  defenseBlockPosition: number
): PositionSlot[] {
  const centerX = 50;
  const lineShift = (settings.defensiveLine - 50) * 0.3;
  const blockShift = (defenseBlockPosition - 50) * 0.35;
  const gapFactor = (lineGap - 50) * 0.22;
  const widthScale = 0.6 + (settings.width / 100) * 0.8;
  const biasShift = (sideBias / 100) * 14;

  return slots.map((slot) => {
    if (slot.id === "GK") return { ...slot, y: 50 + clamp(slot.y, 0, 100) * 0.5 };

    const line = classifyLine(slot.y);
    let y = slot.y - lineShift - blockShift;
    if (line === "MF") y += gapFactor;
    if (line === "FW") y += gapFactor * 1.8;

    let x = centerX + (slot.x - centerX) * widthScale;
    if (line === "FW" || line === "MF") x += biasShift;

    const baseY = 50 + clamp(y, 0, 100) * 0.5;
    const attackY = 8 + clamp(y, 0, 100) * 0.55;
    const finalY = baseY + (attackY - baseY) * pushForward;

    return { ...slot, x: clamp(x, 4, 96), y: clamp(finalY, 6, 99) };
  });
}

/**
 * 상대 팀: x/y 둘 다 뒤집어서(우리와 마주보는 방향) 배치.
 * attackingIntoOurHalf=true(수비 상황)면 상대 공격진이 하프라인을 넘어 우리 진영
 * 깊숙이(y 51~98)까지 내려온다. 그 외(공격 상황의 텐백 등)는 기존처럼 자기 진영(0~50)에 머문다.
 */
function computeOpponentSlots(
  slots: PositionSlot[],
  linePosition: number, // 0(텐백/골대 앞) ~ 100(하프라인까지 전진)
  lineGapOpp: number, // 0~100: 상대 라인(DF-MF-FW) 간 간격
  attackingIntoOurHalf: boolean
): PositionSlot[] {
  const gapFactor = (lineGapOpp - 50) * 0.18;
  return slots.map((slot) => {
    const x = clamp(100 - slot.x, 2, 98);
    if (slot.id === "GK") return { ...slot, x, y: 3 };

    const flippedY = 100 - slot.y;
    let y: number;
    if (attackingIntoOurHalf) {
      y = 55 + clamp(flippedY, 0, 100) * 0.42;
    } else {
      const normal = clamp(flippedY, 0, 100) * 0.5;
      const parkTheBus = clamp(flippedY, 0, 100) * 0.42 + 2;
      const defensiveThird = 1 - linePosition / 100;
      y = normal + (parkTheBus - normal) * defensiveThird;

      const line = classifyLine(slot.y);
      if (line === "MF") y -= gapFactor;
      if (line === "FW") y -= gapFactor * 1.8;
    }
    return { ...slot, x, y: clamp(y, attackingIntoOurHalf ? 51 : 2, attackingIntoOurHalf ? 98 : 49) };
  });
}

const LAYOFF_MS = 450;
const RUN_MS = 1100;
const LINK_MS = 450;
const FINISH_MS = 500;

export default function TacticalAnimationBoard({
  ourFormation,
  settings,
  forcedScenario,
  hideTabs = false,
  onGoal,
  onConceded,
  onCornerAwarded,
  foulPosition,
  passFrequency = 50,
  tackleFrequency = 50,
  opponentFormation = "4-4-2",
  opponentLinePosition = 25,
  opponentLineGap = 50,
  ourPlayers,
  opponentPlayers,
  staminaRatio = 1,
  hideResultBanners = false,
  forcedSideBias,
  kickoffTrigger,
  kickoffTeam = "our",
  paused = false,
}: TacticalAnimationBoardProps) {
  const [internalScenario, setInternalScenario] = useState<Scenario>("attack");
  const scenario = forcedScenario ?? internalScenario;
  const setScenario = setInternalScenario; // forcedScenario가 있으면 탭이 안 보이니 사실상 안 쓰임

  function playerAttr(
    players:
      | Record<
          string,
          { pac?: number; sho?: number; pas?: number; dri?: number; def?: number; phy?: number } | null
        >
      | undefined,
    slotId: string,
    attr: "pac" | "sho" | "pas" | "dri" | "def" | "phy",
    fallback = 70
  ): number {
    return players?.[slotId]?.[attr] ?? fallback;
  }

  /** 화면에 표시할 텍스트: 실제 선수 정보가 있으면 등번호+이름, 없으면 포지션 라벨만. */
  function playerLabel(
    players: Record<string, { name?: string; number?: number } | null> | undefined,
    slotId: string,
    fallbackLabel: string
  ): { top: string; bottom?: string } {
    const p = players?.[slotId];
    if (p && p.number != null) {
      return { top: String(p.number), bottom: p.name };
    }
    return { top: fallbackLabel };
  }

  /** onGoal/onConceded 콜백에 넘길 득점자 정보(등번호+이름). 데이터 없으면 0/"" 처리. */
  function scorerInfo(
    players: Record<string, { name?: string; number?: number } | null> | undefined,
    slotId: string
  ): { number: number; name: string } {
    const p = players?.[slotId];
    return { number: p?.number ?? 0, name: p?.name ?? "" };
  }

  const [lineGap, setLineGap] = useState(50);
  const [internalSideBias, setInternalSideBias] = useState(-70);
  const sideBias = forcedSideBias ?? internalSideBias;
  const setSideBias = setInternalSideBias;
  const [defenseBlockPosition, setDefenseBlockPosition] = useState(30);
  const [heldBackIds, setHeldBackIds] = useState<Set<string>>(new Set());
  const [cornerTakerId, setCornerTakerId] = useState<string | null>(null);

  const pushForward = scenario === "attack" ? 1 : 0;
  const attackingIntoOurHalf = scenario === "defense";

  const ourSlots = useMemo(
    () =>
      computeOurSlots(
        FORMATION_PRESETS[ourFormation].slots,
        settings,
        lineGap,
        sideBias,
        pushForward,
        defenseBlockPosition
      ),
    [ourFormation, settings, lineGap, sideBias, pushForward, defenseBlockPosition]
  );
  const opponentSlots = useMemo(
    () =>
      computeOpponentSlots(
        FORMATION_PRESETS[opponentFormation].slots,
        opponentLinePosition,
        opponentLineGap,
        attackingIntoOurHalf
      ),
    [opponentFormation, opponentLinePosition, opponentLineGap, attackingIntoOurHalf]
  );

  const outfieldIds = useMemo(
    () => FORMATION_PRESETS[ourFormation].slots.filter((s) => s.id !== "GK").map((s) => s.id),
    [ourFormation]
  );
  useEffect(() => {
    setHeldBackIds(new Set(outfieldIds.slice(0, 2)));
  }, [outfieldIds]);
  useEffect(() => {
    const attacking = outfieldIds.filter((id) => !heldBackIds.has(id));
    const defaultTaker = attacking.find((id) => id.startsWith("CM")) ?? attacking[0] ?? null;
    setCornerTakerId(defaultTaker);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ourFormation]);

  const intervalMs = clamp(1700 - settings.buildUpSpeed * 13, 300, 1700);

  // ── 측면 편향은 확률적으로만 반영되고, 매 공격 사이클마다 새로 뽑힌다 ──
  const [attackMode, setAttackMode] = useState<AttackMode>(() => rollAttackMode(sideBias, false));
  const [consecutiveFlankFailures, setConsecutiveFlankFailures] = useState(0);

  // 4-1-2-3(단독 수비형 미드필더)일 때 라볼피아나 빌드업 패턴 사용
  const isLaVolpiana = ourFormation === "4-1-2-3";
  const [volpianaSide, setVolpianaSide] = useState<"left" | "right">("left");
  const [volpianaFinish, setVolpianaFinish] = useState<"solo" | "cross">("solo");

  // ============================================================
  // 공격 상황
  // ============================================================
  const ourLW = useMemo(() => findSlot(ourSlots, ["LWB", "LW", "LM", "AM_L", "LB"]), [ourSlots]);
  const ourRW = useMemo(() => findSlot(ourSlots, ["RWB", "RW", "RM", "AM_R", "RB"]), [ourSlots]);
  const ourST = useMemo(() => findSlot(ourSlots, ["ST", "ST_L", "ST_R"]), [ourSlots]);

  // 이번 사이클의 각본상 "주인공"이 누구일지 미리 계산해서(script보다 먼저 필요),
  // 패스 체인이 그 선수를 반드시 거치도록 강제한다.
  const provisionalProtagonistId = useMemo(() => {
    switch (attackMode) {
      case "left-flank":
      case "left-half-space":
        return ourLW?.id;
      case "right-flank":
      case "right-half-space":
        return ourRW?.id;
      default:
        return ourST?.id;
    }
  }, [attackMode, ourLW, ourRW, ourST]);

  const passOrder = useMemo(
    () => buildRealisticPassChain(ourSlots, "toward-zero", opponentSlots, provisionalProtagonistId),
    [ourSlots, opponentSlots, provisionalProtagonistId]
  );

  const oppRB = useMemo(() => findSlot(opponentSlots, ["RB", "RWB"]), [opponentSlots]);
  const oppLB = useMemo(() => findSlot(opponentSlots, ["LB", "LWB"]), [opponentSlots]);
  const oppCBR = useMemo(() => findSlot(opponentSlots, ["CB_R"]), [opponentSlots]);
  const oppCBL = useMemo(() => findSlot(opponentSlots, ["CB_L"]), [opponentSlots]);
  const oppCBC = useMemo(() => findSlot(opponentSlots, ["CB_C", "CB"]), [opponentSlots]);

  const script = useMemo(() => {
    switch (attackMode) {
      case "left-flank":
        return {
          protagonist: ourLW,
          scorer: ourST,
          markers: [oppRB ?? oppCBC],
          crossNeeded: true,
          runTarget: { x: 14, y: 13 } as Vec,
        };
      case "right-flank":
        return {
          protagonist: ourRW,
          scorer: ourST,
          markers: [oppLB ?? oppCBC],
          crossNeeded: true,
          runTarget: { x: 86, y: 13 } as Vec,
        };
      case "left-half-space":
        return {
          protagonist: ourLW,
          scorer: ourLW,
          markers: [oppCBR ?? oppCBC],
          crossNeeded: false,
          runTarget: { x: 32, y: 11 } as Vec,
        };
      case "right-half-space":
        return {
          protagonist: ourRW,
          scorer: ourRW,
          markers: [oppCBL ?? oppCBC],
          crossNeeded: false,
          runTarget: { x: 68, y: 11 } as Vec,
        };
      case "central-through":
      default:
        return {
          protagonist: ourST,
          scorer: ourST,
          markers: [oppCBL, oppCBR].filter(Boolean) as PositionSlot[],
          crossNeeded: false,
          runTarget: { x: 50, y: 9 } as Vec,
        };
    }
  }, [attackMode, ourLW, ourRW, ourST, oppRB, oppLB, oppCBR, oppCBL, oppCBC]);

  const ourHelper = useMemo(() => {
    if (!script.protagonist) return undefined;
    // 중앙 스루패스 상황에서, 상대 수비 라인이 하프라인 근처까지 올라와 있으면
    // CM이 짧게 주고받기보다 CB가 뒷공간으로 직접 롱볼을 찔러주는 게 더 현실적이다.
    if (attackMode === "central-through" && opponentLinePosition >= 60) {
      const cb = findSlot(ourSlots, ["CB_C", "CB_L", "CB_R", "CB"]);
      if (cb) return cb;
    }
    const candidates = ourSlots.filter(
      (s) => classifyLine(s.y) === "MF" && s.id !== script.protagonist!.id
    );
    if (candidates.length === 0) return undefined;
    return [...candidates].sort(
      (a, b) =>
        Math.hypot(a.x - script.protagonist!.x, a.y - script.protagonist!.y) -
        Math.hypot(b.x - script.protagonist!.x, b.y - script.protagonist!.y)
    )[0];
  }, [ourSlots, script, attackMode, opponentLinePosition]);

  const canScript =
    scenario === "attack" &&
    !!script.protagonist &&
    !!script.scorer &&
    !!ourHelper &&
    script.markers.length > 0 &&
    script.markers.every(Boolean);

  const [ballIndex, setBallIndex] = useState(0);
  const [phase, setPhase] = useState<AttackPhase>("buildup");
  const [override, setOverride] = useState<Record<string, Vec>>({});
  const [scorerId, setScorerId] = useState<string | null>(null);
  const [isGoalFlash, setIsGoalFlash] = useState(false);
  const [lastScorerLabel, setLastScorerLabel] = useState<{ number: number; name: string } | null>(null);

  // 새 공격 사이클이 시작될 때마다(ballIndex=0으로 리셋된 시점) 측면 편향을 새로 굴린다.
  // 측면이 2회 연속 막혔으면 이번엔 무조건 중앙 스루패스로 우회한다.
  useEffect(() => {
    if (scenario !== "attack" || phase !== "buildup" || ballIndex !== 0) return;
    setAttackMode(rollAttackMode(sideBias, consecutiveFlankFailures >= 2));
    if (consecutiveFlankFailures >= 2) setConsecutiveFlankFailures(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario, phase, ballIndex, sideBias]);

  useEffect(() => {
    if (scenario !== "attack" || phase !== "buildup" || paused) return;
    // 패스 빈도가 낮으면(롱볼 위주) 한 틱에 2단계씩 건너뛰어서 더 다이렉트하게 전개된다.
    const step = passFrequency < 35 ? 2 : 1;
    const timer = setInterval(() => {
      setBallIndex((i) => Math.min(i + step, passOrder.length - 1));
    }, intervalMs);
    return () => clearInterval(timer);
  }, [scenario, phase, intervalMs, passOrder.length, passFrequency]);

  useEffect(() => {
    if (scenario !== "attack" || phase !== "buildup") return;
    if (isLaVolpiana) {
      const dmIndex = passOrder.findIndex((s) => s.id === "DM");
      if (dmIndex >= 0 && ballIndex >= dmIndex) setPhase("drop");
      else if (dmIndex < 0 && ballIndex === passOrder.length - 1) {
        // DM 슬롯을 못 찾으면(예외 상황) 기존 단순 골 처리로 대체
        const fallbackScorer = passOrder[passOrder.length - 1];
        setLastScorerLabel(scorerInfo(ourPlayers, fallbackScorer.id));
        setIsGoalFlash(true);
        onGoal?.(scorerInfo(ourPlayers, fallbackScorer.id));
        setTimeout(() => setIsGoalFlash(false), 1100);
        setBallIndex(0);
      }
      return;
    }
    if (canScript) {
      const pIndex = passOrder.findIndex((s) => s.id === script.protagonist!.id);
      if (pIndex >= 0 && ballIndex >= pIndex) setPhase("layoff");
    } else if (ballIndex === passOrder.length - 1) {
      const fallbackScorer = passOrder[passOrder.length - 1];
      setLastScorerLabel(scorerInfo(ourPlayers, fallbackScorer.id));
      setIsGoalFlash(true);
      onGoal?.(scorerInfo(ourPlayers, fallbackScorer.id));
      setTimeout(() => setIsGoalFlash(false), 1100);
      setBallIndex(0);
    }
  }, [ballIndex, scenario, phase, canScript, passOrder, script, isLaVolpiana]);

  // ── 라볼피아나 전용: DM이 센터백 사이로 드롭 → 좌/우 윙에게 롱패스 → 단독 마무리 or 크로스 ──
  useEffect(() => {
    if (scenario !== "attack" || !isLaVolpiana) return;

    if (phase === "drop") {
      const dm = findSlot(ourSlots, ["DM"]);
      if (!dm) {
        setPhase("buildup");
        return;
      }
      const cbL = findSlot(ourSlots, ["CB_L"]);
      const cbR = findSlot(ourSlots, ["CB_R"]);
      const cbC = findSlot(ourSlots, ["CB_C", "CB"]);
      // 센터백들과 같은 y축(같은 라인)에 서도록 맞춘다 — 실제로 백3을 형성하는 모습
      const cbY =
        cbL && cbR ? (cbL.y + cbR.y) / 2 : cbC ? cbC.y : dm.y;
      const dropTarget = { x: 50, y: cbY };
      setOverride({ [`our-${dm.id}`]: dropTarget, ball: dropTarget });
      const t = setTimeout(() => setPhase("longball"), 600);
      return () => clearTimeout(t);
    }

    if (phase === "longball") {
      const wing = findSlot(ourSlots, volpianaSide === "left" ? ["LW", "LM"] : ["RW", "RM"]);
      if (!wing) {
        setPhase("buildup");
        return;
      }
      setOverride((prev) => ({ ...prev, ball: { x: wing.x, y: wing.y } }));
      setVolpianaFinish(Math.random() < 0.5 ? "solo" : "cross");
      const t = setTimeout(() => setPhase("finish"), 700);
      return () => clearTimeout(t);
    }

    if (phase === "finish") {
      const wing = findSlot(ourSlots, volpianaSide === "left" ? ["LW", "LM"] : ["RW", "RM"]);
      const st = findSlot(ourSlots, ["ST", "ST_L", "ST_R"]);
      if (!wing) return;

      let scorerSlotId: string;
      if (volpianaFinish === "solo" || !st) {
        const finishPos = { x: 50 + (volpianaSide === "left" ? -6 : 6), y: 8 };
        setOverride((prev) => ({ ...prev, [`our-${wing.id}`]: finishPos, ball: finishPos }));
        setScorerId(wing.id);
        scorerSlotId = wing.id;
      } else {
        const finishPos = { x: 50, y: 9 };
        setOverride((prev) => ({ ...prev, [`our-${st.id}`]: finishPos, ball: finishPos }));
        setScorerId(st.id);
        scorerSlotId = st.id;
      }

      const t = setTimeout(() => {
        setOverride((prev) => ({ ...prev, ball: { x: 50, y: 3 } }));
        setTimeout(() => {
          setIsGoalFlash(true);
          setLastScorerLabel(scorerInfo(ourPlayers, scorerSlotId));
          onGoal?.(scorerInfo(ourPlayers, scorerSlotId));
          setTimeout(() => setIsGoalFlash(false), 1100);
          setOverride({});
          setScorerId(null);
          setBallIndex(0);
          setVolpianaSide((s) => (s === "left" ? "right" : "left")); // 다음 사이클엔 반대쪽
          setPhase("buildup");
        }, 400);
      }, 500);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, scenario, isLaVolpiana, volpianaSide, ourSlots]);

  const [duelFlash, setDuelFlash] = useState<string | null>(null);
  const [offsideLines, setOffsideLines] = useState<{ defenderY: number; attackerY: number } | null>(null);

  useEffect(() => {
    if (scenario !== "attack" || phase === "buildup" || !canScript || isLaVolpiana) return;
    const p = script.protagonist!;
    let runOutcomeSucceeded = true;
    let shotOutcomeSaved = false;
    let cornerAwarded = false;
    let offsideDetected = false;

    if (phase === "layoff") {
      // 윙어(협 프로타고니스트)가 인접 미드필더에게 백패스
      setOverride((prev) => ({ ...prev, ball: { x: ourHelper!.x, y: ourHelper!.y } }));
    } else if (phase === "run") {
      // 백패스한 그 타이밍에 침투 시작. 마커 2명일 때 서로 겹치지 않게 좌우/앞뒤로 분산.
      const nextOverride: Record<string, Vec> = { [`our-${p.id}`]: script.runTarget };
      script.markers.forEach((m, idx) => {
        if (!m) return;
        const lag = script.crossNeeded ? 0 : 7;
        const sideOffset = script.markers.length > 1 ? (idx === 0 ? -7 : 7) : 0;
        const dir = m.x < 50 ? 1 : -1; // 각 마커 자신의 원래 위치 기준
        nextOverride[`opp-${m.id}`] = {
          x: clamp(script.runTarget.x + dir * lag + sideOffset, 4, 96),
          y: clamp(script.runTarget.y + 5 + idx * 4, 4, 96),
        };
      });
      setOverride((prev) => ({ ...prev, ...nextOverride }));

      // ── 돌파 점수 = PAC*0.6 + DRI*0.4 - 상대 DEF. 항상 성공하지 않는다. ──
      const primaryMarker = script.markers[0];
      const attackerPac = playerAttr(ourPlayers, p.id, "pac");
      const attackerDri = playerAttr(ourPlayers, p.id, "dri");
      const defenderDef = primaryMarker ? playerAttr(opponentPlayers, primaryMarker.id, "def") : 70;
      const breakScore = attackerPac * 0.6 + attackerDri * 0.4 - defenderDef;
      const successChance = clamp(50 + breakScore * 0.7, 12, 90);
      runOutcomeSucceeded = Math.random() * 100 < successChance;
      if (!runOutcomeSucceeded) {
        setDuelFlash(`${primaryMarker?.label ?? "수비수"} 커버 성공! (DEF ${defenderDef} vs 돌파점수 ${Math.round(breakScore)})`);
        setTimeout(() => setDuelFlash(null), 1200);
        if (attackMode !== "central-through") setConsecutiveFlankFailures((c) => c + 1);
      } else if (attackMode !== "central-through") {
        setConsecutiveFlankFailures(0);
      }
    } else if (phase === "link") {
      // 미드필더가 침투한 윙어/ST에게 다시 전진패스 — 이 순간이 오프사이드 판정 스냅샷 시점.
      const protagonistPos = override[`our-${p.id}`] ?? script.runTarget;

      // ── 오프사이드 판정: 패스 나가는 순간의 위치로 스냅샷 ──
      //   조건: (상대 진영에 있음) AND (공보다 전진) AND (상대 최종 2번째 수비수보다 전진)
      //   우리 좌표계는 y가 작을수록 전진(상대 골문 방향)이라, "전진"은 y가 더 작다는 뜻.
      const oppSortedByDepth = [...opponentSlots].sort((a, b) => a.y - b.y); // 상대 골문에서 가까운 순
      const secondLastDefenderY = oppSortedByDepth[1]?.y ?? 50; // GK 다음으로 깊은 수비수
      const ballAtPassY = ourHelper?.y ?? protagonistPos.y;
      offsideDetected =
        protagonistPos.y < 50 && protagonistPos.y < ballAtPassY && protagonistPos.y < secondLastDefenderY;

      if (offsideDetected) {
        setOffsideLines({ defenderY: secondLastDefenderY, attackerY: protagonistPos.y });
      } else {
        setOverride((prev) => ({ ...prev, ball: protagonistPos }));
      }
    } else if (phase === "finish") {
      const scriptedScorer = script.scorer!;
      // 침투해 있던 미드필더가 있으면 40% 확률로 컷백/세컨볼을 받아 그 선수가 득점자가 된다.
      const useLateRunner = lateRunnerId && Math.random() < 0.4;
      const scorer = useLateRunner ? ourSlots.find((s) => s.id === lateRunnerId) ?? scriptedScorer : scriptedScorer;

      let finishPos: Vec;
      if (script.crossNeeded || useLateRunner) {
        finishPos = { x: clamp(50 + (Math.random() < 0.5 ? 14 : -14), 22, 78), y: 10 };
        setOverride((prev) => {
          const next = { ...prev, [`our-${scorer.id}`]: finishPos, ball: finishPos };
          if (oppCBC) next[`opp-${oppCBC.id}`] = { x: 50, y: 15 };
          return next;
        });
      } else if (attackMode === "central-through") {
        finishPos = { x: 50, y: 5 };
        setOverride((prev) => ({ ...prev, [`our-${scorer.id}`]: finishPos, ball: finishPos }));
      } else {
        const cur = override[`our-${scorer.id}`] ?? { x: scorer.x, y: scorer.y };
        finishPos = { x: cur.x, y: clamp(cur.y - 4, 3, 18) };
        setOverride((prev) => ({ ...prev, [`our-${scorer.id}`]: finishPos, ball: finishPos }));
      }
      setScorerId(scorer.id);

      // ── 슛 성공 확률 = SHO/(SHO+상대GK DIV) * 거리 페널티. finishPos.y가 골대(y≈0)에서
      // 멀수록(값이 클수록) 페널티가 커진다. ──
      const shooterSho = playerAttr(ourPlayers, scorer.id, "sho");
      const gkDiv = playerAttr(opponentPlayers, "GK", "phy");
      const rawShotChance = shooterSho / (shooterSho + gkDiv);
      const distancePenalty = clamp(1 - finishPos.y / 40, 0.5, 1);
      const shotSuccessChance = clamp(rawShotChance * distancePenalty, 0.08, 0.92);
      shotOutcomeSaved = Math.random() > shotSuccessChance;
      // 안 들어간 경우, 40%는 GK 선방이 아니라 수비수 몸에 맞고 코너킥으로 이어진다.
      if (shotOutcomeSaved) {
        cornerAwarded = Math.random() < 0.4;
      }
    }

    const duration =
      phase === "layoff" ? LAYOFF_MS : phase === "run" ? RUN_MS : phase === "link" ? LINK_MS : FINISH_MS;
    const timer = setTimeout(() => {
      if (phase === "layoff") setPhase("run");
      else if (phase === "run") {
        if (runOutcomeSucceeded) setPhase("link");
        else {
          // 침투 실패 - 공 뺏김, 처음부터 다시
          setOverride({});
          setScorerId(null);
          setBallIndex(0);
          setPhase("buildup");
        }
      } else if (phase === "link") {
        if (offsideDetected) {
          // 선심 반응 딜레이 (실제 중계처럼 살짝 늦게 깃발이 올라간다)
          setTimeout(() => {
            setDuelFlash("🚩 오프사이드!");
            setTimeout(() => {
              setDuelFlash(null);
              setOffsideLines(null);
            }, 1500);
            setOverride({});
            setScorerId(null);
            setBallIndex(0);
            setPhase("buildup");
          }, 1000);
        } else {
          setPhase("finish");
        }
      }
      else if (phase === "finish") {
        if (shotOutcomeSaved) {
          if (cornerAwarded) {
            setDuelFlash("수비수 몸에 맞고 코너킥!");
            setTimeout(() => setDuelFlash(null), 1200);
            onCornerAwarded?.();
          } else {
            setDuelFlash("GK 선방!");
            setTimeout(() => setDuelFlash(null), 1200);
          }
          setOverride({});
          setScorerId(null);
          setBallIndex(0);
          setPhase("buildup");
        } else {
          setOverride((prev) => ({ ...prev, ball: { x: 50, y: 3 } }));
          setTimeout(() => {
            setIsGoalFlash(true);
            setLastScorerLabel(scorerInfo(ourPlayers, script.scorer!.id));
            onGoal?.(scorerInfo(ourPlayers, script.scorer!.id));
            setTimeout(() => setIsGoalFlash(false), 1100);
            setOverride({});
            setScorerId(null);
            setBallIndex(0);
            setPhase("buildup");
          }, 400);
        }
      }
    }, duration);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, scenario, canScript, attackMode, ourHelper, isLaVolpiana, ourPlayers, opponentPlayers, opponentSlots]);

  // ⚠️ 예전엔 여기서 각본에 안 걸린 선수들을 0.9초마다 완전히 새로운 랜덤 위치로
  // 흔들었는데, 이전 프레임과 아무 연관 없는 순간이동이라 "제자리에서 떠는/춤추는"
  // 것처럼 보였다. 진짜 드리블 움직임을 넣기 전까지는 차라리 가만히 있는 게 낫다고
  // 판단해서 제거했다. ambientJitter는 항상 빈 객체로 남겨둔다(제거 시 참조 에러 방지).
  const [ambientJitter] = useState<Record<string, Vec>>({});

  /** 킥오프 전용 포메이션. 실제 선택된 포메이션이 뭐든 상관없이, 킥오프 순간만큼은
   *  양팀 다 "자기 진영 안에서 라인별로 정렬된 형태"(대략 4-4-2 감각)로 선다. */
  function computeKickoffLineup(slots: PositionSlot[], isOpponent: boolean): Record<string, Vec> {
    const gk = slots.find((s) => s.id === "GK");
    const outfield = slots.filter((s) => s.id !== "GK");
    const lines: Record<"DF" | "MF" | "FW", PositionSlot[]> = { DF: [], MF: [], FW: [] };
    outfield.forEach((s) => lines[classifyLine(s.y)].push(s));

    const result: Record<string, Vec> = {};
    if (gk) result[gk.id] = { x: 50, y: isOpponent ? 4 : 96 };

    const yBand: Record<"DF" | "MF" | "FW", number> = {
      DF: isOpponent ? 22 : 78,
      MF: isOpponent ? 40 : 60,
      FW: isOpponent ? 48 : 52,
    };
    (["DF", "MF", "FW"] as const).forEach((line) => {
      const group = lines[line];
      group.forEach((s, i) => {
        const x = group.length === 1 ? 50 : 15 + ((i + 0.5) / group.length) * 70;
        result[s.id] = { x, y: yBand[line] };
      });
    });
    return result;
  }

  const [kickoffActive, setKickoffActive] = useState(false);
  const ourKickoffPositions = useMemo(() => computeKickoffLineup(ourSlots, false), [ourSlots]);
  const oppKickoffPositions = useMemo(() => computeKickoffLineup(opponentSlots, true), [opponentSlots]);
  // 킥오프 담당 2명 = 이번 킥오프 포메이션상 가장 전방(FW) 라인 선수 중 앞의 2명
  // (FW가 부족하면 MF에서 채운다). 실제 선택된 포메이션의 슬롯 이름에 의존하지 않아서
  // "공격진이 이미 전진해 있는데 DM 둘이 킥오프하는" 문제가 안 생긴다.
  function getKickoffTakers(slots: PositionSlot[]): [PositionSlot | undefined, PositionSlot | undefined] {
    const outfield = slots.filter((s) => s.id !== "GK");
    const byLine: Record<"FW" | "MF" | "DF", PositionSlot[]> = { FW: [], MF: [], DF: [] };
    outfield.forEach((s) => byLine[classifyLine(s.y)].push(s));
    const pool = [...byLine.FW, ...byLine.MF];
    return [pool[0], pool[1]];
  }

  function ourPos(slot: PositionSlot): Vec {
    if (override[`our-${slot.id}`]) return override[`our-${slot.id}`];
    if (kickoffActive) return ourKickoffPositions[slot.id] ?? { x: slot.x, y: slot.y };
    const j = ambientJitter[`our-${slot.id}`];
    return j ? { x: clamp(slot.x + j.x, 3, 97), y: clamp(slot.y + j.y, 4, 99) } : { x: slot.x, y: slot.y };
  }
  function oppPos(slot: PositionSlot): Vec {
    if (override[`opp-${slot.id}`]) return override[`opp-${slot.id}`];
    if (kickoffActive) return oppKickoffPositions[slot.id] ?? { x: slot.x, y: slot.y };
    const j = ambientJitter[`opp-${slot.id}`];
    return j ? { x: clamp(slot.x + j.x, 3, 97), y: clamp(slot.y + j.y, 1, 49) } : { x: slot.x, y: slot.y };
  }
  const ballFallback = passOrder[Math.min(ballIndex, passOrder.length - 1)];

  // ── ① 빌드업 중 공격진(ST/LW/RW)이 상대 골문 쪽으로 계속 전진하는 좌표 갱신 ──
  useEffect(() => {
    if (scenario !== "attack" || phase !== "buildup" || paused) return;
    const timer = setInterval(() => {
      setOverride((prev) => {
        const next = { ...prev };
        ourSlots
          .filter((s) => classifyLine(s.y) === "FW")
          .forEach((s) => {
            const cur = prev[`our-${s.id}`] ?? { x: s.x, y: s.y };
            next[`our-${s.id}`] = { x: cur.x, y: clamp(cur.y - 1.5, 14, 100) };
          });
        return next;
      });
    }, 600);
    return () => clearInterval(timer);
  }, [scenario, phase, ourSlots]);

  // ── ② 공격진이 압박당해 고립되면(주변 상대 수비 밀집도 높음) 미드필더(CM/AMF)가
  //     박스 안쪽(y 8~15)으로 침투 런을 가져간다. 이 선수가 세팅되면 다음 마무리
  //     찬스에서 컷백/세컨볼을 받아 득점자가 바뀔 수 있다. ──
  const [lateRunnerId, setLateRunnerId] = useState<string | null>(null);
  useEffect(() => {
    if (scenario !== "attack" || phase !== "buildup" || lateRunnerId || paused) return;
    const timer = setInterval(() => {
      const forwards = ourSlots.filter((s) => classifyLine(s.y) === "FW");
      const pos = (s: PositionSlot) => override[`our-${s.id}`] ?? { x: s.x, y: s.y };
      const pressure = forwards.reduce((sum, f) => {
        const fp = pos(f);
        return (
          sum +
          opponentSlots.filter((o) => o.id !== "GK" && Math.hypot(o.x - fp.x, o.y - fp.y) < 14).length
        );
      }, 0);
      if (pressure >= 2) {
        const runner = ourSlots.find((s) => classifyLine(s.y) === "MF" && ["CM", "CM_L", "CM_R", "CM_C", "AM", "AM_C"].some((id) => s.id.startsWith(id.split("_")[0])));
        if (runner) {
          setLateRunnerId(runner.id);
          setOverride((prev) => ({
            ...prev,
            [`our-${runner.id}`]: { x: clamp(runner.x + (Math.random() < 0.5 ? -10 : 10), 30, 70), y: 8 + Math.random() * 7 },
          }));
        }
      }
    }, 900);
    return () => clearInterval(timer);
  }, [scenario, phase, lateRunnerId, ourSlots, opponentSlots, override]);

  // 침투했던 미드필더는 사이클이 끝나면(버ildup으로 복귀) 리셋
  useEffect(() => {
    if (phase === "buildup" && ballIndex === 0) setLateRunnerId(null);
  }, [phase, ballIndex]);

  // 킥오프 장면: 0분/45분/득점 직후 kickoffTrigger가 바뀔 때마다 재생.
  // 우리 팀 킥오프면 공격 2명이 센터서클에서 탭 -> 후방 미드필더에게 백패스 -> 정상 빌드업.
  const [justKickedOff, setJustKickedOff] = useState(false);
  useEffect(() => {
    if (kickoffTrigger === undefined) return;
    setKickoffActive(true);

    if (kickoffTeam === "opponent") {
      // 상대 킥오프: 상대 공격 2명(킥오프 포메이션 기준)이 센터서클에서 탭.
      const [oppTaker1, oppTaker2] = getKickoffTakers(opponentSlots);
      if (oppTaker1 && oppTaker2) {
        setOverride({
          [`opp-${oppTaker1.id}`]: { x: 48, y: 50 },
          [`opp-${oppTaker2.id}`]: { x: 52, y: 50 },
        });
      }
      setJustKickedOff(true);
      const t = setTimeout(() => {
        setJustKickedOff(false);
        setKickoffActive(false);
        setOverride({});
      }, 1500);
      return () => clearTimeout(t);
    }

    const [taker1, taker2] = getKickoffTakers(ourSlots);
    if (!taker1 || !taker2) {
      setJustKickedOff(true);
      const t = setTimeout(() => {
        setJustKickedOff(false);
        setKickoffActive(false);
      }, 700);
      return () => clearTimeout(t);
    }

    setJustKickedOff(true);
    setBallIndex(0);
    setPhase("buildup");
    setOverride({
      [`our-${taker1.id}`]: { x: 48, y: 50 },
      [`our-${taker2.id}`]: { x: 52, y: 50 },
      ball: { x: 48, y: 50 },
    });

    const t1 = setTimeout(() => {
      // 탭 — 첫 번째 선수가 두 번째 선수에게
      setOverride((prev) => ({ ...prev, ball: { x: 52, y: 50 } }));
    }, 500);
    const t2 = setTimeout(() => {
      // 후방 미드필더에게 백패스하면서 정상 빌드업으로 합류 (킥오프 포메이션 기준 MF 라인)
      const outfield = ourSlots.filter((s) => s.id !== "GK");
      const helper = outfield.find((s) => classifyLine(s.y) === "MF" && s.id !== taker2.id);
      const helperPos = helper ? ourKickoffPositions[helper.id] : undefined;
      setOverride((prev) => ({
        ...prev,
        ball: helperPos ?? { x: 50, y: 60 },
      }));
    }, 1000);
    const t3 = setTimeout(() => {
      setJustKickedOff(false);
      setKickoffActive(false);
      setOverride({});
      setBallIndex(0);
      setPhase("buildup");
    }, 1500);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kickoffTrigger]);

  const attackBallPos: Vec = justKickedOff
    ? override.ball ?? { x: 50, y: 50 }
    : phase === "buildup"
    ? ballFallback
    : override.ball ?? ballFallback;
  const attackBallDuration = justKickedOff
    ? 500
    :
    phase === "buildup"
      ? intervalMs
      : phase === "drop"
      ? 600
      : phase === "longball"
      ? 700
      : phase === "layoff"
      ? LAYOFF_MS
      : phase === "run"
      ? RUN_MS
      : phase === "link"
      ? LINK_MS
      : FINISH_MS;

  const ATTACK_MODE_LABEL: Record<AttackMode, string> = {
    "left-flank": "좌측: 윙어 백패스→침투→재접속→크로스→ST 득점 (상대 RB 마킹)",
    "right-flank": "우측: 윙어 백패스→침투→재접속→크로스→ST 득점 (상대 LB 마킹)",
    "left-half-space": "좌측 하프스페이스: LW 침투 → 상대 우측 CB가 놓침 → LW 득점",
    "right-half-space": "우측 하프스페이스: RW 침투 → 상대 좌측 CB가 놓침 → RW 득점",
    "central-through": "중앙 스루패스: ST가 양 CB 사이로 침투 → 득점",
  };

  // ============================================================
  // 수비 상황 (상대가 하프라인 넘어 우리 진영으로 공격)
  // ============================================================
  const oppAttackOrder = useMemo(
    () => buildRealisticPassChain(opponentSlots, "toward-hundred", ourSlots),
    [opponentSlots, ourSlots]
  );
  const [defBallIndex, setDefBallIndex] = useState(0);
  const [defPhase, setDefPhase] = useState<"buildup" | "shot" | "result">("buildup");
  const [defOutcome, setDefOutcome] = useState<"cleared" | "conceded" | null>(null);
  const [defShotTarget, setDefShotTarget] = useState<Vec | null>(null);
  const [defClearer, setDefClearer] = useState<string | null>(null);

  useEffect(() => {
    if (scenario !== "defense" || defPhase !== "buildup" || paused) return;
    const timer = setInterval(() => {
      setDefBallIndex((i) => Math.min(i + 1, oppAttackOrder.length - 1));
    }, intervalMs);
    return () => clearInterval(timer);
  }, [scenario, defPhase, intervalMs, oppAttackOrder.length]);

  // ⚠️ 판정(클리어/실점)은 위 interval의 setState 업데이터 안에서 하지 않고
  // 여기 별도 effect로 분리했다 — 업데이터 함수 안에서 Math.random()과 다른
  // state 변경을 같이 하면, React가 그 함수를 다시 호출할 때(StrictMode 등)
  // 판정이 또 굴러가며 덮어써지는 문제가 있었다 (그래서 "실점"이 거의 안 보였음).
  useEffect(() => {
    if (scenario !== "defense" || defPhase !== "buildup") return;
    if (oppAttackOrder.length === 0 || defBallIndex < oppAttackOrder.length - 1) return;

    const shooter = oppAttackOrder[oppAttackOrder.length - 1];
    const nearestDefender = [...ourSlots].filter((s) => s.id !== "GK").sort((a, b) => b.y - a.y)[0];

    // 상대 공격수 PAC vs 우리 수비수 PAC — 속도차가 클수록 수비수가 못 따라잡아 클리어 확률이 내려간다.
    const shooterPac = playerAttr(opponentPlayers, shooter?.id ?? "", "pac");
    const defenderPac = playerAttr(ourPlayers, nearestDefender?.id ?? "", "pac");
    const paceEdge = (shooterPac - defenderPac) * 0.6;

    // 태클 성공률 = DEF * 체력비율(%) - 상대 DRI
    const defenderDef = playerAttr(ourPlayers, nearestDefender?.id ?? "", "def");
    const attackerDri = playerAttr(opponentPlayers, shooter?.id ?? "", "dri");
    const tackleScore = defenderDef * staminaRatio - attackerDri;

    // 태클 빈도가 높을수록 더 적극적으로 끊어내서 클리어 확률이 약간 오른다
    // (그만큼 파울 위험은 별도로 경기 엔진의 파울 판정 쪽에서 커진다).
    // ⚠️ 예전엔 기본값이 너무 높아서(40 시작) 상대가 거의 못 뚫었다 — 낮춰서
    // 실제로 상대의 침투/득점 장면이 나오도록 재조정.
    const clearChance = clamp(
      25 +
        (100 - defenseBlockPosition) * 0.25 +
        lineGap * 0.08 +
        (tackleFrequency - 50) * 0.15 -
        paceEdge +
        tackleScore * 0.5,
      10,
      80
    );
    const cleared = Math.random() * 100 < clearChance;

    if (cleared) {
      setDefOutcome("cleared");
      setDefClearer(nearestDefender?.label ?? "DF");
      setDefShotTarget({ x: nearestDefender?.x ?? 50, y: nearestDefender?.y ?? 60 });
    } else {
      // 수비 라인을 뚫었으면 슛 성공 확률 = SHO/(SHO+상대GK DIV) * 거리 페널티
      // (수비를 이미 뚫은 근거리 슈팅이라 거리 페널티는 작게 잡는다).
      const shooterSho = playerAttr(opponentPlayers, shooter?.id ?? "", "sho");
      const gkDiv = playerAttr(ourPlayers, "GK", "phy");
      const rawShotChance = shooterSho / (shooterSho + gkDiv);
      const shotSuccessChance = clamp(rawShotChance * 0.95, 0.08, 0.92);
      const saved = Math.random() > shotSuccessChance;
      if (saved) {
        setDefOutcome("cleared");
        setDefClearer("GK");
        setDefShotTarget({ x: 50, y: 96 });
      } else {
        setDefOutcome("conceded");
        setLastScorerLabel(scorerInfo(opponentPlayers, shooter?.id ?? ""));
        onConceded?.(scorerInfo(opponentPlayers, shooter?.id ?? ""));
        setDefShotTarget({ x: 50, y: 98 });
      }
    }
    setDefPhase("shot");
  }, [
    defBallIndex,
    scenario,
    defPhase,
    oppAttackOrder,
    defenseBlockPosition,
    lineGap,
    tackleFrequency,
    ourSlots,
    ourPlayers,
    opponentPlayers,
    staminaRatio,
  ]);

  useEffect(() => {
    if (scenario !== "defense" || defPhase !== "shot") return;
    const t = setTimeout(() => {
      setDefPhase("result");
      const t2 = setTimeout(() => {
        setDefPhase("buildup");
        setDefOutcome(null);
        setDefShotTarget(null);
        setDefClearer(null);
        setDefBallIndex(0);
      }, 1300);
      return () => clearTimeout(t2);
    }, 500);
    return () => clearTimeout(t);
  }, [scenario, defPhase]);

  const defBallFallback = oppAttackOrder[Math.min(defBallIndex, oppAttackOrder.length - 1)];
  const defBallPos: Vec = defPhase === "buildup" ? defBallFallback : defShotTarget ?? defBallFallback;
  const defBallDuration = defPhase === "buildup" ? intervalMs : 500;

  // ============================================================
  // 코너킥 · 역습 상황
  // ============================================================
  const cornerOurSlots = useMemo(() => {
    const gk = ourSlots.find((s) => s.id === "GK")!;
    const outfield = ourSlots.filter((s) => s.id !== "GK");
    const stayBack = outfield.filter((s) => heldBackIds.has(s.id));
    const taker = outfield.find((s) => s.id === cornerTakerId && !heldBackIds.has(s.id));
    const attacking = outfield.filter((s) => !heldBackIds.has(s.id) && s.id !== cornerTakerId);

    const stayBackPositioned = stayBack.map((s, i) => ({
      ...s,
      x: 30 + i * (40 / Math.max(stayBack.length - 1, 1)),
      y: 55,
    }));
    const attackingPositioned = attacking.map((s, i) => ({
      ...s,
      x: 34 + (i / Math.max(attacking.length - 1, 1)) * 32,
      y: 8 + (i % 3) * 5,
    }));
    const takerPositioned = taker ? [{ ...taker, x: 3, y: 2 }] : [];

    return [gk, ...stayBackPositioned, ...attackingPositioned, ...takerPositioned];
  }, [ourSlots, heldBackIds, cornerTakerId]);

  const oppOutfield = useMemo(() => opponentSlots.filter((s) => s.id !== "GK"), [opponentSlots]);
  const oppFullBacks = useMemo(
    () => oppOutfield.filter((s) => ["LB", "RB", "LWB", "RWB"].includes(s.id)),
    [oppOutfield]
  );
  const oppMarkers = useMemo(
    () => oppOutfield.filter((s) => s.id.startsWith("CB") || s.id.startsWith("CM") || s.id.startsWith("DM")),
    [oppOutfield]
  );
  const counterRunners = useMemo(
    () => oppOutfield.filter((s) => !oppFullBacks.includes(s) && !oppMarkers.includes(s)).slice(0, 3),
    [oppOutfield, oppFullBacks, oppMarkers]
  );

  const [cornerPhase, setCornerPhase] = useState<"setup" | "clearance" | "counter">("setup");
  const [counterProgress, setCounterProgress] = useState(0);
  const [blockOutcome, setBlockOutcome] = useState<"pending" | "blocked" | "broken">("pending");
  const [blockCapAt, setBlockCapAt] = useState(1);
  const [blockerLabel, setBlockerLabel] = useState<string | null>(null);

  useEffect(() => {
    if (scenario !== "corner-counter") return;
    setCornerPhase("setup");
    setBlockOutcome("pending");
    const t1 = setTimeout(() => setCornerPhase("clearance"), 1400);
    return () => clearTimeout(t1);
  }, [scenario, heldBackIds, opponentFormation, ourFormation, cornerTakerId]);

  useEffect(() => {
    if (scenario !== "corner-counter" || cornerPhase !== "clearance") return;
    const t = setTimeout(() => setCornerPhase("counter"), 500);
    return () => clearTimeout(t);
  }, [scenario, cornerPhase]);

  useEffect(() => {
    if (scenario !== "corner-counter" || cornerPhase !== "counter" || paused) return;
    // 이번 역습 사이클 결과를 미리 정한다: 잔류 수비수가 많을수록 저지 확률 ↑
    // (실제 선수 스피드 스탯이 이 컴포넌트에 없어서, 잔류 인원수를 "수비 속도 대응력"의 근사치로 쓴다)
    const blockChance = clamp(30 + heldBackIds.size * 20, 20, 85);
    const success = Math.random() * 100 < blockChance;
    setBlockOutcome(success ? "blocked" : "broken");
    setBlockCapAt(success ? 0.5 + Math.random() * 0.2 : 1);
    const stayBackList = ourSlots.filter((s) => heldBackIds.has(s.id));
    setBlockerLabel(stayBackList[0]?.label ?? "DF");

    const totalMs = 3000;
    const stepMs = 60;
    const timer = setInterval(() => {
      setCounterProgress((p) => {
        const next = p + stepMs / totalMs;
        if (next >= 1) {
          setCornerPhase("setup");
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario, cornerPhase]);

  const gapRisk = heldBackIds.size <= 1 ? "높음" : heldBackIds.size === 2 ? "보통" : "낮음";
  const mainRunner = counterRunners[0];
  const runnerProgress = blockOutcome === "blocked" ? Math.min(counterProgress, blockCapAt) : counterProgress;
  const isBlockedNow = blockOutcome === "blocked" && counterProgress >= blockCapAt;

  function toggleHeldBack(id: string) {
    setHeldBackIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // ============================================================
  // 페널티킥 (박스 안 반칙 시). 키커+상대 GK만 박스 안, 나머지는 밖으로.
  // 우리 수비수 1명 + 상대 공격수 1명은 하프라인 근처에 남아 역습에 대비한다.
  // ============================================================
  const [penaltyPhase, setPenaltyPhase] = useState<"setup" | "resolve" | "result">("setup");
  const [penaltyResult, setPenaltyResult] = useState<"goal" | "save" | "miss" | null>(null);

  // 키커: SHO가 가장 높은 선수 (선발 라인업 안에서 자동 선택)
  const penaltyTaker = useMemo(() => {
    const outfield = ourSlots.filter((s) => s.id !== "GK");
    return [...outfield].sort(
      (a, b) => playerAttr(ourPlayers, b.id, "sho") - playerAttr(ourPlayers, a.id, "sho")
    )[0];
  }, [ourSlots, ourPlayers]);

  const penaltyStayBackDefender = useMemo(
    () => [...ourSlots].filter((s) => s.id !== "GK" && s.id !== penaltyTaker?.id).sort((a, b) => b.y - a.y)[0],
    [ourSlots, penaltyTaker]
  );
  const penaltyOppCounterAttacker = useMemo(
    () => [...opponentSlots].filter((s) => s.id !== "GK").sort((a, b) => a.y - b.y)[0],
    [opponentSlots]
  );

  useEffect(() => {
    if (scenario === "penalty") {
      setPenaltyPhase("setup");
      setPenaltyResult(null);
    }
  }, [scenario]);

  useEffect(() => {
    if (scenario !== "penalty" || penaltyPhase !== "setup") return;
    const t = setTimeout(() => setPenaltyPhase("resolve"), 1400);
    return () => clearTimeout(t);
  }, [scenario, penaltyPhase]);

  useEffect(() => {
    if (scenario !== "penalty" || penaltyPhase !== "resolve" || !penaltyTaker) return;
    const takerSho = playerAttr(ourPlayers, penaltyTaker.id, "sho");
    const gkDiv = playerAttr(opponentPlayers, "GK", "phy");
    // PK는 원래 고전환율이라 기본 성공확률을 더 높게 잡는다 (55~95%).
    const rawChance = takerSho / (takerSho + gkDiv);
    const successChance = clamp(rawChance * 1.15, 0.55, 0.95);

    const t = setTimeout(() => {
      const scored = Math.random() < successChance;
      if (scored) {
        setPenaltyResult("goal");
        setLastScorerLabel(scorerInfo(ourPlayers, penaltyTaker.id));
        onGoal?.({ ...scorerInfo(ourPlayers, penaltyTaker.id), isPenalty: true });
      } else {
        setPenaltyResult(Math.random() < 0.65 ? "save" : "miss");
      }
      setPenaltyPhase("result");
    }, 900);
    return () => clearTimeout(t);
  }, [scenario, penaltyPhase, penaltyTaker, ourPlayers, opponentPlayers]);

  // ============================================================
  // 프리킥 세트피스 (페널티 에어리어 앞 하프스페이스에서 파울 발생 시)
  // ============================================================
  const [freekickSide, setFreekickSide] = useState<"left" | "right">("left");
  const [freekickPhase, setFreekickPhase] = useState<"setup" | "resolve" | "result">("setup");
  const [freekickResult, setFreekickResult] = useState<"goal" | "wall" | "save" | null>(null);

  // SHO가 가장 높은 선수가 키커 (실제 능력치 있으면 그걸로, 없으면 OVR로 근사)
  const freekickTaker = useMemo(() => {
    const outfield = ourSlots.filter((s) => s.id !== "GK");
    return [...outfield].sort(
      (a, b) => playerAttr(ourPlayers, b.id, "sho") - playerAttr(ourPlayers, a.id, "sho")
    )[0];
  }, [ourSlots, ourPlayers]);

  const freekickTakerPos =
    foulPosition && foulPosition.awardedTo === "our"
      ? { x: clamp(foulPosition.x, 5, 95), y: clamp(foulPosition.y, 15, 35) }
      : { x: freekickSide === "left" ? 22 : 78, y: 24 };
  // 상대 벽 3명 + 골키퍼
  const freekickWall = useMemo(() => {
    const wallX = freekickSide === "left" ? 34 : 66;
    return [0, 1, 2].map((i) => ({ x: wallX + (freekickSide === "left" ? i * 3 : -i * 3), y: 16 }));
  }, [freekickSide]);
  // 박스 안에서 크로스 받을 우리 선수(공중볼 강한 선수 = PHY 높은 순), 상대는 그 선수를 마킹
  const freekickBoxTargets = useMemo(() => {
    const outfield = ourSlots.filter((s) => s.id !== "GK" && s.id !== freekickTaker?.id);
    return [...outfield]
      .sort((a, b) => playerAttr(ourPlayers, b.id, "phy") - playerAttr(ourPlayers, a.id, "phy"))
      .slice(0, 3);
  }, [ourSlots, freekickTaker, ourPlayers]);

  useEffect(() => {
    if (scenario === "freekick") {
      if (foulPosition && foulPosition.awardedTo === "our") {
        setFreekickSide(foulPosition.x < 50 ? "left" : "right");
      } else {
        setFreekickSide(Math.random() < 0.5 ? "left" : "right");
      }
      setFreekickPhase("setup");
      setFreekickResult(null);
    }
  }, [scenario, foulPosition]);

  useEffect(() => {
    if (scenario !== "freekick" || freekickPhase !== "setup") return;
    const t = setTimeout(() => setFreekickPhase("resolve"), 1200);
    return () => clearTimeout(t);
  }, [scenario, freekickPhase]);

  useEffect(() => {
    if (scenario !== "freekick" || freekickPhase !== "resolve" || !freekickTaker) return;
    const isDirect = Math.random() < 0.7; // 70% 직접 슛, 30% 박스 안으로 로빙 패스
    const shooterId = isDirect ? freekickTaker.id : freekickBoxTargets[0]?.id ?? freekickTaker.id;
    const shooterSho = playerAttr(ourPlayers, shooterId, isDirect ? "sho" : "phy");
    const gkDiv = playerAttr(opponentPlayers, "GK", "phy");

    const t = setTimeout(() => {
      if (isDirect) {
        // 직접 슛: 벽에 맞을 확률 약간 + 슛 성공 확률(SHO vs GK DIV)
        const blocked = Math.random() < 0.2;
        if (blocked) {
          setFreekickResult("wall");
        } else {
          const shotSuccessChance = clamp((shooterSho / (shooterSho + gkDiv)) * 0.85, 0.08, 0.85);
          const scored = Math.random() < shotSuccessChance;
          setFreekickResult(scored ? "goal" : "save");
          if (scored) {
            setLastScorerLabel(scorerInfo(ourPlayers, shooterId));
            onGoal?.(scorerInfo(ourPlayers, shooterId));
          }
        }
      } else {
        // 로빙 패스: 박스 안 타겟의 공중볼(PHY) vs GK DIV
        const shotSuccessChance = clamp((shooterSho / (shooterSho + gkDiv)) * 0.7, 0.08, 0.75);
        const scored = Math.random() < shotSuccessChance;
        setFreekickResult(scored ? "goal" : "save");
        if (scored) {
          setLastScorerLabel(scorerInfo(ourPlayers, shooterId));
          onGoal?.(scorerInfo(ourPlayers, shooterId));
        }
      }
      setFreekickPhase("result");
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario, freekickPhase, freekickTaker, freekickBoxTargets, ourPlayers, opponentPlayers]);

  return (
    <div className="tactic-panel p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-sm tracking-wideish text-chalk">
          전술 시각화 — 상황별 시뮬레이션
        </h3>
        {!hideTabs && (
          <div className="flex gap-1.5">
            {(
              [
                ["attack", "공격 상황"],
                ["defense", "수비 상황"],
                ["corner-counter", "코너킥·역습"],
              ] as [Scenario, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setScenario(key)}
                className={`rounded-sm px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  scenario === key ? "bg-turf-bright text-pitch-ink" : "bg-pitch-ink text-chalk-dim hover:text-chalk"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-4">
          <p className="font-mono text-[11px] text-chalk-dim">
            상대 포메이션 <span className="text-turf-bright">{opponentFormation}</span> · 상대 라인 위치/간격은
            상대팀 실제 전술 특성에서 자동으로 계산됩니다 (수동 선택 없음).
          </p>
        </div>

        {scenario === "attack" && (
          <>
            {isLaVolpiana ? (
              <div className="sm:col-span-3">
                <p className="font-mono text-[11px] text-flare">
                  4-1-2-3 감지됨 — 라볼피아나 빌드업 자동 적용 (측면 편향 슬라이더는 이 포메이션에서 비활성)
                </p>
                <p className="mt-1 font-mono text-[10px] text-chalk-dim">
                  DM이 센터백 사이로 드롭 → {volpianaSide === "left" ? "좌측" : "우측"} 윙에게 롱패스 →
                  단독 마무리 또는 크로스(매 사이클 랜덤), 좌/우 번갈아 진행
                </p>
              </div>
            ) : forcedSideBias !== undefined ? (
              <div className="sm:col-span-2">
                <p className="font-mono text-[11px] text-flare">
                  실시간 경기 중 — 편향 자동 전환됨: {ATTACK_MODE_LABEL[attackMode]}
                </p>
              </div>
            ) : (
              <div className="sm:col-span-2">
                <label className="flex justify-between font-mono text-[11px] text-chalk-dim">
                  <span>측면 공격 편향 (좌 ↔ 우)</span>
                  <span className="text-turf-bright">{sideBias}</span>
                </label>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={sideBias}
                  onChange={(e) => setSideBias(Number(e.target.value))}
                  className="tactical-range mt-2 w-full"
                />
                <p className="mt-1 font-mono text-[10px] text-chalk-dim">{ATTACK_MODE_LABEL[attackMode]}</p>
              </div>
            )}
            <div>
              <label className="flex justify-between font-mono text-[11px] text-chalk-dim">
                <span>라인 간 간격</span>
                <span className="text-turf-bright">{lineGap}</span>
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={lineGap}
                onChange={(e) => setLineGap(Number(e.target.value))}
                className="tactical-range mt-2 w-full"
              />
            </div>
            <div>
              <label className="flex justify-between font-mono text-[11px] text-chalk-dim">
                <span>공수 간격 (수비진 위치: 낮게 ↔ 하프라인까지 전진)</span>
                <span className="text-turf-bright">{defenseBlockPosition}</span>
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={defenseBlockPosition}
                onChange={(e) => setDefenseBlockPosition(Number(e.target.value))}
                className="tactical-range mt-2 w-full"
              />
              <p className="mt-1 font-mono text-[10px] text-chalk-dim">
                공격 중 수비수들이 얼마나 높이 올라와서 지원할지 조절합니다.
              </p>
            </div>
          </>
        )}

        {scenario === "defense" && (
          <>
            <div>
              <label className="flex justify-between font-mono text-[11px] text-chalk-dim">
                <span>수비 블록 위치 (텐백 ↔ 하프라인)</span>
                <span className="text-turf-bright">{defenseBlockPosition}</span>
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={defenseBlockPosition}
                onChange={(e) => setDefenseBlockPosition(Number(e.target.value))}
                className="tactical-range mt-2 w-full"
              />
            </div>
            <div>
              <label className="flex justify-between font-mono text-[11px] text-chalk-dim">
                <span>라인 간 간격</span>
                <span className="text-turf-bright">{lineGap}</span>
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={lineGap}
                onChange={(e) => setLineGap(Number(e.target.value))}
                className="tactical-range mt-2 w-full"
              />
            </div>
          </>
        )}

        {scenario === "corner-counter" && (
          <>
            <div>
              <label className="font-mono text-[11px] text-chalk-dim">세트피스 키커</label>
              <select
                value={cornerTakerId ?? ""}
                onChange={(e) => setCornerTakerId(e.target.value)}
                className="mt-1 w-full rounded-sm border border-pitch-line bg-pitch-ink px-2 py-1 font-display text-sm text-chalk"
              >
                {ourSlots
                  .filter((s) => s.id !== "GK" && !heldBackIds.has(s.id))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-2">
              <label className="font-mono text-[11px] text-chalk-dim">
                잔류시킬 선수 선택 (나머지는 코너킥 가담)
              </label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {ourSlots
                  .filter((s) => s.id !== "GK")
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleHeldBack(s.id)}
                      className={`rounded-sm px-2 py-1 font-mono text-[11px] transition-colors ${
                        heldBackIds.has(s.id)
                          ? "bg-turf-bright text-pitch-ink"
                          : "bg-pitch-ink text-chalk-dim hover:text-chalk"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-sm border border-pitch-line bg-turf-dim">
        <PitchMarkings />

        {paused && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-pitch-ink/70">
            <span className="font-display text-3xl tracking-[0.3em] text-chalk">PAUSED</span>
          </div>
        )}

        {isGoalFlash && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 bg-pitch-ink/40">
            <span className="font-display text-4xl tracking-wideish text-flare">GOAL!</span>
            {lastScorerLabel && lastScorerLabel.name && (
              <span className="font-mono text-sm text-chalk">
                {lastScorerLabel.number}. {lastScorerLabel.name}
              </span>
            )}
          </div>
        )}

        {duelFlash && !isGoalFlash && !hideResultBanners && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-pitch-ink/40">
            <span className="font-display text-xl tracking-wideish text-whistle">{duelFlash}</span>
          </div>
        )}

        {offsideLines && (
          <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full">
            <line
              x1="0"
              y1={`${offsideLines.defenderY}%`}
              x2="100%"
              y2={`${offsideLines.defenderY}%`}
              stroke="#C1483D"
              strokeWidth={2}
            />
            <line
              x1="0"
              y1={`${offsideLines.attackerY}%`}
              x2="100%"
              y2={`${offsideLines.attackerY}%`}
              stroke="#4C9AE6"
              strokeWidth={2}
            />
          </svg>
        )}

        {scenario === "defense" && defPhase === "result" && !hideResultBanners && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-pitch-ink/40">
            <span
              className={`font-display text-3xl tracking-wideish ${
                defOutcome === "cleared" ? "text-turf-bright" : "text-whistle"
              }`}
            >
              {defOutcome === "cleared"
                ? defClearer === "GK"
                  ? "GK 선방!"
                  : `${defClearer} 클리어!`
                : "실점..."}
            </span>
          </div>
        )}

        {/* ── 공격 상황 ── */}
        {scenario === "attack" && (
          <>
            <svg className="pointer-events-none absolute inset-0 h-full w-full">
              {phase === "buildup" &&
                passOrder.map((slot, i) => {
                  const next = passOrder[(i + 1) % passOrder.length];
                  const isActiveLink = i === ballIndex;
                  return (
                    <line
                      key={slot.id}
                      x1={`${slot.x}%`}
                      y1={`${slot.y}%`}
                      x2={`${next.x}%`}
                      y2={`${next.y}%`}
                      stroke={isActiveLink ? "#4C9A66" : "#22322A"}
                      strokeWidth={isActiveLink ? 2 : 1}
                      strokeDasharray={isActiveLink ? undefined : "3 3"}
                    />
                  );
                })}
            </svg>

            {opponentSlots.map((slot) => {
              const pos = oppPos(slot);
              const label = playerLabel(opponentPlayers, slot.id, slot.label);
              return (
                <div
                  key={`opp-${slot.id}`}
                  className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-all duration-500"
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-whistle bg-whistle-dim text-[10px] font-semibold text-chalk">
                    {label.top}
                  </div>
                  {label.bottom && (
                    <span className="mt-0.5 max-w-[52px] truncate font-mono text-[9px] text-chalk-dim">
                      {label.bottom}
                    </span>
                  )}
                </div>
              );
            })}

            {ourSlots.map((slot) => {
              const pos = ourPos(slot);
              const isScorer = scorerId === slot.id;
              const label = playerLabel(ourPlayers, slot.id, slot.label);
              return (
                <div
                  key={slot.id}
                  className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-all duration-500"
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                >
                  <div
                    className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-[10px] font-semibold text-chalk shadow-panel ${
                      isScorer ? "border-flare bg-flare/80 animate-pulse" : "border-turf-bright bg-turf"
                    }`}
                  >
                    {label.top}
                  </div>
                  {label.bottom && (
                    <span className="mt-0.5 max-w-[52px] truncate font-mono text-[9px] text-chalk-dim">
                      {label.bottom}
                    </span>
                  )}
                </div>
              );
            })}

            <div
              className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-flare shadow-[0_0_8px_2px_rgba(226,165,77,0.6)]"
              style={{
                left: `${attackBallPos.x}%`,
                top: `${attackBallPos.y}%`,
                transition: `left ${attackBallDuration}ms linear, top ${attackBallDuration}ms linear`,
              }}
            />
          </>
        )}

        {/* ── 수비 상황 ── */}
        {scenario === "defense" && (
          <>
            {opponentSlots.map((slot) => {
              const isShooter =
                defOutcome === "conceded" &&
                defPhase !== "buildup" &&
                slot.id === oppAttackOrder[oppAttackOrder.length - 1]?.id;
              const label = playerLabel(opponentPlayers, slot.id, slot.label);
              const pos = oppPos(slot);
              return (
                <div
                  key={`opp-${slot.id}`}
                  className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-all duration-500"
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                >
                  <div
                    className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-[10px] font-semibold text-chalk ${
                      isShooter ? "border-flare bg-flare/80 animate-pulse" : "border-whistle bg-whistle-dim"
                    }`}
                  >
                    {label.top}
                  </div>
                  {label.bottom && (
                    <span className="mt-0.5 max-w-[52px] truncate font-mono text-[9px] text-chalk-dim">
                      {label.bottom}
                    </span>
                  )}
                </div>
              );
            })}
            {ourSlots.map((slot) => {
              const label = playerLabel(ourPlayers, slot.id, slot.label);
              const pos = ourPos(slot);
              return (
                <div
                  key={slot.id}
                  className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-all duration-500"
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-turf-bright bg-turf text-[10px] font-semibold text-chalk shadow-panel">
                    {label.top}
                  </div>
                  {label.bottom && (
                    <span className="mt-0.5 max-w-[52px] truncate font-mono text-[9px] text-chalk-dim">
                      {label.bottom}
                    </span>
                  )}
                </div>
              );
            })}
            <div
              className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-whistle shadow-[0_0_8px_2px_rgba(193,72,61,0.6)]"
              style={{
                left: `${defBallPos.x}%`,
                top: `${defBallPos.y}%`,
                transition: `left ${defBallDuration}ms linear, top ${defBallDuration}ms linear`,
              }}
            />
          </>
        )}

        {/* ── 코너킥·역습 상황 ── */}
        {scenario === "corner-counter" && (
          <>
            <div className="absolute left-0 right-0 bg-whistle/10" style={{ top: "16%", height: "34%" }} />

            {oppFullBacks.map((slot, i) => (
              <div
                key={`opp-fb-${slot.id}`}
                className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-whistle bg-whistle-dim text-[10px] font-semibold text-chalk"
                style={{ left: `${38 + i * 24}%`, top: "5%" }}
              >
                {playerLabel(opponentPlayers, slot.id, slot.label).top}
              </div>
            ))}

            {oppMarkers.map((slot, i) => {
              const marked = cornerOurSlots.filter(
                (s) => s.id !== "GK" && !heldBackIds.has(s.id) && s.id !== cornerTakerId
              )[i];
              const isClearer = cornerPhase !== "setup" && i === 0;
              return (
                <div
                  key={`opp-mark-${slot.id}`}
                  className={`absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 text-[10px] font-semibold text-chalk transition-all duration-500 ${
                    isClearer ? "border-flare bg-flare/70" : "border-whistle bg-whistle-dim"
                  }`}
                  style={{
                    left: `${marked ? marked.x + 4 : 30 + i * 15}%`,
                    top: `${marked ? marked.y + 3 : 12}%`,
                  }}
                  title={isClearer ? "헤더 클리어" : "마킹 중"}
                >
                  {playerLabel(opponentPlayers, slot.id, slot.label).top}
                </div>
              );
            })}

            {counterRunners.map((slot, i) => {
              const isMain = i === 0;
              const progress = isMain ? runnerProgress : counterProgress;
              const pos = runnerPositionAt(slot, i, progress, cornerPhase === "counter");
              return (
                <div
                  key={`counter-${slot.id}`}
                  className={`absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 text-[10px] font-semibold text-chalk transition-all duration-300 ${
                    isMain && isBlockedNow ? "border-flare bg-flare/70" : "border-whistle bg-whistle"
                  }`}
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  title="역습 전개"
                >
                  {playerLabel(opponentPlayers, slot.id, slot.label).top}
                </div>
              );
            })}

            {/* 코너킥 공 표시 */}
            {(() => {
              const ballPos =
                cornerPhase === "setup"
                  ? { x: 3, y: 2 } // 코너 깃발
                  : cornerPhase === "clearance"
                  ? { x: 50, y: 15 } // 상대 CB가 헤더로 걷어내는 지점
                  : mainRunner
                  ? runnerPositionAt(mainRunner, 0, runnerProgress, true)
                  : { x: 50, y: 30 };
              return (
                <div
                  className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-flare shadow-[0_0_8px_2px_rgba(226,165,77,0.6)] transition-all duration-300"
                  style={{ left: `${ballPos.x}%`, top: `${ballPos.y}%` }}
                />
              );
            })()}

            {/* 잔류 수비수 - 각자 다른 역습 주자를 담당한다.
                1번 수비수(메인 마커)는 공 몰고 오는 선수한테 바짝 붙고,
                나머지는 반대편에서 뛰어오는 선수를 거리를 두면서 견제한다. */}
            {(() => {
              const stayBackList = cornerOurSlots.filter((s) => heldBackIds.has(s.id));
              return cornerOurSlots.map((slot, i) => {
                const isStayBack = heldBackIds.has(slot.id);
                let x = slot.x;
                let y = slot.y;
                if (isStayBack && cornerPhase === "counter") {
                  const myMarkIndex = stayBackList.findIndex((s) => s.id === slot.id);
                  const targetRunner = counterRunners[myMarkIndex] ?? counterRunners[0];
                  if (targetRunner) {
                    const isMainMarker = myMarkIndex === 0;
                    const runnerProgressForTarget = isMainMarker ? runnerProgress : counterProgress;
                    const targetPos = runnerPositionAt(
                      targetRunner,
                      myMarkIndex,
                      runnerProgressForTarget,
                      true
                    );
                    // 메인 마커는 바짝 붙고(밀착), 나머지는 일정 거리를 두고 따라간다(견제).
                    const closeness = isMainMarker ? 1.2 : 0.7;
                    const distanceGap = isMainMarker ? 0 : 6;
                    x = slot.x + (targetPos.x - slot.x) * Math.min(counterProgress * closeness, 1);
                    y =
                      slot.y +
                      (targetPos.y - distanceGap - slot.y) * Math.min(counterProgress * closeness, 1);
                  }
                }
                return (
                  <div
                    key={`${slot.id}-${i}`}
                    className={`absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 text-[10px] font-semibold text-chalk transition-all duration-300 ${
                      slot.id === cornerTakerId ? "border-flare bg-flare/70" : "border-turf-bright bg-turf"
                    }`}
                    style={{ left: `${x}%`, top: `${y}%` }}
                    title={slot.id === cornerTakerId ? "세트피스 키커" : undefined}
                  >
                    {playerLabel(ourPlayers, slot.id, slot.label).top}
                  </div>
                );
              });
            })()}

            {cornerPhase === "clearance" && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-pitch-ink/30">
                <span className="font-display text-2xl tracking-wideish text-flare">상대 CB 헤더 클리어!</span>
              </div>
            )}
            {cornerPhase === "counter" && isBlockedNow && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-pitch-ink/30">
                <span className="font-display text-2xl tracking-wideish text-turf-bright">
                  {blockerLabel} 저지 성공!
                </span>
              </div>
            )}
          </>
        )}

        {/* ── 페널티킥 ── */}
        {scenario === "penalty" && (
          <>
            {/* 키커 */}
            <div
              className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-flare bg-flare/70 text-[10px] font-semibold text-chalk"
              style={{ left: "50%", top: "22%" }}
              title="페널티킥 키커 (SHO 최고)"
            >
              {penaltyTaker ? playerLabel(ourPlayers, penaltyTaker.id, "PK").top : "PK"}
            </div>

            {/* 상대 GK */}
            <div
              className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-whistle bg-whistle-dim text-[10px] font-semibold text-chalk"
              style={{ left: "50%", top: "5%" }}
            >
              GK
            </div>

            {/* 우리 수비수 1명 + 상대 공격수 1명 - 하프라인 근처 잔류 (역습 대비) */}
            {penaltyStayBackDefender && (
              <div
                className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-turf-bright bg-turf text-[9px] font-semibold text-chalk"
                style={{ left: "42%", top: "52%" }}
                title="잔류 수비수"
              >
                {playerLabel(ourPlayers, penaltyStayBackDefender.id, "DF").top}
              </div>
            )}
            {penaltyOppCounterAttacker && (
              <div
                className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-whistle bg-whistle-dim text-[9px] font-semibold text-chalk"
                style={{ left: "48%", top: "48%" }}
                title="역습 대기 공격수"
              >
                {playerLabel(opponentPlayers, penaltyOppCounterAttacker.id, "FW").top}
              </div>
            )}

            {/* 나머지 선수들 (22명 전원이 필드에 있어야 하므로, 박스 밖 정상 위치에 표시).
                박스 안(y<25)에 우연히 들어가면 밖으로 밀어낸다 — 키커/GK만 박스 안에 있어야 함. */}
            {ourSlots
              .filter((s) => s.id !== "GK" && s.id !== penaltyTaker?.id && s.id !== penaltyStayBackDefender?.id)
              .map((slot) => {
                const raw = ourPos(slot);
                const pos = { x: raw.x, y: Math.max(raw.y, 25) };
                const label = playerLabel(ourPlayers, slot.id, slot.label);
                return (
                  <div
                    key={`pk-rest-our-${slot.id}`}
                    className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-turf-bright bg-turf/80 text-[9px] font-semibold text-chalk"
                    style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  >
                    {label.top}
                  </div>
                );
              })}
            {opponentSlots
              .filter((s) => s.id !== "GK" && s.id !== penaltyOppCounterAttacker?.id)
              .map((slot) => {
                const raw = oppPos(slot);
                const pos = { x: raw.x, y: Math.max(raw.y, 25) };
                const label = playerLabel(opponentPlayers, slot.id, slot.label);
                return (
                  <div
                    key={`pk-rest-opp-${slot.id}`}
                    className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-whistle bg-whistle-dim/80 text-[9px] font-semibold text-chalk"
                    style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  >
                    {label.top}
                  </div>
                );
              })}

            {/* 공: 셋업 중엔 페널티 스팟, 슛 순간엔 골대로 */}
            <div
              className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-flare shadow-[0_0_8px_2px_rgba(226,165,77,0.6)] transition-all duration-500"
              style={{
                left: penaltyPhase === "setup" ? "50%" : `${45 + Math.random() * 10}%`,
                top: penaltyPhase === "setup" ? "20%" : "5%",
              }}
            />

            {penaltyResult && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-pitch-ink/40">
                <span
                  className={`font-display text-2xl tracking-wideish ${
                    penaltyResult === "goal" ? "text-flare" : "text-whistle"
                  }`}
                >
                  {penaltyResult === "goal" ? "GOAL!" : penaltyResult === "save" ? "GK 선방!" : "빗나감!"}
                </span>
              </div>
            )}
          </>
        )}

        {/* ── 프리킥 세트피스 ── */}
        {scenario === "freekick" && (
          <>
            {/* 키커 */}
            <div
              className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-flare bg-flare/70 text-[10px] font-semibold text-chalk"
              style={{ left: `${freekickTakerPos.x}%`, top: `${freekickTakerPos.y}%` }}
              title="세트피스 키커 (SHO 최고)"
            >
              {freekickTaker ? playerLabel(ourPlayers, freekickTaker.id, freekickTaker.label).top : "FK"}
            </div>

            {/* 관여 안 하는 나머지 선수들 (22명 전원이 필드에 있어야 하므로) */}
            {ourSlots
              .filter((s) => s.id !== "GK" && s.id !== freekickTaker?.id && !freekickBoxTargets.some((t) => t.id === s.id))
              .map((slot) => {
                const pos = ourPos(slot);
                const label = playerLabel(ourPlayers, slot.id, slot.label);
                return (
                  <div
                    key={`fk-rest-our-${slot.id}`}
                    className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-turf-bright bg-turf/80 text-[9px] font-semibold text-chalk"
                    style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  >
                    {label.top}
                  </div>
                );
              })}
            {opponentSlots
              .filter((s) => s.id !== "GK")
              .map((slot) => {
                const pos = oppPos(slot);
                const label = playerLabel(opponentPlayers, slot.id, slot.label);
                return (
                  <div
                    key={`fk-rest-opp-${slot.id}`}
                    className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-whistle bg-whistle-dim/80 text-[9px] font-semibold text-chalk"
                    style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  >
                    {label.top}
                  </div>
                );
              })}

            {/* 상대 벽 */}
            {freekickWall.map((pos, i) => (
              <div
                key={`wall-${i}`}
                className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-whistle bg-whistle-dim text-[9px] font-semibold text-chalk"
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              >
                벽
              </div>
            ))}

            {/* 박스 안 우리 타겟 + 상대 마킹 */}
            {freekickBoxTargets.map((slot, i) => {
              const pos = { x: 40 + i * 10, y: 12 };
              return (
                <div key={`fk-target-${slot.id}`}>
                  <div
                    className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-turf-bright bg-turf text-[9px] font-semibold text-chalk"
                    style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  >
                    {playerLabel(ourPlayers, slot.id, slot.label).top}
                  </div>
                  <div
                    className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-whistle bg-whistle-dim text-[9px] font-semibold text-chalk"
                    style={{ left: `${pos.x + 4}%`, top: `${pos.y + 4}%` }}
                  >
                    마크
                  </div>
                </div>
              );
            })}

            {/* GK */}
            <div
              className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-whistle bg-whistle-dim text-[9px] font-semibold text-chalk"
              style={{ left: "50%", top: "5%" }}
            >
              GK
            </div>

            {/* 공 (셋업 중엔 키커 옆, 해결 중엔 골대로 이동) */}
            <div
              className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-flare shadow-[0_0_8px_2px_rgba(226,165,77,0.6)] transition-all duration-500"
              style={{
                left: `${freekickPhase === "setup" ? freekickTakerPos.x : 50}%`,
                top: `${freekickPhase === "setup" ? freekickTakerPos.y : 6}%`,
              }}
            />

            {freekickResult && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-pitch-ink/40">
                <span
                  className={`font-display text-2xl tracking-wideish ${
                    freekickResult === "goal" ? "text-flare" : "text-whistle"
                  }`}
                >
                  {freekickResult === "goal" ? "GOAL!" : freekickResult === "wall" ? "벽에 맞음!" : "GK 선방!"}
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {scenario === "corner-counter" && (
        <p className="mt-3 font-mono text-[11px] text-chalk-dim">
          잔류 <span className="text-turf-bright">{heldBackIds.size}명</span> — 역습 공간 위험도:{" "}
          <span
            className={gapRisk === "높음" ? "text-whistle" : gapRisk === "보통" ? "text-flare" : "text-turf-bright"}
          >
            {gapRisk}
          </span>
        </p>
      )}

      <div className="mt-3 flex items-center gap-4 font-mono text-[11px] text-chalk-dim">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-turf-bright" /> 우리 팀
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-whistle" /> 상대 팀
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-flare" /> 득점/클리어/키커/저지
        </span>
      </div>

      <p className="mt-2 font-mono text-[11px] text-chalk-dim">
        ⚠️ 물리 엔진/실제 선수 스피드 스탯이 연결된 시뮬레이션이 아닙니다. 코너킥
        역습의 "저지 성공/역습 돌파" 판정은 실제 선수 속도가 아니라 잔류 인원수
        기반 확률로 근사한 것이고, 공격 각본도 정해진 타이밍으로 짜여 있습니다.
      </p>
    </div>
  );
}
