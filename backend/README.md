# BeTheNextPep — 백엔드 (FastAPI)

`/api/simulate` 하나만 우선 구현되어 있습니다. `frontend/types/match.ts`의
`SimulationResult`와 응답 모양이 1:1로 맞춰져 있어서, `ResultModal.tsx`가
이 응답을 그대로 그릴 수 있습니다.

## 실행 방법

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env           # 필요하면 값 수정

uvicorn main:app --reload --port 8000
```

- Swagger 문서: http://localhost:8000/docs (여기서 바로 `/api/simulate` 테스트 가능)
- 헬스체크: http://localhost:8000/health

## DB 설정 (SQLite — 서버 설치/기동 필요 없음)

```bash
# 프로젝트 루트에서 (backend/가 아니라 한 단계 위)
sqlite3 database/betnp.db < database/schema.sql

# 선수 명단 채우기
cd backend
python scripts/import_squad_xlsx.py ../database/squad.xlsx
```

`database/betnp.db`라는 파일 하나가 DB 전체입니다. `createdb`, `brew services start` 같은 거 필요 없고, `.env`에 `DATABASE_PATH`도 굳이 안 채워도 `backend/db.py`가 자동으로 `../database/betnp.db`를 찾습니다.

확인:
```bash
sqlite3 database/betnp.db "SELECT country_code, count(*) FROM players GROUP BY country_code;"
```

## `/api/simulate` 요청 예시

```bash
curl -X POST http://localhost:8000/api/simulate \
  -H "Content-Type: application/json" \
  -d '{
    "homeStats": { "ATK": 62, "BLD": 68, "WID": 66, "LEN": 71, "DEF": 64, "END": 58 },
    "awayStats": { "ATK": 65, "BLD": 70, "WID": 60, "LEN": 75, "DEF": 62, "END": 70 },
    "trials": 2000
  }'
```

`homeStats`/`awayStats`는 frontend `types/tactics.ts`의 `HexStats`와 동일한 모양입니다
(`lib/team-tactics.ts`에서 가져온 값을 그대로 넣으면 됩니다).

## 프론트엔드에서 연결하는 법 (아직 연결 안 되어 있음, 참고용)

`ResultModal.tsx`를 여는 시뮬레이션 버튼(`TopBar.tsx` 또는 향후 `/simulation` 페이지)에서
이렇게 호출하면 됩니다:

```ts
const res = await fetch("http://localhost:8000/api/simulate", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ homeStats, awayStats }),
});
const result: SimulationResult = await res.json(); // types/match.ts의 SimulationResult
```

받은 `result`를 그대로 `<ResultModal result={result} ... />`에 넘기면 됩니다 —
`ResultModal.tsx`는 이미 이 타입 모양대로 렌더링하도록 만들어져 있습니다.

## 파일 구성

| 파일 | 역할 |
|---|---|
| `main.py` | FastAPI 앱 엔트리포인트, CORS 설정 |
| `router.py` | `/api/simulate` 엔드포인트 |
| `simulation.py` | Monte Carlo 승률/스코어 계산 로직 (⚠️ 데모용 휴리스틱, 실제 통계 모델 아님) |
| `models.py` | frontend `types/tactics.ts`, `types/match.ts`와 1:1 매칭되는 Pydantic 모델 |
| `requirements.txt` | 의존성 |
| `Dockerfile` | 클라우드 배포용 |
| `.env.example` | 환경변수 예시 (`.env`로 복사해서 사용) |

## 다음 단계 제안

- `database/schema.sql`(SQLite)을 기반으로 `GET /teams`, `GET /teams/{code}/roster`,
  `GET /teams/{code}/tactics` 엔드포인트를 추가해서 frontend `lib/national-teams.ts`,
  `lib/team-rosters.ts`, `lib/team-tactics.ts`의 목데이터를 실제 API 호출로 교체
- `simulation.py`의 계수(0.45, 0.35 등)를 실제 데이터로 보정
- 배포 시 `.env`의 `FRONTEND_ORIGIN`을 실제 배포 도메인으로 변경
