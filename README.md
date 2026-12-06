# MARKET X — Telegram Gaming Marketplace

Премиальный маркетплейс цифровых игровых товаров, скинов **CS2**, артефактов **Dota 2**, лицензионных ключей и DLC внутри **Telegram Mini App** с оплатой исключительно в **Telegram Stars (XTR)** и прозрачной комиссией площадки **2%**.

## Архитектура и стек

- **Дизайн-система**: *Industrial Loft + Brutalist Minimalism* (`#101010` Background, `#171717` Surface, `#202020` Card, `#333333` Border, `#F1F0EC` Primary Text, `#C7A77A` Brushed Bronze Accent).
- **Backend**: Node.js, Express, TypeScript (`server.ts`).
- **База данных**: PostgreSQL (Cloud SQL) + Drizzle ORM (`src/db/schema.ts`, `src/db/index.ts`, `src/db/repository.ts`) с 22 связанными таблицами, индексами и транзакционным финансовым журналом.
- **Telegram Bot API & Payments**: `grammY` (`src/bot/telegramBot.ts`) с поддержкой команд `/start`, `/shop`, `/profile`, `/seller`, `/orders`, `/support`, `/paysupport`, `/terms`, `/privacy`, проверкой `X-Telegram-Bot-Api-Secret-Token`, обработкой `pre_checkout_query`, `successful_payment` (валюта `XTR`) и возвратами через `refundStarPayment`.
- **Авторизация и безопасность**:
  - Криптографическая проверка подлинности `Telegram.WebApp.initData` по алгоритму `HMAC-SHA256("WebAppData", TELEGRAM_BOT_TOKEN)` с проверкой актуальности `auth_date` (`src/middleware/auth.ts`).
  - Поддержка Google OAuth (Firebase Auth) для веб-предпросмотра и администрирования.
  - Защита приватных цифровых товаров (`product_files`): секретные ключи, файлы и ссылки никогда не передаются в публичные API до подтверждения `successful_payment`.

## Основные модули

1. **Главная витрина и Каталог**: поиск, фильтрация по играм (`CS2`, `Dota 2`, `Rust`, `Digital`, `DLC`), категориям, диапазону цен в `XTR`, рейтингу продавца, сортировка и пагинация.
2. **Карточка товара**: галерея, технические характеристики, условия передачи, защита приватного контейнера, отзывы подтверждённых покупателей с ответами продавца, отправка жалоб.
3. **Кабинет продавца (`SELLER SYSTEM`)**:
   - `OVERVIEW`: просмотры, продажи, оплаченные заказы, выручка, комиссия 2%, расчётная доля 98%.
   - `MY PRODUCTS`: фильтр по статусам (`ACTIVE`, `DRAFT`, `PENDING_MODERATION`, `REJECTED`, `ARCHIVED`) и форма создания товара с предпросмотром.
   - `MY SALES`: история заказов покупателей.
   - `FINANCE & LEDGER`: неизменяемый финансовый журнал (`seller_ledger`) без имитации фиктивного банковского баланса (учитывает ограничения Telegram Stars на авто-сплит).
4. **Корзина, Заказы и Выдача цифровых товаров**:
   - Контроль правила «один заказ — один продавец».
   - Генерация защищённых ссылок на скачивание с ограничением времени действия (60 минут), проверкой прав покупателя и счётчиком скачиваний (`download_count`).
5. **Административная панель (`ADMIN PANEL`)**:
   - Доступна только пользователям с подтверждённой ролью `ADMIN`.
   - Разделы: `DASHBOARD`, `USERS`, `PRODUCTS` (модерация), `ORDERS` (возвраты `refundStarPayment`), `FINANCE`, `REPORTS` (жалобы), `SETTINGS`, `ADMIN LOGS`.

## Переменные окружения (`.env.example`)

Настройте секреты в панели **Settings → Secrets**:

- `TELEGRAM_BOT_TOKEN` — токен Telegram-бота от `@BotFather`.
- `TELEGRAM_WEBHOOK_SECRET` — секретный токен для заголовка `X-Telegram-Bot-Api-Secret-Token`.
- `ADMIN_PASSCODE` — мастер-пароль для подтверждения прав администратора (если не задан, при первом входе в раздел «Админ-панель» доступна форма первичной инициализации пароля).
- Подключение к PostgreSQL осуществляется автоматически через системные переменные `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`.

## Запуск и тестирование

```bash
# Запуск сервера разработки (Express + Vite на порту 3000)
npm run dev

# Запуск интеграционных тестов (авторизация, идемпотентность webhook, комиссия 2%, возвраты)
npm test

# Проверка типов и сборка
npm run lint
npm run build
```
