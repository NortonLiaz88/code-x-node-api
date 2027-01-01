#!/usr/bin/env bash
# Checks the compose files a server can use together: that they are valid,
# that only Caddy publishes ports, and that the way in shares a network with
# the API alone, and so reaches no database, and that the services with our
# code run with no special rights, and that the API hears a request to stop.
# It starts nothing.
#   bash test/smoke/compose.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

check() { # the service that is the way in, its ports, the files
  local files=()
  for file in "${@:3}"; do files+=(-f "docker-compose.$file.yml"); done
  docker compose "${files[@]}" config --format json | python3 -c '
import json, sys
way_in, ports = sys.argv[1], sys.argv[2].split()
services = json.load(sys.stdin)["services"]
published = {
    name: sorted({port["published"] for port in service["ports"]})
    for name, service in services.items() if service.get("ports")
}
assert published == ({way_in: ports} if ports else {}), published
front = set(services[way_in]["networks"])
beside = {name for name, service in services.items() if front & set(service["networks"])}
assert beside == {way_in, "api"}, beside
for name in ("api", "tutor"):
    assert services[name].get("cap_drop") == ["ALL"], name
for name in ("postgres", "mongo", "minio", "api", "tutor"):
    assert services[name].get("security_opt") == ["no-new-privileges:true"], name
api = services["api"]
assert api.get("init") is True, "api: init"
assert api["command"][-1].endswith("&& exec node dist/main"), api["command"]
assert api.get("stop_grace_period") == "30s", api.get("stop_grace_period")
' "$1" "$2"
  echo "ok: ${*:3}"
}

check cloudflared '' prod tunnel
check cloudflared '' prod tunnel local-model
check caddy '443 80' prod caddy
check caddy '443 80' prod caddy local-model
