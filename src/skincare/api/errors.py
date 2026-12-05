"""How the API says no: a code of `error_texts` the front translates, its French text as a
fallback. The handlers are registered on the app in `skincare.api.app`."""

import sentry_sdk
from fastapi import HTTPException, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic_core import PydanticCustomError

from skincare.account import Refused
from skincare.error_texts import FRENCH, french


class CodedError(HTTPException):
    """A refusal of the API itself (session, request rate, shape), rendered like a
    `Refused`: a code of `error_texts` for the front to translate, its French text as
    `detail`. An HTTPException still, so one raised while the body is read stays itself."""

    def __init__(self, status_code: int, code: str, **params):
        super().__init__(status_code, french(code, **params))
        self.code, self.params = code, params


def refusal_body(message: str, code: str, params: dict) -> dict:
    """`detail` (the French text, for an old client), `code`, and `params` when it has blanks."""
    return {"detail": message, "code": code} | ({"params": params} if params else {})


def validation_error(code: str, **params) -> PydanticCustomError:
    """A validator's refusal: the 422's `detail[].type` is the code, `msg` its French text
    and `ctx` its params."""
    return PydanticCustomError(code, FRENCH[code], params or None)


async def invalid_request(request: Request, error: RequestValidationError):
    """A request the schema refuses: the front, typed from the OpenAPI, never sends one,
    so it is a front bug (or a script). Unlike a refused action (`HTTPException` 422),
    it goes to Sentry, one issue per route and fields, without the input: it may be
    health data."""
    route = getattr(request.scope.get("route"), "path", request.url.path)
    fields = sorted({".".join(map(str, e["loc"])) + f" ({e['type']})" for e in error.errors()})
    with sentry_sdk.new_scope() as scope:
        scope.fingerprint = ["invalid-request", route, *fields]
        sentry_sdk.capture_message(
            f"Requête refusée par le schéma : {route} {', '.join(fields)}", level="warning"
        )
    return await request_validation_exception_handler(request, error)


def coded_error(request, error: CodedError):
    return JSONResponse(
        status_code=error.status_code, content=refusal_body(error.detail, error.code, error.params)
    )


def refused(request, error: Refused):
    """A refusal from the domain (the jobs, the quotas), rendered like a CodedError."""
    return JSONResponse(
        status_code=error.status, content=refusal_body(error.message, error.code, error.params)
    )
