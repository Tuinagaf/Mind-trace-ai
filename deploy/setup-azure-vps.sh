#!/usr/bin/env bash
# ==============================================================================
# Mind Trace AI — Azure Edu VPS Bootstrap Script (Ubuntu 24.04 LTS)
# Chạy với quyền sudo trên máy ảo Azure mới tạo:
#   sudo bash deploy/setup-azure-vps.sh mindtrace-ai.duckdns.org
# ==============================================================================
set -euo pipefail

APP_DOMAIN="${1:-mindtrace-ai.duckdns.org}"
APP_DIR="/opt/mindtrace"
DEPLOY_USER="deploy"

if [ "$(id -u)" -ne 0 ]; then
  echo "Vui lòng chạy script bằng sudo: sudo bash $0 <your-domain>"
  exit 1
fi

echo "==> [1/6] Cập nhật gói hệ thống & cài tiện ích cơ bản..."
apt-get update -y
apt-get install -y curl git ufw fail2ban ca-certificates gnupg openssl python3

echo "==> [2/6] Thiết lập Swap 2 GB (bảo vệ OOM cho VM Azure Edu 1-2 GB RAM)..."
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  if ! grep -q '/swapfile' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
fi
if ! grep -q '^vm.swappiness=' /etc/sysctl.conf; then
  echo 'vm.swappiness=20' >> /etc/sysctl.conf
fi
sysctl -w vm.swappiness=20 >/dev/null

# Bật TCP MTU probing & giới hạn TCP MSS=1360 chống lỗi PMTU Black Hole qua mạng PPPoE/4G (MTU 1492)
cat >/etc/sysctl.d/99-mindtrace-pmtu.conf <<'EOF'
net.ipv4.tcp_mtu_probing=1
net.ipv4.tcp_base_mss=1024
EOF
sysctl -p /etc/sysctl.d/99-mindtrace-pmtu.conf >/dev/null 2>&1 || true

IFACE="$(ip route show default | awk '/default/ {print $5; exit}')"
if [ -n "${IFACE}" ]; then
  ip link set dev "${IFACE}" mtu 1400 || true
fi
iptables -t mangle -C POSTROUTING -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1360 2>/dev/null || \
  iptables -t mangle -A POSTROUTING -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1360 || true
iptables -t mangle -C FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1360 2>/dev/null || \
  iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1360 || true

cat >/etc/systemd/system/mindtrace-pmtu.service <<'EOF'
[Unit]
Description=Set MTU 1400 and TCP MSS 1360 for PPPoE/4G PMTU safety
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/bin/sh -c 'IF=$(ip route show default | awk "/default/ {print \$5; exit}"); [ -n "$IF" ] && ip link set dev "$IF" mtu 1400; iptables -t mangle -C POSTROUTING -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1360 || iptables -t mangle -A POSTROUTING -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1360; iptables -t mangle -C FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1360 || iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1360'
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload >/dev/null 2>&1 || true
systemctl enable mindtrace-pmtu.service >/dev/null 2>&1 || true

echo "==> [3/6] Cấu hình tường lửa UFW (chỉ mở 22, 80, 443)..."
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "==> [4/6] Cài Docker Engine, Docker Compose v2 & giới hạn dung lượng log..."
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi

mkdir -p /etc/docker
cat >/etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
EOF
systemctl enable docker
systemctl restart docker

echo "==> [5/6] Tạo user '${DEPLOY_USER}' và thư mục ${APP_DIR}..."
if ! id -u "${DEPLOY_USER}" >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" "${DEPLOY_USER}"
fi
usermod -aG docker "${DEPLOY_USER}"
mkdir -p "${APP_DIR}/deploy" "${APP_DIR}/backups" "/home/${DEPLOY_USER}/.ssh"
chmod 700 "/home/${DEPLOY_USER}/.ssh"
touch "/home/${DEPLOY_USER}/.ssh/authorized_keys"
chmod 600 "/home/${DEPLOY_USER}/.ssh/authorized_keys"

