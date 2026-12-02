# API автосервиса: памятка для фронтенда

Актуальный контракт для подключения React-приложения к backend. Маршруты и правила ниже сверены с HTTP-обработчиками; формальное описание типов и запросов находится в [openapi.yaml](openapi.yaml).

## 1. Подключение

- Локальный базовый URL: `http://localhost:8080/api/v1`.
- Проверка доступности: `GET http://localhost:8080/health` → `{"status":"ok"}`. Health возвращает `503`, если недоступна база данных.
- Локальный запуск из корня репозитория: `docker compose up -d --build`.
- В Compose CORS разрешён для **точного** origin `http://localhost:5173`. Для другого адреса фронтенда нужно изменить `CORS_ORIGIN` backend.
- Обычные запросы и ответы используют JSON и имена полей в `camelCase`. Для JSON-запросов передавайте `Content-Type: application/json`.
- Закрытые маршруты требуют `Authorization: Bearer <accessToken>`. Время действия токена — 8 часов. Маршрутов обновления токена и выхода на сервере нет: при `401` нужно повторно выполнить вход.
- ID пользователя, автомобиля, услуги, поста, записи, заказа, работы и вложения — положительные целые числа.
- Списки возвращаются **массивом**, без обёртки вида `{items: ...}`. Пустой список — `[]`.

Пример общего вызова:

```ts
const API_BASE = 'http://localhost:8080/api/v1';

const response = await fetch(`${API_BASE}/appointments`, {
  headers: { Authorization: `Bearer ${accessToken}` },
});

const data = await response.json();
if (!response.ok) throw new Error(data.error?.message ?? 'Ошибка запроса');
```

Локальная учётная запись администратора из `compose.yaml`: `admin@autoservice.local` / `admin12345`. Она предназначена только для разработки.

## 2. Роли и доступ

| Роль API | Что доступно |
| --- | --- |
| `client` | Собственные профиль, автомобили, записи и заказы; скачивание вложений своих заказов. |
| `master` | Все записи и заказы, подтверждение записей, управление заказами, назначение механиков, просмотр сотрудников и полного каталога. |
| `mechanic` | Заказы, где ему назначена хотя бы одна работа; изменение статуса **только своей** работы; скачивание вложений такого заказа. |
| `admin` | Возможности мастера, а также создание сотрудников и управление услугами. |

`GET /services` и `GET /availability` публичны. Регистрация всегда создаёт `client`; роль из тела регистрации не назначается. Права и принадлежность записей сервер проверяет сам.

## 3. Авторизация и профиль

| Метод и путь | Доступ | Тело запроса | Успех |
| --- | --- | --- | --- |
| `POST /auth/register` | Публичный | `{name, email, phone, password}` | `201 User` — токен **не** выдаётся. |
| `POST /auth/login` | Публичный | `{email, password}` | `200 {accessToken, tokenType: "Bearer", user}`. |
| `GET /me` | Любая роль | — | `200 User`. |
| `PATCH /me` | Любая роль | `{name, email, phone}` | `200 User`. Все три поля обязательны для обновления. |

```json
{
  "id": 12,
  "name": "Иван Петров",
  "email": "ivan@example.com",
  "phone": "+79991234567",
  "role": "client"
}
```

Для регистрации имя содержит 2–100 символов, пароль — от 8 до 72 байт, телефон — 10–15 цифр (допустимы `+`, пробелы, скобки и дефисы). Email должен быть корректным. Пароль никогда не возвращается. При занятом email сервер отвечает `409`.

После регистрации выполните `POST /auth/login`; после перезагрузки приложения можно проверить сохранённый токен запросом `GET /me`.

Пример успешного входа:

```json
{
  "accessToken": "<JWT>",
  "tokenType": "Bearer",
  "user": {
    "id": 12,
    "name": "Иван Петров",
    "email": "ivan@example.com",
    "phone": "+79991234567",
    "role": "client"
  }
}
```

## 4. Каталог услуг и свободное время

| Метод и путь | Доступ | Назначение |
| --- | --- | --- |
| `GET /services` | Публичный | Только доступные для записи услуги. |
| `GET /availability?date=YYYY-MM-DD&serviceId=1` | Публичный | Свободные пары «время + пост» на дату для выбранной услуги. |
| `GET /admin/services` | `master`, `admin` | Все услуги, в том числе скрытые. |
| `POST /services` | `admin` | Создать услугу. |
| `PATCH /services/{id}` | `admin` | Изменить услугу. |

Услуга (`Service`):

```json
{
  "id": 1,
  "name": "Диагностика",
  "description": "Проверка автомобиля",
  "price": 1500.00,
  "durationMinutes": 60,
  "isAvailable": true
}
```

