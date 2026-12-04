from django.apps import AppConfig


class StoriesConfig(AppConfig):
    name = 'stories'

    def ready(self):
        import os
        import sys

        # API process only: expire stories after 24 h in the background
        if os.environ.get("IG_ROLE", "api") == "api" and "runserver" in sys.argv:
            from . import expiry

            expiry.start_background_purge()  # stories (and their link stickers) expire after 24 h
