#!/usr/bin/env bash
# One-time provisioning on the Docker host. Never print generated secrets.
set -euo pipefail
umask 077
home=${1:?Pass the absolute directory containing the private Compose .env}
[[ $home =~ ^/[a-zA-Z0-9_./-]+$ && -f $home/.env && $(id -u) == 1000 ]] || exit 1
if [[ -e $home/ai ]] || grep -Eq '^(ECOM_AI_HOME|ECOM_AI_STATE|CLIPROXY_[A-Z_]+|ECOM_AI_CA)=' "$home/.env"; then
  echo 'A gateway or settings already exist. Refusing to overwrite them.' >&2
  exit 1
fi
mkdir -m 700 "$home/ai"
mkdir -m 700 "$home/ai/"{gateway,state}
gateway=$home/ai/gateway
openssl req -x509 -newkey rsa:3072 -nodes -days 365 -subj /CN=ecom-ai-gateway \
  -addext 'subjectAltName=DNS:ecom-ai-gateway' -addext 'basicConstraints=critical,CA:FALSE' \
  -keyout "$gateway/key.pem" -out "$gateway/cert.pem" 2>/dev/null
cp "$gateway/cert.pem" "$home/ai/state/cert.pem"
client=$(openssl rand -hex 32)
management=$(openssl rand -hex 32)
cat > "$gateway/config.yaml" <<EOF
config-version: 8
server:
  port: 8317
  tls:
    enable: true
    cert: /state/cert.pem
    key: /state/key.pem
management:
  allow-remote: true
  disable-control-panel: true
  secret-key: "$management"
access:
  api-keys: ["$client"]
oauth:
  auth-dir: /state/auth
routing:
  force-model-prefix: true
EOF
cat >> "$home/.env" <<EOF

ECOM_AI_HOME=$home/ai
ECOM_AI_STATE=$home/ai/state
ECOM_AI_CA=/var/lib/ecom-ai/cert.pem
CLIPROXY_BASE_URL=https://ecom-ai-gateway:8317/v1
CLIPROXY_API_KEY=$client
CLIPROXY_MANAGEMENT_KEY=$management
EOF
printf 'Gateway files prepared. Start the ai profile before rolling out app.\n'
