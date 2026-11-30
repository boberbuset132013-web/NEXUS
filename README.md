# NEXUS — удалённый браузер в вебе (прототип v0.3)

Настоящий удалённый браузер: Chromium запускается в изолированном Docker-контейнере
на сервере, пользователь управляет им с компьютера или телефона через веб-страницу.
Это **не** сайт с адресной строкой и не «сайт в iframe» — видеопоток и ввод идут
через KasmVNC по WebSocket. (Iframe на странице сессии — лишь контейнер для
клиента KasmVNC, сам браузер исполняется в контейнере на сервере.)

Версия v0.3 включает: аккаунты Google/GitHub, тарифы Free/Pro/Pro+ без кредитов,
серверное хранение покупок в SQLite, рекламные места для Free/гостя, изоляцию
сессий по владельцу, отдельные Docker-сети на каждую сессию и обновлённый дизайн.

## Где что запускается (честно про инфраструктуру)

- **НЕ Cloudflare Workers.** Для NEXUS нужен Node.js-сервер с доступом к Docker
  (Worker не умеет поднимать контейнеры). Cloudflare используется как:
  DNS + Tunnel с поддомена на ваш сервер (при соблюдении бесплатных лимитов Cloudflare). Сайт «полностью на Cloudflare» работать не будет — это нормально и так задумано.
- **Ваш сервер** (локальный компьютер, дешёвый VPS или free tier Oracle):
  Docker + docker compose, два образа (`nexus-server`, `nexus-browser`).
- **SQLite** в volume `./data` — аккаунты, подписки, покупки, сессии.
- OAuth-клиенты Google/GitHub, Tunnel и SQLite не требуют отдельной оплаты. Сам хост для Docker должен быть постоянно доступен; бесплатный и надёжный вариант размещения не гарантируется.

## Архитектура

```text
ПК / телефон пользователя
   │ HTTPS + WSS
   ▼
Cloudflare Tunnel (публичный доступ) или localhost
   ▼
Node.js server (nexus-server, 8080)
   ├─ сайт, OAuth, аккаунты, подписки, SQLite
   ├─ POST /api/session — создание сессии
   ├─ /s/:id/* — HTTP/WebSocket-прокси с проверкой владельца
   └─ Docker API
        │
        ├─ основная сеть nexus-net
        │    └─ Cloudflared + server (server слушает только 172.30.0.2)
        │
        └─ отдельная сеть nexus-session-<id> для каждой сессии
             ├─ server (добавляется в сеть для доступа к VNC)
             └─ один контейнер Chromium + KasmVNC
```

Браузерные контейнеры не находятся в общей сети друг с другом. Сервер
подключается к каждой отдельной сети, но слушает HTTP API только на основном
интерфейсе. Публичный порт хоста привязан к `127.0.0.1`; наружу сайт публикуется
через Cloudflare Tunnel.

### Тарифы (единый источник истины — server/src/plans.js)

| | Free (гость и зарегистрированный) | Pro | Pro+ |
|---|---|---|---|
| Цена | 0 ₽ | 299 ₽/мес | 599 ₽/мес |
| Сессий одновременно | 1 | 2 | 4 |
| Длительность сессии | 30 мин | 4 часа | 8 часов |
| Разрешение | 1280×800 | 1600×900 | 1920×1080 |
| Реклама | есть | нет | нет |

Гость === Free: одинаковые возможности и лимиты, реклама у обоих. Регистрация
сама по себе преимуществ не даёт — она сохраняет покупки и подписку за аккаунтом.

### Честный статус оплаты

Реальной оплаты пока нет. В production `DEMO_PURCHASES` принудительно отключён:
кнопки платных тарифов показывают «Скоро», а API возвращает 503. Локальный
демо-режим можно включить только вне `NODE_ENV=production`, явно задав
`DEMO_PURCHASES=true`. Он не списывает деньги и не должен использоваться
как подтверждение настоящей покупки. Подключение платёжного провайдера
потребует отдельной интеграции и webhook-проверки.

## Перенос данных из старой Cloudflare-версии

Эта версия использует собственную SQLite-базу `./data/nexus.db`. Она не подключена
к прежнему Cloudflare Durable Object и не переносит старые аккаунты автоматически.
Перед переключением сохраните старую версию и экспортируйте данные отдельно.
Импорт без подтверждённого формата экспорта не выполняется, чтобы не повредить
аккаунты и не приписать покупки не тем пользователям.

## Запуск (локально)

Windows PowerShell:

```powershell
cd nexus
docker compose build browser server
docker compose up -d server
```

Linux/macOS:

```bash
cd nexus
bash scripts/build.sh
docker compose up -d server
```

Откройте http://localhost:8080 → «Открыть браузер» (первый запуск сессии до 1–2 минут).

## Публичный доступ: Cloudflare Tunnel на поддомен

1. Cloudflare Zero Trust → **Networks → Tunnels → Add a tunnel**.
2. Тип «Cloudflared», скопируйте токен из шага установки.
3. Маршрут: `nexus.ваш-домен.ru` → service `http://server:8080`.
4. `cp .env.example .env`, заполните `CF_TUNNEL_TOKEN`, `BASE_URL=https://nexus.ваш-домен.ru`, `SECURE_COOKIES=true`.
5. Настройте OAuth-клиенты (см. ниже) и выполните `docker compose up -d --build`.

### Секреты и переменные окружения

