# API Contracts (all under `/api/v1/`, JWT auth)

## Literature search

### `POST research/literature`
Request: `{"title": "5–400 chars"}`

| Status | Body |
|--------|------|
| 201 | the run (as in GET below), `status: "running"` |
| 400 | `{"title": ["…"]}` |
| 403 | `{"code": "plan_feature", "detail": "…"}`: the plan does not include `ai_assistant` |
| 429 | `{"detail": "…"}` (code `run_limit`): the daily runs are used up |

### `GET research/literature`
`200 {"results": [{id, title, status, stage, collected, unique, chosen, error, created_at}]}`: my last 50 runs, newest first.

### `GET research/literature/{id}`
`200` a summary row plus `{keywords, sources, papers[], analysis, provider, locale}` (see [data-model.md](../data-model.md)). Returns `404` when the run is not mine.

### `DELETE research/literature/{id}`
`204`, or `404` when the run is not mine.

## Chat (existing contract, unchanged)

### `POST chat`
Request: `{"messages": [{"role": "user" | "assistant", "content": "…"}]}`. The last message must be from the user.

`200 {"role": "assistant", "content": "…", "truncated": bool}`

Errors stay the same:
- `403 plan_feature`
- `503 not_configured`
- `429 busy`
- `422 refused`
- `400 bad_request`
- `502 unavailable`

Change: the reply now comes from the LangGraph agent (Gemini + `search_papers`), with the Claude call as the fallback.

## Survey header image

### `POST forms/{id}/theme/banner/generate` (editor)
Request: `{"hint": "optional, ≤ 300 chars"}`

| Status | Body |
|--------|------|
| 200 | the updated form (same shape as `POST forms/{id}/theme/banner`): `theme.banner_url` set, `theme.cover` "" |
| 403 | `{"code": "plan_feature", …}`, or no editor access |
| 429 | `{"code": "image_limit", "detail": "…"}`: the daily images are used up |
| 503 | `{"code": "image_unavailable", "detail": "…"}`: no provider produced an image; the banner is unchanged |
