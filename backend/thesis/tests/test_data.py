"""US5: reading data (CSV/XLSX, limits, identifiers, form responses), the analysis job and Chapter Four."""

import shutil
import tempfile
from pathlib import Path
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings

from forms.models import FormResponse, FormResponseAnswer
from forms.services import create_draft_form
from forms.xlsx import build_xlsx
from thesis.agents import integrity, llm, writer
from thesis.analysis import charts, data, plan
from thesis.models import AnalysisResult, Chapter, Dataset, Decision, Stage

from .base import ThesisBase
from .test_writer import fake_writer

FIXTURE = (Path(__file__).parent / "fixtures" / "survey.csv").read_bytes()


def upload(content=FIXTURE, name="survey.csv"):
    return SimpleUploadedFile(name, content, content_type="text/csv")


class ReadingTests(ThesisBase):
    def test_csv_schema_and_identifiers(self):
        header, rows, _, ext = data.read_upload(upload())
        self.assertEqual(ext, ".csv")
        self.assertEqual(len(header), 10)
        self.assertEqual(len(rows), 20)
        schema, problems = data.detect(header, rows)
        by = {c["name"]: c for c in schema}
        self.assertEqual(by["Respondent name"]["role"], "identifier")
        self.assertEqual(by["Phone"]["role"], "identifier")
        self.assertEqual(by["Gender"]["type"], "category")
        self.assertEqual(by["Q1 Nets prevent malaria"]["type"], "number")
        self.assertTrue(by["Q1 Nets prevent malaria"]["likert"])
        self.assertEqual(by["Comments"]["role"], "ignore")
        self.assertIn("identifier", {p["code"] for p in problems})
        preview = data.masked_preview(schema, rows)
        self.assertEqual(preview[0][0], data.MASK)
        self.assertEqual(preview[0][2], "Female")

    def test_semicolons_decimal_commas_and_xlsx(self):
        header, rows, _, _ = data.read_upload(upload(b"Group;Value\na;1,5\nb;2,5\n"))
        self.assertEqual(rows, [["a", "1,5"], ["b", "2,5"]])
        self.assertEqual(data.number("1,5"), 1.5)
        xlsx = build_xlsx(["Gender", "Score"], [["Male", 3], ["Female", 4]])
        header, rows, _, ext = data.read_upload(SimpleUploadedFile("d.xlsx", xlsx))
        self.assertEqual((header, ext), (["Gender", "Score"], ".xlsx"))
        self.assertEqual(rows[1], ["Female", "4"])

    def test_limits_and_bad_files(self):
        def refused(f, text):
            with self.assertRaises(Exception) as ctx:
                data.read_upload(f)
            self.assertIn(text, str(ctx.exception.detail))

        refused(upload(name="x.pdf"), "CSV or Excel")
        refused(upload(b""), "between 1 byte and 10 MB")
        big = SimpleUploadedFile("big.csv", b"a\n" + b"1\n" * 10)
        big.size = data.MAX_BYTES + 1
        refused(big, "10 MB")
        refused(upload(b"a\n" + b"1\n" * (data.MAX_ROWS + 1)), "20,000 rows")
        refused(upload((",".join(f"c{i}" for i in range(201)) + "\n").encode()), "200 columns")
        refused(upload(b"1,2,3\n4,5,6\n"), "column names")
        refused(SimpleUploadedFile("fake.xlsx", b"not a zip"), "do not match")


