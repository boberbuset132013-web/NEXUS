#!/bin/bash
# NEXUS: точка входа контейнера удалённого браузера.
# Порядок: dbus -> необязательный PulseAudio -> KasmVNC -> Chromium.
log() { echo "[nexus] $*"; }

export HOME=${HOME:-/root}
mkdir -p "$HOME/.vnc" /opt/nexus/downloads /home/nexus/.config/chromium

# --- D-Bus (Chromium без него работает, но сыпет ошибками) ---
mkdir -p /run/dbus
dbus-uuidgen --ensure
dbus-daemon --system --fork 2>/dev/null || log "dbus-daemon не запустился, продолжаем без него"

# --- Звук по умолчанию выключен для экономии RAM/CPU ---
if [[ "${BROWSER_AUDIO_ENABLED:-false}" == "true" || "${BROWSER_AUDIO_ENABLED:-false}" == "1" ]]; then
  pulseaudio --system --disallow-exit --exit-idle-time=-1 --daemonize=yes 2>/dev/null \
    && log "PulseAudio запущен" \
    || log "PulseAudio НЕ запустился — продолжаем без звука"
else
  log "PulseAudio отключён (BROWSER_AUDIO_ENABLED=false)"
fi

# --- KasmVNC ---
# -disableBasicAuth: HTTP Basic Auth отключена осознанно — единственная точка
#   доступа к контейнеру это Node.js-прокси внутри docker-сети (см. README).
# -httpport 6901: веб-клиент и статика; WebSocket: /websockify на том же порту.
vncserver :1 \
  -geometry "${RESOLUTION}" \
  -depth 24 \
  -dpi 96 \
  -httpport 6901 \
  -websocketPort 5901 \
  -disableBasicAuth \
  > /var/log/nexus-vnc.log 2>&1 &
VNC_PID=$!

# Ждём, пока веб-порт KasmVNC начнёт слушать
for i in $(seq 1 60); do
  if timeout 1 bash -c "</dev/tcp/127.0.0.1/6901" 2>/dev/null; then
    log "KasmVNC готов на порту 6901"
    break
  fi
  sleep 1
done

# --- Chromium (наш браузер: политики + тема + стартовая страница NEXUS) ---
/opt/nexus/start-browser.sh &
CHROME_PID=$!

log "Контейнер запущен. Ожидание завершения процессов."
wait "$CHROME_PID" "$VNC_PID"
EXIT_CODE=$?
log "Основной процесс завершился с кодом $EXIT_CODE. Контейнер останавливается."
exit "$EXIT_CODE"
