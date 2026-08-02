"""SQLite 커넥션 및 실제 쿼리 실행.

⚠️ 이 파일을 쓰려면 database/betnp.db 파일이 database/schema.sql로 이미
   생성되어 있어야 하고(sqlite3 database/betnp.db < database/schema.sql),
   .env의 DATABASE_PATH가 그 파일을 가리켜야 한다 (기본값도 알아서 잡아줌).
"""
import os
import sqlite3
from pathlib import Path

_conn: sqlite3.Connection | None = None
_table_columns_cache: dict[str, set[str]] = {}


def _default_db_path() -> str:
    # backend/db.py 파일 위치 기준으로 ../database/betnp.db를 가리킴
    # (cwd에 의존하지 않음 — .env를 못 찾던 것과 같은 종류의 버그를 방지)
    return str(Path(__file__).resolve().parent.parent / "database" / "betnp.db")


def get_connection() -> sqlite3.Connection:
    """커넥션을 하나 만들어 재사용한다 (요청마다 새로 열지 않음)."""
    global _conn
    if _conn is None:
        db_path = os.getenv("DATABASE_PATH") or _default_db_path()
        if not os.path.exists(db_path):
            raise RuntimeError(
                f"DB 파일을 찾을 수 없습니다: {db_path}\n"
                "먼저 'sqlite3 database/betnp.db < database/schema.sql'로 생성하세요."
            )
        _conn = sqlite3.connect(db_path, check_same_thread=False)
        _conn.row_factory = sqlite3.Row  # 컬럼 이름으로 접근 가능하게 (dict처럼 사용)
        _conn.execute("PRAGMA foreign_keys = ON")
    return _conn


def _get_table_columns(table_name: str) -> set[str]:
    """테이블 컬럼 목록을 캐시해서 반환한다 (구/신 스키마 호환용)."""
    if table_name in _table_columns_cache:
        return _table_columns_cache[table_name]
    conn = get_connection()
    rows = conn.execute(f"PRAGMA table_info({table_name})").fetchall()
    cols = {str(row[1]) for row in rows}  # row[1] = column name
    _table_columns_cache[table_name] = cols
    return cols


def fetch_roster(country_code: str) -> list[dict]:
    """
    등번호순으로 명단을 가져오되, 나이/소속팀/PAC~PHY/장점/단점까지 전부 포함한다.
    장점/단점은 strength_1~3, weakness_1~3 컬럼 중 NULL이 아닌 것만 리스트로 묶는다.
    정렬(포지션순/등번호순) 토글은 frontend lib/team-rosters.ts에서 담당한다.
    """
    conn = get_connection()
    cur = conn.execute(
        """
        SELECT
            p.name, p.position, p.back_number AS number, p.age, p.club,
            p.height, p.weight,
            p.pac, p.sho, p.pas, p.dri, p.def AS "def", p.phy, p.overall,
            p.strength_1, p.strength_2, p.strength_3,
            p.weakness_1, p.weakness_2, p.weakness_3
        FROM players p
        JOIN teams t ON t.id = p.team_id
        WHERE t.country_code = ?
        ORDER BY p.back_number ASC
        """,
        (country_code,),
    )
    rows = []
    for row in cur.fetchall():
        r = dict(row)
        strengths = [r.pop(f"strength_{i}") for i in (1, 2, 3)]
        weaknesses = [r.pop(f"weakness_{i}") for i in (1, 2, 3)]
        r["strengths"] = [s for s in strengths if s]
        r["weaknesses"] = [w for w in weaknesses if w]
        rows.append(r)
    return rows


def fetch_matches_for_team(country_code: str) -> list[dict]:
    """해당 국가가 홈/원정 어느 쪽이었든 상관없이 실제로 치른 경기를 전부 날짜순으로 가져온다."""
    conn = get_connection()
    cur = conn.execute(
        """
        SELECT id, stage, group_name, match_date, home_country_code, away_country_code,
               home_score, away_score, went_to_extra_time, went_to_penalties,
               penalty_home_score, penalty_away_score, venue
        FROM matches
        WHERE home_country_code = ? OR away_country_code = ?
        ORDER BY match_date ASC, id ASC
        """,
        (country_code, country_code),
    )
    return [dict(row) for row in cur.fetchall()]


def fetch_tactic_presets(country_code: str) -> list[dict]:
    conn = get_connection()
    cols = _get_table_columns("tactic_presets")

    pass_col = "pass_frequency" if "pass_frequency" in cols else "50 AS pass_frequency"
    tackle_col = "tackle_frequency" if "tackle_frequency" in cols else "50 AS tackle_frequency"

    cur = conn.execute(
        f"""
        SELECT id, name, formation, lineup_json, settings_json, stats_json,
               {pass_col}, {tackle_col}, note, created_at
        FROM tactic_presets
        WHERE country_code = ?
        ORDER BY created_at DESC
        """,
        (country_code,),
    )
    return [dict(row) for row in cur.fetchall()]


def save_tactic_preset(country_code: str, preset: dict) -> int:
    """preset: {name, formation, lineup(dict), settings(dict), stats(dict), passFrequency, tackleFrequency, note}."""
    import json

    conn = get_connection()
    cols = _get_table_columns("tactic_presets")

    insert_columns = [
        "country_code",
        "name",
        "formation",
        "lineup_json",
        "settings_json",
        "stats_json",
    ]
    insert_values: list[object] = [
        country_code,
        preset["name"],
        preset["formation"],
        json.dumps(preset["lineup"], ensure_ascii=False),
        json.dumps(preset["settings"], ensure_ascii=False),
        json.dumps(preset["stats"], ensure_ascii=False),
    ]

    if "pass_frequency" in cols:
        insert_columns.append("pass_frequency")
        insert_values.append(preset.get("passFrequency", 50))
    if "tackle_frequency" in cols:
        insert_columns.append("tackle_frequency")
        insert_values.append(preset.get("tackleFrequency", 50))

    insert_columns.append("note")
    insert_values.append(preset.get("note"))

    placeholders = ", ".join(["?"] * len(insert_columns))
    columns_sql = ", ".join(insert_columns)

    cur = conn.execute(
        f"""
        INSERT INTO tactic_presets ({columns_sql})
        VALUES ({placeholders})
        """,
        tuple(insert_values),
    )
    conn.commit()
    new_id = cur.lastrowid
    if new_id is None:
        raise RuntimeError("tactic_presets 저장은 성공했지만 생성된 id를 확인할 수 없습니다.")
    return new_id
