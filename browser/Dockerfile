FROM debian:bookworm-slim

# Версия KasmVNC: https://github.com/kasmtech/KasmVNC/releases
ARG KASMVNC_VERSION=1.5.2
ARG TARGETARCH=amd64

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=ru_RU.UTF-8 \
    LC_ALL=ru_RU.UTF-8 \
    DISPLAY=:1 \
    RESOLUTION=1280x800

# Chromium из репозитория Debian (сборка без зависимости от Google),
# шрифты с кириллицей, dbus, pulseaudio (звук — экспериментально).
RUN apt-get update && apt-get install -y --no-install-recommends \
        wget \
        ca-certificates \
        locales \
        chromium \
        dbus-x11 \
        pulseaudio \
        nginx \
        fonts-liberation \
        fonts-noto-core \
        fonts-noto-cjk \
        fonts-noto-color-emoji \
    && sed -i 's/^# *ru_RU.UTF-8 UTF-8/ru_RU.UTF-8 UTF-8/' /etc/locale.gen \
    && locale-gen \
    && rm -f /etc/nginx/sites-enabled/default \
    && rm -rf /var/lib/apt/lists/*

# KasmVNC (веб-доступ к X-сессии по HTTP/WebSocket, порт 6901)
RUN wget -q "https://github.com/kasmtech/KasmVNC/releases/download/v${KASMVNC_VERSION}/kasmvncserver_debian_bookworm_${KASMVNC_VERSION}_${TARGETARCH}.deb" -O /tmp/kasmvnc.deb \
    && apt-get update \
    && apt-get install -y /tmp/kasmvnc.deb \
    && rm -f /tmp/kasmvnc.deb \
    && rm -rf /var/lib/apt/lists/*

COPY rootfs/ /

RUN chmod +x /opt/nexus/entrypoint.sh /opt/nexus/start-browser.sh \
    && mkdir -p /opt/nexus/downloads /home/nexus/.config/chromium

EXPOSE 8080
ENTRYPOINT ["/opt/nexus/entrypoint.sh"]