Для `POST/PATCH /services` передавайте `name`, `description`, `price`, `durationMinutes`; `isAvailable` необязателен. `PATCH` здесь **не частичное обновление**: основные четыре поля нужно передавать целиком. Если при создании не указать `isAvailable`, услуга будет доступна. Цена положительная; длительность — 1–540 минут.

Ответ на `GET /availability`:

```json
{
  "date": "2027-01-15",
  "serviceId": 1,
  "slots": [
    {"time": "09:00", "bayId": 1},
    {"time": "09:00", "bayId": 2},
    {"time": "09:30", "bayId": 2}
  ]
}
```

Дата и отображаемое время слота трактуются в `Europe/Moscow`. Рабочий интервал — 09:00–18:00; новые слоты начинаются с шагом 30 минут. Услуга должна успеть закончиться до 18:00. Прошедшие слоты не возвращаются. Один `time` может встречаться несколько раз с разными `bayId`: сохраняйте выбранную **пару**. Перед бронированием заново проверяйте ответ сервера: слот может занять другой пользователь; конфликт даёт `409`.

## 5. Автомобили клиента

| Метод и путь | Доступ | Тело / ответ |
| --- | --- | --- |
| `GET /vehicles` | `client` | `200 Vehicle[]` — только свои автомобили. |
| `POST /vehicles` | `client` | `{brand, model, year, licensePlate}` → `201 Vehicle`. |
| `PATCH /vehicles/{id}` | `client` | Те же четыре поля → `200 Vehicle`; требуется передать их все. |

`Vehicle`:

```json
{"id": 3, "brand": "Toyota", "model": "Camry", "year": 2020, "licensePlate": "А123АА77"}
```

`brand`: 2–50 символов; `model`: 1–50; `licensePlate`: 5–20; `year`: от 1900 до следующего календарного года. Удаления автомобиля в API нет.

## 6. Записи на обслуживание

| Метод и путь | Доступ | Тело / результат |
| --- | --- | --- |
| `GET /appointments` | `client`, `master`, `admin` | `Appointment[]`. Клиент видит свои записи; сотрудники — все. |
| `POST /appointments` | `client` | `{vehicleId, serviceId, bayId, date, time, problemDescription}` → `201 Appointment`. |
| `POST /appointments/{id}/reschedule` | Клиент-владелец | `{date, time, bayId}` → `200 Appointment`. |
| `POST /appointments/{id}/cancel` | Клиент-владелец | Без тела → `200 Appointment`. |
| `PATCH /appointments/{id}/status` | `master`, `admin` | `{status: "confirmed"}` → `200 Appointment`. |

`GET /appointments` принимает необязательные `status=created|confirmed|cancelled` и `date=YYYY-MM-DD`. Фильтры можно сочетать. Порядок — от поздней даты записи к ранней; максимум 200 элементов, пагинации пока нет.

Пример создания записи:

```http
POST /api/v1/appointments
Authorization: Bearer <accessToken>
Content-Type: application/json

{"vehicleId":3,"serviceId":1,"bayId":2,"date":"2027-01-15","time":"09:30","problemDescription":"Посторонний шум при запуске двигателя"}
```

`problemDescription` — от 10 до 500 символов. `vehicleId` должен принадлежать текущему клиенту, `serviceId` — доступной услуге, `bayId` — активному посту. Дату, время и пост берите из `GET /availability`.

Поля `Appointment`: `id`, `clientId`, `clientName`, `clientEmail`, `clientPhone`, `vehicleId`, `vehicleName`, `licensePlate`, `serviceId`, `serviceName`, `bayId`, `date`, `time`, `startsAt`, `endsAt`, `problemDescription`, `status`. `date` (`YYYY-MM-DD`) и `time` (`HH:mm`) уже представлены в московском времени; `startsAt`/`endsAt` — строки даты-времени ISO 8601.

Пример ответа `Appointment`:

```json
{
  "id": 14,
  "clientId": 12,
  "clientName": "Иван Петров",
  "clientEmail": "ivan@example.com",
  "clientPhone": "+79991234567",
  "vehicleId": 3,
  "vehicleName": "Toyota Camry",
  "licensePlate": "А123АА77",
  "serviceId": 1,
  "serviceName": "Диагностика",
  "bayId": 2,
  "date": "2027-01-15",
  "time": "09:30",
  "startsAt": "2027-01-15T09:30:00+03:00",
  "endsAt": "2027-01-15T10:30:00+03:00",
  "problemDescription": "Посторонний шум при запуске двигателя",
  "status": "created"
}
```

Статусы записи: `created` → `confirmed`; `created`/`confirmed` → `cancelled` через отдельный маршрут отмены. Подтверждение возможно только из `created`. Клиент может переносить или отменять будущую запись, пока связанный заказ отсутствует либо остаётся в `created`. Отмена записи также отменяет такой заказ. Повторная отмена и запрещённый перенос дают `409`.

