"""OpenAPI (Swagger): SoresJWTAuthentication waa Bearer JWT — badhanka "Authorize" ee /api/docs ha shaqeeyo."""

from drf_spectacular.contrib.rest_framework_simplejwt import SimpleJWTScheme


class SoresJWTScheme(SimpleJWTScheme):
    target_class = "accounts.security.SoresJWTAuthentication"
    name = "jwtAuth"
