"""New accounts start on NEW_ACCOUNT_PLAN (billing/signals.py)."""

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

from . import entitlements, services
from .models import Subscription

User = get_user_model()


def new_user(email="new@example.com", **extra):
    return User.objects.create_user(email=email, full_name="New", password="Sores-Pass-2026", **extra)


@override_settings(NEW_ACCOUNT_PLAN="pro")
class NewAccountPlanTests(TestCase):
    def test_new_account_is_pro_with_no_end(self):
        u = new_user()
        ent = entitlements.for_user(u)
        self.assertEqual(ent.plan_name, "Pro (Academic)")
        self.assertTrue(ent.has("ai_assistant"))
        sub = Subscription.objects.get(user=u)
        self.assertEqual((sub.status, sub.current_period_end), ("active", None))

    def test_industry_account_gets_industry_pro(self):
        self.assertEqual(entitlements.for_user(new_user(account_type="industry")).plan_name, "Pro (Industry)")

    def test_saving_again_adds_nothing(self):
        u = new_user()
        u.full_name = "Changed"
        u.save()
        self.assertEqual(Subscription.objects.filter(user=u).count(), 1)

    def test_super_admin_is_skipped(self):
        admin = User.objects.create_superuser(email="root@example.com", full_name="Root", password="Sores-Pass-2026")
        self.assertFalse(Subscription.objects.filter(user=admin).exists())

    def test_onboarding_skip_keeps_pro(self):
        u = new_user()
        services.start_onboarding_plan(u, "free", "academic", "month")
        self.assertEqual(entitlements.for_user(u).plan_name, "Pro (Academic)")

    @override_settings(NEW_ACCOUNT_PLAN="free")
    def test_free_setting_means_free(self):
        u = new_user()
        self.assertFalse(Subscription.objects.filter(user=u).exists())
        self.assertEqual(entitlements.for_user(u).plan_name, "Free")

    @override_settings(NEW_ACCOUNT_PLAN="nonsense")
    def test_unknown_plan_never_blocks_sign_up(self):
        u = new_user()
        self.assertEqual(entitlements.for_user(u).plan_name, "Free")
