#!/usr/bin/env bash
# SORES: runs ON THE SERVER over SSH, started by .github/workflows/deploy-sores.yml.
#
# The workflow pipes this file into `bash -s` and passes in:
#   DEPLOY_PATH     project directory on the server (required), e.g. /opt/sores
#   TARGET_SHA      exact commit that passed CI (required). That commit is deployed, not whatever main is now.
#   REPO_URL        git URL to fetch from (required)
#   DEPLOY_MODE     auto | hook | docker | pm2 | systemd | none   (default: auto)
#   RUN_MIGRATIONS  "true" to run `manage.py migrate`. Default off, so a deploy never changes a database schema by itself.
#   HEALTHCHECK_URL optional URL, checked from the server after the restart (e.g. http://127.0.0.1:8000/api/v1/)
#
# Untracked server files are never touched: .env files, docker-compose.yml, data volumes, the venv, uploads.
# If anything fails before the restart step, the code is put back to the previous commit
# and the running app is left as it was.
set -Eeuo pipefail

: "${DEPLOY_PATH:?DEPLOY_PATH is not set}"
: "${TARGET_SHA:?TARGET_SHA is not set}"
: "${REPO_URL:?REPO_URL is not set}"
DEPLOY_MODE="${DEPLOY_MODE:-auto}"
RUN_MIGRATIONS="${RUN_MIGRATIONS:-false}"
HEALTHCHECK_URL="${HEALTHCHECK_URL:-}"
BACKEND_SERVICE="${BACKEND_SERVICE:-backend}"     # docker compose service names
FRONTEND_SERVICE="${FRONTEND_SERVICE:-frontend}"

log()  { printf '\n==> %s\n' "$*"; }
warn() { printf '::warning::%s\n' "$*"; }

# Use sudo only when not root, and never let it prompt for a password (-n).
SUDO=""
if [ "$(id -u)" -ne 0 ]; then SUDO="sudo -n"; fi

mkdir -p "$DEPLOY_PATH"
cd "$DEPLOY_PATH"

# ---------------------------------------------------------------- 1. code
# First run: turn the directory into a checkout in place. Existing untracked files
# (docker-compose.yml, .env, minio/) stay, because the repo does not track those names.
if [ ! -d .git ]; then
  log "First deploy: initialising git in $DEPLOY_PATH"
  git init -q
  git remote add origin "$REPO_URL"
fi
git remote set-url origin "$REPO_URL"

PREV_SHA="$(git rev-parse --verify -q HEAD || true)"
RESTARTED=false

rollback() {
  local code=$?
  if [ "$RESTARTED" = false ] && [ -n "$PREV_SHA" ]; then
    printf '::error::Deploy failed (exit %s) before the restart. Code put back to %s; the running app was not restarted.\n' "$code" "$PREV_SHA"
    git checkout -q -f -B main "$PREV_SHA" || true
    if [ -d frontend/.next.prev ]; then rm -rf frontend/.next && mv frontend/.next.prev frontend/.next; fi
  else
    printf '::error::Deploy failed (exit %s). Check the log above.\n' "$code"
  fi
  exit "$code"
}
trap rollback ERR

log "Fetching main"
git fetch -q --prune origin "+refs/heads/main:refs/remotes/origin/main"
git cat-file -e "${TARGET_SHA}^{commit}"
# -f overwrites local edits to TRACKED files only. Untracked and ignored files are kept (no `git clean`).
git checkout -q -f -B main "$TARGET_SHA"
log "Code: ${PREV_SHA:-none} -> $(git rev-parse --short HEAD)"

# ---------------------------------------------------------------- 2. pick how the app runs
compose_file=""
for f in docker-compose.yml docker-compose.yaml compose.yml compose.yaml; do
  if [ -f "$f" ]; then compose_file="$f"; break; fi
done

DOCKER="docker"
if command -v docker >/dev/null 2>&1 && ! docker info >/dev/null 2>&1; then DOCKER="$SUDO docker"; fi

if [ "$DEPLOY_MODE" = auto ]; then
  if [ -x .deploy-hook.sh ]; then
    DEPLOY_MODE=hook          # your own script on the server always wins
  elif [ -n "$compose_file" ] && command -v docker >/dev/null 2>&1 && $DOCKER compose version >/dev/null 2>&1; then
    DEPLOY_MODE=docker
  elif command -v pm2 >/dev/null 2>&1 && { ls ecosystem.config.* >/dev/null 2>&1 || pm2 jlist 2>/dev/null | grep -q '"name":"sores'; }; then
    DEPLOY_MODE=pm2
  elif command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files --type=service --no-legend 'sores*' 2>/dev/null | grep -q .; then
    DEPLOY_MODE=systemd
  else
    DEPLOY_MODE=none
  fi
fi
log "Runtime: $DEPLOY_MODE"

