from django.core.management.base import BaseCommand

from stories.expiry import purge_expired


class Command(BaseCommand):
    help = "Delete expired, non-highlighted stories (with their link stickers) and unused link metadata."

    def handle(self, *args, **opts):
        n, m = purge_expired()
        self.stdout.write(self.style.SUCCESS(f"removed {n} expired stories, {m} unused link-metadata rows"))
