from django.apps import AppConfig


class BillingConfig(AppConfig):
    name = 'billing'

    def ready(self):
        from . import signals  # noqa: F401 - new accounts start on NEW_ACCOUNT_PLAN
