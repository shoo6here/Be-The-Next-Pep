"""
축구 시뮬레이션 매치 엔진.

좌표계: 센터서클을 원점(0,0)으로 하는 미터 단위.
  x: -52.5(왼쪽 골라인) ~ +52.5(오른쪽 골라인)
  y: -34(한쪽 터치라인) ~ +34(반대쪽 터치라인)
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass, field
from enum import Enum, auto
from typing import Mapping


class GameState(Enum):
    KICK_OFF = auto()
    IN_PLAY = auto()
    GOAL_KICK = auto()
    CORNER_KICK = auto()
    FREE_KICK = auto()


class AttackState(Enum):
    """한 번의 공격 전개 동안 선수가 거치는 상태. 매 분/매 틱마다 이 상태를 따라
    실제로 포지션이 이동하고, 패스/드리블 판정이 반드시 실행된다."""

    BUILDUP = auto()
    DRIBBLE_ATTEMPT = auto()
    PASS = auto()
    FINAL_THIRD = auto()
    SHOT = auto()
    LOST = auto()


class Team(Enum):
    HOME = auto()
    AWAY = auto()


PITCH_LENGTH = 105.0
PITCH_WIDTH = 68.0
CENTER_CIRCLE_RADIUS = 9.15
GOAL_WIDTH = 7.32
PENALTY_BOX_X = 16.5
PENALTY_BOX_Y = 20.16
GOAL_AREA_X = 5.5
GOAL_AREA_Y = 9.16


def clamp(v: float, min_v: float, max_v: float) -> float:
    return max(min_v, min(max_v, v))


@dataclass
class Vector2:
    x: float = 0.0
    y: float = 0.0

    def clamp_x(self, min_x: float, max_x: float) -> None:
        self.x = max(min_x, min(max_x, self.x))

    def distance_to(self, other: "Vector2") -> float:
        return math.hypot(self.x - other.x, self.y - other.y)


@dataclass
class Player:
    id: str
    name: str
    number: int
    team: Team
    role: str = "MF"  # GK/DF/FB/MF/AMF/FW (Vector2 좌표인 position과 헷갈리지 않게 별도 이름)
    ovr: int = 70
    home_position: Vector2 = field(default_factory=Vector2)
    position: Vector2 = field(default_factory=Vector2)
    velocity: Vector2 = field(default_factory=Vector2)
    is_gk: bool = False
    is_marking: str | None = None

    sho: int = 70
    pas: int = 70
    dri: int = 70
    pac: int = 70
    def_: int = 70
    phy: int = 70
    ref: int = 70

    # 카드/퇴장 상태
    yellow_cards: int = 0
    is_sent_off: bool = False

    def reset_velocity(self) -> None:
        self.velocity = Vector2(0.0, 0.0)


@dataclass
class MatchStats:
    """경기 통계. simulate_match()가 90분 동안 누적해서 채운다."""

    possession: dict[Team, float] = field(default_factory=lambda: {Team.HOME: 50.0, Team.AWAY: 50.0})
    shots: dict[Team, int] = field(default_factory=lambda: {Team.HOME: 0, Team.AWAY: 0})
    shots_on_target: dict[Team, int] = field(default_factory=lambda: {Team.HOME: 0, Team.AWAY: 0})
    big_chances: dict[Team, int] = field(default_factory=lambda: {Team.HOME: 0, Team.AWAY: 0})
    tackles: dict[Team, int] = field(default_factory=lambda: {Team.HOME: 0, Team.AWAY: 0})
    fouls: dict[Team, int] = field(default_factory=lambda: {Team.HOME: 0, Team.AWAY: 0})
    yellow_cards: dict[Team, int] = field(default_factory=lambda: {Team.HOME: 0, Team.AWAY: 0})
    red_cards: dict[Team, int] = field(default_factory=lambda: {Team.HOME: 0, Team.AWAY: 0})
    events: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        def team_dict(d: Mapping[Team, object]) -> dict:
            return {"home": d[Team.HOME], "away": d[Team.AWAY]}

        return {
            "possession": team_dict(self.possession),
            "shots": team_dict(self.shots),
            "shotsOnTarget": team_dict(self.shots_on_target),
            "bigChances": team_dict(self.big_chances),
            "tackles": team_dict(self.tackles),
            "fouls": team_dict(self.fouls),
            "yellowCards": team_dict(self.yellow_cards),
            "redCards": team_dict(self.red_cards),
            "events": self.events,
        }


class MatchEngine:
    def __init__(self, home_players: list[Player], away_players: list[Player]):
        self.home_players = home_players
        self.away_players = away_players
        self.state = GameState.KICK_OFF
        self.half = 1
        self.score: dict[Team, int] = {Team.HOME: 0, Team.AWAY: 0}
        self.ball_pos = Vector2(0.0, 0.0)
        self.ball_velocity = Vector2(0.0, 0.0)
        self.kicking_team: Team = Team.HOME
        self.kickoff_touched = False
        self.log: list[str] = []
        # ── 실시간 폴링용 tick() 상태 (한 번의 소유권 전개를 여러 번의 tick 호출로 나눠 진행) ──
        self._active_team: Team | None = None
        self._active_carrier: Player | None = None
        self._active_state: AttackState | None = None
        self._active_steps: int = 0

    # ============================================================
    # 공통 유틸
    # ============================================================
    def all_players(self) -> list[Player]:
        return self.home_players + self.away_players

    def team_players(self, team: Team) -> list[Player]:
        return self.home_players if team == Team.HOME else self.away_players

    def opposing_team(self, team: Team) -> Team:
        return Team.AWAY if team == Team.HOME else Team.HOME

    def team_side_sign(self, team: Team) -> int:
        base = 1 if team == Team.HOME else -1
        return base if self.half == 1 else -base

    def own_half_bound(self, team: Team) -> tuple[float, float]:
        sign = self.team_side_sign(team)
        if sign > 0:
            return (-PITCH_LENGTH / 2, 0.0)
        return (0.0, PITCH_LENGTH / 2)

    def _penalty_box_x_range(self, team: Team) -> tuple[float, float]:
        sign = self.team_side_sign(team)
        own_goal_x = -sign * PITCH_LENGTH / 2
        if sign > 0:
            return (own_goal_x, own_goal_x + PENALTY_BOX_X)
        return (own_goal_x - PENALTY_BOX_X, own_goal_x)

    def _inside_box(self, pos: Vector2, min_x: float, max_x: float) -> bool:
        return min_x <= pos.x <= max_x and abs(pos.y) <= PENALTY_BOX_Y

    def _push_outside_box_x(self, x: float, min_x: float, max_x: float) -> float:
        mid = (min_x + max_x) / 2
        return min_x - 1.0 if x < mid else max_x + 1.0

    def gk_of(self, team: Team) -> Player | None:
        return next((p for p in self.team_players(team) if p.is_gk), None)

    def snapshot(self) -> dict:
        return {
            "state": self.state.name,
            "half": self.half,
            "score": {"home": self.score[Team.HOME], "away": self.score[Team.AWAY]},
            "ball": {"x": self.ball_pos.x, "y": self.ball_pos.y},
            "players": [
                {
                    "id": p.id,
                    "name": p.name,
                    "number": p.number,
                    "team": p.team.name,
                    "x": p.position.x,
                    "y": p.position.y,
                    "is_gk": p.is_gk,
                    "is_marking": p.is_marking,
                }
                for p in self.all_players()
            ],
        }

    # ============================================================
    # 1) 킥오프
    # ============================================================
    def start_half(self, half_number: int) -> None:
        self.half = half_number
        # ⚠️ home_position.x는 직접 뒤집지 않는다 — team_side_sign()이 half에 따라
        # 이미 부호를 반전해주므로, 여기서 또 뒤집으면 이중 반전(원상복귀) 버그가 난다.
        self.kicking_team = Team.HOME if half_number == 1 else Team.AWAY
        self.reset_to_kickoff()
        self.log.append(f"{half_number}반 시작 - {self.kicking_team.name} 킥오프")

    def score_goal(self, scoring_team: Team) -> None:
        self.score[scoring_team] += 1
        conceding_team = self.opposing_team(scoring_team)
        self.kicking_team = conceding_team
        self.reset_to_kickoff()
        self.log.append(f"GOAL - {scoring_team.name} ({self.score[Team.HOME]}-{self.score[Team.AWAY]})")

    def reset_to_kickoff(self) -> None:
        self.state = GameState.KICK_OFF
        self.kickoff_touched = False
        self.ball_pos = Vector2(0.0, 0.0)
        self.ball_velocity = Vector2(0.0, 0.0)

        for team in (Team.HOME, Team.AWAY):
            players = self.team_players(team)
            is_kicking = team == self.kicking_team
            min_x, max_x = self.own_half_bound(team)
            sign = self.team_side_sign(team)

            takers: list[Player] = []
            if is_kicking:
                takers = sorted(players, key=lambda p: p.sho + p.pas, reverse=True)[:2]

            for p in players:
                p.reset_velocity()
                p.is_marking = None
                # home_position은 "자기 진영 기준 절대값"으로 취급하고, 매번 현재 sign을
                # 곱해서 계산한다 (home_position 자체를 누적 변형하지 않아서 이중반전이 안 생김).
                base_x = -sign * abs(p.home_position.x)

                if p in takers:
                    offset_x = -sign * 0.5 if p is takers[0] else -sign * 0.8
                    lateral = 0.0 if p is takers[0] else 0.5
                    p.position = Vector2(offset_x, lateral)
                else:
                    p.position = Vector2(base_x, p.home_position.y)
                    p.position.clamp_x(min_x, max_x)

    def enforce_kickoff_constraints(self) -> None:
        if self.state != GameState.KICK_OFF:
            return
        for team in (Team.HOME, Team.AWAY):
            players = self.team_players(team)
            min_x, max_x = self.own_half_bound(team)
            is_attacking = team == self.kicking_team
            takers = sorted(players, key=lambda p: p.sho + p.pas, reverse=True)[:2] if is_attacking else []

            for p in players:
                if p in takers:
                    continue  # 킥오프 담당 2명은 센터서클/하프라인 예외
                p.position.clamp_x(min_x, max_x)
                if not is_attacking:
                    dist = math.hypot(p.position.x, p.position.y)
                    if dist < CENTER_CIRCLE_RADIUS:
                        sign = self.team_side_sign(team)
                        if dist < 1e-6:
                            p.position = Vector2(-sign * CENTER_CIRCLE_RADIUS, 0.0)
                        else:
                            scale = CENTER_CIRCLE_RADIUS / dist
                            p.position = Vector2(p.position.x * scale, p.position.y * scale)

    def touch_ball(self, player: Player) -> None:
        if self.state == GameState.KICK_OFF:
            if player.team == self.kicking_team and not self.kickoff_touched:
                self.kickoff_touched = True
                self.state = GameState.IN_PLAY
        elif self.state == GameState.GOAL_KICK:
            if player.is_gk or player.team == self.kicking_team:
                self.state = GameState.IN_PLAY
        elif self.state == GameState.CORNER_KICK:
            self.state = GameState.IN_PLAY
        elif self.state == GameState.FREE_KICK:
            if player.team == self.kicking_team:
                self.state = GameState.IN_PLAY

    # ============================================================
    # 2) 골킥
    # ============================================================
    def award_goal_kick(self, defending_team: Team, out_side: str = "right") -> None:
        self.state = GameState.GOAL_KICK
        self.kicking_team = defending_team
        attacking_team = self.opposing_team(defending_team)
        sign = self.team_side_sign(defending_team)
        own_goal_x = -sign * PITCH_LENGTH / 2

        y = (GOAL_AREA_Y * 0.7) * (1 if out_side == "right" else -1)
        ball_x = own_goal_x + (-sign) * (GOAL_AREA_X * 0.6)
        self.ball_pos = Vector2(ball_x, y)
        self.ball_velocity = Vector2(0.0, 0.0)

        gk = self.gk_of(defending_team)
        if gk:
            gk.position = Vector2(ball_x - sign * 1.0, y)
            gk.reset_velocity()

        for p in self.team_players(defending_team):
            if p.is_gk:
                continue
            p.reset_velocity()
            base_x = -sign * abs(p.home_position.x)
            p.position = Vector2(base_x, p.home_position.y)

        box_min_x, box_max_x = self._penalty_box_x_range(defending_team)
        for p in self.team_players(attacking_team):
            p.reset_velocity()
            base_x = -sign * abs(p.home_position.x)
            p.position = Vector2(base_x, p.home_position.y)
            if self._inside_box(p.position, box_min_x, box_max_x):
                p.position.x = self._push_outside_box_x(p.position.x, box_min_x, box_max_x)

        self.log.append(f"GOAL_KICK - {defending_team.name}")

    # ============================================================
    # 3) 코너킥
    # ============================================================
    def award_corner_kick(self, attacking_team: Team, side: str = "right") -> None:
        self.state = GameState.CORNER_KICK
        self.kicking_team = attacking_team
        defending_team = self.opposing_team(attacking_team)
        sign = self.team_side_sign(defending_team)
        corner_x = -sign * PITCH_LENGTH / 2
        corner_y = (PITCH_WIDTH / 2) * (1 if side == "right" else -1)
        self.ball_pos = Vector2(corner_x, corner_y)
        self.ball_velocity = Vector2(0.0, 0.0)

        attackers_sorted = sorted(self.team_players(attacking_team), key=lambda p: p.pas, reverse=True)
        taker = attackers_sorted[0] if attackers_sorted else None
        if taker:
            taker.position = Vector2(corner_x + sign * 0.3, corner_y * 0.95)
            taker.reset_velocity()

        box_min_x, box_max_x = self._penalty_box_x_range(defending_team)
        box_center_x = (box_min_x + box_max_x) / 2

        box_attackers = attackers_sorted[1:6]
        for i, p in enumerate(box_attackers):
            p.reset_velocity()
            spread = (i - (len(box_attackers) - 1) / 2) * 3.5
            p.position = Vector2(box_center_x, spread)

        gk = self.gk_of(defending_team)
        if gk:
            own_goal_x = -sign * PITCH_LENGTH / 2
            gk.position = Vector2(own_goal_x, 0.0)
            gk.reset_velocity()

        defenders = [p for p in self.team_players(defending_team) if not p.is_gk]
        for i, d in enumerate(defenders):
            d.reset_velocity()
            target = box_attackers[i] if i < len(box_attackers) else None
            if target:
                d.is_marking = target.id
                d.position = Vector2(target.position.x + sign * 0.5, target.position.y + 0.3)
            else:
                d.is_marking = None
                d.position = Vector2(box_center_x, (i - (len(defenders) - 1) / 2) * 3.5)

            dist = d.position.distance_to(self.ball_pos)
            if dist < CENTER_CIRCLE_RADIUS:
                dx, dy = d.position.x - self.ball_pos.x, d.position.y - self.ball_pos.y
                norm = math.hypot(dx, dy) or 1e-6
                d.position = Vector2(
                    self.ball_pos.x + dx / norm * CENTER_CIRCLE_RADIUS,
                    self.ball_pos.y + dy / norm * CENTER_CIRCLE_RADIUS,
                )

        self.log.append(f"CORNER_KICK - {attacking_team.name} ({side})")

    # ============================================================
    # 4) 프리킥 (22명 전원 배치 — GK 2명 + 박스 안 헤더/마킹 4대4 + 나머지)
    # ============================================================
    def award_free_kick(self, attacking_team: Team, foul_position: Vector2) -> None:
        self.state = GameState.FREE_KICK
        self.kicking_team = attacking_team
        defending_team = self.opposing_team(attacking_team)
        def_sign = self.team_side_sign(defending_team)
        own_goal_x = -def_sign * PITCH_LENGTH / 2

        self.ball_pos = Vector2(foul_position.x, foul_position.y)
        self.ball_velocity = Vector2(0.0, 0.0)

        # ── 공격팀: 키커 1명 + 박스 안 헤더 대기 4명 + 나머지(GK 포함 기본 위치) ──
        attackers = [p for p in self.team_players(attacking_team) if not p.is_gk]
        taker = max(attackers, key=lambda p: p.sho) if attackers else None
        if taker:
            taker.reset_velocity()
            taker.position = Vector2(
                foul_position.x - self.team_side_sign(attacking_team) * 1.0, foul_position.y
            )

        box_min_x, box_max_x = self._penalty_box_x_range(defending_team)
        box_center_x = (box_min_x + box_max_x) / 2
        header_pool = [p for p in attackers if p is not taker]
        box_attackers = sorted(header_pool, key=lambda p: p.phy, reverse=True)[:4]
        for i, p in enumerate(box_attackers):
            p.reset_velocity()
            spread = (i - 1.5) * 3.5
            p.position = Vector2(box_center_x, spread)

        remaining_attackers = [p for p in attackers if p is not taker and p not in box_attackers]
        for p in remaining_attackers:
            p.reset_velocity()
            p.position = Vector2(p.home_position.x, p.home_position.y)

        attacking_gk = self.gk_of(attacking_team)
        if attacking_gk:
            attacking_gk.reset_velocity()
            attacking_gk.position = Vector2(attacking_gk.home_position.x, attacking_gk.home_position.y)

        # ── 수비팀: GK 골문 + 마킹 4명 + 벽 2~3명 + 나머지 ──
        defending_gk = self.gk_of(defending_team)
        if defending_gk:
            defending_gk.reset_velocity()
            defending_gk.position = Vector2(own_goal_x, 0.0)

        non_gk_defenders = [p for p in self.team_players(defending_team) if not p.is_gk]
        marking_defenders = sorted(non_gk_defenders, key=lambda p: p.def_, reverse=True)[:4]
        for i, d in enumerate(marking_defenders):
            d.reset_velocity()
            target = box_attackers[i] if i < len(box_attackers) else None
            if target:
                d.is_marking = target.id
                d.position = Vector2(target.position.x + def_sign * 0.5, target.position.y + 0.3)
            else:
                d.is_marking = None
                d.position = Vector2(box_center_x, (i - 1.5) * 3.5)

        remaining_defenders = [p for p in non_gk_defenders if p not in marking_defenders]
        # 벽: 파울 지점 - 자기 골문 사이, 골문에서 9.15m 지점에 최대 3명.
        # 좌우로 벌릴 때는 "공-골문 방향의 접선(수직) 방향"으로 벌려야 9.15m 제약이 안 깨진다.
        dx, dy = own_goal_x - foul_position.x, 0.0 - foul_position.y
        norm = math.hypot(dx, dy) or 1e-6
        dir_x, dir_y = dx / norm, dy / norm
        perp_x, perp_y = -dir_y, dir_x
        wall_point = Vector2(
            foul_position.x + dir_x * CENTER_CIRCLE_RADIUS,
            foul_position.y + dir_y * CENTER_CIRCLE_RADIUS,
        )
        wall_size = min(3, len(remaining_defenders))
        wall = remaining_defenders[:wall_size]
        for i, d in enumerate(wall):
            d.reset_velocity()
            d.is_marking = None
            spread = (i - (wall_size - 1) / 2) * 1.0
            candidate = Vector2(wall_point.x + perp_x * spread, wall_point.y + perp_y * spread)
            # 접선 방향 스프레드라 이론상 항상 9.15m 이상이지만, 혹시 모를 오차에 대비한 안전장치
            cdist = candidate.distance_to(self.ball_pos)
            if cdist < CENTER_CIRCLE_RADIUS:
                cdx, cdy = candidate.x - self.ball_pos.x, candidate.y - self.ball_pos.y
                cnorm = math.hypot(cdx, cdy) or 1e-6
                candidate = Vector2(
                    self.ball_pos.x + cdx / cnorm * CENTER_CIRCLE_RADIUS,
                    self.ball_pos.y + cdy / cnorm * CENTER_CIRCLE_RADIUS,
                )
            d.position = candidate

        others = [p for p in remaining_defenders if p not in wall]
        for p in others:
            p.reset_velocity()
            p.is_marking = None
            p.position = Vector2(p.home_position.x, p.home_position.y)

        self.log.append(
            f"FREE_KICK - {attacking_team.name} at ({foul_position.x:.1f},{foul_position.y:.1f})"
        )

    def resolve_free_kick(self, taker: Player) -> str:
        """70% 직접 슛, 30% 박스 안 헤더 대기 선수에게 로빙 패스 후 마무리."""
        defending_team = self.opposing_team(taker.team)
        is_direct = random.random() < 0.7
        if is_direct:
            self.touch_ball(taker)
            return self.attempt_shot(taker)

        box_attackers = [p for p in self.team_players(taker.team) if p.is_marking is None and not p.is_gk]
        # award_free_kick에서 박스 안 배치했던 4명 중 랜덤(헤더 마무리 담당)
        target = random.choice(box_attackers) if box_attackers else taker
        self.touch_ball(taker)
        self.state = GameState.IN_PLAY
        return self.attempt_shot(target)

    # ============================================================
    # 5) 슈팅 & xG
    # ============================================================
    def compute_xg(self, shooter: Player, defending_team: Team) -> float:
        goal_x = self.team_side_sign(shooter.team) * PITCH_LENGTH / 2
        goal_center = Vector2(goal_x, 0.0)
        distance = max(0.5, shooter.position.distance_to(goal_center))

        post_top = Vector2(goal_x, GOAL_WIDTH / 2)
        post_bottom = Vector2(goal_x, -GOAL_WIDTH / 2)
        v1 = (post_top.x - shooter.position.x, post_top.y - shooter.position.y)
        v2 = (post_bottom.x - shooter.position.x, post_bottom.y - shooter.position.y)
        mag1, mag2 = math.hypot(*v1), math.hypot(*v2)
        if mag1 < 1e-6 or mag2 < 1e-6:
            angle_deg = 0.0
        else:
            cos_angle = max(-1.0, min(1.0, (v1[0] * v2[0] + v1[1] * v2[1]) / (mag1 * mag2)))
            angle_deg = math.degrees(math.acos(cos_angle))

        pressure = sum(
            1
            for d in self.team_players(defending_team)
            if d.position.distance_to(shooter.position) <= 2.0
        )

        w1, w2, w3, w4 = 0.045, 0.06, 0.05, 0.35
        z = w1 * shooter.sho - w2 * distance + w3 * angle_deg - w4 * pressure
        xg = 1 / (1 + math.exp(-z))
        return max(0.01, min(0.6, xg))

    def attempt_shot(self, shooter: Player) -> str:
        defending_team = self.opposing_team(shooter.team)
        xg = self.compute_xg(shooter, defending_team)

        blockers = [
            d
            for d in self.team_players(defending_team)
            if not d.is_gk and d.position.distance_to(shooter.position) <= 2.0
        ]
        block_chance = min(0.35, 0.08 * len(blockers))
        if random.random() < block_chance:
            if random.random() < 0.6:
                self.award_corner_kick(shooter.team, side=random.choice(["left", "right"]))
            else:
                self.award_goal_kick(defending_team, out_side=random.choice(["left", "right"]))
            self.log.append(f"BLOCK - {shooter.name}")
            return "BLOCK"

        on_target_chance = min(0.95, xg + 0.35)
        if random.random() >= on_target_chance:
            self.award_goal_kick(defending_team, out_side=random.choice(["left", "right"]))
            self.log.append(f"OUT - {shooter.name} (xG={xg:.2f})")
            return "OUT"

        gk = self.gk_of(defending_team)
        gk_skill = (gk.ref + gk.phy) / 2 if gk else 70.0
        save_chance = max(0.05, min(0.9, (gk_skill - shooter.sho) / 100 + (1 - xg)))
        if gk and random.random() < save_chance:
            self.award_corner_kick(shooter.team, side=random.choice(["left", "right"]))
            self.log.append(f"SAVED - {gk.name} (xG={xg:.2f})")
            return "SAVED"

        self.score_goal(shooter.team)
        self.log.append(f"GOAL - {shooter.name} (xG={xg:.2f})")
        return "GOAL"

    # ============================================================
    # 6) 경기 통계 (점유율/슈팅/빅찬스/태클) — 선수 스탯 기반 확률
    # ============================================================
    def _active_players(self, team: Team, roles: tuple[str, ...]) -> list[Player]:
        return [p for p in self.team_players(team) if p.role in roles and not p.is_sent_off and not p.is_gk]

    def compute_possession(self) -> dict[Team, float]:
        """점유율: 양 팀 미드필더+수비진의 PAS/DRI/OVR 합산 비례."""

        def strength(team: Team) -> float:
            players = self._active_players(team, ("DF", "FB", "MF", "DM"))
            return sum(p.pas + p.dri + p.ovr for p in players) or 1.0

        h, a = strength(Team.HOME), strength(Team.AWAY)
        total = h + a
        return {Team.HOME: round(h / total * 100, 1), Team.AWAY: round(a / total * 100, 1)}

    def roll_shot_event(self, team: Team) -> bool:
        """이번 분(minute)에 이 팀이 슈팅 기회를 만드는지. 공격진 SHO/PAC 반영."""
        attackers = self._active_players(team, ("FW", "AMF"))
        strength = sum(p.sho + p.pac for p in attackers) or 1.0
        chance = clamp(strength / 320, 0.02, 0.22)
        return random.random() < chance

    def roll_on_target(self, shooter: Player) -> bool:
        """만들어진 슈팅 기회가 유효슈팅으로 이어지는지 (SHO 기반)."""
        return random.random() < clamp(shooter.sho / 140, 0.2, 0.8)

    def roll_big_chance(self, team: Team) -> bool:
        """빅찬스 발생 확률: AMF/FW의 PAS/DRI vs 상대 DF/FB의 DEF."""
        attackers = self._active_players(team, ("AMF", "FW"))
        opponent = self.opposing_team(team)
        defenders = self._active_players(opponent, ("DF", "FB"))
        atk_score = sum(p.pas + p.dri for p in attackers)
        def_score = sum(p.def_ for p in defenders) or 1.0
        chance = clamp(atk_score / (atk_score + def_score) * 0.35, 0.02, 0.35)
        return random.random() < chance

    def roll_tackle_event(self, team: Team) -> bool:
        """태클 발생 확률: DF/FB/MF의 DEF/PHY 반영."""
        players = self._active_players(team, ("DF", "FB", "MF", "DM"))
        strength = sum(p.def_ + p.phy for p in players) or 1.0
        chance = clamp(strength / 420, 0.02, 0.28)
        return random.random() < chance

    def roll_foul_event(self, team: Team) -> bool:
        """이번 분에 파울이 나는지 (태클 시도 중 일부가 파울로 이어진다고 가정)."""
        return random.random() < 0.12

    # ============================================================
    # 7) 카드/파울 판정 (일반 파울 25% 옐로, 5% 다이렉트 레드, 70% 무카드.
    #    옐로 2회 누적 시 즉시 레드)
    # ============================================================
    def process_foul(self, player: Player, stats: MatchStats) -> str:
        if player.is_sent_off:
            return f"{player.name}은(는) 이미 퇴장 상태입니다."

        stats.fouls[player.team] += 1
        r = random.random()

        if r < 0.05:
            player.is_sent_off = True
            stats.red_cards[player.team] += 1
            msg = f"🚨 다이렉트 퇴장! {player.name}"
        elif r < 0.30:
            player.yellow_cards += 1
            stats.yellow_cards[player.team] += 1
            if player.yellow_cards >= 2:
                player.is_sent_off = True
                stats.red_cards[player.team] += 1
                msg = f"🟨➡️🟥 경고 누적 퇴장! {player.name}"
            else:
                msg = f"🟨 경고! {player.name}"
        else:
            msg = f"⚪ 파울 (카드 없음) - {player.name}"

        stats.events.append(msg)
        self.log.append(msg)
        return msg

    # ============================================================
    # 8) 90분 전체 시뮬레이션
    # ============================================================
    def simulate_match(self) -> MatchStats:
        """전/후반 90분을 1분 단위로 돌면서, 매 분 각 팀마다 반드시
        simulate_possession()(패스/드리블 상태머신)을 실행한다."""
        stats = MatchStats()
        stats.possession = self.compute_possession()

        self.start_half(1)
        for minute in range(1, 91):
            if minute == 46:
                self.start_half(2)
            for team in (Team.HOME, Team.AWAY):
                self.simulate_possession(team, minute, stats)

            for team in (Team.HOME, Team.AWAY):
                if self.roll_foul_event(team):
                    candidates = self._active_players(team, ("DF", "FB", "MF", "DM", "AMF", "FW"))
                    if candidates:
                        fouler = random.choice(candidates)
                        self.process_foul(fouler, stats)

        return stats

    # ============================================================
    # 9) 패스 vs 드리블 의사결정 + 드리블 성공 판정 (가중치 기반)
    # ============================================================
    def decide_pass_or_dribble(self, open_space_score: float, carrier: Player) -> str:
        """
        Pass_Weight = open_space_score*0.6 + (PAS/100)*0.4
        Dribble_Weight = lack_of_space*0.6 + (DRI/100)*0.4*1.5
        Probability(dribble) = Dribble_Weight / (Pass_Weight + Dribble_Weight)
        """
        open_space_score = clamp(open_space_score, 0.0, 1.0)
        lack_of_space = 1.0 - open_space_score

        pass_weight = open_space_score * 0.6 + (carrier.pas / 100) * 0.4
        dribble_weight = lack_of_space * 0.6 + (carrier.dri / 100) * 0.4 * 1.5

        dribble_prob = dribble_weight / (pass_weight + dribble_weight)
        return "dribble" if random.random() < dribble_prob else "pass"

    def resolve_dribble(self, attacker: Player, defender: Player) -> bool:
        """
        Stat_Diff = (공격수 DRI*0.7 + PAC*0.3) - (수비수 DEF*0.7 + PHY*0.3)
        Success_Rate = 0.50 + Stat_Diff*0.015 (10%~90% 보정)
        """
        stat_diff = (attacker.dri * 0.7 + attacker.pac * 0.3) - (defender.def_ * 0.7 + defender.phy * 0.3)
        success_rate = clamp(0.5 + stat_diff * 0.015, 0.10, 0.90)
        return random.random() < success_rate

    def estimate_open_space(self, team: Team) -> float:
        """전방/측면 패스 공간 여유도 근사치 — 우리 공격진 PAS 평균 vs 상대 수비진 DEF 평균."""
        attackers = self._active_players(team, ("FW", "AMF", "MF"))
        opponent = self.opposing_team(team)
        defenders = self._active_players(opponent, ("DF", "FB"))
        if not attackers or not defenders:
            return 0.5
        own_pas_avg = sum(p.pas for p in attackers) / len(attackers)
        opp_def_avg = sum(d.def_ for d in defenders) / len(defenders)
        return clamp(0.5 + (own_pas_avg - opp_def_avg) / 200, 0.1, 0.9)

    # ============================================================
    # 9-0) 오프사이드 판정 — 패스가 나가는 순간(스냅샷)의 좌표로 3조건 전부 만족해야 함:
    #   1) 상대 진영에 위치  2) 공보다 전진  3) 최종 2번째 수비수보다 전진
    #   우리 좌표계는 팀마다 공격 방향(sign)이 다르므로, "그 팀 공격 방향으로의
    #   전진량"을 공통 기준(advance)으로 정규화해서 비교한다.
    # ============================================================
    def check_offside(self, passer_team: Team, receiver: Player, ball_pos: Vector2) -> bool:
        sign = self.team_side_sign(passer_team)
        opponent = self.opposing_team(passer_team)

        def advance(pos: Vector2) -> float:
            # sign 방향으로 갈수록(=passer_team의 공격 방향) 값이 커진다.
            return pos.x * sign

        # 수비팀(GK 포함) 전원을 "자기 골문에 가까운 순"으로 정렬 -> 앞에서부터
        # [최종 수비수(보통 GK), 최종 2번째 수비수, ...] 순서가 된다.
        defenders = [p for p in self.team_players(opponent) if not p.is_sent_off]
        if len(defenders) < 2:
            return False
        defenders_sorted = sorted(defenders, key=lambda p: advance(p.position))
        second_last_defender_advance = advance(defenders_sorted[1].position)

        is_in_opponent_half = advance(receiver.position) > 0
        is_ahead_of_ball = advance(receiver.position) > advance(ball_pos)
        is_ahead_of_defender = advance(receiver.position) > second_last_defender_advance

        return is_in_opponent_half and is_ahead_of_ball and is_ahead_of_defender

    # ============================================================
    # 9-1) 연속 이동 (순간이동 금지) — position을 target으로 한 스텝만 이동시킨다.
    #      선수 velocity도 같이 갱신해서, 프론트에서 그대로 보간(lerp)에 쓸 수 있다.
    # ============================================================
    def move_toward(self, player: Player, target: Vector2, max_step: float = 8.0) -> None:
        dx, dy = target.x - player.position.x, target.y - player.position.y
        dist = math.hypot(dx, dy)
        if dist <= max_step or dist < 1e-6:
            player.velocity = Vector2(dx, dy)
            player.position = Vector2(target.x, target.y)
            return
        ux, uy = dx / dist, dy / dist
        player.velocity = Vector2(ux * max_step, uy * max_step)
        player.position = Vector2(player.position.x + ux * max_step, player.position.y + uy * max_step)

    def _off_ball_repositioning(self, team: Team, carrier: Player) -> None:
        """볼을 안 가진 선수들도 매 틱마다 조금씩 움직인다 — 미드필더/측면 자원은
        피치를 넓게 쓰도록 좌우로 벌어지고, 전방 선수는 침투하듯 살짝 전진한다.
        수비진(DF)도 팀이 공격 전개 중이면 라인을 통째로 조금씩 끌어올린다
        (단, 공격진만큼 과감하지 않게 소폭만)."""
        sign = self.team_side_sign(team)
        for p in self._active_players(team, ("MF", "AMF", "FW", "FB")):
            if p.id == carrier.id:
                continue
            spread_x = clamp(p.position.x + random.uniform(-4, 4), -PITCH_LENGTH / 2 + 3, PITCH_LENGTH / 2 - 3)
            advance_y = clamp(p.position.y + sign * random.uniform(0, 3), -PITCH_WIDTH / 2 + 3, PITCH_WIDTH / 2 - 3)
            self.move_toward(p, Vector2(spread_x, advance_y), max_step=4.0)

        for p in self._active_players(team, ("DF",)):
            if p.id == carrier.id:
                continue
            spread_x = clamp(p.position.x + random.uniform(-2, 2), -PITCH_LENGTH / 2 + 3, PITCH_LENGTH / 2 - 3)
            advance_y = clamp(p.position.y + sign * random.uniform(0, 1.5), -PITCH_WIDTH / 2 + 3, PITCH_WIDTH / 2 - 3)
            self.move_toward(p, Vector2(spread_x, advance_y), max_step=2.5)

    def _defensive_shape_hold(self, team: Team) -> None:
        """공을 안 가진(수비 중인) 팀도 가만히 서있지 않고 대형을 유지하며 잔잔하게
        움직인다 — 전진하지는 않지만(수비 중이니까) 좌우로 살짝씩 위치를 조정한다."""
        for p in self._active_players(team, ("DF", "FB", "MF", "AMF", "FW")):
            spread_x = clamp(p.position.x + random.uniform(-2.5, 2.5), -PITCH_LENGTH / 2 + 3, PITCH_LENGTH / 2 - 3)
            jitter_y = clamp(p.position.y + random.uniform(-1.5, 1.5), -PITCH_WIDTH / 2 + 3, PITCH_WIDTH / 2 - 3)
            self.move_toward(p, Vector2(spread_x, jitter_y), max_step=3.0)

    # ============================================================
    # 9-2) 한 번의 공격 전개 = 상태머신
    #   BUILDUP -> (DRIBBLE_ATTEMPT | PASS 반복) -> FINAL_THIRD -> SHOT/LOST
    #   매 상태 전환마다 decide_pass_or_dribble/resolve_dribble이 반드시 실행되고,
    #   관련 선수의 position이 실제로(순간이동 없이) 목표 지점 쪽으로 이동한다.
    # ============================================================
    def simulate_possession(self, team: Team, minute: int, stats: MatchStats) -> list[str]:
        commentary: list[str] = []
        opponent = self.opposing_team(team)
        sign = self.team_side_sign(team)
        goal_x = sign * PITCH_LENGTH / 2

        carrier_pool = self._active_players(team, ("DF", "FB", "MF", "DM")) or self._active_players(
            team, ("MF", "FW")
        )
        if not carrier_pool:
            return commentary
        carrier = random.choice(carrier_pool)

        state = AttackState.BUILDUP
        steps = 0
        while state not in (AttackState.SHOT, AttackState.LOST) and steps < 8:
            steps += 1
            self._off_ball_repositioning(team, carrier)
            self._defensive_shape_hold(opponent)

            defenders_nearby = self._active_players(opponent, ("DF", "FB", "MF", "DM"))
            marker = (
                min(defenders_nearby, key=lambda d: d.position.distance_to(carrier.position))
                if defenders_nearby
                else None
            )

            open_space_score = self.estimate_open_space(team)
            action = self.decide_pass_or_dribble(open_space_score, carrier)

            if action == "dribble" and marker:
                # 드리블은 전/좌/우/후 어느 방향이든 갈 수 있다 — 공간이 있는 방향으로 이동.
                dx = sign * random.uniform(6, 14)
                dy = random.uniform(-10, 10)
                target = Vector2(
                    clamp(carrier.position.x + dx, -PITCH_LENGTH / 2 + 2, PITCH_LENGTH / 2 - 2),
                    clamp(carrier.position.y + dy, -PITCH_WIDTH / 2 + 2, PITCH_WIDTH / 2 - 2),
                )
                success = self.resolve_dribble(carrier, marker)
                if success:
                    self.move_toward(carrier, target, max_step=14.0)
                    commentary.append(
                        f"{minute}' 🏃 {carrier.name}, {marker.name}을(를) 제치고 드리블 전진 "
                        f"({carrier.position.x:.0f},{carrier.position.y:.0f})"
                    )
                    stats.big_chances[team] += 0  # 빅찬스 집계는 파이널서드 도달 시점에 처리
                else:
                    # 실패하면 수비수 쪽으로 볼이 넘어가고, 마커가 그 자리로 다가온다.
                    self.move_toward(marker, carrier.position, max_step=8.0)
                    commentary.append(f"{minute}' ❌ {carrier.name} 드리블 실패, {marker.name}에게 볼 커트당함")
                    stats.tackles[opponent] += 1
                    if random.random() < 0.4:
                        msg = self.process_foul(marker, stats)
                        commentary.append(f"{minute}'    {msg}")
                    state = AttackState.LOST
                    continue
            else:
                teammates = [
                    p for p in self._active_players(team, ("MF", "AMF", "FW", "FB")) if p.id != carrier.id
                ]
                next_carrier = max(teammates, key=lambda p: p.pas) if teammates else None
                if not next_carrier:
                    state = AttackState.LOST
                    continue

                # 오프사이드 판정 (패스가 나가는 이 순간의 스냅샷 기준)
                if self.check_offside(team, next_carrier, self.ball_pos):
                    commentary.append(f"{minute}' 🚩 오프사이드! {next_carrier.name}")
                    self.award_free_kick(opponent, Vector2(next_carrier.position.x, next_carrier.position.y))
                    state = AttackState.LOST
                    continue

                pass_target = Vector2(
                    clamp(next_carrier.position.x + sign * random.uniform(4, 10), -PITCH_LENGTH / 2 + 2, PITCH_LENGTH / 2 - 2),
                    next_carrier.position.y,
                )
                self.move_toward(next_carrier, pass_target, max_step=12.0)
                commentary.append(f"{minute}' 🔄 {carrier.name} → {next_carrier.name} 패스 전개")
                carrier = next_carrier

            if abs(carrier.position.x - goal_x) < 22:
                state = AttackState.FINAL_THIRD
            else:
                state = AttackState.BUILDUP

            if state == AttackState.FINAL_THIRD:
                stats.big_chances[team] += 1
                stats.shots[team] += 1
                carrier.position = Vector2(goal_x - sign * 10, 0.0)
                if self.roll_on_target(carrier):
                    stats.shots_on_target[team] += 1
                    result = self.attempt_shot(carrier)
                    commentary.append(f"{minute}' ⚡ {carrier.name} 파이널서드 도달 → 슈팅! 결과: {result}")
                else:
                    commentary.append(f"{minute}' ⚡ {carrier.name} 파이널서드 도달 → 슈팅이 골대를 벗어남")
                state = AttackState.SHOT

        return commentary

    # ============================================================
    # 9-3) tick() — 실시간 폴링(프론트가 이 메서드를 300~500ms마다 호출)용.
    #   simulate_possession()과 로직은 같지만, 한 번의 소유권 전개를 "매 호출마다
    #   딱 한 스텝씩만" 진행하고 상태를 self._active_* 에 남겨서 다음 호출 때 이어간다.
    # ============================================================
    def tick(self, stats: MatchStats) -> list[str]:
        # ── 세트피스 상태(킥오프/골킥/코너킥/프리킥)면 정상 오픈플레이 대신
        #    "재개 동작"만 짧게 하고 끝낸다. 이걸 안 하면(예전 버그) 세트피스
        #    상태를 무시하고 정상 플레이처럼 진행되면서 좌표가 어긋나 보였다. ──
        if self.state in (
            GameState.KICK_OFF,
            GameState.GOAL_KICK,
            GameState.CORNER_KICK,
            GameState.FREE_KICK,
        ):
            return self._tick_restart(stats)

        commentary: list[str] = []

        if self._active_team is None or self._active_state in (AttackState.SHOT, AttackState.LOST, None):
            # 새 소유권 시작. 첫 tick이면 HOME부터, 그 다음부턴 직전 소유팀의 상대팀 차례.
            self._active_team = self.opposing_team(self._active_team) if self._active_team else Team.HOME
            carrier_pool = self._active_players(self._active_team, ("DF", "FB", "MF", "DM")) or self._active_players(
                self._active_team, ("MF", "FW")
            )
            if not carrier_pool:
                return commentary
            self._active_carrier = random.choice(carrier_pool)
            self._active_state = AttackState.BUILDUP
            self._active_steps = 0
            self.ball_pos = Vector2(self._active_carrier.position.x, self._active_carrier.position.y)

        team = self._active_team
        opponent = self.opposing_team(team)
        sign = self.team_side_sign(team)
        goal_x = sign * PITCH_LENGTH / 2
        carrier = self._active_carrier
        assert carrier is not None
        self._active_steps += 1

        self._off_ball_repositioning(team, carrier)
        self._defensive_shape_hold(opponent)

        defenders_nearby = self._active_players(opponent, ("DF", "FB", "MF", "DM"))
        marker = (
            min(defenders_nearby, key=lambda d: d.position.distance_to(carrier.position))
            if defenders_nearby
            else None
        )

        open_space_score = self.estimate_open_space(team)
        action = self.decide_pass_or_dribble(open_space_score, carrier)

        if action == "dribble" and marker:
            dx = sign * random.uniform(6, 14)
            dy = random.uniform(-10, 10)
            target = Vector2(
                clamp(carrier.position.x + dx, -PITCH_LENGTH / 2 + 2, PITCH_LENGTH / 2 - 2),
                clamp(carrier.position.y + dy, -PITCH_WIDTH / 2 + 2, PITCH_WIDTH / 2 - 2),
            )
            success = self.resolve_dribble(carrier, marker)
            if success:
                self.move_toward(carrier, target, max_step=10.0)
                self.ball_pos = Vector2(carrier.position.x, carrier.position.y)  # 공이 캐리어를 따라간다
                commentary.append(f"🏃 {carrier.name} 드리블 전진")
            else:
                self.move_toward(marker, carrier.position, max_step=8.0)
                self.ball_pos = Vector2(marker.position.x, marker.position.y)  # 공이 수비수 쪽으로 넘어감
                commentary.append(f"❌ {carrier.name} 드리블 실패, {marker.name}에게 볼 커트당함")
                stats.tackles[opponent] += 1
                if random.random() < 0.4:
                    commentary.append(self.process_foul(marker, stats))
                self._active_state = AttackState.LOST
                return commentary
        else:
            teammates = [p for p in self._active_players(team, ("MF", "AMF", "FW", "FB")) if p.id != carrier.id]
            next_carrier = max(teammates, key=lambda p: p.pas) if teammates else None
            if not next_carrier:
                self._active_state = AttackState.LOST
                return commentary

            # 오프사이드 판정 (패스가 나가는 이 순간의 스냅샷 기준)
            if self.check_offside(team, next_carrier, self.ball_pos):
                commentary.append(f"🚩 오프사이드! {next_carrier.name}")
                self.award_free_kick(opponent, Vector2(next_carrier.position.x, next_carrier.position.y))
                self._active_state = AttackState.LOST
                return commentary

            pass_target = Vector2(
                clamp(next_carrier.position.x + sign * random.uniform(4, 10), -PITCH_LENGTH / 2 + 2, PITCH_LENGTH / 2 - 2),
                next_carrier.position.y,
            )
            self.move_toward(next_carrier, pass_target, max_step=10.0)
            self.ball_pos = Vector2(next_carrier.position.x, next_carrier.position.y)  # 공이 패스 받는 선수에게
            commentary.append(f"🔄 {carrier.name} → {next_carrier.name} 패스")
            self._active_carrier = next_carrier
            carrier = next_carrier

        if abs(carrier.position.x - goal_x) < 22:
            stats.big_chances[team] += 1
            stats.shots[team] += 1
            carrier.position = Vector2(goal_x - sign * 10, 0.0)
            self.ball_pos = Vector2(carrier.position.x, carrier.position.y)
            if self.roll_on_target(carrier):
                stats.shots_on_target[team] += 1
                result = self.attempt_shot(carrier)
                commentary.append(f"⚡ {carrier.name} 슈팅! 결과: {result}")
            else:
                commentary.append(f"⚡ {carrier.name} 슈팅이 골대를 벗어남")
            self._active_state = AttackState.SHOT
        elif self._active_steps > 8:
            self._active_state = AttackState.LOST

        # 파울은 매 tick마다 낮은 확률로 별도 판정 (소유팀 무관하게 양쪽 다 체크)
        for t in (Team.HOME, Team.AWAY):
            if self.roll_foul_event(t):
                candidates = self._active_players(t, ("DF", "FB", "MF", "DM", "AMF", "FW"))
                if candidates:
                    fouler = random.choice(candidates)
                    commentary.append(self.process_foul(fouler, stats))

        return commentary

    def _tick_restart(self, stats: MatchStats) -> list[str]:
        """킥오프/골킥/코너킥/프리킥 상태일 때 호출됨. 한 번의 짧고 현실적인
        재개 동작만 하고 IN_PLAY로 넘어간다 (필드 절반 이상을 단번에 넘기지 않는다)."""
        commentary: list[str] = []

        if self.state == GameState.GOAL_KICK:
            gk = self.gk_of(self.kicking_team)
            if not gk:
                self.state = GameState.IN_PLAY
                return commentary
            # ⚠️ 현실적으로 GK 골킥은 가까운 수비수/미드필더에게 짧게 간다.
            # 필드 반대편(상대 진영)으로 바로 넘기지 않는다.
            nearby = sorted(
                self._active_players(self.kicking_team, ("DF", "FB", "MF")),
                key=lambda p: p.position.distance_to(gk.position),
            )
            target_player = nearby[0] if nearby else None
            if not target_player:
                self.state = GameState.IN_PLAY
                return commentary
            self.touch_ball(gk)  # GOAL_KICK -> IN_PLAY 전환
            self.ball_pos = Vector2(target_player.position.x, target_player.position.y)
            self._active_team = self.kicking_team
            self._active_carrier = target_player
            self._active_state = AttackState.BUILDUP
            self._active_steps = 0
            commentary.append(f"🧤 {gk.name} 골킥 → {target_player.name}")
            return commentary

        if self.state == GameState.CORNER_KICK:
            attackers = self._active_players(self.kicking_team, ("MF", "AMF", "FW", "FB"))
            taker = max(attackers, key=lambda p: p.pas) if attackers else None
            box_targets = [p for p in attackers if p.id != (taker.id if taker else None)]
            target_player = max(box_targets, key=lambda p: p.phy) if box_targets else taker
            if not taker or not target_player:
                self.state = GameState.IN_PLAY
                return commentary
            self.touch_ball(taker)
            self.ball_pos = Vector2(target_player.position.x, target_player.position.y)
            self._active_team = self.kicking_team
            self._active_carrier = target_player
            self._active_state = AttackState.FINAL_THIRD
            self._active_steps = 0
            defenders = self._active_players(self.opposing_team(self.kicking_team), ("DF", "FB"))
            marker = min(defenders, key=lambda d: d.position.distance_to(target_player.position)) if defenders else None
            if marker and self.resolve_dribble(target_player, marker):
                commentary.append(f"🚩 코너킥 → {target_player.name} 헤더 슈팅!")
                stats.shots[self.kicking_team] += 1
                if self.roll_on_target(target_player):
                    stats.shots_on_target[self.kicking_team] += 1
                    result = self.attempt_shot(target_player)
                    commentary.append(f"   결과: {result}")
                self._active_state = AttackState.SHOT
            else:
                commentary.append(f"🚩 코너킥 → 수비진이 걷어냄")
                self._active_state = AttackState.LOST
            return commentary

        if self.state == GameState.FREE_KICK:
            attackers = self._active_players(self.kicking_team, ("MF", "AMF", "FW", "FB"))
            taker = max(attackers, key=lambda p: p.sho) if attackers else None
            if not taker:
                self.state = GameState.IN_PLAY
                return commentary
            self.touch_ball(taker)
            self.ball_pos = Vector2(taker.position.x, taker.position.y)
            self._active_team = self.kicking_team
            self._active_carrier = taker
            self._active_steps = 0
            commentary.append(f"🎯 {taker.name} 프리킥!")
            stats.shots[self.kicking_team] += 1
            if self.roll_on_target(taker):
                stats.shots_on_target[self.kicking_team] += 1
                result = self.attempt_shot(taker)
                commentary.append(f"   결과: {result}")
            self._active_state = AttackState.SHOT
            return commentary

        # GameState.KICK_OFF
        taker = max(
            self._active_players(self.kicking_team, ("MF", "AMF", "FW")),
            key=lambda p: p.pas,
            default=None,
        )
        if not taker:
            self.state = GameState.IN_PLAY
            return commentary
        self.touch_ball(taker)
        self.ball_pos = Vector2(taker.position.x, taker.position.y)
        self._active_team = self.kicking_team
        self._active_carrier = taker
        self._active_state = AttackState.BUILDUP
        self._active_steps = 0
        commentary.append(f"⚽ 킥오프 — {taker.name}")
        return commentary

    # ============================================================
    # 10) 텍스트 중계가 나오는 90분 시뮬레이션 (패스/드리블 결합)
    # ============================================================
    def simulate_match_with_commentary(self) -> tuple[MatchStats, list[str]]:
        stats = MatchStats()
        stats.possession = self.compute_possession()
        commentary: list[str] = ["⚽ 킥오프! 전반전 시작."]

        self.start_half(1)

        for minute in range(1, 91):
            if minute == 46:
                self.start_half(2)
                commentary.append(f"{minute}' 🟨 후반전 시작.")

            for team in (Team.HOME, Team.AWAY):
                commentary.extend(self.simulate_possession(team, minute, stats))

            for team in (Team.HOME, Team.AWAY):
                if self.roll_foul_event(team):
                    candidates = self._active_players(team, ("DF", "FB", "MF", "DM", "AMF", "FW"))
                    if candidates:
                        fouler = random.choice(candidates)
                        msg = self.process_foul(fouler, stats)
                        commentary.append(f"{minute}' {msg}")

        commentary.append(
            f"🏁 경기 종료: HOME {self.score[Team.HOME]} - {self.score[Team.AWAY]} AWAY"
        )
        return stats, commentary
