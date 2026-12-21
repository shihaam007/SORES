from django.contrib import admin

from .models import Form, FormCollaborator, FormResponse


@admin.register(Form)
class FormAdmin(admin.ModelAdmin):
    list_display = ("title", "owner", "status", "updated_at")
    list_filter = ("status",)
    search_fields = ("title", "owner__email")
    raw_id_fields = ("owner",)


@admin.register(FormResponse)
class FormResponseAdmin(admin.ModelAdmin):
    list_display = ("form", "respondent_email", "status", "submitted_at")
    list_filter = ("status",)
    raw_id_fields = ("form", "respondent_user")


admin.site.register(FormCollaborator)
