from django.apps import AppConfig


class FormsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "forms"
    label = "forms"  # accounts.admin_views counts forms.Form for the admin overview
    verbose_name = "Forms"
