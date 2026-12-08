"""
One error shape for the whole API:

    {"code": "SEATS_UNAVAILABLE", "message": "Seats A4, A5 were just taken.", "details": {...}}

`message` is written for the end user; the frontend shows it as is.
"""
import logging

from django.http import JsonResponse
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger(__name__)


class ApiError(exceptions.APIException):
    """Raise from business logic: ApiError(409, "SEATS_UNAVAILABLE", "...", {"seats": [...]})."""

    def __init__(self, status_code: int, code: str, message: str, details: dict | None = None):
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details or {}
        super().__init__(detail=message, code=code)


def _first_message(data) -> str:
    """Pull the first human-readable message out of DRF's nested error data."""
    if isinstance(data, dict):
        for field, value in data.items():
            message = _first_message(value)
            # Our own messages read on their own ("Enter your name."); only DRF's
            # generic ones ("This field is required.") need the field name.
            if field in ("non_field_errors", "detail") or not message.startswith("This field"):
                return message
            return f"{field.replace('_', ' ').capitalize()}: {message}"
    if isinstance(data, list) and data:
        return _first_message(data[0])
    return str(data)


def api_exception_handler(exc, context):
    if isinstance(exc, ApiError):
        return Response(
            {"code": exc.code, "message": exc.message, "details": exc.details},
            status=exc.status_code,
        )

    response = exception_handler(exc, context)
    if response is None:
        # Unexpected error: log the stack trace, never send it to the client.
        logger.exception("Unhandled API error", exc_info=exc)
        return Response(
            {"code": "SERVER_ERROR", "message": "Something went wrong. Please try again.", "details": {}},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    if isinstance(exc, exceptions.ValidationError):
        body = {"code": "VALIDATION_ERROR", "message": _first_message(response.data), "details": response.data}
    elif isinstance(exc, exceptions.NotFound) or response.status_code == 404:
        body = {"code": "NOT_FOUND", "message": str(response.data.get("detail", "Not found.")), "details": {}}
    else:
        code = getattr(exc, "default_code", "error").upper()
        body = {"code": code, "message": _first_message(response.data), "details": {}}
    response.data = body
    return response


def json_404(request, exception=None):
    return JsonResponse({"code": "NOT_FOUND", "message": "This URL does not exist.", "details": {}}, status=404)


def json_500(request):
    return JsonResponse(
        {"code": "SERVER_ERROR", "message": "Something went wrong. Please try again.", "details": {}},
        status=500,
    )
