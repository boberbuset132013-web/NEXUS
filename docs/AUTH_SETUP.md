# NEXUS — настройка аккаунтов

В NEXUS добавлены регистрация и вход через Google и GitHub. Первый успешный вход автоматически создаёт аккаунт; повторный вход возвращает пользователя в ту же запись. Пароли Google/GitHub не запрашиваются и не сохраняются.

## 1. Адреса обратного вызова

В настройках OAuth-приложений укажи точные адреса:

- Google: `https://nexus.kykylakac.workers.dev/auth/google/callback`
- GitHub: `https://nexus.kykylakac.workers.dev/auth/github/callback`

Если позднее будет подключён собственный домен, адреса в OAuth-приложениях и домен Worker должны совпадать.

## 2. Создай OAuth-приложение Google

1. Открой Google Cloud Console → APIs & Services → Credentials.
2. Создай OAuth Client ID типа **Web application**.
3. В Authorized redirect URIs добавь Google callback выше.
4. Сохрани Client ID и Client Secret.

Для входа NEXUS запрашивает только базовые сведения профиля: OpenID, email и имя.

## 3. Создай OAuth-приложение GitHub

1. Открой GitHub → Settings → Developer settings → OAuth Apps.
2. Нажми New OAuth App.
3. Homepage URL: `https://nexus.kykylakac.workers.dev`.
4. Authorization callback URL: GitHub callback выше.
5. Создай приложение и сохрани Client ID и Client Secret.

GitHub используется только для подтверждения личности и получения профиля/email. Доступ к репозиториям и исходному коду NEXUS не запрашивается.

## 4. Добавь переменные в Cloudflare

Открой Cloudflare Dashboard → Workers & Pages → nexus → Settings → Variables and Secrets. Добавь следующие значения как Secrets:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GITHUB_CLIENT_ID`
- `GITHUB_CLIENT_SECRET`
- `NEXUS_ADMIN_KEY`

Для `NEXUS_ADMIN_KEY` создай собственную длинную случайную строку. Не публикуй её, не добавляй в GitHub и не вставляй в HTML/JavaScript сайта.

После добавления или изменения секретов выполни новый deploy Worker.

## 5. Как хранятся аккаунты и подписки

Данные хранятся на сервере в SQLite-хранилище уже подключённого Durable Object `SessionManager`, а не в Local Storage браузера. Это позволяет одному пользователю войти с другого устройства и увидеть ту же запись аккаунта.

Для каждого пользователя сохраняются:

- идентификатор провайдера и аккаунта;
- имя, email и аватар, если доступны;
- дата создания и последнего входа;
- тариф, статус, дата начала и дата окончания подписки;
- список возможностей тарифа;
- список покупок с датами приобретения и окончания.

Первый вход создаёт тариф Free без срока окончания. Вход через разные провайдеры создаёт отдельные записи даже при совпадающем email: автоматического объединения аккаунтов нет.

## 6. Ручное назначение подписки

Оплаты пока не подключены. Поэтому реальные покупки автоматически не появляются: администратор может назначить тариф и сохранить покупку через защищённый API. Сначала получи `id` пользователя из ответа `GET /api/account` после входа.

Пример для PowerShell (замени адрес, ключ и userId):

```powershell
$AdminKey = "ТВОЙ_NEXUS_ADMIN_KEY"
$UserId = "github:12345678"
$Start = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$End = [DateTimeOffset]::UtcNow.AddDays(30).ToUnixTimeMilliseconds()

$Body = @{
  userId = $UserId
  plan = "pro"
  status = "active"
  startedAt = $Start
  expiresAt = $End
  features = @("browser_access")
  purchases = @(
    @{
      id = "pro-30-days"
      title = "Подписка Pro на 30 дней"
      purchasedAt = $Start
      expiresAt = $End
    }
  )
} | ConvertTo-Json -Depth 8

Invoke-RestMethod -Method Post `
  -Uri "https://nexus.kykylakac.workers.dev/api/admin/subscription" `
  -Headers @{ "x-nexus-admin-key" = $AdminKey } `
  -ContentType "application/json" `
  -Body $Body
```

Допустимые значения тарифа: `free`, `pro`, `pro_plus`, `custom`. Статусы: `active`, `cancelled`, `expired`, `pending`. Даты передаются как Unix timestamp в миллисекундах. Чтобы убрать дату окончания, передай `expiresAt = $null`.

Не передавай секрет администратора пользователям и не помещай его в клиентский код.
