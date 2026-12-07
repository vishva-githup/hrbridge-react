"""Resume Builder backend: intake, ATS scoring, improvement, themed formats.

All /api routes require a signed-in account (see app.gating) except
signup, login and public share views. AI keys are server-held and
managed through the admin portal — users never see them.
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import auth, gating, server_keys
from app.db import ensure_database
from app.routers import admin as admin_router
from app.routers import auth as auth_router
from app.routers import community as community_router
from app.routers import library as library_router
from app.routers import resumes


@asynccontextmanager
async def lifespan(_: FastAPI):
    ensure_database()
    server_keys.ensure_rows()
    admin = auth.ensure_admin()
    if admin is not None:
        print(f"Admin account ready: {admin.get('email')}")
    yield


app = FastAPI(title="Resume Builder API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)
gating.install(app)

app.include_router(resumes.router, prefix="/api", tags=["resume-builder"])
app.include_router(auth_router.router, prefix="/api", tags=["accounts"])
app.include_router(library_router.router, prefix="/api", tags=["library"])
app.include_router(community_router.router, prefix="/api", tags=["community"])
app.include_router(admin_router.router, prefix="/api/admin", tags=["admin"])


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
