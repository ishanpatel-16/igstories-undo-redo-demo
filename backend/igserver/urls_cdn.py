from django.urls import re_path

from stories import cdn

urlpatterns = [
    # e.g. /v/t51.2885-15/story_maya_1_720x1280.jpg?stp=...&oh=...&oe=...
    re_path(r"^v/(?P<bucket>t51\.[0-9\-]+)/(?P<filename>[A-Za-z0-9_\-]+\.jpg)$", cdn.serve_media),
]
