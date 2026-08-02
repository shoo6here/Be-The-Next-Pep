"""
squad.xlsx의 "Squad List" 시트를 읽어서, 각 선수의 장점/단점 3개씩을
자동으로 진단하고 "Traits" 시트에 채워넣는다.

⚠️ 이건 "머신러닝"이 아니라 통계적 상대평가(z-score)다. 장점/단점에 대한
   정답 라벨이 없어서 지도학습 자체가 불가능하고, 대신 "같은 포지션
   선수들끼리 비교했을 때 상대적으로 뭐가 높고 낮은지"를 계산한다.

원리:
    1. 포지션(GK/FB/DF/MF/AMF/FW)별로 그룹을 나눈다.
    2. 각 그룹 안에서 PAC/SHO/PAS/DRI/DEF/PHY 6개 항목을 z-score로 정규화한다.
       (z-score = (선수값 - 그 포지션 평균) / 그 포지션 표준편차)
    3. z-score가 가장 높은 3개 항목 → 장점 3개
       z-score가 가장 낮은 3개 항목 → 단점 3개
    4. (항목, 포지션) 조합을 사람이 읽을 수 있는 한국어 문구로 매핑한다.

사용법 (backend/ 폴더에서):
    python scripts/generate_traits.py ../database/squad.xlsx

⚠️ 골키퍼(GK) 컬럼 의미 주의:
    테이블 컬럼명은 필드플레이어와 똑같이 PAC/SHO/PAS/DRI/DEF/PHY로 되어 있지만,
    GK 행에서는 실제로 아래처럼 다른 개념을 담고 있다 (표준 GK 6항목 순서
    DIV-HAN-KIC-REF-SPD-POS를 테이블 컬럼 순서에 그대로 대응시킨 것):
        PAC → DIV (다이빙)     : 슈팅을 막기 위해 몸을 날려 뻗는 다이빙 방어 능력
        SHO → HAN (핸들링)     : 공을 잡거나 쳐낼 때 안정적으로 처리하는 능력
        PAS → KIC (킥)         : 골킥 및 멀리 차기 등의 정확도와 거리
        DRI → REF (반응속도)   : 슈팅이나 굴절된 공에 빠르게 반응하는 능력
        DEF → SPD (속력)       : 골키퍼가 이동하거나 뛰는 기본 속도
        PHY → POS (위치선정)   : 골문 안에서 슈팅 각도를 줄이기 위해 자리를 잡는 능력
    아래 STRENGTH_PHRASES/WEAKNESS_PHRASES의 ("PAC","GK") 등 GK 관련 항목은
    전부 이 대응관계를 기준으로 문구를 지었다.
"""
import sys

import numpy as np
import openpyxl
import pandas as pd

HEADER_ROW = 4  # 엑셀 기준 4행 (0-index로는 3)
STAT_COLS = ["PAC", "SHO", "PAS", "DRI", "DEF", "PHY"]

