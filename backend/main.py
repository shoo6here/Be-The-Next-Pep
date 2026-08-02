"""FastAPI 앱 엔트리포인트 및 CORS 설정.

로컬 실행: uvicorn main:app --reload --port 8000
"""
import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from router import router
from live_match_router import router as live_match_router

# ⚠️ load_dotenv()를 인자 없이 쓰면 "현재 작업 디렉토리(cwd)" 기준으로 .env를 찾는다.
#    uvicorn을 backend/ 폴더가 아닌 다른 경로에서 실행하면 .env를 못 찾고 조용히
#    넘어가서 DATABASE_URL이 비게 되고, 모든 요청이 503으로 실패한다.
#    그래서 이 파일(main.py) 위치를 기준으로 절대 경로를 명시한다.
load_dotenv(dotenv_path=Path(__file__).resolve().parent / ".env")

app = FastAPI(title="BeTheNextPep API", version="0.1.0")

_db_path = os.getenv("DATABASE_PATH") or str(
    Path(__file__).resolve().parent.parent / "database" / "betnp.db"
)
if not Path(_db_path).exists():
    print(
        f"\n⚠️  경고: DB 파일을 찾을 수 없습니다 ({_db_path}). "
        "먼저 'sqlite3 database/betnp.db < database/schema.sql'로 생성하세요.\n"
        "   (이 상태로는 /api/teams/{code}/roster 요청이 전부 503으로 실패합니다)\n"
    )

# frontend(Next.js, 기본 http://localhost:3000)에서의 요청만 허용.
# 배포 시에는 .env의 FRONTEND_ORIGIN을 실제 배포 도메인으로 바꿀 것.
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:3000")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_ORIGIN],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
app.include_router(live_match_router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
