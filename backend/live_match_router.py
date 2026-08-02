"""
실시간 폴링용 매치 세션 API.

프론트엔드 흐름:
  1) POST /api/live-match/start  — 양팀 11명 데이터 보내서 세션 시작, matchId 받음
  2) 300~500ms마다 POST /api/live-match/{matchId}/tick 반복 호출
     — 매 호출마다 MatchEngine.tick()이 "한 스텝"만 진행하고 좌표 스냅샷을 돌려줌
  3) 필요하면 GET /api/live-match/{matchId}/snapshot 으로 현재 상태만 조회

세션은 서버 메모리에 dict로만 들고 있다 (재시작하면 날아감 — 프로토타입 단계라 충분함).
"""
from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from match_engine import MatchEngine, MatchStats, Player, Team, Vector2

router = APIRouter(prefix="/api/live-match", tags=["live-match"])

_SESSIONS: dict[str, dict] = {}


class PlayerIn(BaseModel):
    id: str
    name: str
    number: int
    role: str = "MF"  # GK/DF/FB/MF/AMF/FW
    ovr: int = 70
    homeX: float
    homeY: float
    isGk: bool = False
    sho: int = 70
    pas: int = 70
    dri: int = 70
    pac: int = 70
    defn: int = 70  # "def"는 파이썬 예약어라 defn으로 받음
    phy: int = 70
    ref: int = 70


class StartMatchIn(BaseModel):
    home: list[PlayerIn]
    away: list[PlayerIn]
    homeBench: list[PlayerIn] = []
    awayBench: list[PlayerIn] = []


class SubstituteIn(BaseModel):
    team: str  # "home" | "away"
    outId: str
    inId: str


def _to_player(p: PlayerIn, team: Team) -> Player:
    return Player(
        id=p.id,
        name=p.name,
        number=p.number,
        team=team,
        role=p.role,
        ovr=p.ovr,
        home_position=Vector2(p.homeX, p.homeY),
        is_gk=p.isGk,
        sho=p.sho,
        pas=p.pas,
        dri=p.dri,
        pac=p.pac,
        def_=p.defn,
        phy=p.phy,
        ref=p.ref,
    )


def _session_response(engine: MatchEngine, stats: MatchStats, events: list[str] | None = None) -> dict:
    return {
        "snapshot": engine.snapshot(),
        "stats": stats.to_dict(),
        "events": events or [],
        "score": {"home": engine.score[Team.HOME], "away": engine.score[Team.AWAY]},
    }


@router.post("/start")
def start_match(body: StartMatchIn) -> dict:
    if len(body.home) < 11 or len(body.away) < 11:
        raise HTTPException(400, "양팀 다 최소 11명이 필요합니다.")

    home_players = [_to_player(p, Team.HOME) for p in body.home]
    away_players = [_to_player(p, Team.AWAY) for p in body.away]

    engine = MatchEngine(home_players, away_players)
    engine.start_half(1)
    stats = MatchStats()
    stats.possession = engine.compute_possession()

    match_id = str(uuid.uuid4())
    _SESSIONS[match_id] = {
        "engine": engine,
        "stats": stats,
        "homeBench": [_to_player(p, Team.HOME) for p in body.homeBench],
        "awayBench": [_to_player(p, Team.AWAY) for p in body.awayBench],
    }

    return {"matchId": match_id, **_session_response(engine, stats)}


@router.post("/{match_id}/tick")
def tick_match(match_id: str) -> dict:
    session = _SESSIONS.get(match_id)
    if not session:
        raise HTTPException(404, "해당 매치 세션을 찾을 수 없습니다 (서버 재시작됐거나 만료됨).")

    engine: MatchEngine = session["engine"]
    stats: MatchStats = session["stats"]
    events = engine.tick(stats)

    return _session_response(engine, stats, events)


@router.post("/{match_id}/substitute")
def substitute_player(match_id: str, body: SubstituteIn) -> dict:
    session = _SESSIONS.get(match_id)
    if not session:
        raise HTTPException(404, "해당 매치 세션을 찾을 수 없습니다.")

    engine: MatchEngine = session["engine"]
    team = Team.HOME if body.team == "home" else Team.AWAY
    bench_key = "homeBench" if body.team == "home" else "awayBench"
    bench: list[Player] = session[bench_key]

    roster = engine.team_players(team)
    out_idx = next((i for i, p in enumerate(roster) if p.id == body.outId), None)
    in_idx = next((i for i, p in enumerate(bench) if p.id == body.inId), None)

    if out_idx is None or in_idx is None:
        raise HTTPException(400, "교체할 선수를 찾을 수 없습니다 (선발/벤치 명단 확인 필요).")

    outgoing = roster[out_idx]
    incoming = bench.pop(in_idx)
    # 들어오는 선수는 나가는 선수의 자리(포지션/좌표)를 그대로 물려받는다.
    incoming.role = outgoing.role
    incoming.home_position = outgoing.home_position
    incoming.position = Vector2(outgoing.position.x, outgoing.position.y)
    incoming.is_gk = outgoing.is_gk

    roster[out_idx] = incoming
    bench.append(outgoing)

    # 지금 이 선수가 볼을 갖고 있었다면 소유권도 넘겨준다.
    if engine._active_carrier and engine._active_carrier.id == outgoing.id:
        engine._active_carrier = incoming

    return {"ok": True, "outName": outgoing.name, "inName": incoming.name}


@router.get("/{match_id}/snapshot")
def get_snapshot(match_id: str) -> dict:
    session = _SESSIONS.get(match_id)
    if not session:
        raise HTTPException(404, "해당 매치 세션을 찾을 수 없습니다.")
    engine: MatchEngine = session["engine"]
    stats: MatchStats = session["stats"]
    return _session_response(engine, stats)


@router.delete("/{match_id}")
def end_match(match_id: str) -> dict:
    _SESSIONS.pop(match_id, None)
    return {"ok": True}
