#!/usr/bin/env bash
# Dijalankan di server oleh GitHub Actions, sebagai user "deploy".
set -euo pipefail
umask 0002

APP=/var/www/lms
REL="${1:?Pakai: remote-deploy.sh /var/www/lms/releases/<rilis>}"

cd "$REL/backend"
ln -sfn "$APP/shared/.env" .env
rm -rf storage
ln -sfn "$APP/shared/storage" storage
mkdir -p bootstrap/cache

export COMPOSER_MEMORY_LIMIT=-1
composer install --no-dev --optimize-autoloader --no-interaction --prefer-dist

# Jika migrasi gagal, skrip berhenti di sini dan rilis lama tetap aktif.
php artisan migrate --force

# Cache manual (tanpa view:cache, karena API ini tidak punya folder resources/views).
php artisan config:cache
php artisan route:cache
php artisan event:cache
chmod -R g+w bootstrap/cache

# Ganti rilis aktif secara atomik.
ln -sfn "$REL" "$APP/current.tmp"
mv -T "$APP/current.tmp" "$APP/current"

PHPV="$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;')"
sudo -n /usr/bin/systemctl reload "php${PHPV}-fpm"

# Simpan 5 rilis terakhir saja.
cd "$APP/releases"
ls -1dt */ | tail -n +6 | xargs -r rm -rf

echo "Deploy selesai: $REL"
