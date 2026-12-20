from django.apps import AppConfig


class AccountsConfig(AppConfig):
    name = 'accounts'

    def ready(self):
        from . import schema  # noqa: F401  (diiwaangeli OpenAPI extension-ka)