## 7. Заказы, работы и запчасти

| Метод и путь | Доступ | Тело / результат |
| --- | --- | --- |
| `GET /orders` | Все роли | `Order[]` с учётом роли. |
| `GET /orders/{id}` | Владелец, назначенный механик, мастер, администратор | `200 Order`. |
| `POST /orders` | `master`, `admin` | `{appointmentId}` → `201 Order`. |
| `POST /orders/{id}/works` | `master`, `admin` | `{name, quantity, unitPrice}` → `201 Order`. |
| `POST /orders/{id}/parts` | `master`, `admin` | `{name, quantity, unitPrice}` → `201 Order`. |
| `PATCH /orders/{id}/works/{workId}/assignee` | `master`, `admin` | `{mechanicId: 5}` или `{mechanicId: null}` → `200 Order`. |
| `PATCH /orders/{id}/works/{workId}/status` | **Назначенный механик** | `{status: "in_progress"}` или `{status: "completed"}` → `200 Order`. |
| `PATCH /orders/{id}/status` | `master`, `admin` | `{status: "in_progress" | "completed" | "cancelled"}` → `200 Order`. |

`GET /orders` принимает необязательные фильтры:

- `status=created|in_progress|completed|cancelled`;
- `date=YYYY-MM-DD` — дата записи на обслуживание, а не создания заказа;
- `q` — поиск по ID заказа, имени/email/телефону клиента и данным автомобиля;
- `mechanicId` — фильтр по назначенному механику для мастера и администратора.

Клиент видит свои заказы, механик — заказы с хотя бы одной назначенной ему работой, мастер и администратор — все. Сортировка по `createdAt` от новых к старым, максимум 100 заказов без пагинации. Каждый элемент списка уже содержит полную структуру `Order`.

Основные поля `Order`:

```json
{
  "id": 8,
  "appointmentId": 14,
  "clientId": 12,
  "clientName": "Иван Петров",
  "clientEmail": "ivan@example.com",
  "clientPhone": "+79991234567",
  "vehicleId": 3,
  "vehicleName": "Toyota Camry",
  "licensePlate": "А123АА77",
  "serviceName": "Диагностика",
  "problemDescription": "Посторонний шум при запуске двигателя",
  "appointmentAt": "2027-01-15T09:30:00+03:00",
  "status": "created",
  "createdAt": "2027-01-10T12:00:00+03:00",
  "works": [
    {"id": 4, "name": "Диагностика", "quantity": 1, "unitPrice": 1500.00, "mechanicId": null, "status": "pending", "isBaseService": true}
  ],
  "parts": [],
  "attachments": [],
  "worksTotal": 1500.00,
  "partsTotal": 0.00,
  "preliminaryTotal": 1500.00,
  "actualTotal": 1500.00
}
```

При создании заказа выбранная услуга автоматически становится первой позицией `works` с `isBaseService: true`. Её цену **не нужно добавлять ещё раз**. Один заказ соответствует одной записи; повторное создание вернёт `409`. Заказ можно создать для записи в `created` или `confirmed`, но не для отменённой.

Дополнительные работы и запчасти добавляются только пока заказ в `created`. `name` — 2–150 символов, `quantity` — целое от 1 до 1000, `unitPrice` — положительная цена. Позиции не имеют маршрутов редактирования и удаления.

Назначение или снятие механика разрешено для работы в `pending`, пока заказ в `created` или `in_progress`. Механик меняет статус **своей** работы только при заказе в `in_progress`: `pending` → `in_progress` → `completed`. Мастер и администратор не могут вызвать маршрут статуса работы от имени механика.

Статус заказа: `created` → `in_progress` → `completed`; отмена возможна из `created` или `in_progress`. Для завершения все работы должны иметь `completed`. Завершённый или отменённый заказ нельзя перевести в другой статус.

`worksTotal` — сумма работ, `partsTotal` — сумма запчастей, `preliminaryTotal` сейчас равен `worksTotal`, `actualTotal` равен сумме работ и запчастей. Это числовые значения в **рублях**, не строки и не копейки; точность — до двух знаков после запятой.

Коды статусов для русских подписей интерфейса:

| Сущность | Код API | Подпись |
| --- | --- | --- |
| Запись | `created` / `confirmed` / `cancelled` | Создана / Подтверждена / Отменена |
| Заказ | `created` / `in_progress` / `completed` / `cancelled` | Создан / В работе / Завершён / Отменён |
| Работа | `pending` / `in_progress` / `completed` | Ожидает / В работе / Завершена |

В запросах и фильтрах передавайте именно коды API, а не русские подписи.

## 8. Вложения заказа

