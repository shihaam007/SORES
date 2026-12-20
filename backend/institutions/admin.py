from django.contrib import admin

from .models import Institution


@admin.register(Institution)
class InstitutionAdmin(admin.ModelAdmin):
    list_display = ["name", "domain", "status", "verified", "created_at"]
    list_filter = ["status", "verified"]
    search_fields = ["name", "domain"]
    prepopulated_fields = {"slug": ("name",)}
