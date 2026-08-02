"""
database/squad.xlsx를 읽어서 SQLite(database/betnp.db)의 players 테이블에 반영한다.

사용법 (backend/ 폴더에서):
    python scripts/import_squad_xlsx.py
    python scripts/import_squad_xlsx.py ../database/squad.xlsx   # 경로 직접 지정

동작 방식:
    1. "Squad List" 시트의 각 행을 읽는다 (컬럼: 나라, 등번호, 이름, 포지션, 나이, 소속팀, PAC, SHO, PAS, DRI, DEF, PHY)
       overall(OVR)은 xlsx에서 안 읽고, compute_overall()이 xlsx의 실제 OVR
       엑셀 수식(IFS+CEILING.MATH, 포지션별 가중 평균)을 그대로 재현해서 계산한다.
       (xlsx 수식 캐시가 openpyxl 재저장으로 사라지는 문제를 원천 차단하면서도
       결과값은 xlsx와 정확히 일치함)
    2. "Traits" 시트가 있으면 (국가, 등번호) 기준으로 장점/장점2/장점3/단점1/단점2/단점3도 같이 읽는다.
       (이름은 시트마다 표기가 살짝 달라서 — "(C)" 주장 표시, 악센트 차이 등 — 매칭에 안 쓴다.
       국가+등번호 조합은 팀 내에서 유일하다는 전제로 매칭한다.)
    3. "나라" 컬럼(country_code)별로 기존 players 행을 먼저 지운다 (DELETE)
       → 스크립트를 여러 번 돌려도 중복이 안 쌓이도록.
    4. 지운 자리에 xlsx의 값으로 새로 INSERT한다.
    5. 등번호/나이가 빈칸이면 NULL로, PAC~PHY 6개 능력치가 빈칸이면 70(schema.sql
       DEFAULT와 동일한 값)으로 채운다. 장점/단점은 Traits 시트에 없으면 NULL.
    6. 포지션 코드가 GK/FB/DF/MF/AMF/FW 6종류가 아니면 POSITION_ALIASES로 정규화한다.

⚠️ "Squad List" 헤더는 반드시 4번째 줄(엑셀 기준 4행)에 있어야 한다.
   다른 형식이면 HEADER_ROW 값을 바꿀 것.
"""
import math
import os
import sys
from pathlib import Path

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # backend/ 를 import 경로에 추가
from db import get_connection  # noqa: E402  (db.py의 커넥션 로직 재사용)

HEADER_ROW = 4
DEFAULT_STAT = 70  # PAC~PHY 빈칸일 때 채울 값 (schema.sql의 컬럼 DEFAULT와 동일)

VALID_POSITIONS = {"GK", "FB", "DF", "MF", "AMF", "FW"}
POSITION_ALIASES = {
    "DMF": "MF",
    "CMF": "MF",
    "CB": "DF",
    "LB": "FB",
    "RB": "FB",
    "LWB": "FB",
    "RWB": "FB",
    "LW": "FW",
    "RW": "FW",
    "ST": "FW",
    "CF": "FW",
}


def compute_overall(
    position: str,
    height: int | None,
    pac: int,
    sho: int,
    pas: int,
    dri: int,
    defn: int,
    phy: int,
) -> int:
    """
    database/squad.xlsx의 OVR(M열) 엑셀 수식을 그대로 재현한 것.
    원본 수식(N열 = 신장(cm)):
    =IFS(
      AND(D="FW", N>=188),          CEILING.MATH(AVERAGE(SHO,PAS,DRI,PHY)),
      AND(D="FW", N>=184, N<=187),  CEILING.MATH(AVERAGE(PAC,SHO,PAS,DRI,PHY)),
      OR(D="FW", D="AMF"),          CEILING.MATH(AVERAGE(PAC,SHO,PAS,DRI)),
      D="MF",                        CEILING.MATH(AVERAGE(PAC,SHO,PAS,DRI,DEF,PHY)),
      D="GK",                        CEILING.MATH(AVERAGE(SHO,PAS,DRI,DEF,PHY)),
      D="DF",                        CEILING.MATH(AVERAGE(DEF,PHY)),
      D="FB",                        CEILING.MATH(AVERAGE(PAC,PAS,DRI,DEF)),
    )
    ⚠️ xlsx의 OVR 칸(수식)은 안 읽는다 — 이 함수로 매번 직접 계산해서
       xlsx 수식 캐시가 openpyxl 재저장으로 사라지는 문제 자체를 없앤다.
       height(키)는 FW 세분화에만 쓰이고, 값이 없으면(None) 일반 FW/AMF 조건으로
       처리한다.
    """
    if position == "FW" and height is not None and height >= 188:
        values = [sho, pas, dri, phy]
    elif position == "FW" and height is not None and 184 <= height <= 187:
        values = [pac, sho, pas, dri, phy]
    elif position in ("FW", "AMF"):
        values = [pac, sho, pas, dri]
    elif position == "MF":
        values = [pac, sho, pas, dri, defn, phy]
    elif position == "GK":
        values = [sho, pas, dri, defn, phy]
    elif position == "DF":
        values = [defn, phy]
    elif position == "FB":
        values = [pac, pas, dri, defn]
    else:
        values = [pac, sho, pas, dri, defn, phy]  # 알 수 없는 포지션 fallback
    return math.ceil(sum(values) / len(values))