| Метод и путь | Доступ | Результат |
| --- | --- | --- |
| `POST /orders/{id}/attachments` | `master`, `admin` | `multipart/form-data` с полем `file` → `201 Attachment`. |
| `GET /orders/{id}/attachments/{attachmentId}` | Владелец заказа, назначенный механик, мастер, администратор | Бинарный файл, `Content-Disposition: attachment`. |
| `DELETE /orders/{id}/attachments/{attachmentId}` | `master`, `admin` | `204` без тела. |

В `Order.attachments` содержатся метаданные `{id, name, mimeType, size, uploadedAt}`. Публичных URL объектов нет: файл нужно получать через защищённый `GET`.

```ts
const form = new FormData();
form.append('file', selectedFile);

await fetch(`${API_BASE}/orders/${orderId}/attachments`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${accessToken}` },
  body: form, // Content-Type браузер выставит сам вместе с boundary
});
```

Допускаются JPEG (`.jpg`, `.jpeg`), PNG (`.png`) и PDF (`.pdf`) размером от 1 байта до 10 МиБ. Сервер сверяет расширение с содержимым; максимум 10 вложений на заказ. Загружать и удалять файлы можно, пока заказ в `created` или `in_progress`; скачивать — при наличии права на заказ независимо от его статуса. Для скачивания через `fetch` читайте успешный ответ как `Blob`, а не JSON. Недоступное файловое хранилище даёт `503`.

## 9. Сотрудники и администрирование

| Метод и путь | Доступ | Тело / результат |
| --- | --- | --- |
| `GET /staff` | `master`, `admin` | `User[]` сотрудников. Необязательный фильтр `role=mechanic|master|admin`. |
| `POST /staff` | `admin` | `{name, email, phone, password, role}` → `201 User`. Роль обязательна и должна быть `mechanic`, `master` или `admin`. |

Для экрана назначения работ сначала получите механиков через `GET /staff?role=mechanic`, затем передайте выбранный `id` как `mechanicId`. Удаления сотрудников и смены их роли через API нет.

## 10. Ошибки и обработка на фронтенде

Все ошибки JSON имеют вид:

```json
{"error":{"code":"conflict","message":"Resource conflicts with existing data"}}
```

| HTTP | Типичная причина | Действие интерфейса |
| --- | --- | --- |
| `400` | Неверный JSON, ID или параметр фильтра. | Показать ошибку формы/параметра. |
| `401` | Нет токена, он истёк или неверны учётные данные. | Для защищённого запроса предложить повторный вход. |
| `403` | Недостаточно прав либо нет доступа к чужому заказу. | Скрыть действие и показать отказ при ответе сервера. |
| `404` | Сущность не найдена или недоступна по ID. | Вернуться к списку или показать «Не найдено». |
| `409` | Слот занят, запись/заказ изменились, повторное создание, запрещённый переход статуса. | Обновить данные и предложить повторить действие. |
| `422` | Поля не прошли проверку, недоступна услуга/пост/автомобиль. | Показать `error.message` рядом с формой. |
| `503` | Недоступна база (health) или файловое хранилище. | Показать временную ошибку. |

Проверяйте `response.ok` до разбора успешной модели. Для `204` тело отсутствует. `error.code` предназначен для логики интерфейса, `error.message` — серверное пояснение; русские пользовательские сообщения можно сопоставлять с кодами на фронте.

## 11. Последовательности для экранов

### Клиент: запись

1. `GET /services` → выбрать услугу.
2. `POST /auth/register` (если новый пользователь) → `POST /auth/login` → сохранить `accessToken` и `user`.
3. `GET /vehicles` → выбрать автомобиль; при необходимости `POST /vehicles`.
4. `GET /availability?date=...&serviceId=...` → выбрать `{time,bayId}`.
5. `POST /appointments` → показать полученный `Appointment`.
6. Личный кабинет: `GET /appointments`, `GET /orders`.

### Мастер: выполнение заказа

1. `GET /appointments` → при необходимости `PATCH /appointments/{id}/status`.
2. `POST /orders` с `appointmentId` → создать заказ.
3. Пока заказ в `created`: добавить работы и запчасти, назначить механиков из `GET /staff?role=mechanic`.
4. `PATCH /orders/{id}/status` со значением `in_progress`.
5. Механики переводят назначенные работы через `PATCH /orders/{id}/works/{workId}/status`.
6. После завершения всех работ мастер переводит заказ в `completed`.

## 12. Ограничения текущего API

- Нет refresh-токена, серверного logout и восстановления пароля.
- Нет пагинации: `GET /appointments` ограничен 200 записями, `GET /orders` — 100 заказами.
- Нет отдельных маршрутов получения записи по ID, списка постов, удаления автомобиля, изменения или удаления позиции заказа.
- Данные услуг и работ передаются числовыми ценами в рублях; перед отправкой не преобразуйте их в копейки.
- Полная спецификация полей, параметров и схем ответов: [openapi.yaml](openapi.yaml). Инструкция по запуску: [README.md](README.md).
