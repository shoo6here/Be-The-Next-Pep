"""API 엔드포인트. frontend의 ResultModal.tsx가 이 응답을 그대로 그린다."""
import json

from fastapi import APIRouter, HTTPException

from db import fetch_matches_for_team, fetch_roster, fetch_tactic_presets, save_tactic_preset
from models import (
    MatchListResponse,
    MatchSummary,
    RosterEntry,
    RosterResponse,
    SimulationRequest,
    SimulationResult,
    TacticPresetIn,
    TacticPresetListResponse,
    TacticPresetOut,
)
from simulation import run_simulation

router = APIRouter(prefix="/api", tags=["simulation"])


@router.post("/simulate", response_model=SimulationResult)
def simulate(payload: SimulationRequest) -> SimulationResult:
    win_probability, predicted_score, events, ai_feedback = run_simulation(
        payload.homeStats, payload.awayStats, payload.trials or 2000
    )
    return SimulationResult(
        winProbability=win_probability,
        predictedScore=predicted_score,
        homeStats=payload.homeStats,
        awayStats=payload.awayStats,
        events=events,
        aiFeedback=ai_feedback,
    )


@router.get("/teams/{country_code}/roster", response_model=RosterResponse)
def get_roster(country_code: str) -> RosterResponse:
    """
    database/schema.sql의 players 테이블에서 실제로 조회한다.
    아직 players 데이터가 없는 국가(ARG 외 47개국)는 hasData=False로 응답한다.
    """
    try:
        rows = fetch_roster(country_code.upper())
    except RuntimeError as e:
        # DATABASE_URL 미설정 등 — 환경설정 문제이므로 503으로 명확히 알림
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"DB 조회 실패: {e}")

    if not rows:
        return RosterResponse(hasData=False, roster=[])
    return RosterResponse(hasData=True, roster=[RosterEntry(**row) for row in rows])


@router.get("/teams/{country_code}/matches", response_model=MatchListResponse)
def get_matches(country_code: str) -> MatchListResponse:
    """그 국가가 실제 2026 월드컵에서 치른 경기 목록 (database/matches.xlsx 기반)."""
    try:
        rows = fetch_matches_for_team(country_code.upper())
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"DB 조회 실패: {e}")
    return MatchListResponse(matches=[MatchSummary(**row) for row in rows])


@router.get("/teams/{country_code}/tactics", response_model=TacticPresetListResponse)
def get_tactic_presets(country_code: str) -> TacticPresetListResponse:
    """그 국가로 저장해둔 전술 프리셋 목록."""
    try:
        rows = fetch_tactic_presets(country_code.upper())
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"DB 조회 실패: {e}")

    presets = [
        TacticPresetOut(
            id=row["id"],
            name=row["name"],
            formation=row["formation"],
            lineup=json.loads(row["lineup_json"]),
            settings=json.loads(row["settings_json"]),
            stats=json.loads(row["stats_json"]),
            passFrequency=row["pass_frequency"],
            tackleFrequency=row["tackle_frequency"],
            note=row["note"],
            createdAt=row["created_at"],
        )
        for row in rows
    ]
    return TacticPresetListResponse(presets=presets)


@router.post("/teams/{country_code}/tactics", response_model=TacticPresetOut)
def create_tactic_preset(country_code: str, payload: TacticPresetIn) -> TacticPresetOut:
    """전술 보드에서 "전술 저장"할 때 호출."""
    try:
        new_id = save_tactic_preset(country_code.upper(), payload.model_dump())
        rows = fetch_tactic_presets(country_code.upper())
        row = next(r for r in rows if r["id"] == new_id)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"DB 저장 실패: {e}")

    return TacticPresetOut(
        id=row["id"],
        name=row["name"],
        formation=row["formation"],
        lineup=json.loads(row["lineup_json"]),
        settings=json.loads(row["settings_json"]),
        stats=json.loads(row["stats_json"]),
        passFrequency=row["pass_frequency"],
        tackleFrequency=row["tackle_frequency"],
        note=row["note"],
        createdAt=row["created_at"],
    )
