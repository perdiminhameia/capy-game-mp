#!/bin/bash
# Puts a backup in place of the rooms there are now: capybara-restore <archive>. The present data is set aside, not erased.
set -euo pipefail
FILE=${1:?usage: capybara-restore <archive>} DATA=/var/lib/capybara
gzip -t "$FILE"
NEW=$(mktemp -d /var/lib/capybara-restore-XXXXXX)
tar -C "$NEW" -xzf "$FILE"
[ -d "$NEW/rooms" ] || { echo "no rooms in this archive" >&2; rm -rf "$NEW"; exit 1; }
chown -R capybara:capybara "$NEW" && chmod 700 "$NEW"
systemctl stop capybara
OLD=$DATA-before-$(date +%Y%m%d-%H%M%S)
mv "$DATA" "$OLD" && mv "$NEW" "$DATA"
systemctl start capybara
echo "restored; the data from before is in $OLD: delete it within 7 days"
