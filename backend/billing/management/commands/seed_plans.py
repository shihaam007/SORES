from django.core.management.base import BaseCommand

from billing.models import Plan

# Qiimayaasha waa tusaale (PDF qaybta 09); Super Admin ayaa wax ka beddeli kara dashboard-ka.
PLANS = [
    dict(slug="free", name="Free", audience="individual", price=0, interval="month",
         limits=dict(max_forms=3, max_responses_per_form=500, ai_searches_per_month=20, pdf_chats=5),
         features={"auto_analysis_descriptive": True}),
    dict(slug="student-pro", name="Student Pro", audience="individual", price=4, interval="month",
         limits=dict(max_forms=None, max_responses_per_form=2000, ai_searches_per_month=200, pdf_chats=50),
         features={"auto_analysis_descriptive": True, "auto_analysis_crosstab": True, "groups": True}),
    dict(slug="researcher", name="Researcher", audience="individual", price=12, interval="month",
         limits=dict(max_forms=None, max_responses_per_form=10000, ai_searches_per_month=1000, pdf_chats=None),
         features={"auto_analysis_descriptive": True, "auto_analysis_crosstab": True,
                   "auto_analysis_inferential": True, "ai_report": True, "groups": True}),
    dict(slug="institution", name="Institution", audience="institution", price=None, interval="year",
         limits=dict(max_forms=None, max_responses_per_form=None, ai_searches_per_month=None, pdf_chats=None, seats=None),
         features={"auto_analysis_descriptive": True, "auto_analysis_crosstab": True,
                   "auto_analysis_inferential": True, "ai_report": True, "groups": True, "repository": True}),
]


class Command(BaseCommand):
    help = "Abuur plans-ka caadiga ah (ma beddelo kuwa jira)."

    def handle(self, *args, **opts):
        for p in PLANS:
            _, created = Plan.objects.get_or_create(slug=p["slug"], defaults=p)
            self.stdout.write(f"{'created' if created else 'exists '}  {p['slug']}")