# (항목, 포지션 대분류) -> 강점일 때 문구
STRENGTH_PHRASES = {
    ("PAC", "FW"): "침투 스피드가 뛰어남",
    ("PAC", "AMF"): "전환 속도가 빠름",
    ("PAC", "MF"): "공수 전환 스피드가 빠름",
    ("PAC", "FB"): "오버래핑 스피드가 빠름",
    ("PAC", "DF"): "커버 범위가 넓음",
    ("PAC", "GK"): "다이빙 반응이 좋음",
    ("SHO", "FW"): "결정력이 뛰어남",
    ("SHO", "AMF"): "중거리 슈팅이 위협적",
    ("SHO", "MF"): "득점 기여도가 높음",
    ("SHO", "FB"): "오버래핑 후 마무리가 좋음",
    ("SHO", "DF"): "세트피스 득점력이 있음",
    ("SHO", "GK"): "핸들링이 안정적",
    ("PAS", "FW"): "연계 플레이가 좋음",
    ("PAS", "AMF"): "스루패스가 날카로움",
    ("PAS", "MF"): "패스 배급 능력이 뛰어남",
    ("PAS", "FB"): "빌드업 기여도가 높음",
    ("PAS", "DF"): "후방 빌드업이 안정적",
    ("PAS", "GK"): "킥 정확도와 비거리가 좋음",
    ("DRI", "FW"): "1대1 돌파가 위협적",
    ("DRI", "AMF"): "드리블 돌파가 위협적",
    ("DRI", "MF"): "볼 운반 능력이 좋음",
    ("DRI", "FB"): "측면 돌파가 날카로움",
    ("DRI", "DF"): "볼 탈취 후 전진이 좋음",
    ("DRI", "GK"): "반응 속도가 빠름",
    ("DEF", "FW"): "전방 압박이 적극적",
    ("DEF", "AMF"): "수비 가담이 적극적",
    ("DEF", "MF"): "볼 탈취 능력이 뛰어남",
    ("DEF", "FB"): "1대1 수비가 견고함",
    ("DEF", "DF"): "수비 안정감이 뛰어남",
    ("DEF", "GK"): "이동 속력이 빠름",
    ("PHY", "FW"): "몸싸움에 강함",
    ("PHY", "AMF"): "볼 경합에서 안 밀림",
    ("PHY", "MF"): "몸싸움에 강함",
    ("PHY", "FB"): "지구력이 좋음",
    ("PHY", "DF"): "공중볼 경합에 강함",
    ("PHY", "GK"): "위치선정이 뛰어남",
}

# (항목, 포지션 대분류) -> 약점일 때 문구
WEAKNESS_PHRASES = {
    ("PAC", "FW"): "스피드가 아쉬움",
    ("PAC", "AMF"): "스피드가 아쉬움",
    ("PAC", "MF"): "커버 스피드가 아쉬움",
    ("PAC", "FB"): "복귀 스피드가 아쉬움",
    ("PAC", "DF"): "커버 범위가 좁음",
    ("PAC", "GK"): "다이빙 반응이 다소 느림",
    ("SHO", "FW"): "결정력이 아쉬움",
    ("SHO", "AMF"): "슈팅 시도가 소극적",
    ("SHO", "MF"): "득점 기여도가 낮음",
    ("SHO", "FB"): "슈팅력이 약함",
    ("SHO", "DF"): "세트피스 위협이 적음",
    ("SHO", "GK"): "핸들링이 불안정함",
    ("PAS", "FW"): "패스 선택이 아쉬움",
    ("PAS", "AMF"): "패스 정확도가 아쉬움",
    ("PAS", "MF"): "빌드업 기여도가 낮음",
    ("PAS", "FB"): "크로스 정확도가 아쉬움",
    ("PAS", "DF"): "빌드업 패스가 불안정",
    ("PAS", "GK"): "킥 정확도가 아쉬움",
    ("DRI", "FW"): "볼 소유 시 돌파력이 부족",
    ("DRI", "AMF"): "1대1 돌파가 약함",
    ("DRI", "MF"): "볼 운반 시 불안정",
    ("DRI", "FB"): "측면 돌파력이 약함",
    ("DRI", "DF"): "볼 탈취 후 전진이 약함",
    ("DRI", "GK"): "반응 속도가 다소 느림",
    ("DEF", "FW"): "수비 가담이 적음",
    ("DEF", "AMF"): "수비 전환이 늦음",
    ("DEF", "MF"): "수비 위치선정이 아쉬움",
    ("DEF", "FB"): "1대1 수비가 아쉬움",
    ("DEF", "DF"): "측면 커버가 아쉬움",
    ("DEF", "GK"): "이동 속력이 아쉬움",
    ("PHY", "FW"): "몸싸움에 약함",
    ("PHY", "AMF"): "볼 경합에서 밀림",
    ("PHY", "MF"): "몸싸움에서 밀림",
    ("PHY", "FB"): "체력 저하가 빠름",
    ("PHY", "DF"): "공중볼 경합이 아쉬움",
    ("PHY", "GK"): "위치선정이 아쉬움",
}


def phrase(attribute: str, position: str, is_strength: bool) -> str:
    table = STRENGTH_PHRASES if is_strength else WEAKNESS_PHRASES
    return table.get((attribute, position), f"{attribute} {'우수' if is_strength else '부족'}")


