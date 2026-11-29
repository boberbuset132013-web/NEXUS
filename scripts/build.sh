#!/usr/bin/env bash
# Сборка обоих образов. Ошибки не скрываются — при падении сборки скрипт завершается.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "=== Сборка nexus-browser (Chromium + KasmVNC) ==="
docker build -t nexus-browser:latest ./browser

echo "=== Сборка nexus-server ==="
docker build -t nexus-server:latest ./server

echo "=== Готово. Запуск: docker compose up -d ==="
