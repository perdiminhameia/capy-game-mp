#!/bin/bash
# Keeps a second copy of the server's backups on another computer, for 7 days like there: fetch-backups.sh <ssh target> <key file> <folder>
# Every day by cron, for example: 30 4,12,20 * * * fetch-backups.sh root@server ~/.ssh/key ~/backups/capybara-springs
set -euo pipefail
TARGET=${1:?} KEY=${2:?} DIR=${3:?}
umask 077
mkdir -p "$DIR"
S=(ssh -n -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 "$TARGET")
find "$DIR" -maxdepth 1 -name 'capybara-*' -mmin +10020 -delete
for name in $("${S[@]}" 'cd /var/backups/capybara && ls' | grep -E '^capybara-[0-9-]+\.tar\.gz$'); do
  [ -e "$DIR/$name" ] && continue
  "${S[@]}" "cat /var/backups/capybara/$name" > "$DIR/$name.part"
  gzip -t "$DIR/$name.part"
  mv "$DIR/$name.part" "$DIR/$name"
  touch -d "$(sed -E 's/capybara-(.{10})-(..)(..)(..).*/\1 \2:\3:\4/' <<< "$name")" "$DIR/$name" # its age is the one of the backup
done
