#!/usr/bin/env bash
# Cài Sys Monitor: icon menu + tự chạy khi đăng nhập.  Gỡ: ./install.sh remove
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
APPS="$HOME/.local/share/applications/sysmon-widget.desktop"
AUTO="$HOME/.config/autostart/sysmon-widget.desktop"

if [ "$1" = "remove" ]; then
  rm -f "$APPS" "$AUTO"; pkill -f "$DIR/sysmon.py" || true
  echo "Đã gỡ."; exit 0
fi

mkdir -p "$(dirname "$APPS")" "$(dirname "$AUTO")"
cat > "$APPS" <<EOF
[Desktop Entry]
Type=Application
Name=Sys Monitor
Comment=Ô theo dõi RAM / ổ cứng realtime
Exec=env GDK_BACKEND=x11 /usr/bin/python3 $DIR/sysmon.py
Icon=utilities-system-monitor
Terminal=false
Categories=System;Monitor;
EOF
cp "$APPS" "$AUTO"
echo "Đã cài: menu ứng dụng 'Sys Monitor' + tự chạy khi đăng nhập."
