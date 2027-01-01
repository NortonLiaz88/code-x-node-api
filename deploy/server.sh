#!/usr/bin/env bash
# Puts what is on main into production, on the machine that is the server.
# The first run makes the .env files; the next ones update.
#
#   deploy/server.sh           look at the machine, ask, then do it
#   deploy/server.sh --check   only look: changes nothing
#   deploy/server.sh --yes     don't ask
#
# It looks at the machine and writes a report with no password in it, pulls
# this repo and code-x-ai, makes the secrets that are missing, takes a backup
# when production already runs, builds, starts, and checks the result. It
# stops at the first thing that is wrong, and never deletes data.
# Run it as the owner of the folder, without sudo (README, "Deploy").
set -euo pipefail

repo=$(cd "$(dirname "$0")/.." && pwd -P)
project=codex-prod
secrets=(POSTGRES_PASSWORD JWT_SECRET_KEY JWT_REFRESH_SECRET_KEY MINIO_ACCESS_KEY MINIO_SECRET_KEY)

say() { printf '\n== %s\n' "$*"; }
stop() { printf '\nStopped: %s\n' "$*" >&2; exit 1; }
has() { command -v "$1" >/dev/null; }

# The value of a line of .env. Never print it: it may be a password.
setting() { # name
  [[ -f .env ]] || return 0
  sed -n "s/^$1=//p" .env | tail -n 1 | tr -d '\r'
}

set_line() { # name, value: writes the line, in the place of an empty one
  local rest
  rest=$(grep -v "^$1=" .env || true)
  printf '%s\n%s=%s\n' "$rest" "$1" "$2" >.env
}

volume_exists() { [[ -n $(docker volume ls -q --filter "name=^${project}_postgres-data\$") ]]; }
running() { docker ps -q --filter "label=com.docker.compose.project=$1" "${@:2}"; }

report() {
  echo "CodeX server, $(date -u +%FT%TZ)"
  say 'Machine'
  (. /etc/os-release && echo "$PRETTY_NAME") 2>/dev/null || uname -s
  uname -rm
  free -h 2>/dev/null | head -n 2 || true
  df -h -x tmpfs -x devtmpfs -x squashfs -x overlay 2>/dev/null || true
  echo "sleep: $(systemctl is-enabled sleep.target 2>/dev/null || true) (masked is right for a server)"
  echo "docker at start-up: $(systemctl is-enabled docker 2>/dev/null || true)"
  say 'GPU'
  if has nvidia-smi; then
    nvidia-smi --query-gpu=name,memory.total,memory.used,driver_version --format=csv || true
  else
    echo 'no nvidia-smi'
  fi
  has nvidia-ctk && nvidia-ctk --version | head -n 1 || echo 'no NVIDIA Container Toolkit'
  say 'Ports that answer from outside this machine'
  ss -Hltn 2>/dev/null | awk '$4 !~ /^(127\.|\[::1\])/ {print $4}' | sort -u || true
  say 'Code'
  for folder in "$repo" "$tutor"; do
    if [[ -d $folder/.git ]]; then
      echo "$folder: $(git -C "$folder" log -1 --format='%h %cs %s')" \
        "[$(git -C "$folder" branch --show-current)," \
        "$(git -C "$folder" status --porcelain -uno | wc -l) changed files]"
    else
      echo "$folder: not there"
    fi
  done
  say 'Docker'
  docker version --format 'docker {{.Server.Version}}' 2>/dev/null || echo 'Docker does not answer'
  docker compose version 2>/dev/null || echo 'no docker compose'
  docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}' 2>/dev/null || true
  say '.env (names only)'
  if [[ -f .env ]]; then
    for name in COMPOSE_FILE "${secrets[@]}" CLOUDFLARE_TUNNEL_TOKEN SMTP_URL MAIL_FROM \
      RESET_PASSWORD_URL PUBLISH_LESSONS BACKUP_RSYNC_TARGET \
      BACKUP_AGE_RECIPIENT BACKUP_PING_URL MAILBOX_PING_URL; do
      if [[ -n $(setting "$name") ]]; then echo "  set    $name"; else echo "  empty  $name"; fi
    done
  else
    echo '  not there yet'
  fi
}

check_machine() {
  for tool in git openssl python3 docker; do has "$tool" || stop "install $tool first"; done
  docker info >/dev/null 2>&1 ||
    stop "Docker doesn't answer. Is it on, and is $USER in the docker group?"
  docker compose version >/dev/null 2>&1 || stop 'install the Docker Compose plugin'
  # The development copy has other databases and its own .env.
  if [[ -f .env && $(setting COMPOSE_FILE) != *docker-compose.prod.yml* ]]; then
    stop "$repo/.env is not of production (COMPOSE_FILE). Use a folder apart from development."
  fi
  local other
  other=$(docker ps -a --filter "label=com.docker.compose.project=$project" \
    --format '{{.Label "com.docker.compose.project.working_dir"}}' | grep -Fxv "$repo" | head -n 1 || true)
  [[ -z $other ]] || stop "production already belongs to $other. Run its deploy/server.sh."
}