# 포지션 그룹 내 순위(percentile, 0~1)가 이 값 이상이어야 "장점",
# 이 값 이하여야 "단점"으로 인정한다. (z-score 대신 순위를 쓰는 이유:
# 그룹 안에 유난히 튀는 선수 몇 명이 있으면 평균이 왜곡되어, 실제로는
# 중간 순위인 선수가 "평균 이하"로 잘못 잡히는 문제가 있었음 — 순위 기반은
# 이런 왜곡에 영향을 안 받음)
STRENGTH_PERCENTILE = 0.70  # 포지션 내 상위 30%
WEAKNESS_PERCENTILE = 0.30  # 포지션 내 하위 30%
MAX_TRAITS = 3

# 장점이 하나도 안 뽑혔을 때 최후의 fallback 기준.
# 6개 능력치의 표준편차가 이 값 미만이면 "특별히 튀는 능력치는 없지만 고르다"고
# 판단해서 밸런스형 문구를 쓰고, 그 이상이면(그룹 순위와 무관하게) 본인 프로필
# 안에서 제일 높은 능력치를 그대로 장점으로 쓴다.
BALANCED_STD_THRESHOLD = 4.0
BALANCED_STRENGTH_PHRASE = "육각형 선수"


def _std(values: list[float]) -> float:
    mean = sum(values) / len(values)
    return (sum((v - mean) ** 2 for v in values) / len(values)) ** 0.5


def compute_traits(df: pd.DataFrame) -> pd.DataFrame:
    """포지션별 순위(percentile)를 계산해서 각 선수의 장점(최대3)/단점(최대3) 컬럼을 만든다."""
    pct = df.groupby("포지션")[STAT_COLS].rank(pct=True)  # 1.0=그 포지션 내 최고, 0에 가까울수록 최저
    pct.columns = [f"pct_{c}" for c in pct.columns]
    df = pd.concat([df, pct], axis=1)

    strengths, weaknesses = [], []
    for _, row in df.iterrows():
        pct_values = {c: row[f"pct_{c}"] for c in STAT_COLS}
        best_first = sorted(pct_values.items(), key=lambda kv: kv[1], reverse=True)
        worst_first = sorted(pct_values.items(), key=lambda kv: kv[1])
        pos = row["포지션"]

        # 기준을 넘는 것만 인정 — 못 넘으면 억지로 채우지 않는다.
        strong = [attr for attr, pctl in best_first if pctl >= STRENGTH_PERCENTILE][:MAX_TRAITS]
        weak = [attr for attr, pctl in worst_first if pctl <= WEAKNESS_PERCENTILE][:MAX_TRAITS]

        # ⚠️ 단점은 그룹 내에서 진짜 아쉬운 게 있을 때만(중간값보다 낮을 때만) 최소 1개를 채운다.
        if not weak and worst_first[0][1] < 0.5:
            weak = [worst_first[0][0]]

        if strong:
            strength_phrases = [phrase(a, pos, True) for a in strong]
        else:
            # ⚠️ 장점은 그룹 순위와 무관하게 무조건 최소 1개는 보장한다.
            #    - 본인의 6개 능력치 표준편차가 낮으면(다 고르면) "밸런스형" 문구
            #    - 그렇지 않으면(그룹에선 안 튀어도 본인 안에서는 제일 높은 게 있으면)
            #      그 능력치를 그대로 장점으로 사용
            own_values = [row[c] for c in STAT_COLS]
            if _std(own_values) < BALANCED_STD_THRESHOLD:
                # "육각형 선수"라도 본인 6개 능력치 중 자기 평균보다 높은 게 있으면
                # 그것도 같이 장점으로 추가한다 (완전히 똑같은 값이 아닌 이상 보통 1개는 있음).
                own_mean = sum(own_values) / len(own_values)
                above_own_mean = sorted(
                    (c for c in STAT_COLS if row[c] > own_mean),
                    key=lambda c: row[c],
                    reverse=True,
                )[: MAX_TRAITS - 1]
                strength_phrases = [BALANCED_STRENGTH_PHRASE] + [
                    phrase(a, pos, True) for a in above_own_mean
                ]
            else:
                best_attr = max(STAT_COLS, key=lambda c: row[c])
                strength_phrases = [phrase(best_attr, pos, True)]

        strengths.append(strength_phrases + [None] * (MAX_TRAITS - len(strength_phrases)))
        weaknesses.append(
            [phrase(a, pos, False) for a in weak] + [None] * (MAX_TRAITS - len(weak))
        )

    df["장점"] = [s[0] for s in strengths]
    df["장점2"] = [s[1] for s in strengths]
    df["장점3"] = [s[2] for s in strengths]
    df["단점1"] = [w[0] for w in weaknesses]
    df["단점2"] = [w[1] for w in weaknesses]
    df["단점3"] = [w[2] for w in weaknesses]
    return df