# Tạo .env.prod mẫu kèm khóa ngẫu nhiên mạnh nếu chưa tồn tại
if [ ! -f "${APP_DIR}/.env.prod" ]; then
  PG_PASS="$(openssl rand -hex 20)"
  REDIS_PASS="$(openssl rand -hex 20)"
  SECRET_K="$(openssl rand -hex 32)"
  BLIND_K="$(openssl rand -hex 32)"
  AUDIT_K="$(openssl rand -hex 32)"
  COMM_K="$(openssl rand -hex 32)"
  ANALYT_K="$(openssl rand -hex 32)"
  CURSOR_K="$(openssl rand -hex 32)"
  FIELD_K="$(python3 -c 'import base64, os; print(base64.urlsafe_b64encode(os.urandom(32)).decode())')"

  cat >"${APP_DIR}/.env.prod" <<EOF
GITHUB_REPO_OWNER=tuinagaf
IMAGE_TAG=latest
APP_DOMAIN=${APP_DOMAIN}

ENV=production
AUTO_SEED_DEMO=false

PG_PASSWORD=${PG_PASS}
REDIS_PASSWORD=${REDIS_PASS}

SECRET_KEY=${SECRET_K}
FIELD_ENCRYPTION_KEY=${FIELD_K}
BLIND_INDEX_KEY=${BLIND_K}
AUDIT_HASH_KEY=${AUDIT_K}
COMMUNITY_HMAC_KEY=${COMM_K}
ANALYTICS_SECRET=${ANALYT_K}
CURSOR_SIGNING_KEY=${CURSOR_K}

BACKEND_CORS_ORIGINS=https://${APP_DOMAIN}
TRUSTED_PROXY_IPS=127.0.0.1,172.16.0.0/12,10.0.0.0/8

HOTLINES_VERIFIED=true
HOTLINES_VERIFIED_SOURCE=Bo_Y_Te_VN_115_111
HOTLINES_VERIFIED_ON=$(date +%F)

AI_PROVIDER=gemini
GEMINI_ENABLED=true
GEMINI_D04_APPROVED=true
GEMINI_MODEL=gemini-2.5-flash-lite
GEMINI_API_KEYS=REPLACE_WITH_YOUR_GEMINI_KEYS
AI_STRESS_SCORING_ENABLED=true

IMAGE_STORAGE=local
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
CLOUDINARY_FOLDER=AI_MIND_TRACE

SEPAY_WEBHOOK_API_KEY=
EOF
  chmod 600 "${APP_DIR}/.env.prod"
  echo "Đã sinh sẵn ${APP_DIR}/.env.prod với các khóa mật ngẫu nhiên! Nhớ cập nhật GEMINI_API_KEYS (và Cloudinary nếu dùng)."
fi

chown -R "${DEPLOY_USER}:${DEPLOY_USER}" "${APP_DIR}" "/home/${DEPLOY_USER}/.ssh"

echo "==> [6/6] Cài lịch backup PostgreSQL tự động hằng ngày lúc 03:00 (giữ 7 bản)..."
CRON_LINE="0 3 * * * cd ${APP_DIR} && docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T postgres pg_dump -U postgres mind_trace | gzip > ${APP_DIR}/backups/mind_trace_\$(date +\%F).sql.gz && find ${APP_DIR}/backups -name '*.sql.gz' -mtime +7 -delete"
( crontab -u "${DEPLOY_USER}" -l 2>/dev/null | grep -v "mind_trace_" ; echo "${CRON_LINE}" ) | crontab -u "${DEPLOY_USER}" -

echo ""
echo "=============================================================================="
echo "HOÀN TẤT SETUP AZURE VPS!"
echo "Các bước tiếp theo:"
echo "  1. Thêm SSH public key của GitHub Actions vào /home/${DEPLOY_USER}/.ssh/authorized_keys"
echo "  2. Mở ${APP_DIR}/.env.prod để điền GEMINI_API_KEYS (và Cloudinary nếu cần)"
echo "  3. Cấu hình GitHub Secrets: VPS_HOST, VPS_USER=${DEPLOY_USER}, VPS_SSH_KEY"
echo "  4. Merge PR vào main hoặc chạy tay workflow 'CD Deploy to Azure VPS' trên GitHub Actions!"
echo "=============================================================================="
