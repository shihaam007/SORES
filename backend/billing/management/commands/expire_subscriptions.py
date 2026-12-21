from django.core.management.base import BaseCommand

from billing.university import sync_expired


class Command(BaseCommand):
    help = "Tijaabooyinka (3 maalmood) iyo subscription-ada jaamacadaha ee dhammaaday -> expired. Cron: saacad kasta."

    def handle(self, *args, **opts):
        self.stdout.write(f"updated {sync_expired()} subscription(s)")