update() { # folder
  say "Updating $(basename "$1")"
  [[ $(git -C "$1" branch --show-current) == main ]] || stop "$1 is not on main"
  [[ -z $(git -C "$1" status --porcelain -uno) ]] || stop "$1 has changes that are not committed"
  git -C "$1" pull --ff-only
}

fill_env() {
  say 'Settings'
  if [[ ! -f .env ]]; then
    install -m 600 .env.example .env
    # Without the tunnel: nothing comes in from the internet until its token
    # is there. Drafts, because this is the server of the closed test.
    set_line COMPOSE_FILE docker-compose.prod.yml:docker-compose.local-model.yml
    set_line PUBLISH_LESSONS drafts
    echo "made $repo/.env"
  fi
  if [[ ! -f $tutor/.env ]]; then
    install -m 600 "$tutor/.env.example" "$tutor/.env"
    echo "made $tutor/.env"
  fi
  chmod 600 .env "$tutor/.env"
  for name in "${secrets[@]}"; do
    [[ -z $(setting "$name") ]] || continue
    # A new password would not open the databases that are already there.
    ! volume_exists || stop "$name is empty in .env, but the databases exist. Put the old value back."
    set_line "$name" "$(openssl rand -hex 32)"
    echo "made $name"
  done
  if [[ -n $(setting CLOUDFLARE_TUNNEL_TOKEN) && $(setting COMPOSE_FILE) != *tunnel* ]]; then
    set_line COMPOSE_FILE "$(setting COMPOSE_FILE):docker-compose.tunnel.yml"
    echo 'added the tunnel to COMPOSE_FILE'
  fi
  docker compose config --quiet
}

check_model() {
  [[ $(setting COMPOSE_FILE) == *local-model* ]] || return 0
  if ! has nvidia-smi || ! has nvidia-ctk; then
    stop 'the model needs the NVIDIA driver and Container Toolkit'
  fi
  [[ -z $(running codex --filter label=com.docker.compose.service=ollama) ]] ||
    stop "development's model is using the GPU. In its folder: docker compose stop ollama"
}

healthy() {
  docker compose exec -T api node -e \
    'fetch("http://localhost:8000/health").then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))' \
    >/dev/null 2>&1
}

start() {
  say 'Building and starting (the first time it downloads the model, about 5 GB)'
  docker compose up -d --build
  say 'Waiting for the API'
  local deadline=$((SECONDS + 300))
  until healthy; do
    ((SECONDS < deadline)) || {
      docker compose ps -a
      stop 'the API is not healthy after 5 minutes. See: docker compose logs --tail 100 api'
    }
    sleep 3
  done
  echo '/health answers ok'
  # Caddy is the one service that may publish a port.
  local open
  open=$(docker compose ps --format '{{.Service}} {{.Ports}}' | grep -e '->' | grep -v '^caddy ' || true)
  [[ -z $open ]] || stop "a service has an open port: $open"
  echo 'no open port'
  docker compose ps --format 'table {{.Service}}\t{{.Status}}'
}

main() {
  local mode=ask answer file
  case ${1:-} in
    '') ;;
    --check) mode=check ;;
    --yes) mode=yes ;;
    *) sed -n '2,14s/^# \{0,1\}//p' "$0" >&2; exit 2 ;;
  esac
  [[ $EUID != 0 || ${CODEX_ALLOW_ROOT:-} == 1 ]] || stop 'run it without sudo'
  cd "$repo"
  tutor=$(setting TUTOR_PATH)
  tutor=$(realpath -m "${tutor:-../code-x-ai}")

  file="$HOME/codex-server-$(date -u +%Y-%m-%dT%H%MZ).txt"
  (umask 077 && : >"$file")
  report | tee "$file"
  printf '\nReport: %s\n' "$file"
  [[ $mode != check ]] || return 0

  check_machine
  if [[ $mode == ask ]]; then
    read -rp $'\nUpdate production now? [y/N] ' answer
    [[ $answer == [yYsS]* ]] || stop 'nothing was changed'
  fi
  [[ -d $tutor/.git ]] || git clone https://github.com/NortonLiaz88/code-x-ai "$tutor"
  update "$repo"
  update "$tutor"
  fill_env
  check_model
  if [[ -n $(running "$project" --filter label=com.docker.compose.service=postgres) ]]; then
    say 'Backup, before anything changes (it asks for your sudo password)'
    sudo deploy/backup.sh
  fi
  start

  say 'Done'
  echo "API    $(git log -1 --format='%h %s')"
  echo "Tutor  $(git -C "$tutor" log -1 --format='%h %s')"
  [[ $(setting COMPOSE_FILE) =~ tunnel|caddy ]] ||
    echo 'Not on the internet yet: put CLOUDFLARE_TUNNEL_TOKEN in .env and run this again.'
  [[ -n $(setting SMTP_URL) ]] || echo 'No email yet: SMTP_URL and MAIL_FROM are empty in .env.'
  [[ $(setting RESET_PASSWORD_URL) == https://* ]] ||
    echo "Students can't open the password link from Gmail: put RESET_PASSWORD_URL=https://api-codex.coffelabs.com.br/reset-password in .env."
}

# In a function, and with an exit, because the pull may change this file
# while bash is still reading it.
main "$@"
exit
