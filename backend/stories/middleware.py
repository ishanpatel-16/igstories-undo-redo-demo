import time

from django.http import JsonResponse

from .models import IGUser


class ServerTimingMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        start = time.perf_counter()
        response = self.get_response(request)
        dur = (time.perf_counter() - start) * 1000
        existing = response.get("Server-Timing")
        timing = f"app;dur={dur:.1f}"
        response["Server-Timing"] = f"{existing}, {timing}" if existing else timing
        return response


class IGAuthMiddleware:
    """Resolves `Authorization: Bearer IGT:2:<token>` to request.ig_user (API role only)."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.ig_user = None
        if request.path.startswith("/api/"):
            header = request.headers.get("Authorization", "")
            token = header.rsplit(":", 1)[-1].strip() if header.startswith("Bearer IGT:2:") else ""
            if token:
                request.ig_user = IGUser.objects.filter(auth_token=token).first()
            if request.ig_user is None and request.method != "OPTIONS":
                return JsonResponse(
                    {"message": "login_required", "status": "fail", "logout_reason": 2}, status=401
                )
        return self.get_response(request)
