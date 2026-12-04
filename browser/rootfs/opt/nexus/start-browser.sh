#!/bin/bash
# NEXUS: запуск Chromium в X-сессии KasmVNC.
# Никакого рабочего стола — только браузер во весь экран (обычный UI Chrome).

# Русская раскладка и локаль
export LANG=ru_RU.UTF-8
export XKB_DEFAULT_LAYOUT=ru,us
export XKB_DEFAULT_OPTIONS=grp:alt_shift_toggle

exec chromium \
  --no-sandbox \
  --no-first-run \
  --no-default-browser-check \
  --disable-session-crashed-bubble \
  --hide-crash-restore-bubble \
  --disable-infobars \
  --start-maximized \
  --use-angle=swiftshader \
  --enable-unsafe-swiftshader \
  --disable-background-networking \
  --disable-component-update \
  --disable-sync \
  --disable-domain-reliability \
  --disable-features=TranslateUI,MediaRouter,OptimizationHints \
  --load-extension=/opt/nexus/theme \
  --user-data-dir=/home/nexus/.config/chromium \
  --lang=ru \
  --accept-lang=ru \
  about:blank
