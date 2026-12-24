#!/usr/bin/env bash
# layerling installieren oder auf den neuesten Stand bringen:
#
#   sudo /opt/stacks/layerling/update.sh
#
# Holt den aktuellen Stand von GitHub (Branch main), legt beim ersten Mal die .env an, baut das Image, sichert
# die Kursdaten und startet den Dienst neu. Kursdaten, Entwürfe und die .env bleiben erhalten.
#
# Einstellbar per Umgebung oder .env:
#   LAYERLING_BRANCH=main            Branch, der installiert wird
#   LAYERLING_KEEP_BACKUPS=5         so viele Sicherungen bleiben in backups/
#   LAYERLING_BUILD_MEMORY_MB, LAYERLING_BUILD_CPUS   sonst nach dem Arbeitsspeicher gewählt

set -euo pipefail

say() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }
fail() { printf '\n\033[1;31mFehler: %s\033[0m\n' "$*" >&2; exit 1; }

# Liest einen Wert aus der .env, ohne ihn auszugeben (Anführungszeichen werden entfernt).
env_value() {
  [ -f .env ] || return 0
  sed -n "s/^[[:space:]]*\(export[[:space:]]\+\)\?$1[[:space:]]*=[[:space:]]*//p" .env | tail -n 1 | sed "s/^['\"]//; s/['\"][[:space:]]*$//"
}

update_code() {
  local branch=$1
  say "Neuesten Stand von GitHub holen ($branch)"
  git fetch --quiet origin "$branch"
  local target
  target=$(git rev-parse FETCH_HEAD)
  if ! git diff --quiet || ! git diff --cached --quiet; then
    git -c user.name=update.sh -c user.email=update.sh@localhost stash push --quiet -m "update.sh $(date '+%Y-%m-%d %H:%M')"
    echo "Lokale Änderungen beiseitegelegt (git stash list zeigt sie)."
  fi
  if ! git merge-base --is-ancestor HEAD "$target"; then
    local keep
    keep="vor-update-$(date +%Y%m%d-%H%M%S)"
    git branch "$keep" HEAD
    echo "Lokale Commits gesichert im Branch $keep."
  fi
  git checkout --quiet -B "$branch" "$target"
  git branch --quiet --set-upstream-to="origin/$branch" "$branch" 2>/dev/null || true
  echo "Stand: $(git log -1 --format='%h %s')"
}

create_env() {
  say "Erste Einrichtung: .env anlegen"
  python3 scripts/configure-dockge.py --lan
  local password=""
  if [ -t 0 ]; then
    while :; do
      read -r -s -p "Admin-Passwort für Lehrkräfte (12 bis 200 Zeichen, leer = zufällig erzeugen): " password; echo
      [ -z "$password" ] && break
      if [ ${#password} -lt 12 ] || [ ${#password} -gt 200 ]; then echo "Bitte 12 bis 200 Zeichen."; continue; fi
      case $password in *"'"*) echo "Bitte ohne Apostroph ('), sonst kann Docker die .env nicht lesen."; continue ;; esac
      local again
      read -r -s -p "Noch einmal: " again; echo
      [ "$password" = "$again" ] && break
      echo "Die beiden Eingaben stimmen nicht überein."
    done
  fi
  local generated=0
  if [ -z "$password" ]; then
    password=$(python3 -c 'import secrets; print(secrets.token_urlsafe(18))')
    generated=1
  fi
  LAYERLING_NEW_PASSWORD=$password python3 - <<'PY'
import os, re
path = ".env"
lines = open(path).read().splitlines()
value = "LAYERLING_ADMIN_PASSWORD='" + os.environ["LAYERLING_NEW_PASSWORD"] + "'"
pattern = re.compile(r"^\s*(export\s+)?LAYERLING_ADMIN_PASSWORD\s*=")
lines = [value if pattern.match(line) else line for line in lines]
if not any(line == value for line in lines):
    lines.append(value)
open(path, "w").write("\n".join(lines) + "\n")
os.chmod(path, 0o600)
PY
  if [ "$generated" = 1 ]; then
    echo "Zufälliges Admin-Passwort (bitte jetzt notieren, es wird nicht noch einmal angezeigt):"
    echo "  $password"
  fi
  local volume
  volume=$(env_value LAYERLING_DATA_VOLUME); volume=${volume:-layerling_classroom-data}
  if docker volume inspect "$volume" >/dev/null 2>&1; then
    echo "Achtung: Das Datenvolume $volume gibt es schon. Dann gelten die alten Kurse und das alte Admin-Passwort weiter;"
    echo "das neue Passwort wird erst bei einem leeren Volume übernommen."
  fi
  echo "Hinweis: Das Passwort gilt ab dem ersten Start. Später ändert es scripts/reset-classroom-admin.mjs (siehe docs/CLASSROOM.de.md)."
}

choose_build_resources() {
  local mem_kb swap_kb total_mb
  mem_kb=$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)
  swap_kb=$(awk '/^SwapTotal:/ {print $2}' /proc/meminfo)
  total_mb=$(( (mem_kb + swap_kb) / 1024 ))
  if [ -z "${LAYERLING_BUILD_MEMORY_MB:-}" ] && [ -z "$(env_value LAYERLING_BUILD_MEMORY_MB)" ]; then
    local build_mb=$(( total_mb - 1536 ))
    [ "$build_mb" -gt 4096 ] && build_mb=4096
    [ "$build_mb" -lt 1536 ] && build_mb=1536
    export LAYERLING_BUILD_MEMORY_MB=$build_mb
  fi
  if [ -z "${LAYERLING_BUILD_CPUS:-}" ] && [ -z "$(env_value LAYERLING_BUILD_CPUS)" ] && [ "$(( mem_kb / 1024 ))" -lt 6144 ]; then
    export LAYERLING_BUILD_CPUS=1
  fi
  local cpus=${LAYERLING_BUILD_CPUS:-$(env_value LAYERLING_BUILD_CPUS)}
  echo "Arbeitsspeicher + Swap: ${total_mb} MB; Build mit ${LAYERLING_BUILD_MEMORY_MB:-$(env_value LAYERLING_BUILD_MEMORY_MB)} MB für Node und ${cpus:-2} Build-Prozess(en)."
  if [ "$total_mb" -lt 4096 ]; then
    echo "Achtung: Unter 4 GB Arbeitsspeicher plus Swap kann der Build abbrechen. Etwas Swap hilft (z. B. 4 GB Swap-Datei)."
  fi
}

