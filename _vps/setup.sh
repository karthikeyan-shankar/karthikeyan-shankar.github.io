#!/usr/bin/env bash
# jobs.nextstep4u.in on the VPS: install, update or undo. Typed by a person.
#
#   sudo bash setup.sh              install, or update the server code
#   sudo bash setup.sh --check      look only, change nothing
#   sudo bash setup.sh --rollback   put the old jobs site back
#
# What it adds, and nothing else:
#   /srv/nextstep4u-jobs/site       a clone of the public built site
#   /opt/nextstep4u-jobs            the server code and compose.yml (root's)
#   /etc/nextstep4u-jobs            voice.env (the review key) and the backup of
#                                   the Caddy site file
#   /var/lib/nextstep4u-jobs        the visitors' notes, with 14 daily copies
#   the user jobs-site, the container jobs-web (127.0.0.1:3610), and the timer
#   nextstep4u-jobs-pull
# What it replaces: the jobs.nextstep4u.in Caddy site file, after a backup. If
# the new one fails any check, the old one goes back and Caddy is reloaded.
#
# It never touches the app, either database, the preprod or production site
# blocks, or DNS. A push to the website's repository changes website files only:
# everything that runs is installed from here.

main() {
  set -Eeuo pipefail
  umask 022

  local REPO=https://github.com/karthikeyan-shankar/karthikeyan-shankar.github.io.git
  local HOST=jobs.nextstep4u.in MAIN=nextstep4u.in
  local SITES=/etc/nextstep4u/caddy-sites CADDYFILE=/etc/nextstep4u/runtime/caddy/Caddyfile
  CADDY=${CADDY:-nextstep4u-caddy-1}
  local APP=${APP_UPSTREAM:-127.0.0.1:3100}
  local SRV=/srv/nextstep4u-jobs OPT=/opt/nextstep4u-jobs ETC=/etc/nextstep4u-jobs DATA=/var/lib/nextstep4u-jobs
  local UNIT=nextstep4u-jobs-pull
  # The port chosen at the first install is kept on every later run.
  local saved_port PORT
  saved_port=$(sed -n 's/^JOBS_PORT=//p' "$OPT/.env" 2>/dev/null || true)
  PORT=${JOBS_PORT:-${saved_port:-3610}}
  local here mode=${1:-install}
  here=$(cd "$(dirname "$(readlink -f "$0")")" && pwd)

  [ "$(id -u)" = 0 ] || die "run it with sudo"
  case "$mode" in install|--check|--rollback) ;; *) die "unknown option $mode (use --check or --rollback)" ;; esac
  local c
  for c in docker git curl openssl systemctl runuser; do command -v "$c" >/dev/null || die "$c is not installed"; done
  docker compose version >/dev/null 2>&1 || die "docker compose is not installed"
  [ "$(docker inspect -f '{{.State.Running}}' "$CADDY" 2>/dev/null)" = true ] || die "the Caddy container $CADDY is not running (set CADDY=<name> if it has another name)"

  if [ "$mode" = --rollback ]; then rollback; return; fi
  # Anything unexpected, Ctrl+C included: say so, and never leave a half switch.
  trap finish EXIT
  trap 'exit 130' INT TERM HUP

  # --- look before touching anything -----------------------------------------
  say "Checking this server"
  [ -d "$SITES" ] || die "$SITES is missing. This is not the server this script was written for."
  local files file
  files=$(grep -lE "^[^#]*(^|[[:space:],/])$HOST([[:space:],{:]|$)" "$SITES"/*.caddy "$CADDYFILE" 2>/dev/null || true)
  [ "$(printf '%s\n' "$files" | grep -c .)" = 1 ] || die "expected one Caddy file for $HOST, found: ${files:-none}."
  file=$files
  case "$file" in "$SITES"/*) ;; *) die "$HOST is inside $file, with the other sites. Move its block to $SITES/jobs.caddy first." ;; esac
  # The whole file is replaced, so it must hold this one site and nothing more.
  local blocks
  blocks=$(grep -E '^[^[:space:]#}].*\{[[:space:]]*$' "$file" | sed -E 's/[[:space:]]*\{[[:space:]]*$//; s#https?://##g')
  [ "$blocks" = "$HOST" ] || die "$file also holds something else ($(printf '%s' "$blocks" | tr '\n' ';'))."
  # Keep the way this site gets its certificate.
  local tls
  tls=$(grep -E '^[[:space:]]+(import[[:space:]]+tls|tls([[:space:]]|$))' "$file" || true)
  case "$tls" in *'{'[[:space:]]|*'{') die "$file has its own tls { } block. Copy it by hand into the new file." ;; esac
  say "  the old site is in $file"

  curl -fsS -m 15 -H "Host: $MAIN" -H 'X-Forwarded-Proto: https' "http://$APP/api/jobs?limit=1" 2>/dev/null | grep -q '^{' \
    || die "the app does not answer /api/jobs on $APP. Set APP_UPSTREAM=<address> if it runs elsewhere."
  say "  the app answers /api/jobs on $APP"

  local running
  running=$(docker inspect -f '{{.State.Running}}' jobs-web 2>/dev/null || true)
  if ! { [ "$running" = true ] && [ "$PORT" = "$saved_port" ]; } && (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then die "port $PORT is already used. Set JOBS_PORT=<free port>."; fi
  git ls-remote --exit-code "$REPO" refs/heads/main >/dev/null || die "cannot read $REPO."
  for c in app/vps/server.mjs app/package.json app/lib/voice.js app/functions/api/voice/index.js compose.yml jobs-pull.service jobs-pull.timer; do
    [ -f "$here/$c" ] || die "$here/$c is missing: run this from the _vps folder of the site's repository."
  done
  local main_before
  main_before=$(code "$MAIN" /)
  say "  $MAIN answers $main_before"
  if [ "$mode" = --check ]; then say "All good. Nothing was changed. Run it without --check to install."; return; fi

  # --- the website files ------------------------------------------------------
  say "Website files"
  id jobs-site >/dev/null 2>&1 || useradd --system --home-dir "$SRV" --no-create-home --shell /usr/sbin/nologin jobs-site
  install -d -m 755 "$SRV"
  install -d -m 755 -o jobs-site -g jobs-site "$SRV/site"
  if [ ! -d "$SRV/site/.git" ]; then
    # core.symlinks=false: a link committed to the site arrives as plain text.
    (cd "$SRV/site" && runuser -u jobs-site -- env HOME="$SRV" git clone -q --depth 1 --single-branch --branch main -c core.symlinks=false "$REPO" "$SRV/site")
  fi
  [ -f "$SRV/site/index.html" ] || die "the clone has no index.html"

  # --- the server -------------------------------------------------------------
  say "Server"
  install -d -m 755 "$OPT"
  rm -rf "$OPT/app.new"; cp -r "$here/app" "$OPT/app.new"
  chown -R root:root "$OPT/app.new"; chmod -R u=rwX,go=rX "$OPT/app.new"
  install -m 644 "$here/compose.yml" "$OPT/compose.yml"
  printf 'JOBS_UID=%s\nJOBS_GID=%s\nJOBS_PORT=%s\n' "$(id -u jobs-site)" "$(id -g jobs-site)" "$PORT" >"$OPT/.env"
  install -d -m 700 -o jobs-site -g jobs-site "$DATA"
  install -d -m 700 "$ETC"
  if [ ! -s "$ETC/voice.env" ]; then
    (umask 077; printf 'VOICE_ADMIN_KEY=%s\nVOICE_SALT=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" >"$ETC/voice.env")
  fi
  rm -rf "$OPT/app.old"; [ ! -d "$OPT/app" ] || mv "$OPT/app" "$OPT/app.old"
  mv "$OPT/app.new" "$OPT/app"
  docker compose --project-directory "$OPT" -f "$OPT/compose.yml" up -d --force-recreate
  local i up=""
  for i in $(seq 1 30); do
    if curl -fsS -m 3 "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1; then up=1; break; fi
    sleep 1
  done
  if [ -z "$up" ]; then docker logs --tail 20 jobs-web || true; die "the jobs server did not start."; fi
  say "  running on 127.0.0.1:$PORT"

  say "Update timer"
  install -m 644 "$here/jobs-pull.service" "/etc/systemd/system/$UNIT.service"
  install -m 644 "$here/jobs-pull.timer" "/etc/systemd/system/$UNIT.timer"
  systemctl daemon-reload
  systemctl start "$UNIT.service" || die "the first update failed: journalctl -u $UNIT."
  systemctl enable --now "$UNIT.timer" >/dev/null 2>&1

  # --- switch the domain ------------------------------------------------------
  say "Switching $HOST"
  if [ ! -f "$ETC/old.caddy" ]; then cp -p "$file" "$ETC/old.caddy"; printf '%s\n' "$file" >"$ETC/old.path"; fi
  local new
  SWITCH_BACK=$(mktemp); cp -p "$file" "$SWITCH_BACK"; SWITCH_FILE=$file
  new=$(mktemp)
  {
    echo "# $HOST, written by /opt/nextstep4u-jobs setup.sh. The site before it: $ETC/old.caddy"
    echo "$HOST {"
    [ -z "$tls" ] || printf '%s\n' "$tls"
    cat <<CADDY
	encode zstd gzip
	# The government board's list comes from the app.
	@jobs path /api/jobs /api/jobs/*
	handle @jobs {
		reverse_proxy $APP {
			header_up Host $MAIN
		}
	}
	# Everything else: the jobs-web container.
	handle {
		request_body {
			max_size 64KB
		}
		reverse_proxy 127.0.0.1:$PORT
	}
}
CADDY
  } >"$new"
  install -m 644 "$new" "$file"; rm -f "$new"
  local bad=""
  if ! caddy validate >/dev/null 2>&1; then bad="Caddy refused the new site file"
  elif ! caddy reload >/dev/null 2>&1; then bad="Caddy did not reload"
  else
    # A reload takes a moment to reach every connection.
    for i in 1 2 3 4 5 6; do bad=$(live_problem); [ -n "$bad" ] || break; sleep 2; done
  fi
  [ -z "$bad" ] || die "$bad."
  rm -f "$SWITCH_BACK"; SWITCH_BACK=""

  say ""
  say "Done. https://$HOST is the new site, and every push goes live within about a minute."
  say "Notes to review: https://$HOST/voice-admin/   Key (share it only with the people who review):"
  say "  sudo grep VOICE_ADMIN_KEY $ETC/voice.env"
  say "Undo: sudo bash $here/setup.sh --rollback"
}

SWITCH_BACK="" SWITCH_FILE=""
finish() {
  local rc=$?
  trap - EXIT
  [ "$rc" != 0 ] || exit 0
  if [ -n "$SWITCH_BACK" ]; then
    install -m 644 "$SWITCH_BACK" "$SWITCH_FILE" && rm -f "$SWITCH_BACK"
    if caddy reload >/dev/null 2>&1; then echo "The previous site was put back and is live." >&2
    else echo "The previous site file was put back, but Caddy did not reload. Check: docker logs --tail 30 $CADDY" >&2; fi
  else
    echo "Stopped before the switch: what was live is still live." >&2
  fi
  exit "$rc"
}

say() { printf '%s\n' "$*"; }
die() { printf 'STOPPED: %s\n' "$*" >&2; exit 1; }
caddy() { docker exec "$CADDY" caddy "$1" --config /etc/caddy/Caddyfile --adapter caddyfile; }
# Through Caddy on this box, with the real hostname.
fetch() { curl -sS -m 15 --resolve "$1:443:127.0.0.1" "https://$1$2"; }
code() { curl -s -m 15 -o /dev/null -w '%{http_code}' --resolve "$1:443:127.0.0.1" "https://$1$2" || true; }

# Prints the first thing wrong with the live site, or nothing.
live_problem() {
  local body
  body=$(fetch "$HOST" / 2>/dev/null) || { echo "https://$HOST does not answer"; return 0; }
  case "$body" in *nsj-data*) ;; *) echo "the home page is not the new one"; return 0 ;; esac
  body=$(fetch "$HOST" /api/voice 2>/dev/null || true)
  case "$body" in *'"ready":true'*) ;; *) echo "the notes do not work"; return 0 ;; esac
  body=$(fetch "$HOST" '/api/jobs?limit=1' 2>/dev/null || true)
  case "$body" in '{'*) ;; *) echo "/api/jobs does not work"; return 0 ;; esac
  [ "$(code "$HOST" /.git/HEAD)" = 404 ] || { echo "/.git is reachable"; return 0; }
  [ "$(code "$MAIN" /)" = "$main_before" ] || { echo "$MAIN changed its answer"; return 0; }
}

rollback() {
  [ -f "$ETC/old.caddy" ] || die "there is no backup in $ETC, so nothing to undo"
  install -m 644 "$ETC/old.caddy" "$(cat "$ETC/old.path")"
  caddy validate >/dev/null 2>&1 || die "Caddy refuses the old site file. Caddy was not reloaded, so what is live has not changed."
  caddy reload >/dev/null 2>&1
  systemctl disable --now "$UNIT.timer" >/dev/null 2>&1 || true
  docker compose --project-directory "$OPT" -f "$OPT/compose.yml" stop
  say "The old jobs site is back. The notes are kept in $DATA."
}

main "$@"