def _normalize_position(raw: object) -> str:
    # openpyxl의 셀 값 타입(_CellGetValue)은 str이 아닌 여러 타입의 합집합이라
    # Pylance가 엄격하게 잡는데, data_only=True로 이미 계산된 값만 읽으므로
    # 실제로는 항상 str/None이다. 여기서 명시적으로 str로 변환해 안전하게 처리.
    value = str(raw).strip().upper() if raw else ""
    if value in VALID_POSITIONS:
        return value
    mapped = POSITION_ALIASES.get(value)
    if mapped:
        return mapped
    print(f"⚠️ 알 수 없는 포지션 코드 '{raw}' — 'MF'로 임시 처리합니다. POSITION_ALIASES에 추가를 고려하세요.")
    return "MF"


def _to_int_or_none(value):
    if value is None or value == "" or value == "-":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _to_text_or_none(value):
    if value is None or value == "":
        return None
    return str(value).strip()


def _read_traits(wb, sheet_name: str = "Traits") -> dict:
    """(국가, 등번호) -> (장점1,장점2,장점3,단점1,단점2,단점3) 딕셔너리. 시트 없으면 빈 딕셔너리."""
    if sheet_name not in wb.sheetnames:
        print(f"ℹ️ '{sheet_name}' 시트가 없어서 장점/단점은 전부 NULL로 저장됩니다.")
        return {}

    ws = wb[sheet_name]
    headers = [
        (cell.value or "").strip() if isinstance(cell.value, str) else cell.value
        for cell in ws[HEADER_ROW]
    ]
    col = {name: idx for idx, name in enumerate(headers) if name}
    trait_cols = ["장점", "장점2", "장점3", "단점1", "단점2", "단점3"]
    if "나라" not in col or "등번호" not in col:
        print(f"⚠️ '{sheet_name}' 시트에 '나라'/'등번호' 컬럼이 없어서 건너뜁니다.")
        return {}

    traits = {}
    for row in ws.iter_rows(min_row=HEADER_ROW + 1, values_only=True):
        country_code = row[col["나라"]]
        back_number = row[col["등번호"]]
        if not country_code or back_number is None:
            continue
        key = (str(country_code).strip().upper(), _to_int_or_none(back_number))
        traits[key] = tuple(
            _to_text_or_none(row[col[c]]) if c in col else None for c in trait_cols
        )
    return traits


