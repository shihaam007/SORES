from django.core.management.base import BaseCommand

from billing import catalog
from billing.models import Plan


class Command(BaseCommand):
    help = "Copy billing/catalog.py (plan names and prices) into the Plan table."

    def handle(self, *args, **options):
        catalog.sync(Plan)
        self.stdout.write(self.style.SUCCESS("Plans match billing/catalog.py."))
