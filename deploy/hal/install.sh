#!/usr/bin/env bash
set -euo pipefail

if (( EUID != 0 )); then
    echo "Run this installer with sudo on hal." >&2
    exit 1
fi

here=$(cd -- "$(dirname -- "$0")" && pwd)
repo=$(cd -- "$here/../.." && pwd)
state=/var/lib/hal-apps
site=/etc/nginx/conf.d/hal-apps.conf
ca=/root/doormatt-ca
cert=/etc/ssl/certs/hal-doormatt-home.pem
key=/etc/ssl/private/hal-doormatt-home.key
name=hal.doormatt.home

exec 9>/run/lock/hal-apps-install.lock
flock 9
if [[ -e $site || -L $site ]]; then
    if [[ $(readlink -- "$site") != "$state/current/hal-apps.conf" ]]; then
        echo "An independently managed NGINX site already exists at $site." >&2
        exit 1
    fi
fi
if ! command -v mkcert >/dev/null; then
    apt-get install -y mkcert
fi

install -d -m 0700 "$ca"
if [[ -e $ca/rootCA.pem && ! -s $ca/rootCA-key.pem ]] ||
   [[ -e $ca/rootCA-key.pem && ! -s $ca/rootCA.pem ]]; then
    echo "The existing CA is incomplete at $ca. Restore its matching certificate and key." >&2
    exit 1
fi
private_tmp=$(mktemp -d)
trap 'rm -rf -- "$private_tmp"' EXIT
valid_cert() {
    [[ -s $cert && -s $key && -s $ca/rootCA.pem ]] &&
        openssl verify -CAfile "$ca/rootCA.pem" -purpose sslserver -verify_hostname "$name" "$cert" >/dev/null &&
        openssl x509 -in "$cert" -checkend 2592000 -noout >/dev/null &&
        openssl x509 -in "$cert" -pubkey -noout > "$private_tmp/cert.pub" &&
        openssl pkey -in "$key" -pubout > "$private_tmp/key.pub" &&
        cmp -s "$private_tmp/cert.pub" "$private_tmp/key.pub"
}
if ! valid_cert; then
    CAROOT="$ca" mkcert -cert-file "$private_tmp/hal.pem" -key-file "$private_tmp/hal.key" "$name"
    install -m 0600 "$private_tmp/hal.key" "$key"
    install -m 0644 "$private_tmp/hal.pem" "$cert"
    valid_cert
fi

install -d -m 0755 "$state"
release=$(mktemp -d "$state/release.XXXXXXXX")
previous=$(readlink "$state/current" || true)
had_site=0
[[ ! -L $site ]] || had_site=1
switched=0
committed=0
reload_attempted=0
finish() {
    if (( ! committed )); then
        if (( switched )); then
            if [[ -n $previous ]]; then
                ln -s "$previous" "$private_link/rollback"
                mv -Tf "$private_link/rollback" "$state/current"
            else
                rm -f "$state/current"
            fi
        fi
        if (( ! had_site )); then rm -f "$site"; fi
        if (( reload_attempted )); then
            if ! nginx -t || ! systemctl reload nginx; then
                echo "NGINX could not reload its restored configuration. Check systemctl status nginx." >&2
            fi
        fi
        rm -rf -- "$release"
    fi
    rm -rf -- "$private_tmp" "$private_link"
}
private_link=$(mktemp -d "$state/.switch.XXXXXXXX")
trap finish EXIT
install -d -m 0755 "$release/public/spiro"
install -m 0644 "$repo/public/index.html" "$release/public/index.html"
rsync -rt --chmod=D755,F644 "$repo/spirograph-studio/dist/" "$release/public/spiro/"
install -m 0644 "$here/hal-apps.conf" "$release/hal-apps.conf"
openssl x509 -in "$ca/rootCA.pem" -outform DER -out "$release/doormatt-root.cer"
chmod 0644 "$release/doormatt-root.cer"
chmod 0755 "$release"

if [[ -n $previous ]] && diff -qr "$state/current" "$release" >/dev/null; then
    rm -rf -- "$release"
else
    ln -s "$release" "$private_link/current"
    mv -Tf "$private_link/current" "$state/current"
    switched=1
fi
if (( ! had_site )); then ln -s "$state/current/hal-apps.conf" "$site"; fi
nginx -t
reload_attempted=1
systemctl reload nginx
curl --silent --show-error --fail --output /dev/null --noproxy '*' \
    --retry 5 --retry-all-errors --max-time 4 --cacert "$ca/rootCA.pem" \
    --resolve "$name:443:127.0.0.1" "https://$name/"
committed=1
echo "HTTPS is active at https://$name/"
echo "Windows trust certificate: $state/current/doormatt-root.cer"