def read_squad_xlsx(path: str, sheet_name: str = "Squad List"):
    wb = openpyxl.load_workbook(path, data_only=True)
    if sheet_name not in wb.sheetnames:
        raise ValueError(
            f"'{sheet_name}' 시트를 찾을 수 없습니다. 실제 시트 목록: {wb.sheetnames}"
        )
    ws = wb[sheet_name]

    headers = [
        (cell.value or "").strip() if isinstance(cell.value, str) else cell.value
        for cell in ws[HEADER_ROW]
    ]
    col = {name: idx for idx, name in enumerate(headers) if name}

    required = ["나라", "등번호", "이름", "포지션", "나이", "소속팀"]
    missing = [c for c in required if c not in col]
    if missing:
        raise ValueError(f"xlsx에 다음 헤더가 없습니다: {missing} (헤더 행: {HEADER_ROW})")

    traits_by_key = _read_traits(wb)

    rows = []
    for row in ws.iter_rows(min_row=HEADER_ROW + 1, values_only=True):
        country_code = row[col["나라"]]
        if not country_code:
            continue
        country_code = str(country_code).strip().upper()
        back_number = _to_int_or_none(row[col["등번호"]])
        s1, s2, s3, w1, w2, w3 = traits_by_key.get((country_code, back_number), (None,) * 6)

        rows.append(
            {
                "country_code": country_code,
                "back_number": back_number,
                "name": row[col["이름"]],
                "position": _normalize_position(row[col["포지션"]]),
                "age": _to_int_or_none(row[col["나이"]]),
                "club": row[col["소속팀"]],
                "height": _to_int_or_none(row[col["신장"]]) if "신장" in col else None,
                "weight": _to_int_or_none(row[col["몸무게"]]) if "몸무게" in col else None,
                "pac": _to_int_or_none(row[col["PAC"]]) if "PAC" in col else None,
                "sho": _to_int_or_none(row[col["SHO"]]) if "SHO" in col else None,
                "pas": _to_int_or_none(row[col["PAS"]]) if "PAS" in col else None,
                "dri": _to_int_or_none(row[col["DRI"]]) if "DRI" in col else None,
                "def_": _to_int_or_none(row[col["DEF"]]) if "DEF" in col else None,
                "phy": _to_int_or_none(row[col["PHY"]]) if "PHY" in col else None,
                "strength_1": s1,
                "strength_2": s2,
                "strength_3": s3,
                "weakness_1": w1,
                "weakness_2": w2,
                "weakness_3": w3,
            }
        )
    return rows


def import_rows(rows):
    conn = get_connection()

    country_codes = sorted({r["country_code"] for r in rows})
    print(f"대상 국가: {', '.join(country_codes)} ({len(rows)}명)")

    # 1) 대상 국가의 기존 선수 데이터 삭제 (재실행 시 중복 방지)
    for code in country_codes:
        conn.execute(
            "DELETE FROM players WHERE team_id = (SELECT id FROM teams WHERE country_code = ?)",
            (code,),
        )
    print(f"기존 데이터 삭제 완료: {country_codes}")

    # 2) xlsx 값으로 새로 INSERT
    inserted = 0
    skipped = []
    with_traits = 0
    for r in rows:
        team = conn.execute(
            "SELECT id FROM teams WHERE country_code = ?", (r["country_code"],)
        ).fetchone()
        if not team:
            skipped.append(r["country_code"])
            continue

        pac = r["pac"] if r["pac"] is not None else DEFAULT_STAT
        sho = r["sho"] if r["sho"] is not None else DEFAULT_STAT
        pas = r["pas"] if r["pas"] is not None else DEFAULT_STAT
        dri = r["dri"] if r["dri"] is not None else DEFAULT_STAT
        def_ = r["def_"] if r["def_"] is not None else DEFAULT_STAT
        phy = r["phy"] if r["phy"] is not None else DEFAULT_STAT
        overall = compute_overall(r["position"], r["height"], pac, sho, pas, dri, def_, phy)

        conn.execute(
            """
            INSERT INTO players
                (team_id, name, position, back_number, age, club, height, weight, pac, sho, pas, dri, def, phy,
                 strength_1, strength_2, strength_3, weakness_1, weakness_2, weakness_3, overall)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                team["id"],
                r["name"],
                r["position"],
                r["back_number"],
                r["age"],
                r["club"],
                r["height"],
                r["weight"],
                pac,
                sho,
                pas,
                dri,
                def_,
                phy,
                r["strength_1"],
                r["strength_2"],
                r["strength_3"],
                r["weakness_1"],
                r["weakness_2"],
                r["weakness_3"],
                overall,
            ),
        )
        inserted += 1
        if r["strength_1"] is not None:
            with_traits += 1

    conn.commit()

    print(f"INSERT 완료: {inserted}명 (장점/단점 포함: {with_traits}명)")
    if skipped:
        print(f"⚠️ teams 테이블에 없는 country_code라 건너뜀: {sorted(set(skipped))}")


if __name__ == "__main__":
    xlsx_path = sys.argv[1] if len(sys.argv) > 1 else "../database/squad.xlsx"
    if not os.path.exists(xlsx_path):
        print(f"파일을 찾을 수 없습니다: {xlsx_path}")
        sys.exit(1)

    rows = read_squad_xlsx(xlsx_path)
    import_rows(rows)