class AnalysisPlanTests(ThesisBase):
    def setUp(self):
        super().setUp()
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, True)
        self.enterContext(override_settings(MEDIA_ROOT=media))
        self.thesis = self.new_thesis()

    def dataset(self, roles):
        header, rows, raw, _ = data.read_upload(upload())
        schema, problems = data.detect(header, rows)
        for c in schema:
            if c["name"] in roles:
                c["role"] = roles[c["name"]]
        d = Dataset(thesis=self.thesis, origin="upload", rows=len(rows), columns=len(header), schema=schema)
        from django.core.files.base import ContentFile

        d.file.save("x.csv", ContentFile(raw), save=False)
        d.save()
        return d

    def table(self, result, kind):
        return [t for t in result["tables"] if t["kind"] == kind]

    def test_tables_match_independent_calculation(self):
        Decision.objects.create(thesis=self.thesis, stage="ch3", text="Sample size: 25 respondents")
        d = self.dataset({"Gender": "independent", "Education": "independent", "Knowledge score": "dependent",
                          "Age group": "dependent"})
        r = plan.build(d, self.thesis)
        response = self.table(r, "response")[0]
        self.assertEqual(response["rows"][1], ["Questionnaires returned", "20", "80.0"])
        gender = next(t for t in self.table(r, "frequency") if "Gender" in t["title"])
        self.assertEqual(gender["rows"], [["Female", "10", "50.0"], ["Male", "10", "50.0"], ["Total", "20", "100.0"]])
        items = self.table(r, "likert")[0]
        q1 = [4, 5, 2, 4, 3, 2, 5, 4, 3, 4, 3, 4, 2, 5, 3, 1, 4, 3, 2, 4]
        import statistics

        self.assertEqual(items["rows"][0][2], f"{statistics.fmean(q1):.2f}")
        self.assertEqual(items["rows"][0][3], f"{statistics.stdev(q1):.2f}")
        self.assertTrue(self.table(r, "reliability"))
        groups = self.table(r, "groups")[0]
        tests = {row[1]: row for row in groups["rows"]}
        self.assertEqual(tests["Gender"][2], "t-test")
        self.assertEqual(tests["Education"][2], "ANOVA")
        female = [12, 15, 7, 13, 10, 6, 16, 11, 9, 14]
        male = [9, 11, 6, 14, 10, 5, 12, 9, 8, 13]
        from thesis.analysis import stats

        self.assertEqual(tests["Gender"][3], f"{stats.t_test(['F'] * 10 + ['M'] * 10, female + male)['statistic']:.3f}")
        skipped = self.table(r, "skipped")
        self.assertTrue(skipped and "Age group" in skipped[0]["rows"][0][0])  # chi-square: cells too small
        self.assertEqual({f["kind"] for f in r["figures"]}, {"pie"})
        names = {t["name"] for t in r["tests"]}
        self.assertIn("Cronbach's alpha", names)
        # identifiers are never analysed
        self.assertNotIn("Respondent name", str(r["tables"]))
        self.assertNotIn("252615550101", str(r))

    def test_no_roles_means_no_tests(self):
        r = plan.build(self.dataset({}), self.thesis)
        self.assertIn("No relationships were tested", r["tables"][0]["note"])
        self.assertFalse(self.table(r, "groups"))

    def test_charts(self):
        fig = {"id": "f1", "title": "Gender & <age>", "kind": "pie",
               "series": [{"label": "Female", "value": 10, "percent": 50.0}, {"label": "Male", "value": 10, "percent": 50.0}]}
        svg = charts.svg(fig)
        self.assertTrue(svg.startswith("<svg"))
        self.assertIn("Gender &amp; &lt;age&gt;", svg)
        self.assertIn("10 (50.0%)", svg)
        bar = {**fig, "kind": "bar", "series": [{"label": f"c{i}", "value": i + 1, "percent": 10.0} for i in range(6)]}
        self.assertIn("<path", charts.svg(bar))
        for f in (fig, bar):
            png = charts.png(f)
            self.assertEqual(png[:8], b"\x89PNG\r\n\x1a\n")
            self.assertIn(b"IEND", png[-12:])


class NumberGuardTests(ThesisBase):
    def test_guard(self):
        allowed = integrity.allowed_numbers([{"title": "", "note": "Significance level 0.05.", "columns": [],
                                              "rows": [["Female", "10", "50.0"], ["p", "<0.001", "3.84"]]}])
        text, removed = integrity.guard_numbers(
            "Half (50%) of the 10 women [3] scored 3.84 (p < 0.001), but 72.5% agreed in 2021 (Table 4.3); "
            "4,200 people live there; three objectives; [Add: 99 respondents].", allowed)
        self.assertEqual(removed, ["72.5%", "4,200"])
        self.assertIn("50%", text)
        self.assertIn("3.84", text)
        self.assertIn("Table 4.3", text)
        self.assertIn("[Add: 99 respondents]", text)
        self.assertEqual(text.count(integrity.REMOVED), 2)


