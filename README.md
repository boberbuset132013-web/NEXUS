# NEXUS — удалённый браузер (прототип)

NEXUS запускает Chromium в отдельном Linux-контейнере. Пользователь управляет браузером через веб-интерфейс KasmVNC, а HTTP и WebSocket проходят через Cloudflare Worker.

## Состав

- `cloudflare/worker.js` — Worker и Durable Objects: создание сессий, проверка токена, проксирование HTTP/WebSocket.
- `browser/` — образ Chromium + KasmVNC; Nginx объединяет два порта KasmVNC в один порт 8080.
- `server/` — альтернативный локальный Node.js backend для своего Docker-хоста.
- `wrangler.jsonc` — Cloudflare Worker, Durable Objects и контейнерный образ.
- `nexus.zip` — исходный ZIP, сохранён без изменения.
- `docs/CHECKLIST.md` — исходный чек-лист проверки.

## Подключение к текущему Worker

Проект настроен с именем Worker `nexus`, чтобы использовать адрес вида `https://nexus.<ваш-поддомен>.workers.dev`.

1. Открой Cloudflare Dashboard → **Workers & Pages** → существующий Worker **nexus** → **Settings → Builds**.
2. Нажми **Connect** и выбери GitHub-репозиторий `boberbuset132013-web/NEXUS`.
3. Выбери production-ветку `main` и корневую папку репозитория.
4. Оставь **Build command** пустым.
5. Укажи **Deploy command**: `npx wrangler deploy`.
6. Сохрани настройки и проверь успешный production Build после нового push в `main`.

Для production-ветки Cloudflare Workers Builds выполняет `wrangler deploy`: собирает Docker-образ из `browser/Dockerfile`, загружает его в Cloudflare Container Registry и разворачивает Worker. Не подменяй команду на `wrangler versions upload` — она не публикует новые контейнерные образы. Preview-ветки также не следует считать полноценным контейнерным деплоем.

## Оплата и лимиты

Cloudflare Containers требуют **Workers Paid**. Базовая цена плана — **$5 USD в месяц**, затем возможна дополнительная оплата за использование. В базовый объём Containers входят 25 GiB-hours памяти, 375 vCPU-minutes и 200 GB-hours диска. NEXUS использует `standard-1` (4 GiB RAM), так что только включённый объём памяти соответствует примерно 6,25 часа работы одного контейнера в месяц. Это не бесплатный и не безлимитный хостинг.

Не включай платный план, пока не согласен на эти расходы. Установи spending limit и следи за фактическим потреблением.

## Локальный запуск

Требуются Docker и Docker Compose v2:

```bash
./scripts/build.sh
docker compose up -d server
```

Затем открой `http://localhost:8080`.

## Статус и ограничения

Исходники распакованы и конфигурация Worker подготовлена. Но полноценный браузер пока **не считается проверенным**, пока Cloudflare Build не завершится успешно и не будет проведён тест реальной браузерной сессии на компьютере и телефоне. Для сборки образа нужен Docker build в Workers Builds или локально.

Это прототип: одна общая браузерная сессия, лимит времени, без учётных записей, платежей и собственного выбора IP/региона. Не используй его для чувствительных данных. Удалённый браузер не гарантирует анонимность: аккаунты, cookies, browser fingerprint и введённые данные могут идентифицировать пользователя.
