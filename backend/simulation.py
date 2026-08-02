"""
Monte Carlo 상성 연산 및 승률 시뮬레이션 로직.

⚠️ 실제 축구 통계 모델이 아니라, 데모/프로토타입 단계에서 "전술을 바꾸면
   결과가 그럴듯하게 달라진다"는 걸 보여주기 위한 단순화된 휴리스틱이다.
   나중에 실제 경기 데이터로 보정하기 전까지는 계수(0.45, 0.35 등)를
   조정하는 정도로만 다뤄도 된다.

설계 근거 (frontend types/tactics.ts와 동일한 원칙):
  - ATK/BLD(빌드업) → 공격측의 "득점 생산력"에 반영
  - DEF/LEN(공수 간격) → 수비측의 "실점 억제력"에 반영
  - WID(폭) → 공격 전개 다양성 보너스로 소폭 반영
  - END(슈팅 빈도/효율성) → 후반 체력 저하로 인한 변동성에 반영
"""
import random

import numpy as np

from models import HexStats, MatchEvent, PredictedScore, WinProbability

BASE_EXPECTED_GOALS = 1.35  # 평균적인 경기의 기대 득점 기준값


def _expected_goals(attacker: HexStats, defender: HexStats) -> float:
    """공격측 지표 vs 수비측 지표를 비교해 기대 득점(포아송 분포의 λ)을 계산한다."""
    attack_power = attacker.ATK * 0.45 + attacker.BLD * 0.35 + attacker.WID * 0.20
    defense_power = defender.DEF * 0.55 + defender.LEN * 0.45
    ratio = attack_power / max(defense_power, 1.0)
    return float(max(BASE_EXPECTED_GOALS * ratio, 0.05))


def _build_events(home_goals: int, away_goals: int) -> list[MatchEvent]:
    """예상 스코어를 바탕으로 대략적인 득점 타임라인을 만든다 (연출용)."""
    events: list[MatchEvent] = []
    used_minutes: set[int] = set()

    def pick_minute() -> int:
        while True:
            m = random.randint(5, 90)
            if m not in used_minutes:
                used_minutes.add(m)
                return m

    for _ in range(home_goals):
        events.append(
            MatchEvent(
                minute=pick_minute(),
                type="goal",
                team="home",
                description="대한민국이 재구성한 전술로 득점 기회를 만들어냈습니다.",
            )
        )
    for _ in range(away_goals):
        events.append(
            MatchEvent(
                minute=pick_minute(),
                type="goal",
                team="away",
                description="남아공이 역습 상황에서 득점했습니다.",
            )
        )

    events.sort(key=lambda e: e.minute)
    return events


def _build_feedback(home: HexStats, away: HexStats, win_probability: WinProbability) -> str:
    len_gap = home.LEN - away.LEN
    def_gap = home.DEF - away.DEF

    if win_probability.win >= 55:
        headline = "재구성한 전술이 남아공전 당시의 약점을 효과적으로 보완했습니다."
    elif win_probability.lose >= 55:
        headline = "지표상 아직 남아공을 넘어서기엔 부족한 구성입니다."
    else:
        headline = "박빙의 승부가 예상됩니다."

    detail = (
        f"공수 간격(LEN) 격차 {len_gap:+.0f}, 수비(DEF) 격차 {def_gap:+.0f} 기준 "
        f"{win_probability.win:.0f}%의 승리 확률이 산출되었습니다."
    )
    return f"{headline} {detail}"


def run_simulation(
    home: HexStats, away: HexStats, trials: int = 2000
) -> tuple[WinProbability, PredictedScore, list[MatchEvent], str]:
    rng = np.random.default_rng()

    lam_home = _expected_goals(home, away)
    lam_away = _expected_goals(away, home)

    home_goal_samples = rng.poisson(lam_home, size=trials)
    away_goal_samples = rng.poisson(lam_away, size=trials)

    wins = int(np.sum(home_goal_samples > away_goal_samples))
    draws = int(np.sum(home_goal_samples == away_goal_samples))
    losses = trials - wins - draws

    win_probability = WinProbability(
        win=round(wins / trials * 100, 1),
        draw=round(draws / trials * 100, 1),
        lose=round(losses / trials * 100, 1),
    )
    predicted_score = PredictedScore(
        home=int(round(float(np.mean(home_goal_samples)))),
        away=int(round(float(np.mean(away_goal_samples)))),
    )

    events = _build_events(predicted_score.home, predicted_score.away)
    ai_feedback = _build_feedback(home, away, win_probability)

    return win_probability, predicted_score, events, ai_feedback
