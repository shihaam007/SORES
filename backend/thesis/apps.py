from django.apps import AppConfig


class ThesisConfig(AppConfig):
    """AI Thesis Agent: a paid, step-by-step thesis workspace (specs/002-ai-thesis-agent)."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "thesis"
    verbose_name = "AI Thesis Agent"
