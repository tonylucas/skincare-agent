"""HTTP API for the React/Expo front. A refusal carries a code the front translates, and
its French text as a fallback (`error_texts`).

The front reads straight from Supabase, but every write comes through here: logged-in
users only read, so the API's length limits and quotas cannot be bypassed.

This module assembles the app; the routes live in one router per subject (`routine`,
`me`, `analyses`, `copilotkit`), the refusals in `errors`, the ceilings in `limits` and
the caller's identity in `deps`.
"""

import logging
import os
from contextlib import asynccontextmanager

import sentry_sdk
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from sentry_sdk.integrations.logging import LoggingIntegration

# Before the agent imports the Langfuse SDK: its client is a singleton built from the
# environment on first import, and one built without keys stays disabled for the process.
load_dotenv()
from skincare import chat, jobs, supa
from skincare.account import Refused
from skincare.api import analyses, copilotkit, me, routine
from skincare.api.errors import CodedError, coded_error, invalid_request, refused
from skincare.api.limits import BodyLimit

logger = logging.getLogger(__name__)

# Errors and latency of the API; the model's calls are Langfuse's. No-op without
# SENTRY_DSN (tests, local). Health data must never leave, and a dict collects every
# category not listed: bodies, query strings (DELETE /products?name=), frame locals
# (they hold the symptoms) and the LangChain prompts are all off. A logged error
# (a job failed in the background, never raised) is an event; log lines are not
# shipped as Sentry logs. A message carries no stack trace: the 422 one would only
# show FastAPI's handler.
sentry_sdk.init(
    integrations=[LoggingIntegration(level=None, event_level=logging.ERROR)],
    attach_stacktrace=False,
    data_collection={
        "user_info": False,
        "cookies": {"mode": "off"},
        "http_headers": {"request": {"mode": "off"}},
        "http_bodies": [],
        "url_query_params": {"mode": "off"},
        "gen_ai": {"inputs": False, "outputs": False},
        "database_query_data": False,
        "stack_frame_variables": False,
    },
    traces_sample_rate=0.1,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # A restart killed whatever ran in the background: close those jobs, or their owners
    # stay blocked by the one-running-analysis index. Only on Fly (which sets
    # FLY_MACHINE_ID): a local API shares the production database, and its sweep would
    # fail the live runs of every account.
    if os.getenv("FLY_MACHINE_ID"):
        try:
            supa.interrupt_running_jobs(jobs.INTERRUPTED)
        except Exception:
            # Never block the startup on it: the stale check in jobs.start is the fallback.
            logger.exception("Impossible de clore les analyses interrompues.")
    async with chat.history_store():
        yield


app = FastAPI(title="Skincare API", lifespan=lifespan)

app.add_exception_handler(RequestValidationError, invalid_request)
app.add_exception_handler(CodedError, coded_error)
app.add_exception_handler(Refused, refused)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.environ.get("SKINCARE_CORS_ORIGINS", "http://localhost:8081").split(",")
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(BodyLimit)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


app.include_router(routine.router)
app.include_router(me.router)
app.include_router(analyses.router)
app.include_router(copilotkit.router)