backup_data() {
  local volume=$1 keep=$2
  if ! docker volume inspect "$volume" >/dev/null 2>&1; then
    echo "Noch kein Datenvolume $volume vorhanden, keine Sicherung nötig."
    return 0
  fi
  mkdir -p backups
  chmod 700 backups
  local file
  file="classroom-$(date +%Y%m%d-%H%M%S).tgz"
  docker run --rm -v "$volume":/data:ro -v "$PWD/backups":/backup alpine tar czf "/backup/$file" -C /data .
  chmod 600 "backups/$file"
  echo "Kursdaten gesichert: backups/$file"
  find backups -maxdepth 1 -name 'classroom-*.tgz' | sort -r | tail -n +"$((keep + 1))" | xargs -r rm -f
}

wait_until_healthy() {
  local id status=""
  id=$(docker compose ps -q layerling)
  [ -n "$id" ] || fail "Der Container läuft nicht. Details: sudo docker compose logs --tail=80"
  for _ in $(seq 1 60); do
    status=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id")
    case $status in
      healthy|running) break ;;
      unhealthy|exited|dead) fail "Der Container ist $status. Details: sudo docker compose logs --tail=80" ;;
    esac
    sleep 2
  done
  if [ "$status" != healthy ] && [ "$status" != running ]; then
    echo "Der Dienst startet noch ($status). Stand prüfen mit: sudo docker compose ps"
  fi
  local port ip
  port=$(env_value LAYERLING_PORT); port=${port:-4006}; port=${port##*:}
  ip=$(hostname -I 2>/dev/null | awk '{print $1}')
  say "Fertig: layerling ist $status"
  echo "Erreichbar unter http://${ip:-<Server-IP>}:$port  (Lehrkräfte: http://${ip:-<Server-IP>}:$port/?admin=1)"
}

main() {
  [ "$(id -u)" -eq 0 ] || fail "Bitte mit sudo starten: sudo $0"
  for tool in git docker python3; do
    command -v "$tool" >/dev/null || fail "$tool fehlt auf diesem Server."
  done
  docker compose version >/dev/null 2>&1 || fail "Das Docker-Compose-Plugin fehlt (Paket docker-compose-plugin)."

  local dir
  dir=$(cd "$(dirname "$(readlink -f "$0")")" && pwd)
  cd "$dir"
  local branch=${LAYERLING_BRANCH:-main}

  # Erst den Code holen, dann die neue Fassung dieses Skripts starten, damit immer die aktuelle Anleitung läuft.
  if [ -z "${LAYERLING_UPDATE_STARTED:-}" ]; then
    update_code "$branch"
    LAYERLING_UPDATE_STARTED=1 exec bash "$dir/update.sh" "$@"
  fi

  [ -f .env ] || create_env
  chmod 600 .env

  say "Image bauen (das dauert beim ersten Mal 10 bis 20 Minuten)"
  choose_build_resources
  docker compose build

  local volume keep
  volume=$(env_value LAYERLING_DATA_VOLUME); volume=${volume:-layerling_classroom-data}
  keep=${LAYERLING_KEEP_BACKUPS:-$(env_value LAYERLING_KEEP_BACKUPS)}; keep=${keep:-5}

  say "Dienst kurz anhalten und Kursdaten sichern"
  docker compose stop layerling >/dev/null 2>&1 || true
  backup_data "$volume" "$keep"

  say "Dienst starten"
  docker compose up -d
  docker image prune -f >/dev/null 2>&1 || true
  wait_until_healthy
}

main "$@"
