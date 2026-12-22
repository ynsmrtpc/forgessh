set -e
d=/var/lib/forgessh/ssh-guard
# Önceki denemeden doğrulanmamış ayar kaldıysa önce onu geri al.
if [ -f "$d/restore.sh" ]; then
  systemctl stop forgessh-ssh-rollback.timer 2>/dev/null || true
  sh "$d/restore.sh"
fi
rm -rf "$d"
mkdir -p "$d"
chmod 700 "$d"
cp -a /etc/ssh/sshd_config "$d/sshd_config"
mkdir -p /etc/ssh/sshd_config.d
cp -a /etc/ssh/sshd_config.d "$d/sshd_config.d"
if command -v ufw >/dev/null 2>&1; then
  cp -a /etc/ufw "$d/ufw"
  cp -a /etc/default/ufw "$d/default-ufw"
  if ufw status | grep -q '^Status: active'; then touch "$d/ufw-active"; fi
fi
cat > "$d/restart-ssh.sh" <<'RESTART'
set -e
mkdir -p /run/sshd
systemctl daemon-reload
if systemctl is-active --quiet ssh.socket; then
  systemctl restart ssh.socket
  systemctl try-restart ssh.service
else
  systemctl restart ssh.service
fi
RESTART
cat > "$d/restore.sh" <<'RESTORE'
d=/var/lib/forgessh/ssh-guard
cp -a "$d/sshd_config" /etc/ssh/sshd_config
rm -rf /etc/ssh/sshd_config.d
cp -a "$d/sshd_config.d" /etc/ssh/sshd_config.d
if [ -d "$d/ufw" ]; then
  if [ ! -f "$d/ufw-active" ]; then ufw --force disable; fi
  cp -a "$d/ufw/." /etc/ufw/
  cp -a "$d/default-ufw" /etc/default/ufw
  if [ -f "$d/ufw-active" ]; then ufw reload; fi
fi
sh "$d/restart-ssh.sh" && rm -rf "$d"
RESTORE
systemctl reset-failed forgessh-ssh-rollback.service 2>/dev/null || true
systemd-run --quiet --collect --unit=forgessh-ssh-rollback --on-active=300 /bin/sh "$d/restore.sh"
echo "Geri alma koruması kuruldu: yeni giriş 5 dakika içinde doğrulanmazsa eski ayarlar geri yüklenir."
