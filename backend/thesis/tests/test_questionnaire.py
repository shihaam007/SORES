"""US4: Chapter Three sample size and the questionnaire as a draft SORES form (research.md R9)."""

from unittest import mock

from forms.models import Form
from forms.schema import clean_document
from thesis.agents import llm, methodology, questionnaire, writer
from thesis.models import Decision, GenerationJob, Stage

from .base import ThesisBase
from .test_writer import fake_writer

AI_FORM = {
    "title": "Malaria prevention questionnaire",
    "description": "Participation is voluntary.",
    "sections": [
        {"title": "Background", "questions": [
            {"type": "multiple_choice", "label": "Age group", "choices": ["18-24", "25-34", "35+", "35+"]},
            {"type": "dropdown", "label": "Only one choice", "choices": ["x"]},  # dropped: needs two choices
            {"type": "made_up", "label": "District"},  # unknown type -> short text
        ]},
        {"title": "Objective 1", "questions": [
            {"type": "linear_scale", "label": "Nets prevent malaria", "scale": {"max": 5}},
            {"type": "checkboxes", "label": "Sources of information", "choices": ["Radio", "Health worker"],
             "required": False},
            {"type": "paragraph", "label": ""},  # dropped: no label
        ]},
        {"title": "Empty", "questions": []},
    ],
}


def ai_form(system, user, max_tokens=4000):
    return AI_FORM, {"provider": "openai", "input_tokens": 300, "output_tokens": 200}


class SampleSizeTests(ThesisBase):
    def test_cochran(self):
        self.assertEqual(methodology.cochran(None), (385, 385))
        self.assertEqual(methodology.cochran(1000)[1], 278)
        self.assertEqual(methodology.cochran(100)[1], 80)
        self.assertEqual(methodology.cochran(50)[1], 45)

    def test_population_from_details(self):
        self.assertEqual(methodology.population_size({"population": "About 2,400 teachers"}), 2400)
        self.assertEqual(methodology.population_size({"population_size": "1 200"}), 1200)
        self.assertIsNone(methodology.population_size({"population": "Mothers of children under five"}))
        self.assertIsNone(methodology.population_size(None))

    def test_chapter_three_records_sample_size_once(self):
        thesis = self.new_thesis(details={"population": "1000 mothers"})
        for n in (1, 2):
            self.approve(thesis, n)
        calls = []
        with mock.patch.object(llm, "write_json", side_effect=fake_writer(calls)):
            writer.write_chapter(thesis, 3)
            writer.write_chapter(thesis, 3)
        rows = thesis.decisions.filter(source=Decision.Source.AGENT, text__icontains="sample size")
        self.assertEqual(rows.count(), 1)
        self.assertIn("278 respondents", rows.first().text)
        system, user = calls[0]
        self.assertIn("methodology", system)
        self.assertIn("278 respondents", user)

    def test_student_sample_size_decision_wins(self):
        thesis = self.new_thesis()
        Decision.objects.create(thesis=thesis, stage=thesis.stage, text="Sample size: 150 mothers (census).")
        self.assertIsNone(methodology.record_sample_size(thesis))


class QuestionnaireTests(ThesisBase):
    def setUp(self):
        super().setUp()
        self.give_access(self.student)
        self.as_(self.student)
        self.thesis = self.new_thesis()

    def test_to_document_is_a_valid_builder_document(self):
        doc = questionnaire.to_document(AI_FORM, "Fallback")
        clean = clean_document(doc)
        self.assertEqual(len(clean["sections"]), 2)
        qs = [q for s in clean["sections"] for q in s["questions"]]
        self.assertEqual([q["type"] for q in qs], ["multiple_choice", "short_text", "linear_scale", "checkboxes"])
        self.assertEqual([c["label"] for c in qs[0]["options"]["choices"]], ["18-24", "25-34", "35+"])
        self.assertEqual(qs[2]["options"]["max"], 5)
        self.assertFalse(qs[3]["required"])
        self.assertEqual(questionnaire.to_document({}, "Fallback title")["title"], "Fallback title")

    def test_needs_chapter_three(self):
        self.approve(self.thesis, 1)
        res = self.post(f"thesis/theses/{self.thesis.pk}/questionnaire")
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["needs"], "approve_chapter_3")

    def test_creates_draft_form_owned_by_student(self):
        for n in (1, 2, 3):
            self.approve(self.thesis, n)
        with mock.patch.object(llm, "write_json", side_effect=ai_form):
            res = self.post(f"thesis/theses/{self.thesis.pk}/questionnaire")
        self.assertEqual(res.status_code, 202, res.data)
        self.assertEqual(res.data["job"]["status"], "done")
        self.thesis.refresh_from_db()
        form = self.thesis.form
        self.assertIsNotNone(form)
        self.assertEqual(form.owner, self.student)
        self.assertEqual(form.status, Form.Status.DRAFT)
        self.assertEqual(form.title, AI_FORM["title"])
        self.assertEqual(form.questions.count(), 4)
        job = GenerationJob.objects.get(pk=res.data["job"]["id"])
        self.assertEqual(job.target["form_id"], str(form.pk))
        self.assertEqual(self.thesis.tokens_used, 500)
        out = self.get(f"thesis/theses/{self.thesis.pk}").data
        self.assertEqual(out["form"]["id"], str(form.pk))
        self.assertEqual(out["form"]["status"], "draft")
        self.assertTrue(self.thesis.decisions.filter(text__startswith="Questionnaire drafted").exists())
        # the form opens in the student's Form Builder
        self.assertEqual(self.get(f"forms/{form.pk}").status_code, 200)

    def test_writer_down_creates_nothing(self):
        for n in (1, 2, 3):
            self.approve(self.thesis, n)
        with mock.patch.object(llm, "write_json", side_effect=llm.AIUnavailable("down")):
            res = self.post(f"thesis/theses/{self.thesis.pk}/questionnaire")
        self.assertEqual(res.data["job"]["status"], "failed")
        self.assertIn("not available", res.data["job"]["error"])
        self.assertFalse(Form.objects.filter(owner=self.student).exists())

    def test_form_limit_fails_the_step(self):
        for n in (1, 2, 3):
            self.approve(self.thesis, n)
        with mock.patch("forms.services.max_forms", return_value=0), \
                mock.patch.object(llm, "write_json", side_effect=ai_form):
            res = self.post(f"thesis/theses/{self.thesis.pk}/questionnaire")
        self.assertEqual(res.data["job"]["status"], "failed")
        self.assertIn("forms plan", res.data["job"]["error"])
        self.thesis.refresh_from_db()
        self.assertIsNone(self.thesis.form)

    def test_proposal_status(self):
        url = f"thesis/theses/{self.thesis.pk}"
        self.assertEqual(self.patch(url, {"proposal_status": "approved"}).status_code, 400)
        for n in (1, 2, 3):
            self.approve(self.thesis, n)
        self.assertEqual(self.patch(url, {"proposal_status": "submitted"}).data["stage"], Stage.PROPOSAL)
        res = self.patch(url, {"proposal_status": "approved"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["stage"], Stage.DATA)
