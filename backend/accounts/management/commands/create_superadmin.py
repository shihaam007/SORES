import secrets

from django.core.management.base import BaseCommand, CommandError

from accounts.models import User


class Command(BaseCommand):
    help = "Abuur (ama u beddel) Super Admin. Haddii --password la waayo, mid xoog leh ayaa la sameeyaa oo la soo bandhigaa mar keliya."

    def add_arguments(self, parser):
        parser.add_argument("email")
        parser.add_argument("--full-name", default="Super Admin")
        parser.add_argument("--password", default=None)

    def handle(self, *args, email, full_name, password, **opts):
        email = email.strip().lower()
        if "@" not in email:
            raise CommandError("Email-ku ma saxna.")
        generated = password is None
        if generated:
            password = secrets.token_urlsafe(12)

        user = User.objects.filter(email=email).first()
        if user:
            user.role = User.Role.SUPER_ADMIN
            user.is_staff = True
            user.is_superuser = True
            user.is_active = True
            user.set_password(password)
            user.save()
            self.stdout.write(self.style.WARNING(f"Isticmaale jiray ayaa loo beddelay Super Admin: {email}"))
        else:
            User.objects.create_superuser(email=email, password=password, full_name=full_name)
            self.stdout.write(self.style.SUCCESS(f"Super Admin waa la abuuray: {email}"))

        if generated:
            self.stdout.write(f"Password: {password}")