Список — в `.env.example`. Ключи берутся бесплатно:

- **Google**: console.cloud.google.com → APIs & Services → Credentials →
  Create OAuth client ID (Web). Redirect URI: `${BASE_URL}/auth/google/callback`.
- **GitHub**: github.com/settings/developers → OAuth Apps → New.
  Callback URL: `${BASE_URL}/auth/github/callback`.
- Важно: у Google приложение в статусе **Testing** допускает до 100 тестовых
  пользователей — для прототипа достаточно и бесплатно.

## Безопасность (что реализовано)

- Сессии аккаунтов: 256-бит токен в HttpOnly-cookie, в БД хранится sha256, TTL 30 дней, rolling.
- OAuth: state-параметр с одноразовостью и TTL 10 минут; секреты только в .env.
- Изоляция браузерных сессий: владелец (user_id или guest_id) проверяется на каждый
  HTTP-запрос и WebSocket-upgrade к `/s/:id/*`. Каждая сессия получает отдельную
  Docker bridge-сеть; к ней подключены только сервер и соответствующий браузер.
  Сервер слушает API только на основном интерфейсе, а HTTP-прокси удаляет
  cookies и authorization-заголовки перед отправкой запроса в браузерный контейнер.
  Секрет доступа не попадает в URL или JavaScript: в БД хранится только его SHA-256, а сам токен выдаётся в HttpOnly-cookie с Path конкретной сессии.
- К покупкам и профилю доступ строго по серверной сессии (`req.user`), подделать
  user_id с клиента нельзя.
- Rate limit применяется только к `POST /api/session` (`SESSION_RATE_LIMIT`/мин с IP), а не к ресурсам и WebSocket браузера.
- Браузерные контейнеры запускаются с `no-new-privileges`, без Linux capabilities и с ограничением числа процессов.
- `trust proxy` для корректного IP за Cloudflare.

Известные ограничения и обязательные меры до публичного запуска:
- Node.js-серверу нужен доступ к Docker API через `/var/run/docker.sock`. Компрометация
  сервера может дать контроль над Docker-хостом. Для публичного многопользовательского
  сервиса нужен ограниченный Docker API proxy и отдельный хост/VM.
- Chromium пока запускается с `--no-sandbox` внутри контейнера. Несмотря на отдельную
  сеть и сброшенные capabilities, это не равно полноценной песочнице.
- Нет CAPTCHA и защиты от массового создания аккаунтов.
- Нет настоящей оплаты и внешней рекламной сети; house ads не приносят доход.
- Обязательно провести реальный тест двух пользователей/контейнеров и проверку
  сетевой изоляции на целевом Docker-хосте. Не считать эти проверки пройденными
  только по статическому анализу.

## Проверка после развёртывания

`docs/CHECKLIST.md` — ручная приёмка браузера (пункты 3–7 исходного ТЗ + новые:
OAuth, восстановление подписки, изоляция чужих сессий). Автотест:
`node scripts/verify/check.mjs http://localhost:8080` (нужны `npm install playwright`,
`npx playwright install chromium`).

## Обновление на сервере

```bash
cd nexus
unzip -o nexus.zip -d /путь/к/проекту   # или git pull
./scripts/build.sh
docker compose up -d --build            # миграции БД не нужны (CREATE TABLE IF NOT EXISTS)
```

База в `./data` переживает обновления — аккаунты и покупки не пропадут.

## Известные ограничения

- **Анонимность не заявлена** (IP сессии = IP сервера, ванильный fingerprint Chromium).
- **Производительность**: без GPU, SwiftShader; видео может тормозить на телефоне.
  KasmVNC 1.5 умеет H.264 — на будущее.
- **Звук** — экспериментально (PulseAudio best effort).
- При падении Chromium контейнер завершается, сессия исчезает — создайте новую.
- Реклама — собственные заглушки (house ads), внешняя сеть не подключена.

## Структура проекта

```
nexus/
├─ docker-compose.yml          server + сборка браузера + cloudflared + volume БД
├─ .env.example                все переменные окружения и инструкции к ключам
├─ browser/                    образ nexus-browser (Chromium + KasmVNC + наш вид)
│  ├─ Dockerfile               Debian Bookworm + KasmVNC 1.5.2 + Chromium
│  └─ rootfs/                  entrypoint, политики Chromium, тема, стартовая страница
├─ server/                     образ nexus-server (Node.js 20)
│  ├─ src/
│  │  ├─ index.js              bootstrap, заголовки безопасности, маршруты
│  │  ├─ config.js             окружение
│  │  ├─ db.js                 SQLite: users, auth_sessions, oauth_states,
│  │  │                        subscriptions, purchases, browser_sessions
│  │  ├─ auth.js               OAuth Google/GitHub, /api/me, /auth/logout
│  │  ├─ billing.js            покупки/подписки (без реальной оплаты)
│  │  ├─ sessions.js           сессии Docker, изоляция, прокси HTTP/WS, TTL, reconcile
│  │  ├─ plans.js              тарифы Free/Pro/Pro+
│  │  └─ ratelimit.js          фиксированное окно на IP
│  └─ public/                  сайт: лендинг, тарифы, кабинет, оболочка сессии
├─ scripts/build.sh            сборка образов (ошибки не скрываются)
├─ scripts/verify/check.mjs    автотест Playwright
└─ docs/CHECKLIST.md           ручная приёмка
```
