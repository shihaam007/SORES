"""Local, disposable SORES preview. Run with .venv/bin/python preview_workspaces.py."""
import os
import secrets
import tempfile

def main():
    os.environ.update(PYTHON_DOTENV_DISABLED="1", DATABASE_URL="", DJANGO_SETTINGS_MODULE="config.settings",
                      DJANGO_SECRET_KEY=secrets.token_urlsafe(64), DJANGO_DEBUG="True",
                      CORS_ALLOWED_ORIGINS="http://localhost:3000,http://127.0.0.1:3000")
    import django
    from django.conf import settings
    from django.core.management import call_command

    with tempfile.TemporaryDirectory(prefix="sores-preview-") as folder:
        settings.DATABASES = {"default":{"ENGINE":"django.db.backends.sqlite3","NAME":folder+"/preview.sqlite3"}}
        settings.MEDIA_ROOT = folder+"/uploads"
        settings.WAAFIPAY = {key:"" for key in settings.WAAFIPAY}
        settings.MAILERS = {"default":{"BACKEND":"django.core.mail.backends.locmem.EmailBackend"}}
        django.setup()
        call_command("migrate",interactive=False,verbosity=0)
        from billing.models import Plan
        from billing.catalog import sync
        sync(Plan)
        Plan.objects.get_or_create(slug="institution",defaults=dict(name="Institution",audience="institution",price=None))
        call_command("runserver","127.0.0.1:8001",use_reloader=False)

if __name__ == "__main__":
    main()
