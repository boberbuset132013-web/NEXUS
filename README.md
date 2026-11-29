# NEXUS — удалённый браузер

NEXUS запускает отдельный Chromium в Linux-контейнере. Картинка браузера и управление передаются через KasmVNC/WebSocket.

## Исходники

- `cloudflare/worker.js` — Worker и Durable Objects: создание сессий, доступ к браузерным контейнерам.
- `browser/` — Chromium + KasmVNC; Nginx объединяет HTTP и WebSocket на порту 8080.
- `server/` — локальный Node.js backend для собственного Docker-хоста.
- `docker-compose.yml` — локальная схема.
- `wrangler.jsonc` — Workers, Durable Objects и Containers.
- `nexus.zip` — исходный архив Kimi (сохранён как оригинал).
- `docs/CHECKLIST.md` — исходный чек-лист тестирования.

## Развёртывание на Workers

Проект настроен под Worker с именем `nexus` и адресом вида `https://nexus.<ваш-поддомен>.workers.dev`.

1. В Cloudflare откройте **Workers & Pages → nexus → Settings → Builds**.
2. Подключите репозиторий `boberbuset132013-web/NEXUS`, ветку `main`, корневую папку `/`.
3. Оставьте Build command пустым. В Deploy command укажите `npx wrangler deploy`.
4. Убедитесь, что включён Workers Paid, а Spending Limit установлен на приемлемый для вас уровень.
5. После push проверьте, что Workers Builds завершился успешно и Container image создан.
6. Проверьте `GET /api/health`, затем нажмите **Открыть браузер**.

Для Containers нужен Workers Paid: базовая стоимость — **$5 USD в месяц**, сверх включённых лимитов возможна дополнительная тарификация. У Cloudflare в базовый объём включено 25 GiB-hours памяти и 375 vCPU-minutes; NEXUS использует `standard-1` (4 GiB RAM), поэтому только включённый лимит памяти эквивалентен примерно 6,25 часа работы одного контейнера в месяц. Это не бесплатный безлимитный хостинг. Не включайте оплату, пока не готовы к расходам.

Для контейнеров при публикации используется `wrangler deploy`, а не `wrangler versions upload`.

## Локальный запуск

Требуются Docker и Docker Compose v2. Для локального Node backend:

```bash
./scripts/build.sh
docker compose up -d server
```

Затем откройте `http://localhost:8080`.

## Ограничения и статус проверки

Это прототип, а не production-сервис. Пока не проверены реальный запуск Docker-образа, контейнер Cloudflare, полноценный WebSocket, мобильное управление и работа со скачиваниями. Для финального подтверждения нужен успешный deploy и пробный запуск браузерной сессии.

NEXUS не гарантирует анонимность: сайты могут распознавать пользователя по входу в аккаунт, cookies, browser fingerprint и введённым данным. В прототипе нет учётных записей, платёжной системы, собственного выбора IP/региона или полноценной защиты от злоупотреблений.
