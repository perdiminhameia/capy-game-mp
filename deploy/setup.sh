#!/bin/bash
# Prepares a fresh Debian 13 server for the public game. Run as root on that server; running it again repairs or updates it.
#   setup.sh <host name> <contact e-mail> <SHA-256 of the admin password>
set -euo pipefail
[ $# -ge 3 ] || { echo "usage: setup.sh <host> <contact> <admin sha256>" >&2; exit 2; }
HOST=$1 CONTACT=$2 ADMIN=$3
[[ $HOST =~ ^[a-z0-9.-]+$ ]] || { echo "bad host name" >&2; exit 2; }
[[ $CONTACT =~ ^[^[:space:]\"\'\\]+@[^[:space:]\"\'\\]+$ ]] || { echo "bad contact" >&2; exit 2; }
[[ $ADMIN =~ ^[0-9a-f]{64}$ ]] || { echo "bad admin hash" >&2; exit 2; }
HERE=$(cd "$(dirname "$0")" && pwd)

# Logging in needs a key from here on: never lock the door before there is one.
grep -qE '^(ssh|ecdsa|sk-)' /root/.ssh/authorized_keys || { echo "no SSH key for root: add one first" >&2; exit 1; }

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -qy nodejs caddy ufw unattended-upgrades rsync curl
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' || { echo "Node 20 or newer is needed" >&2; exit 1; }

cat > /etc/ssh/sshd_config.d/10-capybara.conf <<'X'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
X
sshd -t && systemctl reload ssh

ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw limit 22/tcp >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443 >/dev/null
ufw --force enable >/dev/null

# 1 GB of memory is enough for the game; the swap file is for updates.
if [ ! -e /swapfile ] && [ -z "$(swapon --noheadings)" ]; then
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
echo 'vm.swappiness=10' > /etc/sysctl.d/90-capybara.conf && sysctl -q -p /etc/sysctl.d/90-capybara.conf

# Security updates by themselves, with a restart before dawn when one is needed.
cat > /etc/apt/apt.conf.d/52-capybara <<'X'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "05:00";
X
timedatectl set-timezone America/Sao_Paulo

# Logs are for faults, not for people: keep them for a week.
mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nMaxRetentionSec=7day\nSystemMaxUse=200M\n' > /etc/systemd/journald.conf.d/capybara.conf
systemctl restart systemd-journald

id capybara >/dev/null 2>&1 || useradd --system --home-dir /var/lib/capybara --shell /usr/sbin/nologin capybara
install -d -o capybara -g capybara -m 700 /var/lib/capybara
install -d -o root -g root -m 700 /var/backups/capybara
install -d -m 755 /opt/capybara /opt/capybara/releases

touch /etc/capybara.env && chmod 600 /etc/capybara.env
OPEN=$(sed -n 's/^OPEN_ROOMS=//p' /etc/capybara.env)
ALERT=$(sed -n 's/^ALERT_URL=//p' /etc/capybara.env)
cat > /etc/capybara.env <<X
DATA_DIR=/var/lib/capybara
PUBLIC_ORIGIN=https://$HOST
CONTACT=$CONTACT
ADMIN_SHA256=$ADMIN
PORT=8377
HOST=127.0.0.1
MAX_ONLINE=100
TRAFFIC_LIMIT_GB=2000
OPEN_ROOMS=${OPEN:-off}
${ALERT:+ALERT_URL=$ALERT}
X

install -m 644 "$HERE"/capybara.service "$HERE"/capybara-backup.service "$HERE"/capybara-backup.timer /etc/systemd/system/
install -m 755 "$HERE"/backup.sh /usr/local/sbin/capybara-backup
install -m 755 "$HERE"/restore.sh /usr/local/sbin/capybara-restore
sed "s/{{HOST}}/$HOST/" "$HERE"/Caddyfile > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || { echo "Caddyfile is not valid" >&2; exit 1; }
systemctl daemon-reload
systemctl enable -q capybara.service caddy.service
systemctl enable -q --now capybara-backup.timer
systemctl reload-or-restart caddy
echo "server ready for $HOST"
