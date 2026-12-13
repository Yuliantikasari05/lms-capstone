#!/usr/bin/env bash
# Setup awal VM Ubuntu (jalankan SEKALI sebagai root).
# Pakai: DOMAIN=maxyunisa.my.id bash server-setup.sh "ssh-ed25519 AAAA... github-actions"
set -euo pipefail

DOMAIN="${DOMAIN:-maxyunisa.my.id}"
DEPLOY_PUBKEY="${1:?Isi argumen dengan PUBLIC key (isi file lms_deploy.pub)}"
APP=/var/www/lms
HERE="$(cd "$(dirname "$0")" && pwd)"
export DEBIAN_FRONTEND=noninteractive

[ "$(id -u)" -eq 0 ] || { echo "Jalankan sebagai root"; exit 1; }

echo "==> Paket"
apt-get update
apt-get -y upgrade
apt-get install -y nginx postgresql php-cli php-fpm php-pgsql php-mbstring php-xml \
  php-curl php-zip php-intl php-bcmath composer unzip git rsync curl ufw fail2ban \
  certbot python3-certbot-nginx openssl

echo "==> Swap 2 GB (RAM VM hanya 2 GB)"
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> User deploy"
id deploy >/dev/null 2>&1 || adduser --disabled-password --gecos "" deploy
usermod -aG www-data deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo "$DEPLOY_PUBKEY" > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

PHPV="$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;')"
echo "deploy ALL=(root) NOPASSWD: /usr/bin/systemctl reload php${PHPV}-fpm" > /etc/sudoers.d/deploy
chmod 440 /etc/sudoers.d/deploy
visudo -c

echo "==> Folder aplikasi"
install -d -o deploy -g www-data -m 2775 "$APP" "$APP/releases" "$APP/shared"
mkdir -p "$APP"/shared/storage/{app/public,framework/cache/data,framework/sessions,framework/views,logs}
chown -R deploy:www-data "$APP/shared"
find "$APP/shared/storage" -type d -exec chmod 2775 {} +
find "$APP/shared/storage" -type f -exec chmod 664 {} +

echo "==> Database dan .env produksi"
if [ ! -f "$APP/shared/.env" ]; then
  DB_PASS="$(openssl rand -hex 16)"
  sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
CREATE USER lms WITH PASSWORD '$DB_PASS';
CREATE DATABASE lms_capstone OWNER lms;
SQL
  cat > "$APP/shared/.env" <<ENVEOF
APP_NAME="LMS Capstone"
APP_ENV=production
APP_KEY=base64:$(openssl rand -base64 32)
APP_DEBUG=false
APP_URL=https://$DOMAIN

LOG_CHANNEL=stack
LOG_LEVEL=warning

DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=lms_capstone
DB_USERNAME=lms
DB_PASSWORD=$DB_PASS

SESSION_DRIVER=database
SESSION_LIFETIME=120
SESSION_DOMAIN=null
SESSION_SECURE_COOKIE=true
SESSION_SAME_SITE=lax

SANCTUM_STATEFUL_DOMAINS=$DOMAIN
FRONTEND_URL=https://$DOMAIN

CACHE_STORE=file
QUEUE_CONNECTION=sync
FILESYSTEM_DISK=local

ADMIN_NAME="Administrator"
ADMIN_EMAIL=
ADMIN_PASSWORD=
ENVEOF
  chown deploy:www-data "$APP/shared/.env"
  chmod 640 "$APP/shared/.env"
else
  echo ".env sudah ada, dilewati"
fi

echo "==> Nginx"
sed "s/__DOMAIN__/$DOMAIN/g" "$HERE/nginx-lms.conf" > /etc/nginx/sites-available/lms
ln -sfn /etc/nginx/sites-available/lms /etc/nginx/sites-enabled/lms
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo "==> Firewall"
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable

cat <<DONE

Setup selesai.
- PHP-FPM aktif: php${PHPV}-fpm  (cek socket: ls /run/php/)
- Langkah berikutnya: pastikan DNS sudah mengarah ke VM ini, lalu:
    certbot --nginx -d $DOMAIN -d www.$DOMAIN
DONE