# ---------------------------------------------------------------- 3. build helpers (host installs: pm2 / systemd / none)
build_backend_on_host() {
  log "Backend: dependencies, checks, static files"
  if [ ! -x backend/.venv/bin/python ]; then python3 -m venv backend/.venv; fi
  backend/.venv/bin/pip install -q --upgrade pip
  backend/.venv/bin/pip install -q -r backend/requirements.txt
  ( cd backend
    .venv/bin/python manage.py check
    .venv/bin/python manage.py collectstatic --noinput -v 0
    if [ "$RUN_MIGRATIONS" = true ]; then .venv/bin/python manage.py migrate --noinput; fi )
}

build_frontend_on_host() {
  log "Frontend: npm ci + next build"
  ( cd frontend
    npm ci --no-audit --no-fund
    # Keep the last good build so a failed build can be put back.
    rm -rf .next.prev
    if [ -d .next ]; then cp -a .next .next.prev; fi
    npm run build )
}

# ---------------------------------------------------------------- 4. build + restart
case "$DEPLOY_MODE" in
  hook)
    # A server-owned, untracked script with your own build/restart steps.
    # It gets the same environment variables as this script.
    log "Running $DEPLOY_PATH/.deploy-hook.sh"
    RESTARTED=true   # the hook restarts things itself, so a later failure cannot be rolled back safely
    ./.deploy-hook.sh
    ;;

  docker)
    # docker compose: code is bind-mounted (./backend, ./frontend) or built from a Dockerfile.
    # `up -d --build` rebuilds services that have a `build:` section and starts anything stopped;
    # unchanged containers keep running. Data volumes (postgres, minio) are never removed.
    dc() { $DOCKER compose -f "$compose_file" "$@"; }
    log "docker compose up -d --build"
    dc up -d --build
    running="$(dc ps --status running --services)"
    if grep -qx "$BACKEND_SERVICE" <<<"$running"; then
      log "Backend container: dependencies, checks, static files"
      dc exec -T "$BACKEND_SERVICE" sh -c 'pip install -q --no-cache-dir -r requirements.txt && python manage.py check && python manage.py collectstatic --noinput -v 0'
      if [ "$RUN_MIGRATIONS" = true ]; then dc exec -T "$BACKEND_SERVICE" python manage.py migrate --noinput; fi
    else
      warn "No running '$BACKEND_SERVICE' service in $compose_file; backend build skipped."
    fi
    if grep -qx "$FRONTEND_SERVICE" <<<"$running"; then
      log "Frontend container: npm ci + next build"
      dc exec -T "$FRONTEND_SERVICE" sh -c 'npm ci --no-audit --no-fund && npm run build'
    else
      warn "No running '$FRONTEND_SERVICE' service in $compose_file; frontend build skipped."
    fi
    log "Restarting app containers"
    RESTARTED=true
    for s in "$BACKEND_SERVICE" "$FRONTEND_SERVICE"; do
      if grep -qx "$s" <<<"$running"; then dc restart "$s"; fi
    done
    dc ps
    ;;

  pm2)
    build_backend_on_host
    build_frontend_on_host
    log "Reloading PM2"
    RESTARTED=true
    eco="$(ls ecosystem.config.* 2>/dev/null | head -n1 || true)"
    if [ -n "$eco" ]; then
      pm2 startOrReload "$eco" --update-env      # zero-downtime reload of the apps listed in the file
    else
      # Only reload processes whose name starts with "sores", never other apps on the box.
      pm2 jlist | python3 -c 'import json,sys; [print(p["name"]) for p in json.load(sys.stdin) if p["name"].startswith("sores")]' \
        | while read -r name; do pm2 reload "$name" --update-env; done
    fi
    pm2 save >/dev/null
    pm2 ls
    ;;

  systemd)
    build_backend_on_host
    build_frontend_on_host
    log "Restarting systemd units sores*"
    RESTARTED=true
    systemctl list-unit-files --type=service --no-legend 'sores*' | awk '{print $1}' | while read -r unit; do
      $SUDO systemctl restart "$unit"
      systemctl is-active --quiet "$unit" || { $SUDO systemctl status "$unit" --no-pager; exit 1; }
    done
    ;;

  none)
    build_backend_on_host
    build_frontend_on_host
    warn "No PM2, systemd unit (sores*), docker compose file or .deploy-hook.sh found: code was built but nothing was restarted."
    ;;

  *)
    printf '::error::Unknown DEPLOY_MODE: %s\n' "$DEPLOY_MODE"; exit 2 ;;
esac

rm -rf frontend/.next.prev

# ---------------------------------------------------------------- 5. health check
if [ -n "$HEALTHCHECK_URL" ]; then
  log "Health check: $HEALTHCHECK_URL"
  for i in $(seq 1 20); do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$HEALTHCHECK_URL" || true)"
    if [ "${code:0:1}" = 2 ] || [ "${code:0:1}" = 3 ]; then log "Healthy (HTTP $code)"; break; fi
    if [ "$i" -eq 20 ]; then printf '::error::Health check failed (last HTTP %s)\n' "$code"; exit 1; fi
    sleep 3
  done
fi

trap - ERR
log "Deployed $(git rev-parse --short HEAD) to $DEPLOY_PATH ($DEPLOY_MODE)"