class DataApiTests(ThesisBase):
    def setUp(self):
        super().setUp()
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, True)
        self.enterContext(override_settings(MEDIA_ROOT=media))
        self.give_access(self.student)
        self.as_(self.student)
        self.thesis = self.new_thesis()
        self.url = f"thesis/theses/{self.thesis.pk}"

    def ready(self):
        for n in (1, 2, 3):
            self.approve(self.thesis, n)

    def post_file(self, f):
        return self.client.post(f"/api/v1/{self.url}/datasets", {"file": f}, format="multipart")

    def test_needs_chapter_three(self):
        res = self.post_file(upload())
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["needs"], "approve_chapter_3")

    def test_upload_map_analyse_and_write_chapter_four(self):
        self.ready()
        res = self.post_file(upload())
        self.assertEqual(res.status_code, 201, res.data)
        did = res.data["id"]
        self.assertEqual((res.data["rows"], res.data["columns"]), (20, 10))
        self.assertEqual(res.data["preview"][0][0], data.MASK)
        self.assertEqual(self.get(f"{self.url}/datasets/{did}").data["preview"][0][1], data.MASK)
        # Chapter 4 is refused without confirmed data
        self.assertEqual(self.post(f"{self.url}/chapters/4/generate").data["needs"], "dataset")

        schema = res.data["schema"]
        cols = [{"index": c["index"], "role": c["role"], "label": c["label"]} for c in schema]
        for c in cols:
            if schema[c["index"]]["name"] == "Gender":
                c["role"] = "independent"
            if schema[c["index"]]["name"] == "Knowledge score":
                c["role"], c["label"] = "dependent", "Knowledge of malaria"
        res = self.client.put(f"/api/v1/{self.url}/datasets/{did}/mapping", {"columns": cols}, format="json")
        self.assertEqual(res.status_code, 202, res.data)
        self.assertEqual(res.data["job"]["status"], "done")
        self.thesis.refresh_from_db()
        self.assertEqual(self.thesis.stage, Stage.CH4)
        analysis = self.get(f"{self.url}/analysis").data["analysis"]
        self.assertEqual(analysis["tables"][0]["label"], "Table 4.1")
        self.assertTrue(any("Knowledge of malaria" in t["title"] or "Knowledge of malaria" in str(t["rows"])
                            for t in analysis["tables"]))
        fid = analysis["figures"][0]["id"]
        svg = self.client.get(f"/api/v1/{self.url}/figures/{fid}.svg")
        self.assertEqual(svg["Content-Type"], "image/svg+xml")
        self.assertIn("default-src 'none'", svg["Content-Security-Policy"])
        self.assertEqual(self.client.get(f"/api/v1/{self.url}/figures/{fid}.png").content[:4], b"\x89PNG")
        self.assertEqual(self.client.get(f"/api/v1/{self.url}/figures/zz.png").status_code, 404)
        self.assertEqual(self.delete(f"{self.url}/datasets/{did}").status_code, 409)  # in use

        calls = []

        def ai(system, user, max_tokens=4000):
            calls.append((system, user))
            if '"summary"' in system:
                return {"summary": "s"}, {"provider": "openai", "input_tokens": 1, "output_tokens": 1}
            return {"body_markdown": "Half (50.0%) were women; 87.5% invented. Mean 12.3 is made up.",
                    "tables": ["t2", "t2", "t99"], "figures": ["f1"]}, {"provider": "openai", "input_tokens": 5,
                                                                      "output_tokens": 5}

        with mock.patch.object(llm, "write_json", side_effect=ai):
            res = self.post(f"{self.url}/chapters/4/generate")
        self.assertEqual(res.status_code, 202, res.data)
        self.assertEqual(res.data["job"]["status"], "done", res.data)
        ch = Chapter.objects.get(thesis=self.thesis, number=4)
        sections = ch.current_version.sections
        body = sections[0]["body_markdown"]
        self.assertIn("50.0%", body)
        self.assertNotIn("87.5", body)
        self.assertNotIn("12.3", body)
        self.assertEqual(sections[0]["tables"], ["t2"])
        placed = [t for s in sections for t in s["tables"]]
        self.assertEqual(sorted(placed), sorted(t["id"] for t in analysis["tables"]))  # every table once
        prompt = calls[0][1]
        self.assertIn("computed_results", prompt)
        self.assertNotIn("Amina", prompt)
        self.assertNotIn("252615550101", prompt)
        self.assertTrue(self.thesis.decisions.filter(text__contains="number(s) not found").exists())
        out = self.get(f"{self.url}/chapters/4").data
        self.assertIn("t2", out["analysis"]["tables"])

    def test_from_form_responses(self):
        self.ready()
        self.assertEqual(self.post(f"{self.url}/datasets", {"from_form": True}).data["code"], "no_form")
        form = create_draft_form(self.student, {"title": "Q", "description": "", "sections": [{
            "id": "11111111-1111-1111-1111-111111111111", "title": "", "description": "", "go_to": "", "questions": [
                {"id": "22222222-2222-2222-2222-222222222222", "type": "multiple_choice", "label": "Gender",
                 "help_text": "", "required": True, "options": {"choices": [{"id": "c1", "label": "Male"},
                                                                            {"id": "c2", "label": "Female"}]},
                 "validation": {}, "logic": {}}]}]})
        self.thesis.form = form
        self.thesis.save()
        self.assertEqual(self.post(f"{self.url}/datasets", {"from_form": True}).data["code"], "no_responses")
        q = form.questions.get()
        for choice in ("c1", "c2", "c2"):
            r = FormResponse.objects.create(form=form)
            FormResponseAnswer.objects.create(response=r, question=q, value_json=choice)
        res = self.post(f"{self.url}/datasets", {"from_form": True})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["origin"], "form")
        self.assertEqual(res.data["rows"], 3)
        by = {c["name"]: c for c in res.data["schema"]}
        self.assertEqual(by["Submitted at"]["role"], "ignore")
        self.assertEqual(by["Gender"]["type"], "category")
        self.assertEqual(sorted(r[1] for r in res.data["preview"]), ["Female", "Female", "Male"])

    def test_owner_only(self):
        self.ready()
        did = self.post_file(upload()).data["id"]
        self.give_access(self.other)
        self.as_(self.other)
        self.assertEqual(self.get(f"{self.url}/datasets/{did}").status_code, 404)
        self.assertEqual(self.get(f"{self.url}/analysis").status_code, 404)

    def test_unconfirmed_dataset_can_be_deleted(self):
        self.ready()
        did = self.post_file(upload()).data["id"]
        self.assertEqual(self.delete(f"{self.url}/datasets/{did}").status_code, 204)
        self.assertFalse(Dataset.objects.exists())
        self.assertFalse(AnalysisResult.objects.exists())
        self.assertTrue(writer.latest_analysis(self.thesis) is None)
