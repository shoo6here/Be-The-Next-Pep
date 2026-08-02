"""
database/matches.xlsx(2026 FIFA World Cup 104경기)를 읽어서 matches 테이블에 반영한다.

⚠️ 실제 파일 포맷 특이사항:
   "Matches" 시트, 헤더가 1행에 있음: Stage, Group, Date, Home, Away, Home Score, Away Score, Venue
   근데 8번째 칸("Venue"로 적혀있음)의 실제 의미가 Stage에 따라 다르다:
     - Stage == "Group Stage": 8번째 칸 = 진짜 경기장 텍스트
     - Stage == "Knockout"   : 8번째 칸 = 연장전 여부 ("Yes"/"No") — 경기장 정보 없음
   승부차기로 간 경기 4개(독일-파라과이, 네덜란드-모로코, 이집트-호주, 스위스-콜롬비아)는
   이 파일에 승부차기 스코어가 없어서, 리서치 결과에서 확인된 값을 아래 PENALTY_RESULTS에
   하드코딩해서 같이 채운다.

사용법 (backend/ 폴더에서):
    python scripts/import_matches_xlsx.py
    python scripts/import_matches_xlsx.py ../database/matches.xlsx
"""
import os
import re
import sys
from pathlib import Path
from typing import Any

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from db import get_connection  # noqa: E402

HEADER_ROW = 1  # 이 파일은 1행이 헤더 (squad.xlsx의 4행 헤더와 다름)

STAGE_MAP = {
    "group stage": "group",
    "round of 32": "round_of_32",
    "round of 16": "round_of_16",
    "quarterfinal": "quarterfinal",
    "semifinal": "semifinal",
    "third-place": "third_place",
    "third place": "third_place",
    "final": "final",
}

# (홈코드, 원정코드) -> (홈PK, 원정PK). 2026-08-02 Research 결과 기준.
PENALTY_RESULTS = {
    ("GER", "PAR"): (3, 4),
    ("NED", "MAR"): (2, 3),
    ("EGY", "AUS"): (4, 2),
    ("SUI", "COL"): (4, 3),
}


def _to_text(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def _to_int(value: Any, *, field_name: str) -> int:
    if value is None:
        raise ValueError(f"{field_name} 값이 비어 있습니다.")
    try:
        # 2.0처럼 들어오는 셀 값도 int로 안전 변환
        return int(float(str(value).strip()))
    except (TypeError, ValueError) as e:
        raise ValueError(f"{field_name} 정수 변환 실패: {value!r}") from e


def _extract_code(team_field: Any) -> str:
    """'Mexico (MEX)' -> 'MEX'"""
    m = re.search(r"\(([A-Z]{2,3})\)", _to_text(team_field))
    if not m:
        raise ValueError(f"국가 코드를 못 찾음: {team_field!r}")
    return m.group(1)


def _map_stage(stage_col: Any, group_col: Any) -> str:
    stage_text = _to_text(stage_col).lower()
    if stage_text == "group stage":
        return "group"
    text = _to_text(group_col).lower()
    for key, mapped in STAGE_MAP.items():
        if key in text:
            return mapped
    raise ValueError(f"스테이지를 못 찾음: stage={stage_col!r} group={group_col!r}")


def _extract_group_letter(stage_col: Any, group_col: Any) -> str | None:
    if _to_text(stage_col).lower() != "group stage":
        return None
    m = re.search(r"Group\s+([A-L])", _to_text(group_col), re.IGNORECASE)
    return m.group(1).upper() if m else None


def _to_bool_int(value) -> int:
    return 1 if str(value).strip().lower() in ("yes", "true", "1", "y") else 0


def read_matches_xlsx(path: str, sheet_name: str = "Matches"):
    wb = openpyxl.load_workbook(path, data_only=True)
    if sheet_name not in wb.sheetnames:
        raise ValueError(f"'{sheet_name}' 시트를 찾을 수 없습니다. 실제 시트 목록: {wb.sheetnames}")
    ws = wb[sheet_name]

    rows = []
    for row_idx, row in enumerate(ws.iter_rows(min_row=HEADER_ROW + 1, values_only=True), start=HEADER_ROW + 1):
        stage_col, group_col, date_col, home_col, away_col, home_score, away_score, extra_col = row[:8]
        if not home_col:
            continue

        stage = _map_stage(stage_col, group_col)
        is_group = stage == "group"

        home_code = _extract_code(home_col)
        away_code = _extract_code(away_col)

        went_to_extra_time = 0 if is_group else _to_bool_int(extra_col)
        venue = extra_col if is_group else None

        pen = PENALTY_RESULTS.get((home_code, away_code))

        try:
            rows.append(
                {
                    "stage": stage,
                    "group_name": _extract_group_letter(stage_col, group_col),
                    "match_date": _to_text(date_col) or None,
                    "home": home_code,
                    "away": away_code,
                    "home_score": _to_int(home_score, field_name=f"home_score@row{row_idx}"),
                    "away_score": _to_int(away_score, field_name=f"away_score@row{row_idx}"),
                    "extra_time": went_to_extra_time,
                    "penalties": 1 if pen else 0,
                    "pen_home": pen[0] if pen else None,
                    "pen_away": pen[1] if pen else None,
                    "venue": _to_text(venue) or None,
                }
            )
        except ValueError as e:
            raise ValueError(f"matches.xlsx {row_idx}행 파싱 실패: {e}") from e
    return rows


def import_rows(rows):
    conn = get_connection()
    conn.execute("DELETE FROM matches")  # 재실행 시 중복 방지, 매번 전체 새로 채움

    inserted = 0
    skipped = []
    for r in rows:
        teams_exist = conn.execute(
            "SELECT country_code FROM teams WHERE country_code IN (?, ?)", (r["home"], r["away"])
        ).fetchall()
        if len(teams_exist) < 2:
            skipped.append(f"{r['home']} vs {r['away']}")
            continue

        conn.execute(
            """
            INSERT INTO matches
                (stage, group_name, match_date, home_country_code, away_country_code,
                 home_score, away_score, went_to_extra_time, went_to_penalties,
                 penalty_home_score, penalty_away_score, venue)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                r["stage"],
                r["group_name"],
                r["match_date"],
                r["home"],
                r["away"],
                r["home_score"],
                r["away_score"],
                r["extra_time"],
                r["penalties"],
                r["pen_home"],
                r["pen_away"],
                r["venue"],
            ),
        )
        inserted += 1

    conn.commit()
    print(f"INSERT 완료: {inserted}경기")
    if skipped:
        print(f"⚠️ teams 테이블에 없는 country_code라 건너뜀 ({len(skipped)}건): {sorted(set(skipped))}")


if __name__ == "__main__":
    xlsx_path = sys.argv[1] if len(sys.argv) > 1 else "../database/matches.xlsx"
    if not os.path.exists(xlsx_path):
        print(f"파일을 찾을 수 없습니다: {xlsx_path}")
        sys.exit(1)

    rows = read_matches_xlsx(xlsx_path)
    import_rows(rows)
