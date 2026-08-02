"""
Pydantic 데이터 검증 모델.

⚠️ 여기 필드 이름/구조는 frontend의 types/tactics.ts, types/match.ts와
   1:1로 맞춰져 있다. 한쪽을 바꾸면 반드시 반대쪽도 같이 바꿀 것.
   (예: HexStats의 ATK/BLD/WID/LEN/DEF/END 6개 키 순서와 이름은
   frontend types/tactics.ts의 StatKey와 정확히 동일해야 한다.)
"""
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


class HexStats(BaseModel):
    """공수 밸런스 육각형 지표. frontend types/tactics.ts의 HexStats와 동일."""

    ATK: float = Field(ge=0, le=100)
    BLD: float = Field(ge=0, le=100)
    WID: float = Field(ge=0, le=100)
    LEN: float = Field(ge=0, le=100)
    DEF: float = Field(ge=0, le=100)
    END: float = Field(ge=0, le=100)


class TacticalSettings(BaseModel):
    """frontend types/tactics.ts의 TacticalSettings와 동일 (0~100 슬라이더 값)."""

    defensiveLine: float = Field(ge=0, le=100)
    pressingIntensity: float = Field(ge=0, le=100)
    buildUpSpeed: float = Field(ge=0, le=100)
    width: float = Field(ge=0, le=100)
    tempo: float = Field(ge=0, le=100)


class WinProbability(BaseModel):
    win: float
    draw: float
    lose: float


class PredictedScore(BaseModel):
    home: int
    away: int


MatchEventType = Literal["goal", "chance", "card", "substitution", "tacticalShift"]
MatchSide = Literal["home", "away"]


class MatchEvent(BaseModel):
    minute: int
    type: MatchEventType
    team: MatchSide
    description: str


class SimulationRequest(BaseModel):
    """POST /api/simulate 요청 바디."""

    homeStats: HexStats
    awayStats: HexStats
    # 몬테카를로 반복 횟수 (많을수록 정확하지만 느려짐). 기본 2000회.
    trials: Optional[int] = Field(default=2000, ge=100, le=20000)


class SimulationResult(BaseModel):
    """frontend types/match.ts의 SimulationResult와 동일 — ResultModal.tsx가 그대로 그린다."""

    winProbability: WinProbability
    predictedScore: PredictedScore
    homeStats: HexStats
    awayStats: HexStats
    events: list[MatchEvent]
    aiFeedback: str


# --- 국가대표팀 명단 (GET /api/teams/{country_code}/roster) ---

RosterPosition = Literal["GK", "FB", "DF", "MF", "AMF", "FW"]


class RosterEntry(BaseModel):
    """frontend lib/team-rosters.ts의 RosterEntry와 동일."""

    name: str
    position: RosterPosition
    number: int | None = None  # 등번호 미확인 국가(예: 한국)는 null
    age: int | None = None
    club: str | None = None
    height: int | None = None
    weight: int | None = None
    pac: int | None = None
    sho: int | None = None
    pas: int | None = None
    dri: int | None = None
    def_: int | None = Field(default=None, alias="def")
    phy: int | None = None
    strengths: list[str] = []
    weaknesses: list[str] = []
    overall: int | None = None  # squad.xlsx의 OVR 값 그대로 (재계산 안 함)

    model_config = ConfigDict(populate_by_name=True)


class RosterResponse(BaseModel):
    hasData: bool
    roster: list[RosterEntry]


# --- 실제 2026 월드컵 경기 (GET /api/teams/{country_code}/matches) ---

MatchStage = Literal[
    "group", "round_of_32", "round_of_16", "quarterfinal", "semifinal", "third_place", "final"
]


class MatchSummary(BaseModel):
    id: int
    stage: MatchStage
    groupName: str | None = Field(default=None, alias="group_name")
    matchDate: str | None = Field(default=None, alias="match_date")
    homeCountryCode: str = Field(alias="home_country_code")
    awayCountryCode: str = Field(alias="away_country_code")
    homeScore: int = Field(alias="home_score")
    awayScore: int = Field(alias="away_score")
    wentToExtraTime: bool = Field(default=False, alias="went_to_extra_time")
    wentToPenalties: bool = Field(default=False, alias="went_to_penalties")
    penaltyHomeScore: int | None = Field(default=None, alias="penalty_home_score")
    penaltyAwayScore: int | None = Field(default=None, alias="penalty_away_score")
    venue: str | None = None

    model_config = ConfigDict(populate_by_name=True)


class MatchListResponse(BaseModel):
    matches: list[MatchSummary]


# --- 저장된 전술 프리셋 (GET/POST /api/teams/{country_code}/tactics) ---


class TacticPresetIn(BaseModel):
    """전술 저장 요청 바디. frontend types/tactics.ts의 TacticPreset과 대응."""

    name: str
    formation: str
    lineup: dict[str, str | None]
    settings: TacticalSettings
    stats: HexStats
    passFrequency: int = 50
    tackleFrequency: int = 50
    note: str | None = None


class TacticPresetOut(BaseModel):
    id: int
    name: str
    formation: str
    lineup: dict[str, str | None]
    settings: TacticalSettings
    stats: HexStats
    passFrequency: int = 50
    tackleFrequency: int = 50
    note: str | None = None
    createdAt: str


class TacticPresetListResponse(BaseModel):
    presets: list[TacticPresetOut]
