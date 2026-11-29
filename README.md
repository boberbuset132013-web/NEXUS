# NEXUS — удалённый браузер (прототип)

NEXUS запускает Chromium в отдельном Linux-контейнере. Пользователь управляет браузером через веб-интерфейс KasmVNC, а HTTP и WebSocket проходят через Cloudflare Worker.

## Состав

- `cloudflare/worker.js` — Worker и Durable Objects: создание сессий, проверка токена, проксирование HTTP/WebSocket.
- `browser/` — образ Chromium + KasmVNC; Nginx объединяет два порта KasmVNC в один порт 8080.
- `server/` — альтернативный локальный Node.js backend для своего Docker-хоста.
- `wrangler.jsonc` — Cloudflare Worker, Durable Objects и контейнерный образ.
- `docs/AUTH_SETUP.md` — настройка входа через Google/GitHub и администрирование подписок.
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

## Аккаунты и подписки

Добавлена регистрация/авторизация через Google и GitHub. Первый вход создаёт учётную запись автоматически. Вход защищён одноразовым OAuth state, а сессия аккаунта хранится в HttpOnly cookie. Пароли сторонних аккаунтов NEXUS не получает.

Профиль, тариф, статус, даты начала/окончания, возможности и покупки хранятся в SQLite Durable Object `SessionManager`. Первоначально аккаунт получает тариф Free. Назначение платных тарифов и фиксация покупок доступны только через защищённый серверный API с секретом `NEXUS_ADMIN_KEY`; платёжная система пока не подключена.

Для настройки OAuth см. [docs/AUTH_SETUP.md](docs/AUTH_SETUP.md). Нужно создать OAuth-приложения Google и GitHub и добавить их Client ID/Client Secret в Cloudflare Secrets. Пока эти секреты не добавлены, кнопки входа покажут сообщение о ненастроенном провайдере.

## Бесплатный тариф и ограничения

Хранилище Durable Objects с SQLite доступно на Workers Free с бесплатными суточными лимитами. Это позволяет хранить аккаунты и подписки без платного тарифа. См. официальные [лимиты Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/).

Удалённый браузер использует Cloudflare Containers. Эта часть не запускается на Workers Free, поэтому браузерный деплой остаётся отдельной нерешённой задачей. Не включай платный тариф ради текущего прототипа; сначала потребуется бесплатный вариант запуска Chromium.

## Локальный запуск

Требуются Docker и Docker Compose v2:

```bash
./scripts/build.sh
docker compose up -d server
```

Затем открой `http://localhost:8080`.

## Статус и ограничения

Исходники распакованы и конфигурация Worker подготовлена. Но полноценный браузер пока **не считается проверенным**, пока Cloudflare Build не завершится успешно и не будет проведён тест реальной браузерной сессии на компьютере и телефоне. Для сборки образа нужен Docker build в Workers Builds или локально.

Это прототип: авторизация и хранение подписок реализованы, но OAuth-провайдеры требуют первичной настройки секретов. Платежи не подключены, а запуск удалённого Chromium через бесплатную инфраструктуру ещё не решён. Не используй его для чувствительных данных. Удалённый браузер не гарантирует анонимность: аккаунты, cookies, browser fingerprint и введённые данные могут идентифицировать пользователя.
