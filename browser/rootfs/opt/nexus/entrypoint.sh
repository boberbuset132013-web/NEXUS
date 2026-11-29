#!/bin/bash
# NEXUS: entrypoint контейнера удалённого Chromium + KasmVNC.
set -u
log() { echo "[nexus] $*"; }

export HOME=${HOME:-/root}
mkdir -p "$HOME/.vnc" /opt/nexus/downloads /home/nexus/.config/chromium

mkdir -p /run/dbus
dbus-uuidgen --ensure
dbus-daemon --system --fork 2>/dev/null || log "dbus unavailable; continuing"

pulseaudio --system --disallow-exit --exit-idle-time=-1 --daemonize=yes 2>/dev/null \
  && log "PulseAudio started" \
  || log "PulseAudio unavailable; browser audio may not work"

# KasmVNC uses separate internal HTTP and WebSocket ports.
vncserver :1 \
  -geometry "${RESOLUTION:-1280x800}" \
  -depth 24 \
  -dpi 96 \
  -httpport 6901 \
  -websocketPort 5901 \
  -sslOnly 0 \
  -disableBasicAuth \
  > /var/log/nexus-vnc.log 2>&1 &
VNC_PID=$!

VNC_READY=0
for i in $(seq 1 90); do
  if timeout 1 bash -c "</dev/tcp/127.0.0.1/6901" 2>/dev/null \
    && timeout 1 bash -c "</dev/tcp/127.0.0.1/5901" 2>/dev/null; then
    log "KasmVNC HTTP and WebSocket are ready"
    VNC_READY=1
    break
  fi
  sleep 1
done
if [ "$VNC_READY" -ne 1 ]; then
  log "KasmVNC did not open its ports; last log lines:"
  tail -n 80 /var/log/nexus-vnc.log 2>/dev/null || true
  exit 1
fi

# One container port: HTTP -> KasmVNC 6901, WebSocket -> KasmVNC 5901.
nginx -t || exit 1
nginx -g "daemon off;" &
NGINX_PID=$!

GATEWAY_READY=0
for i in $(seq 1 30); do
  if timeout 1 bash -c "</dev/tcp/127.0.0.1/8080" 2>/dev/null; then
    log "NEXUS gateway is ready on port 8080"
    GATEWAY_READY=1
    break
  fi
  sleep 1
done
if [ "$GATEWAY_READY" -ne 1 ]; then
  log "Nginx gateway did not open port 8080"
  exit 1
fi

/opt/nexus/start-browser.sh &
CHROME_PID=$!
log "NEXUS browser container started"
wait "$CHROME_PID" "$VNC_PID" "$NGINX_PID"
EXIT_CODE=$?
log "Main process exited with code $EXIT_CODE"
exit "$EXIT_CODE"
