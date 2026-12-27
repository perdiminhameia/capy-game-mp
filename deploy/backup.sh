#!/bin/bash
# One archive of all rooms a day, kept for 7 days (the privacy page says so). Every file in it is whole: the game replaces files, never rewrites them.
set -euo pipefail
umask 077
OUT=${1:-/var/backups/capybara} DATA=${2:-/var/lib/capybara}
NAME=$OUT/capybara-$(date +%Y-%m-%d-%H%M%S).tar.gz
# 1 means that a file changed or went away meanwhile, which is normal while people play
tar -C "$DATA" --exclude=./making --exclude=./deleted --exclude='save.json.tmp-*' -czf "$NAME.part" . || [ $? -eq 1 ]
gzip -t "$NAME.part"
mv "$NAME.part" "$NAME"
find "$OUT" -maxdepth 1 -name 'capybara-*.tar.gz*' -mmin +10020 -delete
echo "$NAME"
