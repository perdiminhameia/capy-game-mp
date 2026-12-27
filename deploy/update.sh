#!/bin/bash
# Sends a committed version to the server and starts it; goes back to the one before when it does not answer.
#   deploy/update.sh <ssh target> [commit]      SSH_OPTS="-i key" for further options
set -euo pipefail
TARGET=${1:?usage: update.sh <ssh target> [commit]} REF=${2:-HEAD}
cd "$(dirname "$0")/.."
SHA=$(git rev-parse --short=12 "$REF^{commit}")
git archive "$SHA" server shared client vendor package.json | ssh ${SSH_OPTS:-} "$TARGET" "set -e
  D=/opt/capybara/releases/$SHA; rm -rf \$D.part; mkdir -p \$D.part; tar -x -C \$D.part; chmod -R a+rX,go-w \$D.part; rm -rf \$D; mv \$D.part \$D"
ssh ${SSH_OPTS:-} "$TARGET" "bash -s $SHA" <<'X'
set -euo pipefail
cd /opt/capybara
OLD=$(readlink current || true)
start() { # one that answers within 20 s
  ln -sfn "$1" current.new && mv -T current.new current
  systemctl restart capybara
  for _ in $(seq 40); do sleep 0.5; [ "$(curl -s -m 2 http://127.0.0.1:8377/healthz)" = ok ] && return 0; done
  return 1
}
if start "releases/$1"; then echo "running $1"; else
  journalctl -u capybara -n 20 --no-pager >&2
  if [ -n "$OLD" ] && [ "$OLD" != "releases/$1" ]; then start "$OLD" && echo "back to $OLD" >&2; fi
  exit 1
fi
ls -1dt releases/*/ | tail -n +4 | while read -r d; do [ "${d%/}" = "$(readlink current)" ] || rm -rf "$d"; done
X
