#!/bin/sh
# Start the Capybara Springs server, from any directory.
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)

if [ -x "$ROOT/.runtime/node" ]; then
  NODE="$ROOT/.runtime/node"
else
  NODE=node
fi

exec "$NODE" "$ROOT/server/server.js"
