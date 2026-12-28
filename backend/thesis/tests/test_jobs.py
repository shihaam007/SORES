"""Background steps (thesis/jobs.py): one at a time, limits, stale recovery, token accounting, failures."""

from datetime import timedelta

from django.test import override_settings
from django.utils import timezone

from thesis import jobs
from thesis.models import GenerationJob

from .base import ThesisBase


class JobTests(ThesisBase):
    def setUp(self):
        super().setUp()
        self.calls = []
        self.saved = dict(jobs.RUNNERS)
        self.addCleanup(lambda: (jobs.RUNNERS.clear(), jobs.RUNNERS.update(self.saved)))

        @jobs.register("chapter")
        def fake(job, report):
            self.calls.append(job.target)
            report("writing", 50)
            return {"provider": "openai", "input_tokens": 100, "output_tokens": 40}

        @jobs.register("research")
        def broken(job, report):
            raise jobs.JobFailed("No AI service answered.")

        @jobs.register("section")
        def crash(job, report):
            raise RuntimeError("secret detail")

        self.thesis = self.new_thesis()

    def test_runs_and_records_tokens(self):
        job = jobs.start(self.thesis, "chapter", {"chapter": 1})
        self.assertEqual((job.status, job.progress, job.provider), ("done", 100, "openai"))
        self.assertEqual((job.input_tokens, job.output_tokens), (100, 40))
        self.thesis.refresh_from_db()
        self.assertEqual(self.thesis.tokens_used, 140)
        self.assertEqual(self.calls, [{"chapter": 1}])

    def test_safe_failure_message(self):
        job = jobs.start(self.thesis, "research")
        self.assertEqual((job.status, job.error), ("failed", "No AI service answered."))

    def test_crash_hides_details(self):
        with self.assertLogs("thesis.jobs", "ERROR"):
            job = jobs.start(self.thesis, "section")
        self.assertEqual(job.status, "failed")
        self.assertNotIn("secret", job.error)

    def test_one_open_job_per_thesis(self):
        GenerationJob.objects.create(thesis=self.thesis, kind="chapter", status="running")
        with self.assertRaises(jobs.JobRunning):
            jobs.start(self.thesis, "chapter")
        # Another thesis is not blocked.
        jobs.start(self.new_thesis(title="Water access"), "chapter")

    def test_stale_job_is_released(self):
        stuck = GenerationJob.objects.create(thesis=self.thesis, kind="chapter", status="running")
        GenerationJob.objects.filter(pk=stuck.pk).update(updated_at=timezone.now() - timedelta(minutes=20))
        job = jobs.start(self.thesis, "chapter")
        self.assertEqual(job.status, "done")
        stuck.refresh_from_db()
        self.assertEqual(stuck.status, "failed")

    @override_settings(THESIS_JOBS_PER_DAY=2)
    def test_daily_limit_per_person(self):
        jobs.start(self.thesis, "chapter")
        jobs.start(self.new_thesis(title="Second"), "chapter")
        with self.assertRaises(jobs.ThesisLimit) as cm:
            jobs.start(self.thesis, "chapter")
        self.assertEqual(cm.exception.status_code, 429)
        self.assertIsNotNone(cm.exception.detail["resets_at"])

    @override_settings(THESIS_JOBS_PER_DAY=2)
    def test_failed_steps_do_not_use_the_daily_limit(self):
        for _ in range(3):  # e.g. the AI service was out of quota
            GenerationJob.objects.create(thesis=self.thesis, kind="questionnaire", status="failed")
        jobs.start(self.thesis, "chapter")
        jobs.start(self.thesis, "chapter")
        with self.assertRaises(jobs.ThesisLimit):
            jobs.start(self.thesis, "chapter")

    @override_settings(THESIS_TOKEN_BUDGET=100)
    def test_token_budget_per_thesis(self):
        jobs.start(self.thesis, "chapter")  # uses 140
        with self.assertRaises(jobs.ThesisLimit):
            jobs.start(self.thesis, "chapter")

    def test_before_run_hook_runs_in_the_same_transaction(self):
        seen = []
        jobs.start(self.thesis, "chapter", before_run=lambda job: seen.append(job.status))
        self.assertEqual(seen, ["queued"])

    def test_unknown_kind(self):
        with self.assertRaises(ValueError):
            jobs.start(self.thesis, "nope")
