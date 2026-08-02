"""Convenience script to run the FastAPI app with uvicorn.

Use this in development if you want a single, deterministic entrypoint that
loads the backend/.env before starting the server. It calls uvicorn programmatically.

Run:
    python backend/serve.py

Note: reload=True will spawn a subprocess (uvicorn reloader); main.py still
loads .env deterministically so the child process will also see the same config.
"""
from pathlib import Path
import logging

from dotenv import load_dotenv
import uvicorn


base = Path(__file__).resolve().parent
env_path = base / ".env"
if not env_path.exists():
    alt = base.parent / ".env"
    if alt.exists():
        env_path = alt

load_dotenv(dotenv_path=str(env_path))

if __name__ == "__main__":
    logging.getLogger("uvicorn").info(f"Starting uvicorn with env {env_path}")
    # Import the app object directly so the reloader child can import the
    # same module object without relying on import-by-string resolution.
    # Ensure child reloader processes can import the package by setting PYTHONPATH
    import os
    # For deterministic dev startup we'll import the app object and run
    # without the reloader. This avoids import-by-string issues in child
    # processes on some environments. If you want reload, run uvicorn CLI.
    import sys
    sys.path.insert(0, str(base.parent))
    from backend.main import app

    uvicorn.run(app, host="127.0.0.1", port=8000, reload=False)
