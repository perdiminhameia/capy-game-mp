#!/bin/bash
# Keeps a second copy of the server's backups on another computer, for 7 days like there: fetch-backups.sh <ssh target> <key file> <folder>
set -euo pipefail
TARGET=${1:?} KEY=${2:?} DIR=${3:?}
umask 077
mkdir -p "$DIR"
S="ssh -i $KEY -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20"
# only what is not here yet; --delete would lose everything here when the server loses it
rsync -a --ignore-existing --include='capybara-*.tar.gz' --exclude='*' -e "$S" "$TARGET:/var/backups/capybara/" "$DIR/"
find "$DIR" -maxdepth 1 -name 'capybara-*.tar.gz' -mmin +10020 -delete
NEW=$(ls -1t "$DIR"/capybara-*.tar.gz | head -1)
gzip -t "$NEW"
echo "newest: $NEW"
