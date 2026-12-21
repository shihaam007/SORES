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
    # Jaamacadaha: University Pro (bil / sannad + tijaabo 3 maalmood). Qiimayaasha Super Admin ayaa beddela.
    dict(slug="university-pro", name="University Pro", audience="institution", price=150, yearly_price=1500,
         trial_enabled=True, interval="month",
         description="Everything your university needs: unlimited research, AI and reports for all members.",
         limits=dict(max_forms=None, max_responses_per_form=None, ai_searches_per_month=None, pdf_chats=None, seats=None),
         features={"auto_analysis_descriptive": True, "auto_analysis_crosstab": True,
                   "auto_analysis_inferential": True, "ai_report": True, "groups": True, "repository": True}),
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
