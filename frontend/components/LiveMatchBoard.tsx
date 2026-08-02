"use client";

import { useEffect, useRef, useState } from "react";
import type { FormationName, Player, TacticalSettings } from "@/types";
import TacticalAnimationBoard from "./TacticalAnimationBoard";
import PitchBoard from "./PitchBoard";
import TacticalSlider, { TACTICAL_SLIDER_DEFS } from "./TacticalSlider";

interface LiveMatchBoardProps {
  ourFormation: FormationName;
  initialLineup: Record<string, Player | null>;
  initialBench: Player[];
  settings: TacticalSettings;
  onSettingsChange: (next: TacticalSettings) => void;
  onFormationChange: (next: FormationName) => void;
  ourTeamLabel: string;
  opponentTeamLabel: string;
  /** 상대팀 실제 포메이션 — 유저가 고르지 않고 그 팀의 실제 baseFormation을 그대로 씀 */
  opponentFormation: FormationName;
  /** 상대팀 라인 위치/간격 — team-tactics.ts의 baseStats에서 자동 역산된 값 */
  opponentLinePosition: number;
  opponentLineGap: number;
  /** 상대팀 실제 라인업 (있으면 실제 능력치로 승부 판정, 없으면 근사치 70 사용) */
  opponentLineup?: Record<string, Player | null>;
  /** 전술 저장 시 같이 저장해둔 값(있으면 초기값으로 사용) */
  initialPassFrequency?: number;
  initialTackleFrequency?: number;
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

type AttrRecord = Record<
  string,
  { pac?: number; sho?: number; pas?: number; dri?: number; def?: number; phy?: number } | null
>;

/** Player.attributes를 TacticalAnimationBoard가 쓰는 축약 구조로 변환하고, staminaMap이 있으면
 *  phy(체력에 영향받는 능력치)를 스태미나 비율만큼 깎아서 반영한다. */
type AttrRecordWithId = Record<
  string,
  (AttrRecord[string] & { name?: string; number?: number }) | null
>;

function toAttrRecord(lineup: Record<string, Player | null>, staminaMap?: Record<string, number>): AttrRecordWithId {
  const out: AttrRecordWithId = {};
  Object.entries(lineup).forEach(([slotId, player]) => {
    if (!player) {
      out[slotId] = null;
      return;
    }
    const stamina = staminaMap?.[player.id] ?? 100;
    const fatigueMul = player.position === "GK" ? 1 : clamp(0.7 + (stamina / 100) * 0.3, 0.7, 1);
    out[slotId] = {
      pac: Math.round(player.attributes.pace * fatigueMul),
      sho: player.attributes.shooting,
      pas: player.attributes.passing,
      dri: player.attributes.dribbling,
      def: Math.round(player.attributes.defending * fatigueMul),
      phy: Math.round(player.attributes.physical * fatigueMul),
      name: player.name,
      number: player.number ?? undefined,
    };
  });
  return out;
}

type MatchState = "pre" | "playing" | "paused" | "finished";

interface LiveStats {
  possession: { our: number; their: number };
  shots: { our: number; their: number };
  shotsOnTarget: { our: number; their: number };
  bigChances: { our: number; their: number };
  tackles: { our: number; their: number };
  fouls: { our: number; their: number };
  yellowCards: { our: number; their: number };
  redCards: { our: number; their: number };
}

const EMPTY_STATS: LiveStats = {
  possession: { our: 50, their: 50 },
  shots: { our: 0, their: 0 },
  shotsOnTarget: { our: 0, their: 0 },
  bigChances: { our: 0, their: 0 },
  tackles: { our: 0, their: 0 },
  fouls: { our: 0, their: 0 },
  yellowCards: { our: 0, their: 0 },
  redCards: { our: 0, their: 0 },
};

/** 미드필더/수비진의 PAS+DRI+OVR 합 — 점유율 계산용 */
function possessionStrength(lineup: Record<string, Player | null>): number {
  return Object.values(lineup).reduce((sum, p) => {
    if (!p || p.position === "GK") return sum;
    return sum + p.attributes.passing + p.attributes.dribbling + p.overall;
  }, 0);
}

/** 공격진 SHO+PAC 합 — 슈팅 기회 확률용 */
function attackStrength(lineup: Record<string, Player | null>): number {
  return Object.values(lineup).reduce((sum, p) => {
    if (!p || p.position === "GK") return sum;
    return sum + p.attributes.shooting + p.attributes.pace;
  }, 0);
}

/** 수비진 DEF+PHY 합 — 태클 확률용 */
function defenseStrength(lineup: Record<string, Player | null>): number {
  return Object.values(lineup).reduce((sum, p) => {
    if (!p || p.position === "GK") return sum;
    return sum + p.attributes.defending + p.attributes.physical;
  }, 0);
}
type ActiveScenario = "attack" | "defense" | "freekick" | "corner-counter" | "penalty";

// 90 게임분 = 실제 2분(120초). 파울 1개당 실제 4초(≈게임 3분) 추가시간.
const REGULATION_MS = 2 * 60 * 1000;
const MS_PER_GAME_MINUTE = REGULATION_MS / 90;
const STOPPAGE_MS_PER_FOUL = 4000;
const SCENARIO_SWITCH_MS = 15000;
const FOUL_ROLL_MS = 6000;
const STAMINA_TICK_MS = 10000;
const MAX_SUB_WINDOWS = 3;
const MAX_SUB_PLAYERS = 5;

export default function LiveMatchBoard({
  ourFormation,
  initialLineup,
  initialBench,
  settings,
  onSettingsChange,
  onFormationChange,
  ourTeamLabel,
  opponentTeamLabel,
  opponentFormation,
  opponentLinePosition,
  opponentLineGap,
  opponentLineup,
  initialPassFrequency = 50,
  initialTackleFrequency = 50,
}: LiveMatchBoardProps) {
  const [matchState, setMatchState] = useState<MatchState>("pre");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [ourScore, setOurScore] = useState(0);
  const [theirScore, setTheirScore] = useState(0);
  const [foulCount, setFoulCount] = useState(0);
  const [foulFlash, setFoulFlash] = useState(false);
  const [liveStats, setLiveStats] = useState<LiveStats>(EMPTY_STATS);
  const [foulPosition, setFoulPosition] = useState<{ x: number; y: number; awardedTo: "our" | "opponent" } | null>(
    null
  );
  const [goalLog, setGoalLog] = useState<
    { minute: number; number: number; name: string; team: "our" | "their"; isPenalty?: boolean }[]
  >([]);
  const [activeScenario, setActiveScenario] = useState<ActiveScenario>("attack");
  // 측면 편향을 경기 내내 고정해두면 항상 같은 득점 패턴만 나와서, 국면 전환 때마다
  // 랜덤하게 바꿔준다 (좌측돌파/우측돌파/좌우 하프스페이스/중앙 스루패스 골고루 나오게).
  const [liveSideBias, setLiveSideBias] = useState(-70);

  const [passFrequency, setPassFrequency] = useState(initialPassFrequency);
  const [tackleFrequency, setTackleFrequency] = useState(initialTackleFrequency);

  const [lineup, setLineup] = useState(initialLineup);
  const [bench, setBench] = useState(initialBench);

  // ── 상대팀 FSM(공격 모드 전환) ──
  const [opponentFormationLive, setOpponentFormationLive] = useState(opponentFormation);
  const [opponentAttackModeFlash, setOpponentAttackModeFlash] = useState(false);

  // ── 골/하프타임 때마다 눈에 보이는 "하프라인 킥오프" 표시 + 실제 킥오프 장면 트리거 ──
  const [kickoffFlash, setKickoffFlash] = useState<string | null>(null);
  const [kickoffTrigger, setKickoffTrigger] = useState(0);
  const [kickoffTeam, setKickoffTeam] = useState<"our" | "opponent">("our");
  const prevScoreRef = useRef({ our: 0, their: 0 });
  useEffect(() => {
    if (ourScore !== prevScoreRef.current.our || theirScore !== prevScoreRef.current.their) {
      // 축구 룰: 골을 넣힌(실점한) 쪽이 다시 킥오프한다.
      const weScored = ourScore > prevScoreRef.current.our;
      prevScoreRef.current = { our: ourScore, their: theirScore };
      setKickoffFlash("⚽ 하프라인 킥오프");
      setTimeout(() => setKickoffFlash(null), 1800);
      setKickoffTeam(weScored ? "opponent" : "our");
      setActiveScenario("attack");
      setKickoffTrigger((t) => t + 1);
    }
  }, [ourScore, theirScore]);

  const halftimeShownRef = useRef(false);

  // ── 스태미나 (GK 제외, PHY 기반. 랜덤성 약간 포함) ──
  const [staminaMap, setStaminaMap] = useState<Record<string, number>>({});
  useEffect(() => {
    const initial: Record<string, number> = {};
    [...Object.values(lineup), ...bench].forEach((p) => {
      if (p) initial[p.id] = 100;
    });
    setStaminaMap(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (matchState !== "playing") return;
    const timer = setInterval(() => {
      setStaminaMap((prev) => {
        const next = { ...prev };
        Object.values(lineup).forEach((p) => {
          if (!p || p.position === "GK") return; // GK는 스태미나 소모 없음
          const decay = 1.5 + Math.random() * 1.5; // 매 틱 1.5~3.0 소모(약간 랜덤)
          next[p.id] = clamp((next[p.id] ?? 100) - decay, 0, 100);
        });
        return next;
      });
    }, STAMINA_TICK_MS);
    return () => clearInterval(timer);
  }, [matchState, lineup]);

  // ── 교체 (3회, 최대 5명) ──
  const [subWindowsUsed, setSubWindowsUsed] = useState(0);
  const [subPlayersUsed, setSubPlayersUsed] = useState(0);
  const [lineupSnapshotAtPause, setLineupSnapshotAtPause] = useState<Record<string, Player | null> | null>(
    null
  );
  const subWindowsLeft = MAX_SUB_WINDOWS - subWindowsUsed;
  const subPlayersLeft = MAX_SUB_PLAYERS - subPlayersUsed;
  const lowStaminaPlayers = Object.values(lineup).filter(
    (p): p is Player => !!p && p.position !== "GK" && (staminaMap[p.id] ?? 100) <= 10
  );

  const totalMatchMs = REGULATION_MS + foulCount * STOPPAGE_MS_PER_FOUL;
  const gameMinute = Math.min(Math.floor(elapsedMs / MS_PER_GAME_MINUTE), 90 + 15);

  useEffect(() => {
    if (gameMinute >= 45 && !halftimeShownRef.current && matchState === "playing") {
      halftimeShownRef.current = true;
      setKickoffFlash("🟨 전반전 종료 — 후반전 하프라인 킥오프");
      setTimeout(() => setKickoffFlash(null), 2200);
      setKickoffTeam("opponent");
      setActiveScenario("attack");
      setKickoffTrigger((t) => t + 1);
    }
  }, [gameMinute, matchState]);
  const isStoppage = elapsedMs > REGULATION_MS;

  // 경기 시계 (0.25초마다 250ms씩 누적) — 예전엔 Date.now() 기준으로 매번
  // 다시 계산했는데, totalMatchMs(파울 생길 때마다 바뀜)가 effect의 의존성에
  // 걸려있어서 파울이 날 때마다 effect가 껐다 켜지며 타이머가 멈춰버리는
  // 버그가 있었다. 순수 누적 방식으로 바꿔서 그 문제 자체를 없앴다.
  useEffect(() => {
    if (matchState !== "playing") return;
    const timer = setInterval(() => {
      setElapsedMs((prev) => prev + 250);
    }, 250);
    return () => clearInterval(timer);
  }, [matchState]);

  // 종료 판정은 별도 effect로 분리 (elapsedMs가 갱신될 때마다 체크)
  useEffect(() => {
    if (matchState === "playing" && elapsedMs >= totalMatchMs) {
      setMatchState("finished");
    }
  }, [elapsedMs, totalMatchMs, matchState]);

  // 공격/수비 국면 전환 (+ 측면 편향도 같이 랜덤하게 바꿔서 득점 패턴에 변화를 준다)
  useEffect(() => {
    if (matchState !== "playing") return;
    const timer = setInterval(() => {
      setActiveScenario((s) => (s === "attack" ? "defense" : Math.random() < 0.5 ? "attack" : "defense"));
      setLiveSideBias(Math.round(Math.random() * 200 - 100));
    }, SCENARIO_SWITCH_MS);
    return () => clearInterval(timer);
  }, [matchState]);

  // 파울 판정 — 위험 지역(페널티 박스 앞 하프스페이스)에서 나면 프리킥 세트피스로 전환.
  // 카드 확률: 무카드 70% / 옐로 25% / 다이렉트 레드 5%.
  useEffect(() => {
    if (matchState !== "playing") return;
    const timer = setInterval(() => {
      const chance = 8 + tackleFrequency * 0.35;
      if (Math.random() * 100 < chance) {
        setFoulCount((f) => f + 1);
        setFoulFlash(true);
        setTimeout(() => setFoulFlash(false), 1500);

        // 어느 팀이 범한 파울인지 (태클 빈도가 높을수록 우리 쪽 파울 비중도 살짝 ↑)
        const isOurFoul = Math.random() * 100 < 40 + tackleFrequency * 0.15;
        const side = isOurFoul ? "our" : "their";
        const cardRoll = Math.random();
        setLiveStats((s) => {
          const next: LiveStats = {
            ...s,
            fouls: { ...s.fouls, [side]: s.fouls[side] + 1 },
          };
          if (cardRoll < 0.05) {
            next.redCards = { ...s.redCards, [side]: s.redCards[side] + 1 };
          } else if (cardRoll < 0.3) {
            next.yellowCards = { ...s.yellowCards, [side]: s.yellowCards[side] + 1 };
          }
          return next;
        });

        // ⚠️ 지금은 "우리 팀이 차는" 프리킥/PK 시각화만 만들어져 있다. 우리가 범한
        // 파울(상대가 얻는 경우)은 스탯만 기록하고 화면 전환은 생략한다.
        if (!isOurFoul) {
          const isDangerZoneY = Math.random() * 35 + 10; // 10~45 (상대 진영, 박스 근처)
          const foulX = 10 + Math.random() * 80;
          const isPenaltyZone = isDangerZoneY < 18;

          if (isPenaltyZone) {
            setFoulPosition({ x: foulX, y: 8, awardedTo: "our" });
            setActiveScenario("penalty");
            setTimeout(() => {
              setActiveScenario(Math.random() < 0.5 ? "attack" : "defense");
            }, 3600);
          } else if (Math.random() < 0.35) {
            setFoulPosition({ x: foulX, y: isDangerZoneY, awardedTo: "our" });
            setActiveScenario("freekick");
            setTimeout(() => {
              setActiveScenario(Math.random() < 0.5 ? "attack" : "defense");
            }, 3200);
          }
        }
      }
    }, FOUL_ROLL_MS);
    return () => clearInterval(timer);
  }, [matchState, tackleFrequency]);

  // 점유율 재계산 (라인업이 바뀔 때마다)
  useEffect(() => {
    const ourP = possessionStrength(lineup);
    const theirP = opponentLineup ? possessionStrength(opponentLineup) : ourP;
    const total = ourP + theirP || 1;
    setLiveStats((s) => ({
      ...s,
      possession: {
        our: Math.round((ourP / total) * 100),
        their: Math.round((theirP / total) * 100),
      },
    }));
  }, [lineup, opponentLineup]);

  // 슈팅/빅찬스/태클 주기적 판정 (선수 능력치 기반)
  useEffect(() => {
    if (matchState !== "playing") return;
    const timer = setInterval(() => {
      const ourAtk = attackStrength(lineup);
      const theirAtk = opponentLineup ? attackStrength(opponentLineup) : ourAtk;
      const ourDef = defenseStrength(lineup);
      const theirDef = opponentLineup ? defenseStrength(opponentLineup) : ourDef;

      setLiveStats((s) => {
        const next: LiveStats = { ...s };
        if (Math.random() < clamp(ourAtk / 900, 0.05, 0.4)) {
          next.shots = { ...next.shots, our: next.shots.our + 1 };
          if (Math.random() < 0.55) next.shotsOnTarget = { ...next.shotsOnTarget, our: next.shotsOnTarget.our + 1 };
          if (Math.random() < clamp(ourAtk / (ourAtk + theirDef), 0.05, 0.4))
            next.bigChances = { ...next.bigChances, our: next.bigChances.our + 1 };
        }
        if (Math.random() < clamp(theirAtk / 900, 0.05, 0.4)) {
          next.shots = { ...next.shots, their: next.shots.their + 1 };
          if (Math.random() < 0.55)
            next.shotsOnTarget = { ...next.shotsOnTarget, their: next.shotsOnTarget.their + 1 };
          if (Math.random() < clamp(theirAtk / (theirAtk + ourDef), 0.05, 0.4))
            next.bigChances = { ...next.bigChances, their: next.bigChances.their + 1 };
        }
        if (Math.random() < clamp(ourDef / 1100, 0.05, 0.3))
          next.tackles = { ...next.tackles, our: next.tackles.our + 1 };
        if (Math.random() < clamp(theirDef / 1100, 0.05, 0.3))
          next.tackles = { ...next.tackles, their: next.tackles.their + 1 };
        return next;
      });
    }, 4000);
    return () => clearInterval(timer);
  }, [matchState, lineup, opponentLineup]);

  // ── 상대 CPU FSM: 2골차로 지고 있거나, 후반 30분(게임 75분) 이후 1~2점차로 지고 있으면 공격 모드 ──
  useEffect(() => {
    if (matchState !== "playing") return;
    const deficit = ourScore - theirScore;
    const shouldGoAttack = deficit >= 2 || (gameMinute >= 75 && deficit >= 1);
    if (shouldGoAttack && opponentFormationLive !== "4-3-3") {
      setOpponentFormationLive("4-3-3");
      setOpponentAttackModeFlash(true);
      setTimeout(() => setOpponentAttackModeFlash(false), 2500);
    }
  }, [ourScore, theirScore, gameMinute, matchState, opponentFormationLive]);

  function handleKickoff() {
    setMatchState("playing");
    setKickoffTeam(Math.random() < 0.5 ? "our" : "opponent");
    setActiveScenario("attack");
    setKickoffTrigger((t) => t + 1);
  }
  const halftimeSubWindowUsedRef = useRef(false);

  function handlePause() {
    setLineupSnapshotAtPause(lineup);
    setMatchState("paused");
  }
  function handleResume() {
    if (lineupSnapshotAtPause) {
      const changedSlots = Object.keys(lineup).filter(
        (slotId) => (lineup[slotId]?.id ?? null) !== (lineupSnapshotAtPause[slotId]?.id ?? null)
      );
      const changedCount = changedSlots.length;
      if (changedCount > 0) {
        // 하프타임 휴식 중 교체는 "3회 교체 기회"에서 차감되지 않는다 (인원 5명 제한은 그대로 적용).
        const isHalftimeWindow = gameMinute >= 45 && gameMinute <= 47 && !halftimeSubWindowUsedRef.current;

        if (subPlayersUsed + changedCount > MAX_SUB_PLAYERS) {
          setLineup(lineupSnapshotAtPause);
          alert(`교체 인원 한도를 초과했습니다 (남은 인원 ${MAX_SUB_PLAYERS - subPlayersUsed}명). 이번 변경은 취소됩니다.`);
        } else if (!isHalftimeWindow && subWindowsUsed >= MAX_SUB_WINDOWS) {
          setLineup(lineupSnapshotAtPause);
          alert(`교체 기회를 모두 사용했습니다 (${MAX_SUB_WINDOWS}회). 이번 변경은 취소됩니다.`);
        } else {
          if (isHalftimeWindow) {
            halftimeSubWindowUsedRef.current = true; // 하프타임 찬스는 한 번만 면제
          } else {
            setSubWindowsUsed((w) => w + 1);
          }
          setSubPlayersUsed((n) => n + changedCount);
        }
      }
    }
    setLineupSnapshotAtPause(null);
    setMatchState("playing");
  }

  /** 스태미나 낮은 선수를 벤치의 같은 포지션 중 능력치 좋은 선수로 자동 교체 제안 (스탯 비교 알고리즘) */
  function autoSuggestSwap(slotId: string) {
    const outgoing = lineup[slotId];
    if (!outgoing) return;
    const candidates = bench
      .filter((b) => b.position === outgoing.position)
      .sort((a, b) => b.overall - a.overall);
    const incoming = candidates[0];
    if (!incoming) return;
    setLineup((prev) => ({ ...prev, [slotId]: incoming }));
    setBench((prev) => [...prev.filter((b) => b.id !== incoming.id), outgoing]);
  }

  const clockLabel = matchState === "finished" ? "종료" : isStoppage ? `90+${gameMinute - 90}'` : `${gameMinute}'`;

  return (
    <div className="tactic-panel p-4">
      {/* 스코어보드 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pitch-line pb-4">
        <div className="font-display text-2xl tracking-wideish text-chalk">
          {ourTeamLabel} <span className="text-turf-bright">{ourScore}</span> - {" "}
          <span className="text-whistle">{theirScore}</span> {opponentTeamLabel}
        </div>
        <div className="flex items-center gap-4 font-mono text-sm text-chalk-dim">
          <span className={isStoppage ? "text-flare" : ""}>{clockLabel}</span>
          <span>
            파울 <span className="text-chalk">{foulCount}</span>
          </span>
          {foulFlash && <span className="text-whistle">⚠️ 파울!</span>}
        </div>
      </div>

      {goalLog.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-chalk-dim">
          {goalLog.map((g, i) => (
            <span key={i} className={g.team === "our" ? "text-turf-bright" : "text-whistle"}>
              {g.minute}' {g.number}. {g.name}
              {g.isPenalty ? " (P)" : ""}
            </span>
          ))}
        </div>
      )}

      {kickoffFlash && (
        <p className="mt-2 font-mono text-xs text-turf-bright">{kickoffFlash}</p>
      )}

      {opponentAttackModeFlash && (
        <p className="mt-2 font-mono text-xs text-whistle">
          ⚠️ {opponentTeamLabel} 공격 모드 전환 (4-3-3) — 스코어 열세 감지
        </p>
      )}

      {matchState === "pre" && (
        <div className="mt-6 text-center">
          <p className="mb-4 text-sm text-chalk-dim">
            게임 내 90분이 실제 3분으로 진행됩니다. 파울이 쌓이면 추가시간이 늘어납니다. 교체는
            최대 {MAX_SUB_WINDOWS}회(총 {MAX_SUB_PLAYERS}명까지) 가능합니다.
          </p>
          <button
            type="button"
            onClick={handleKickoff}
            className="rounded-sm bg-turf px-6 py-3 font-display text-base tracking-wideish text-chalk transition-colors hover:bg-turf-bright"
          >
            킥오프
          </button>
        </div>
      )}

      {(matchState === "playing" || matchState === "paused") && (
        <>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[240px_1fr]">
            {/* 좌측 실시간 통계 패널 */}
            <div className="rounded-sm border border-pitch-line bg-pitch-ink/60 p-4">
              <h3 className="mb-3 font-display text-sm tracking-wideish text-chalk">주요 통계</h3>
              <div className="space-y-3 font-mono text-xs">
                {(
                  [
                    ["점유율", liveStats.possession.our, liveStats.possession.their, "%"],
                    ["슈팅", liveStats.shots.our, liveStats.shots.their, ""],
                    ["유효슈팅", liveStats.shotsOnTarget.our, liveStats.shotsOnTarget.their, ""],
                    ["빅찬스", liveStats.bigChances.our, liveStats.bigChances.their, ""],
                    ["태클", liveStats.tackles.our, liveStats.tackles.their, ""],
                    ["파울", liveStats.fouls.our, liveStats.fouls.their, ""],
                    ["옐로카드", liveStats.yellowCards.our, liveStats.yellowCards.their, ""],
                    ["레드카드", liveStats.redCards.our, liveStats.redCards.their, ""],
                  ] as [string, number, number, string][]
                ).map(([label, our, their, unit]) => (
                  <div key={label}>
                    <div className="flex items-center justify-between text-chalk-dim">
                      <span className="text-turf-bright">
                        {our}
                        {unit}
                      </span>
                      <span>{label}</span>
                      <span className="text-whistle">
                        {their}
                        {unit}
                      </span>
                    </div>
                    <div className="mt-1 flex h-1 overflow-hidden rounded-full bg-pitch-line">
                      <div
                        className="bg-turf-bright"
                        style={{
                          width: `${(our / Math.max(our + their, 1)) * 100}%`,
                        }}
                      />
                      <div className="flex-1 bg-whistle/60" />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 border-t border-pitch-line pt-3 font-mono text-xs text-chalk-dim">
                <p className="mb-1 text-chalk">선수 교체</p>
                <div className="flex items-center justify-between">
                  <span>교체 기회</span>
                  <span className="text-turf-bright">
                    {subWindowsUsed}/{MAX_SUB_WINDOWS}회 사용
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span>교체 인원</span>
                  <span className="text-turf-bright">
                    {subPlayersUsed}/{MAX_SUB_PLAYERS}명 사용
                  </span>
                </div>
                {!halftimeSubWindowUsedRef.current && (
                  <p className="mt-1 text-[10px] text-chalk-dim/70">
                    ※ 하프타임(45~47분) 교체는 3회 제한에서 면제됩니다.
                  </p>
                )}
              </div>
            </div>

            <TacticalAnimationBoard
              ourFormation={ourFormation}
              settings={settings}
              forcedScenario={activeScenario}
              forcedSideBias={liveSideBias}
              kickoffTrigger={kickoffTrigger}
              kickoffTeam={kickoffTeam}
              foulPosition={foulPosition ?? undefined}
              hideTabs
              onGoal={(scorer) => {
                setOurScore((s) => s + 1);
                setLiveStats((s) => ({
                  ...s,
                  shots: { ...s.shots, our: s.shots.our + 1 },
                  shotsOnTarget: { ...s.shotsOnTarget, our: s.shotsOnTarget.our + 1 },
                }));
                setGoalLog((log) => [
                  ...log,
                  { minute: gameMinute, number: scorer.number, name: scorer.name, team: "our", isPenalty: scorer.isPenalty },
                ]);
              }}
              onConceded={(scorer) => {
                setTheirScore((s) => s + 1);
                setLiveStats((s) => ({
                  ...s,
                  shots: { ...s.shots, their: s.shots.their + 1 },
                  shotsOnTarget: { ...s.shotsOnTarget, their: s.shotsOnTarget.their + 1 },
                }));
                setGoalLog((log) => [
                  ...log,
                  { minute: gameMinute, number: scorer.number, name: scorer.name, team: "their", isPenalty: scorer.isPenalty },
                ]);
              }}
              onCornerAwarded={() => {
                setActiveScenario("corner-counter");
                setTimeout(() => {
                  setActiveScenario(Math.random() < 0.5 ? "attack" : "defense");
                }, 3800);
              }}
              passFrequency={passFrequency}
              tackleFrequency={tackleFrequency}
              opponentFormation={opponentFormationLive}
              opponentLinePosition={opponentLinePosition}
              opponentLineGap={opponentLineGap}
              ourPlayers={toAttrRecord(lineup, staminaMap)}
              opponentPlayers={opponentLineup ? toAttrRecord(opponentLineup) : undefined}
              staminaRatio={clamp(1 - (gameMinute / 90) * 0.25, 0.7, 1)}
              hideResultBanners
              paused={matchState === "paused"}
            />
          </div>

          {matchState === "playing" && lowStaminaPlayers.length > 0 && (
            <p className="mt-2 font-mono text-[11px] text-whistle">
              ⚠️ 체력 10% 이하: {lowStaminaPlayers.map((p) => p.name).join(", ")} — 정지 후 교체를 권장합니다.
            </p>
          )}

          {matchState === "playing" ? (
            <button
              type="button"
              onClick={handlePause}
              className="mt-4 w-full rounded-sm border border-pitch-line px-4 py-2 font-mono text-xs text-chalk-dim transition-colors hover:border-turf-bright hover:text-chalk"
            >
              ⏸ 일시정지 — 선수 교체 / 전술 변경
            </button>
          ) : (
            <div className="mt-4 space-y-4 rounded-sm border border-flare/40 bg-pitch-ink/60 p-4">
              <p className="font-mono text-xs text-flare">⏸ 경기 일시정지됨 — 교체/전술 변경 후 재개하세요</p>
              <p className="font-mono text-[11px] text-chalk-dim">
                교체 기회 {subWindowsLeft}/{MAX_SUB_WINDOWS}회 남음 · 교체 가능 인원 {subPlayersLeft}/
                {MAX_SUB_PLAYERS}명 남음
              </p>

              <div>
                <h4 className="mb-2 font-display text-sm tracking-wideish text-chalk">선수 교체</h4>
                {lowStaminaPlayers.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {lowStaminaPlayers.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          const slotId = Object.entries(lineup).find(([, v]) => v?.id === p.id)?.[0];
                          if (slotId) autoSuggestSwap(slotId);
                        }}
                        className="rounded-sm bg-whistle/20 px-2 py-1 font-mono text-[11px] text-whistle transition-colors hover:bg-whistle/30"
                      >
                        {p.name} 자동 교체 (체력 {Math.round(staminaMap[p.id] ?? 0)}%)
                      </button>
                    ))}
                  </div>
                )}
                <PitchBoard
                  initialFormation={ourFormation}
                  initialLineup={lineup}
                  initialBench={bench}
                  onChange={(nextLineup, nextFormation) => {
                    setLineup(nextLineup);
                    if (nextFormation !== ourFormation) onFormationChange(nextFormation);
                  }}
                />
                <p className="mt-2 font-mono text-[11px] text-chalk-dim">
                  ⚠️ 포메이션 변경은 위 전술 시각화에 바로 반영됩니다. 개별 선수 교체는 능력치(스태미나
                  포함)에 반영되지만, 위 시각화의 포지션 라벨(LW/ST 등) 자체는 바뀌지 않습니다.
                </p>
              </div>

              <div>
                <h4 className="mb-2 font-display text-sm tracking-wideish text-chalk">세부 전술</h4>
                <div className="grid gap-4 sm:grid-cols-2">
                  {TACTICAL_SLIDER_DEFS.map((slider) => (
                    <TacticalSlider
                      key={slider.key}
                      label={slider.label}
                      description={slider.description}
                      value={settings[slider.key]}
                      onChange={(next) => onSettingsChange({ ...settings, [slider.key]: next })}
                    />
                  ))}
                  <TacticalSlider
                    label="패스 빈도"
                    description="낮을수록 짧은 패스를 건너뛰고 롱볼 위주로 다이렉트하게 전개합니다."
                    value={passFrequency}
                    onChange={setPassFrequency}
                  />
                  <TacticalSlider
                    label="강한 태클 빈도"
                    description="높을수록 볼 탈취 확률은 오르지만 파울(→추가시간)이 잦아집니다."
                    value={tackleFrequency}
                    onChange={setTackleFrequency}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleResume}
                className="w-full rounded-sm bg-turf px-4 py-2 font-display text-sm tracking-wideish text-chalk transition-colors hover:bg-turf-bright"
              >
                ▶ 경기 재개
              </button>
            </div>
          )}
        </>
      )}

      {matchState === "finished" && (
        <div className="mt-6 text-center">
          <p className="font-display text-lg tracking-wideish text-chalk">최종 스코어</p>
          <p className="mt-2 font-display text-3xl text-turf-bright">
            {ourTeamLabel} {ourScore} - {theirScore} {opponentTeamLabel}
          </p>
          <p className="mt-2 font-mono text-xs text-chalk-dim">총 파울 {foulCount}회</p>
        </div>
      )}
    </div>
  );
}
