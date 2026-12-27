"""AI research-assistant chat.

The LangGraph agent on Gemini (assistant/agent.py, with OpenAlex paper search) answers first. When it is
unavailable (no GEMINI_API_KEY, Gemini down) the Claude API answers as before.

Claude credentials are resolved by the Anthropic SDK (ANTHROPIC_API_KEY in backend/.env,
or a profile created with `ant auth login`). Without them the endpoint answers
503 so the frontend can show a friendly "not configured" message.
"""

import logging

import anthropic
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from billing import entitlements

from . import agent
from .serializers import ChatRequestSerializer

logger = logging.getLogger(__name__)

MODEL = "claude-opus-5-5"
SYSTEM_PROMPT = (
    "You are the SORES research assistant, helping Somali students, lecturers and "
    "researchers with their academic work: finding and framing research questions, "
    "explaining methods and statistics, structuring literature reviews, and improving "
    "academic writing. Answer in the language the user writes in (English, Somali or "
    "Arabic). Be clear and concise, use short paragraphs or lists, and say plainly when "
    "you are unsure. Never invent citations, authors, DOIs or statistics - if you "
    "mention sources, tell the user to verify them."
)

_client = None


def get_client():
    global _client
    if _client is None:
        _client = anthropic.Anthropic()
    return _client


class ChatThrottle(UserRateThrottle):
    rate = "30/min"


def _error(code, detail, http_status):
    return Response({"code": code, "detail": detail}, status=http_status)


class ChatView(APIView):
    throttle_classes = [ChatThrottle]

    @extend_schema(request=ChatRequestSerializer, responses={200: dict})
    def post(self, request):
        # The AI Research Assistant is a plan feature (Pro and Scale; universities and staff always).
        ent = entitlements.for_user(request.user)
        if not ent.has("ai_assistant"):
            return _error("plan_feature", f"The AI Research Assistant is not included in your {ent.plan_name} plan. "
                          "Upgrade to Pro to use it.", status.HTTP_403_FORBIDDEN)
        serializer = ChatRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        messages = [
            {"role": m["role"], "content": m["content"]}
            for m in serializer.validated_data["messages"]
        ]

        try:
            out = agent.answer(messages, request.user)
            return Response({"role": "assistant", "content": out["text"], "truncated": out["truncated"],
                             "papers": out["papers"], "results": out["results"]})
        except agent.AgentUnavailable as exc:
            logger.info("chat agent unavailable, using Claude: %s", exc)

        try:
            response = get_client().beta.messages.create(
                model=MODEL,
                max_tokens=16000,
                system=SYSTEM_PROMPT,
                messages=messages,
                output_config={"effort": "low"},
                # Server-side fallbacks: if a safety classifier declines, the API
                # retries on a suitable fallback model automatically.
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            )
        except TypeError as exc:
            # Raised by the SDK when no API key / auth profile can be resolved.
            if "authentication" not in str(exc).lower():
                raise
            return _error("not_configured", "The AI assistant is not configured yet.", status.HTTP_503_SERVICE_UNAVAILABLE)
        except (anthropic.AuthenticationError, anthropic.PermissionDeniedError):
            logger.exception("Claude API credentials rejected")
            return _error("not_configured", "The AI assistant is not configured yet.", status.HTTP_503_SERVICE_UNAVAILABLE)
        except anthropic.RateLimitError:
            return _error("busy", "The AI assistant is busy. Please try again shortly.", status.HTTP_429_TOO_MANY_REQUESTS)
        except anthropic.BadRequestError:
            logger.exception("Claude API rejected the request")
            return _error("bad_request", "The AI assistant could not process this conversation.", status.HTTP_400_BAD_REQUEST)
        except (anthropic.APIStatusError, anthropic.APIConnectionError):
            logger.exception("Claude API unavailable")
            return _error("unavailable", "The AI assistant is unavailable right now.", status.HTTP_502_BAD_GATEWAY)

        if response.stop_reason == "refusal":
            return _error("refused", "The AI assistant can't help with that request.", status.HTTP_422_UNPROCESSABLE_ENTITY)

        text = "".join(b.text for b in response.content if b.type == "text").strip()
        return Response({"role": "assistant", "content": text, "truncated": response.stop_reason == "max_tokens",
                         "papers": [], "results": 0})
