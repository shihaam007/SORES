from rest_framework import serializers

from accounts.models import User
from accounts.rbac import P, active_membership, can, managed_institution_id

from repositories.models import Repository

from .models import PublicationRequest, ResearchProject


def _who(u):
    return {"id": str(u.id), "full_name": u.full_name, "email": u.email} if u else None


class RequestBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = PublicationRequest
        fields = ["id", "status", "created_at", "decision_comment", "supervisor_comment"]


class ProjectSerializer(serializers.ModelSerializer):
    owner = serializers.SerializerMethodField()
    supervisor = serializers.SerializerMethodField()
    institution = serializers.SerializerMethodField()
    latest_request = serializers.SerializerMethodField()
    co_authors = serializers.SerializerMethodField()
    repository = serializers.SerializerMethodField()
    notes = serializers.SerializerMethodField()
    attachment = serializers.SerializerMethodField()

    class Meta:
        model = ResearchProject
        fields = [
            "id", "title", "abstract", "field", "keywords", "owner", "supervisor", "institution",
            "visibility", "published_at", "latest_request", "created_at", "updated_at",
            "language", "co_authors", "repository", "notes", "attachment",
        ]

    def _sees_contacts(self, obj):
        """Email-yada: qoraaga, kormeeraha iyo ansixiyeyaasha oo keliya (ma aha qof kasta oo akhriya mid la daabacay)."""
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user is None or not user.is_authenticated:
            return False
        if getattr(user,"workspace_id",obj.institution_id) != obj.institution_id:
            return False
        if user.pk in (obj.owner_id, obj.supervisor_id) or can(user, P.RESEARCH_APPROVE_ANY):
            return True
        if "_managed_institution" not in self.context:  # hal query liiska oo dhan
            self.context["_managed_institution"] = managed_institution_id(user)
        return bool(obj.institution_id) and self.context["_managed_institution"] == obj.institution_id

    def _person(self, obj, person):
        data = _who(person)
        if data and not self._sees_contacts(obj):
            data["email"] = ""
        return data

    def get_owner(self, obj) -> dict | None:
        return self._person(obj, obj.owner)

    def get_supervisor(self, obj) -> dict | None:
        return self._person(obj, obj.supervisor)

    def get_institution(self, obj) -> dict | None:
        i = obj.institution
        return {"id": str(i.id), "name": i.name} if i else None

    def get_co_authors(self, obj) -> list[str]:
        return list(obj.co_authors or [])

    def _is_owner(self, obj):
        request = self.context.get("request")
        return bool(request and getattr(request.user, "pk", None) == obj.owner_id and getattr(request.user,"workspace_id",obj.institution_id) == obj.institution_id)

    def get_repository(self, obj) -> dict | None:
        # A repository is private to its owner, so only the owner sees which one is linked.
        r = obj.repository
        return {"id": str(r.id), "name": r.name} if r and self._is_owner(obj) else None

    def get_notes(self, obj) -> str:
        return obj.notes if self._sees_contacts(obj) else ""

    def get_attachment(self, obj) -> dict | None:
        return {"name": obj.attachment_name or obj.attachment.name.rsplit("/", 1)[-1]} if obj.attachment else None

    def get_latest_request(self, obj) -> dict | None:
        reqs = list(obj.publication_requests.all())  # prefetch, la kala saaray -created_at
        return RequestBriefSerializer(reqs[0]).data if reqs else None


