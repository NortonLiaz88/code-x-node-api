#!/usr/bin/env bash
# Makes the server take care of itself, with systemd timers: the backup every
# night and the clean-up of the mailbox every day. Unlike cron, a timer that
# was missed because the machine was off runs when it is on again.
#
#   sudo deploy/install-timers.sh            install them, or update them
#   sudo deploy/install-timers.sh --remove   take them away
#   deploy/install-timers.sh --write DIR     only write the files, to look at
#
# See them:  systemctl list-timers 'codex-*'
# Their log: journalctl -u codex-backup -u codex-mailbox
set -euo pipefail

repo=$(cd "$(dirname "$0")/.." && pwd)
units=/etc/systemd/system
names=(codex-backup codex-mailbox)

write() { # directory
  unit "$1" codex-backup 'Nightly backup of CodeX' \
    "$repo/deploy/backup.sh" '*-*-* 03:15:00' 'docker.service'
  unit "$1" codex-mailbox "Deletes CodeX's old emails (90 days at most)" \
    "$repo/deploy/clean-mailbox.py" '*-*-* 04:15:00' ''
}

unit() { # directory, name, description, command, when, what it needs
  cat >"$1/$2.service" <<UNIT
[Unit]
Description=$3
Wants=network-online.target
After=network-online.target $6
StartLimitIntervalSec=2h
StartLimitBurst=4

[Service]
Type=oneshot
ExecStart="$4"
# Right after the machine is turned on, the databases may not be up yet.
Restart=on-failure
RestartSec=10min
UNIT
  cat >"$1/$2.timer" <<UNIT
[Unit]
Description=$3

[Timer]
OnCalendar=$5
Persistent=true

[Install]
WantedBy=timers.target
UNIT
}

case ${1:-} in
  --write)
    write "${2:?a directory}"
    ;;
  --remove)
    systemctl disable --now "${names[@]/%/.timer}"
    for name in "${names[@]}"; do rm -f "$units/$name.service" "$units/$name.timer"; done
    systemctl daemon-reload
    ;;
  '')
    [[ $EUID == 0 ]] || { echo "Run it with sudo." >&2; exit 1; }
    write "$units"
    systemctl daemon-reload
    systemctl enable --now "${names[@]/%/.timer}"
    systemctl list-timers --no-pager 'codex-*'
    ;;
  *)
    sed -n '2,14s/^# \{0,1\}//p' "$0" >&2
    exit 2
    ;;
esac
