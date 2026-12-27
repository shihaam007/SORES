"""Shared test setup for the Thesis Agent: users, access helpers, and a thesis factory."""

from accounts.testing import RBACBase

from thesis import access, stages
from thesis.models import Chapter, ChapterVersion, Thesis, ThesisAccess


class ThesisBase(RBACBase):
    def setUp(self):
        super().setUp()  # self.root is the Super Admin
        self.student = self.make("student@thesis.test")
        self.other = self.make("other@thesis.test")

    def give_access(self, user, source=ThesisAccess.Source.GRANT):
        return ThesisAccess.objects.update_or_create(user=user, defaults={"source": source, "active": True})[0]

    def new_thesis(self, owner=None, **fields):
        thesis = Thesis.objects.create(owner=owner or self.student, title=fields.pop("title", "Malaria in Baidoa"),
                                       **fields)
        stages.start(thesis)
        return thesis

    def write_version(self, thesis, number, sections=None, origin=ChapterVersion.Origin.AI):
        ch = Chapter.objects.get(thesis=thesis, number=number)
        n = ch.versions.count() + 1
        v = ChapterVersion.objects.create(chapter=ch, number=n, origin=origin,
                                          sections=sections or [{"key": "background", "title": "Background",
                                                                 "body_markdown": f"v{n}"}])
        ch.current_version, ch.status = v, Chapter.Status.DRAFT
        ch.save(update_fields=["current_version", "status", "updated_at"])
        return v

    def approve(self, thesis, number):
        v = self.write_version(thesis, number)
        stages.approve(thesis, Chapter.objects.get(thesis=thesis, number=number), v)
        thesis.refresh_from_db()
        return v


__all__ = ["ThesisBase", "access"]