class ProjectWriteSerializer(serializers.ModelSerializer):
    """Milkiiluhu wuxuu dejin karaa title/abstract/field/keywords/supervisor oo keliya."""

    supervisor = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(status=User.Status.ACTIVE),
        required=False, allow_null=True,
    )
    keywords = serializers.ListField(
        child=serializers.CharField(max_length=50), required=False, max_length=15, default=list
    )
    co_authors = serializers.ListField(
        child=serializers.CharField(max_length=150, allow_blank=True), required=False, max_length=10, default=list
    )
    repository = serializers.PrimaryKeyRelatedField(
        queryset=Repository.objects.all(), required=False, allow_null=True
    )

    class Meta:
        model = ResearchProject
        fields = ["title", "abstract", "field", "keywords", "supervisor", "language", "co_authors", "repository", "notes"]

    @staticmethod
    def _clean_list(values):
        seen, out = set(), []
        for v in values:
            v = " ".join(v.split())
            if v and v.lower() not in seen:
                seen.add(v.lower())
                out.append(v)
        return out

    def validate_keywords(self, value):
        return self._clean_list(value)

    def validate_co_authors(self, value):
        return self._clean_list(value)

    def validate_repository(self, repository):
        if repository is not None and (repository.owner_id != self.context["request"].user.pk or repository.institution_id != getattr(self.context["request"].user,"workspace_id",None)):
            raise serializers.ValidationError("Choose one of your own repositories.")
        return repository

    def validate_title(self, value):
        value = value.strip()
        if len(value) < 3:
            raise serializers.ValidationError("Title is too short.")
        return value

    def validate_supervisor(self, supervisor):
        if supervisor is None:
            return None
        from institutions.models import Membership

        owner = self.context["request"].user
        if supervisor.pk == owner.pk:
            raise serializers.ValidationError("You cannot supervise your own research.")
        mine = active_membership(owner)
        theirs = mine and Membership.objects.filter(user=supervisor,institution=mine.institution,role="lecturer",status="active").first()
        # Kormeeruhu waa inuu macallin ka yahay isla jaamacadda qofka.
        if mine is None or theirs is None or mine.institution_id != theirs.institution_id:
            raise serializers.ValidationError("Choose a lecturer from your own university.")
        return supervisor


class SubmitSerializer(serializers.Serializer):
    note = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")


class CommentSerializer(serializers.Serializer):
    comment = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")


class RequiredCommentSerializer(serializers.Serializer):
    comment = serializers.CharField(min_length=3, max_length=2000)


class PublicationRequestSerializer(serializers.ModelSerializer):
    project = serializers.SerializerMethodField()
    requested_by = serializers.SerializerMethodField()
    supervisor_by = serializers.SerializerMethodField()
    decided_by = serializers.SerializerMethodField()
    institution = serializers.SerializerMethodField()

    class Meta:
        model = PublicationRequest
        fields = [
            "id", "project", "status", "note", "requested_by", "institution",
            "supervisor_by", "supervisor_at", "supervisor_comment",
            "decided_by", "decided_at", "decision_comment", "created_at",
        ]

    def get_project(self, obj) -> dict:
        p = obj.project
        return {
            "id": str(p.id), "title": p.title, "abstract": p.abstract, "field": p.field,
            "owner": _who(p.owner), "supervisor": _who(p.supervisor),
        }

    def get_requested_by(self, obj) -> dict | None:
        return _who(obj.requested_by)

    def get_supervisor_by(self, obj) -> dict | None:
        return _who(obj.supervisor_by)

    def get_decided_by(self, obj) -> dict | None:
        return _who(obj.decided_by)

    def get_institution(self, obj) -> dict | None:
        i = obj.institution
        return {"id": str(i.id), "name": i.name} if i else None


ATTACHMENT_EXTENSIONS = (".pdf", ".doc", ".docx", ".odt", ".rtf", ".txt")
ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024


class AttachmentSerializer(serializers.Serializer):
    file = serializers.FileField(max_length=255, allow_empty_file=False)

    def validate_file(self, f):
        name = f.name.lower()
        if not name.endswith(ATTACHMENT_EXTENSIONS):
            raise serializers.ValidationError("Upload a PDF, Word, ODT, RTF or text file.")
        if f.size > ATTACHMENT_MAX_BYTES:
            raise serializers.ValidationError("The file is larger than 10 MB.")
        return f