def main(xlsx_path: str):
    squad_df = pd.read_excel(xlsx_path, sheet_name="Squad List", header=HEADER_ROW - 1)
    squad_df = squad_df.dropna(subset=["나라"])

    result = compute_traits(squad_df)

    wb = openpyxl.load_workbook(xlsx_path)
    ws = wb["Traits"]

    def normalize_key(country, number):
        """
        (국가, 등번호) 키를 비교 가능한 형태로 통일한다.
        수동으로 입력한 행은 등번호가 텍스트("19")로 들어가 있거나 국가 코드에
        공백/소문자가 섞여있을 수 있어서, 그대로 비교하면 매칭이 안 되고
        "못 찾은 선수"로 취급되어 중복 행이 또 생기는 문제가 있었다.
        """
        country_norm = str(country).strip().upper() if country is not None else None
        try:
            number_norm = int(number) if number is not None and number != "" else None
        except (TypeError, ValueError):
            number_norm = None
        return (country_norm, number_norm)

    # 이름 표기가 시트마다 조금씩 다를 수 있어서(주장 표시 "(C)", 악센트, 공백 등)
    # 이름은 매칭에 안 쓰고 (국가, 등번호)만으로 매칭한다. (팀 내 등번호는 유일하다는 전제)
    key_to_traits = {
        normalize_key(r["나라"], r["등번호"]): (
            r["장점"], r["장점2"], r["장점3"], r["단점1"], r["단점2"], r["단점3"]
        )
        for _, r in result.iterrows()
    }
    # 새로 추가된 선수(예: ALG/AUT/JOR)를 위해 이름/포지션/나이/소속팀도 같이 보관
    key_to_basic = {
        normalize_key(r["나라"], r["등번호"]): (r["나라"], r["등번호"], r["이름"], r["포지션"], r["나이"], r["소속팀"])
        for _, r in result.iterrows()
    }

    updated = 0
    matched_keys: set[tuple] = set()
    for row in ws.iter_rows(min_row=HEADER_ROW + 1, max_row=ws.max_row):
        country, number = row[0].value, row[1].value
        key = normalize_key(country, number)
        if key in key_to_traits:
            s1, s2, s3, w1, w2, w3 = key_to_traits[key]
            row[6].value, row[7].value, row[8].value = s1, s2, s3
            row[9].value, row[10].value, row[11].value = w1, w2, w3
            updated += 1
            matched_keys.add(key)

    # Traits 시트에 아직 행이 없는 선수(신규 대입된 선수)는 맨 아래에 새 행으로 추가한다.
    missing_keys = [k for k in key_to_traits if k not in matched_keys]
    append_row = ws.max_row + 1
    for key in missing_keys:
        country, number, name, position, age, club = key_to_basic[key]
        s1, s2, s3, w1, w2, w3 = key_to_traits[key]
        values = [country, number, name, position, age, club, s1, s2, s3, w1, w2, w3]
        for col_idx, val in enumerate(values, start=1):
            ws.cell(row=append_row, column=col_idx, value=val)
        append_row += 1
        updated += 1

    wb.save(xlsx_path)
    print(f"완료: {updated}명의 장점/단점을 'Traits' 시트에 채웠습니다 → {xlsx_path}")
    if missing_keys:
        new_countries = sorted({k[0] for k in missing_keys if k[0] is not None})
        print(f"  (그중 {len(missing_keys)}명은 Traits 시트에 새 행으로 추가됨: {new_countries})")


if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else "../database/squad.xlsx"
    main(path)