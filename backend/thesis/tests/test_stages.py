"""Stage machine and approval gates (spec FR-008, FR-009, FR-012; data-model.md "Stage transitions")."""

from thesis import stages
from thesis.models import Chapter, Stage

from .base import ThesisBase


class StageTests(ThesisBase):
    def test_new_thesis_has_five_locked_chapters_at_chapter_one(self):
        t = self.new_thesis()
        self.assertEqual(t.stage, Stage.CH1)
        self.assertEqual(list(t.chapters.values_list("number", "status")), [(n, "locked") for n in range(1, 6)])

    def test_chapter_one_is_always_writable(self):
        stages.check_can_write(self.new_thesis(), 1)

    def test_each_chapter_needs_the_one_before_approved(self):
        t = self.new_thesis()
        for n in (2, 3, 4, 5):
            with self.assertRaises(stages.StageLocked) as cm:
                stages.check_can_write(t, n)
            self.assertEqual(cm.exception.detail["needs"], f"approve_chapter_{n - 1}")

    def test_invalid_chapter_number(self):
        with self.assertRaises(stages.StageLocked):
            stages.check_can_write(self.new_thesis(), 6)

    def test_approving_moves_forward(self):
        t = self.new_thesis()
        self.approve(t, 1)
        self.assertEqual(t.stage, Stage.RESEARCH)
        ch = Chapter.objects.get(thesis=t, number=1)
        self.assertEqual(ch.status, "approved")
        self.assertIsNotNone(ch.approved_at)

    def test_chapter_two_needs_papers_even_after_approval(self):
        t = self.new_thesis()
        self.approve(t, 1)
        with self.assertRaises(stages.StageLocked) as cm:
            stages.check_can_write(t, 2)
        self.assertEqual(cm.exception.detail["needs"], "papers")

    def test_research_needs_chapter_one(self):
        t = self.new_thesis()
        with self.assertRaises(stages.StageLocked):
            stages.check_can_research(t)
        self.approve(t, 1)
        stages.check_can_research(t)

    def test_questionnaire_data_and_documents_gates(self):
        t = self.new_thesis()
        for check in (stages.check_can_make_questionnaire, stages.check_can_add_data):
            with self.assertRaises(stages.StageLocked):
                check(t)
        with self.assertRaises(stages.StageLocked) as cm:
            stages.check_can_build(t, "proposal")
        self.assertIn("1, 2, 3", cm.exception.detail["detail"])
        for n in (1, 2, 3):
            self.approve(t, n)
        stages.check_can_make_questionnaire(t)
        stages.check_can_build(t, "proposal")
        with self.assertRaises(stages.StageLocked):
            stages.check_can_build(t, "book")
        self.assertEqual(t.stage, Stage.PROPOSAL)

    def test_stage_never_moves_back(self):
        t = self.new_thesis()
        for n in (1, 2, 3):
            self.approve(t, n)
        self.assertFalse(stages.advance(t, Stage.CH2))
        self.approve(t, 1)  # re-approving Chapter 1 later
        t.refresh_from_db()
        self.assertEqual(t.stage, Stage.PROPOSAL)

    def test_reapproval_marks_later_chapters_outdated(self):
        t = self.new_thesis()
        for n in (1, 2, 3):
            self.approve(t, n)
        self.approve(t, 1)
        statuses = dict(t.chapters.values_list("number", "status"))
        self.assertEqual((statuses[1], statuses[2], statuses[3]), ("approved", "outdated", "outdated"))
        # Nothing is deleted: the old approved versions are still there.
        self.assertIsNotNone(Chapter.objects.get(thesis=t, number=2).approved_version_id)

    def test_version_from_another_chapter_is_refused(self):
        t = self.new_thesis()
        v = self.write_version(t, 2)
        with self.assertRaises(stages.StageLocked):
            stages.approve(t, Chapter.objects.get(thesis=t, number=1), v)

    def test_versions_cannot_be_edited(self):
        v = self.write_version(self.new_thesis(), 1)
        v.instruction = "changed"
        with self.assertRaises(ValueError):
            v.save()

    def test_next_actions(self):
        t = self.new_thesis()
        self.assertEqual(stages.next_actions(t), ["write_chapter_1"])
        self.approve(t, 1)
        self.assertEqual(stages.next_actions(t), ["research"])
