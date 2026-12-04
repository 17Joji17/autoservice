# API автосервиса: памятка для фронтенда

Актуальный контракт для подключения React-приложения к backend. Маршруты и правила ниже сверены с HTTP-обработчиками; формальное описание типов и запросов находится в [openapi.yaml](openapi.yaml).

## 0. Возможности API и интеграция frontend

Backend поддерживает разделы услуг, фотографии автомобилей, нормализацию марки/модели, перенос и постраничные списки; эти функции подключены в текущем frontend. Примеры ниже объясняют контракт для дальнейшей разработки. Запись также содержит `orderId` и `orderStatus`: используйте их для действий с заказом и управления записью независимо от загруженных страниц заказов.

| Возможность | Данные backend | Что сделать на frontend |
| --- | --- | --- |
| Разделы услуг | `ServiceCategory`, `Service.categoryId`, `Service.categoryName`. | Добавить управление разделами для администратора, выбор раздела в форме услуги и группировку каталога для клиента. |
| Фото автомобиля | `Vehicle.photoVersion`, защищённый `/vehicles/{id}/photo`. | Добавить необязательный выбор файла, предпросмотр, замену/удаление и получение фото как Blob. Без фото показывать иконку машины. |
| Нормализация названий | `POST/PATCH /vehicles` возвращают нормализованные `brand` и `model`. | Отображать ответ сервера и обновлять им локальные данные автомобиля. |
| Перенос записи | `GET /appointments/{id}/availability?date=...` с Bearer-токеном. | Заменить запрос доступности в форме переноса; см. раздел 6.1. |
| Полная история | `limit`, `offset` и заголовки продолжения у списков записей и заказов. | Загружать следующие страницы; см. раздел 7.1. Текущий frontend использует `usePaginatedList` и «Показать ещё». |
| Длина пароля | Минимум 8 символов Unicode, максимум 72 байта UTF-8. | Изменить проверку минимума и текст сообщения; см. раздел 3.1. |
| Сбой БД при проверке токена | `503 database_unavailable` вместо `401`. | Сохранять сеанс при `503` и разрешать повтор запроса. |

**Правило `categoryId` исправлено:** при `PATCH /services/{id}` отсутствие поля сохраняет текущий раздел, явный `null` снимает раздел, положительный ID переносит услугу. Старое переключение доступности больше не сбрасывает раздел. При создании отсутствие поля или `null` означает «Без раздела».

Для подготовки backend из корня проекта выполните:

```powershell
docker compose up -d --build
Invoke-RestMethod http://localhost:8080/health
```

При старте обновлённого backend автоматически применяются миграции [фото автомобилей](migrations/000002_vehicle_photos.up.sql) и [разделов услуг](migrations/000003_service_categories.up.sql). Первая оставляет фото прежних машин пустыми, вторая создаёт разделы «Диагностика», «Техническое обслуживание», «Ремонт», «Шиномонтаж», «Электрика». Существующие услуги остаются без раздела; администратор распределяет их вручную. ID разделов получайте через API, не фиксируйте их в коде.

В [типах frontend](../frontend/src/features/client/types.ts) нужны следующие модели. Поля `photoVersion`, `categoryId` и `categoryName` добавляются к существующим моделям, остальные поля сохраняются:

```ts
export type Vehicle = {
  id: number;
  brand: string;
  model: string;
  year: number;
  licensePlate: string;
  photoVersion: string | null;
};

export type Service = {
  id: number;
  name: string;
  description: string;
  price: number;
  durationMinutes: number;
  isAvailable?: boolean;
  categoryId: number | null;
  categoryName: string;
};

export type ServiceCategory = {
  id: number;
  name: string;
  description: string;
};
```

В [booking.ts](../frontend/src/api/booking.ts) замените `Omit<Vehicle, 'id'>` на явный набор входных полей. `photoVersion` возвращается сервером, а фотография отправляется отдельно:

```ts
export type VehicleInput = Pick<Vehicle, 'brand' | 'model' | 'year' | 'licensePlate'>;
```

Существующий [apiRequest](../frontend/src/api/client.ts) уже поддерживает Bearer-токен, `FormData`, `AbortSignal` и `responseType: 'blob'`. Для новых запросов достаточно использовать этот клиент; его общую обработку JSON менять не требуется.

## 1. Подключение

- Локальный базовый URL: `http://localhost:8080/api/v1`.
- Проверка доступности: `GET http://localhost:8080/health` → `{"status":"ok"}`. Health возвращает `503`, если недоступна база данных.
- Локальный запуск из корня репозитория: `docker compose up -d --build`.
- В текущем `compose.yaml` CORS разрешён для `http://localhost:5173` и `http://127.0.0.1:5173`. Запустите Vite из `frontend/` командой `npm run dev -- --port 5173 --strictPort` и откройте `http://localhost:5173`. В `CORS_ORIGIN` можно перечислить несколько точных источников через запятую. После изменения настройки пересоздайте backend. Адрес API может оставаться `http://localhost:8080/api/v1`.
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
| `client` | Собственные профиль, автомобили, записи и заказы; загрузка, просмотр и удаление фото своих автомобилей; скачивание вложений своих заказов. |
| `master` | Все записи и заказы, подтверждение записей, управление заказами, назначение механиков, просмотр сотрудников и полного каталога. |
| `mechanic` | Заказы, где ему назначена хотя бы одна работа; изменение статуса **только своей** работы; скачивание вложений такого заказа. |
| `admin` | Возможности мастера, а также создание сотрудников, управление услугами и разделами каталога. |

`GET /services`, `GET /service-categories` и `GET /availability` публичны. Регистрация всегда создаёт `client`; роль из тела регистрации не назначается. Права и принадлежность записей сервер проверяет сам. Маршруты фото автомобиля доступны только клиенту-владельцу: роли сотрудников, включая администратора, права на эти маршруты не дают.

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

Для регистрации имя содержит 2–100 символов, пароль — минимум 8 символов Unicode и максимум 72 байта UTF-8, телефон — 10–15 цифр (допустимы `+`, пробелы, скобки и дефисы). Email должен быть корректным. Пароль никогда не возвращается. При занятом email сервер отвечает `409`. Эти же правила пароля применяются при создании сотрудника. Вход не применяет новый минимум к ранее созданным паролям: существующие пользователи сохраняют возможность войти.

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

### 3.1. Символы и байты в проверках frontend

Backend считает длину обычных текстовых полей в кодовых точках Unicode (`len([]rune(value))`). На frontend эквивалент — `[...value].length`, а не `value.length` и не число байтов. Например, `Иван` — 4 символа и 8 байт UTF-8; `🚗` — 1 кодовая точка, 2 единицы JavaScript-строки и 4 байта. Составной emoji или буква с отдельным комбинируемым знаком могут содержать несколько кодовых точек: это не подсчёт визуальных знаков через `Intl.Segmenter`.

В существующем [registerSchema.ts](../frontend/src/features/auth/registerSchema.ts) замените проверку минимума пароля. Предел 72 байта остаётся из-за bcrypt; пароль не обрезать и не применять к нему `trim()`:

```ts
const characters = [...password].length;
const bytes = new TextEncoder().encode(password).length;
const valid = characters >= 8 && bytes <= 72;
```

Сообщения формы: «Используйте не менее 8 символов» и «Пароль не должен превышать 72 байта UTF-8». Четыре русские буквы больше не проходят проверку backend, даже если старая форма их разрешила: сервер вернёт `422 validation_error`.

Имена, услуги и описание проблемы в восстановленном frontend уже проверяются через `[...value].length`. Проверки [полей автомобиля](../frontend/src/features/client/vehicleSchema.ts) нужно привести к тому же правилу для символов вне основного диапазона Unicode. Формат JSON и имена полей при этом не меняются.

## 4. Каталог услуг и свободное время

| Метод и путь | Доступ | Назначение |
| --- | --- | --- |
| `GET /services` | Публичный | Только доступные для записи услуги. |
| `GET /service-categories` | Публичный | Все разделы каталога: `{id, name, description}[]`. |
| `POST /service-categories` | `admin` | Создать раздел: `{name, description?}`. |
| `PATCH /service-categories/{id}` | `admin` | Изменить название и описание раздела. |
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
  "isAvailable": true,
  "categoryId": 1,
  "categoryName": "Диагностика"
}
```

Для `POST/PATCH /services` передавайте `name`, `description`, `price`, `durationMinutes`; `isAvailable` необязателен. `PATCH` здесь **не частичное обновление**: основные четыре поля нужно передавать целиком. Если при создании не указать `isAvailable`, услуга будет доступна. Цена положительная; длительность — 1–540 минут.

Раздел услуги задаётся полем `categoryId`. При создании `null` или отсутствие поля означает «Без раздела». При изменении отсутствие поля сохраняет прежний раздел, `null` снимает раздел, положительный ID меняет раздел. Несуществующий идентификатор раздела отклоняется с `422 invalid_relation`; неположительный ID — с `422 validation_error`. `categoryName` возвращается сервером и обновляется при переименовании раздела.

### 4.1. Создание и редактирование разделов

```http
POST /api/v1/service-categories
Authorization: Bearer <adminToken>
Content-Type: application/json

{"name":"Диагностика двигателя","description":"Проверка двигателя и связанных систем"}
```

Успех — `201` и объект раздела:

```json
{"id":7,"name":"Диагностика двигателя","description":"Проверка двигателя и связанных систем"}
```

Для переименования используется `PATCH /service-categories/7` с телом `{name, description}`; успех — `200` и такой же объект. Название содержит 2–80 символов, описание — до 500. Дубли названий без учёта регистра дают `409 conflict`. Если при `PATCH` опустить `description`, сервер сохранит пустое описание, поэтому передавайте текущее значение, когда оно должно остаться прежним.

`GET /service-categories` возвращает массив всех разделов, включая пустые, в порядке названий. Удаления, скрытия и вложенных подразделов в API пока нет. Переименование не меняет `id` и связи с услугами.

Пример обновлённого `frontend/src/api/adminCatalog.ts` после добавления типов из §0:

```ts
import type { ServiceCategory } from '../features/client/types';
import type { CatalogService } from './booking';
import { apiRequest } from './client';

export type ServiceInput = Omit<CatalogService, 'id' | 'categoryName'>;
export type CategoryInput = Pick<ServiceCategory, 'name' | 'description'>;

export const adminCatalogApi = {
  list: (token: string, signal: AbortSignal) =>
    apiRequest<CatalogService[]>('/admin/services', { token, signal }),
  categories: (signal?: AbortSignal) =>
    apiRequest<ServiceCategory[]>('/service-categories', { signal }),
  createCategory: (token: string, body: CategoryInput) =>
    apiRequest<ServiceCategory>('/service-categories', { method: 'POST', token, body }),
  updateCategory: (token: string, id: number, body: CategoryInput) =>
    apiRequest<ServiceCategory>(`/service-categories/${id}`, { method: 'PATCH', token, body }),
  create: (token: string, body: ServiceInput) =>
    apiRequest<CatalogService>('/services', { method: 'POST', token, body }),
  update: (token: string, id: number, body: ServiceInput) =>
    apiRequest<CatalogService>(`/services/${id}`, { method: 'PATCH', token, body }),
};
```

### 4.2. Привязка услуг и группировка каталога

Создание услуги в разделе:

```json
{
  "name": "Компьютерная диагностика",
  "description": "Чтение кодов ошибок",
  "price": 2500,
  "durationMinutes": 60,
  "isAvailable": true,
  "categoryId": 7
}
```

Это тело отправляется в `POST /services`; успех — `201 Service`. Перемещение в другой раздел выполняется через `PATCH /services/{id}` с теми же полями и новым `categoryId`. Для снятия раздела передавайте `categoryId: null`. `categoryName` — только поле ответа: менять раздел по его названию нельзя.

При переключении доступности можно не передавать `categoryId`: backend сохранит текущий раздел. Если форма отправляет полный объект услуги, передавайте её фактический раздел; не подставляйте `null` для неизвестного значения. Для функции ниже `adminCatalogApi` и `ServiceInput` берутся из обновлённого модуля выше:

```ts
async function setServiceAvailability(token: string, service: ServiceInput & { id: number }) {
  return adminCatalogApi.update(token, service.id, {
    name: service.name,
    description: service.description,
    price: service.price,
    durationMinutes: service.durationMinutes,
    isAvailable: !service.isAvailable,
    categoryId: service.categoryId,
  });
}
```

Списки `/services` и `/admin/services` уже содержат `categoryId` и `categoryName`. Отдельного запроса услуг раздела и фильтра `categoryId` на сервере нет: группируйте полученный массив по ID на клиенте. `categoryId: null` объединяется в группу «Без раздела», которая не является записью в `service_categories`. Не используйте название как ключ группы.

```ts
import type { Service } from '../client/types';

export function groupServices(services: Service[]) {
  const groups = new Map<number | null, {
    id: number | null;
    name: string;
    services: Service[];
  }>();
  for (const service of services) {
    const id = service.categoryId;
    if (!groups.has(id)) {
      groups.set(id, { id, name: service.categoryName, services: [] });
    }
    groups.get(id)!.services.push(service);
  }
  return [...groups.values()];
}
```

Для клиента используйте публичный `/services`, чтобы не показывать скрытые услуги. Для администратора нужны `/admin/services` и полный список разделов. После изменения названия раздела обновляйте оба списка: разделы и услуги с их `categoryName`. Пустые группы можно показывать в админке и пропускать в клиентском выборе.

В восстановленной [HomePage](../frontend/src/pages/HomePage.tsx) есть `catalog.items.slice(0, 3)`. Уберите это ограничение для полного каталога и выводите группы на главной, в личном кабинете и в выборе услуги при записи. Раздел группирует услуги; в `POST /appointments` по-прежнему отправляется конкретный `serviceId`, а не `categoryId`.

### 4.3. Свободное время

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
| `POST /vehicles/{id}/photo` | Клиент-владелец | `multipart/form-data`, поле `file` → `200 Vehicle`. Добавляет или заменяет фото. |
| `GET /vehicles/{id}/photo` | Клиент-владелец | Фото JPEG/PNG. Требуется Bearer-токен; в браузере получать как Blob. |
| `DELETE /vehicles/{id}/photo` | Клиент-владелец | `200 Vehicle` с `photoVersion: null`. |

`Vehicle`:

```json
{"id": 3, "brand": "Toyota", "model": "Camry", "year": 2020, "licensePlate": "А123АА77", "photoVersion": null}
```

`brand`: 2–50 символов; `model`: 1–50; `licensePlate`: 5–20; `year`: от 1900 до следующего календарного года. Удаления автомобиля в API нет.

При создании и изменении автомобиля сервер убирает лишние пробелы и нормализует регистр марки и модели: `toyota` / `camry` → `Toyota` / `Camry`, `bmw` / `x5` → `BMW` / `X5`. Используется небольшой набор правил для известных сокращений и индексов моделей, а не полный автомобильный справочник. Год остаётся отдельным полем. Существующие записи нормализуются при следующем сохранении.

### 5.1. Использование нормализованного ответа

Например, `POST /vehicles` с телом ниже вернёт `brand: "Toyota"`, `model: "Camry"`, `year: 2020`:

```json
{"brand":"  toyota  ","model":"camry","year":2020,"licensePlate":"А123АА77"}
```

После `POST/PATCH` заменяйте автомобиль в состоянии и значениях формы объектом из ответа, а не копией отправленного тела. На frontend не нужно дополнительно менять регистр: это может испортить `BMW`, `MINI`, `RAV4`, `CX-5`, `i30` и другие обозначения. Ввод остаётся раздельным: марка, модель и числовой год. Backend не проверяет существование сочетания марки/модели/года и не предоставляет справочник или автодополнение.

### 5.2. Контракт фото автомобиля

Фото необязательно: JPEG или PNG до 5 МиБ и 40 мегапикселей, не более 12000 пикселей по каждой стороне. Сервер проверяет содержимое и права владельца. Фото хранится в закрытом S3-бакете; `photoVersion` меняется после замены, `null` означает отсутствие фото. Отдельная загрузка фото не влияет на сохранение основных данных автомобиля. При недоступности хранилища возвращается `503`; недопустимое фото даёт `422 invalid_photo`, старое фото сохраняется. Миграция `000002_vehicle_photos` применяется при старте обновлённого backend.

- У автомобиля одно фото. Новый `POST /vehicles/{id}/photo` заменяет прежнее.
- `photoVersion` — непрозрачная строка для определения изменения фото, не URL, имя файла или адрес S3. Не разбирайте её содержимое.
- Загрузка и удаление возвращают `200` с полным `Vehicle`. Удаление фото не использует `204`; успешный ответ нужно прочитать как JSON.
- После удаления `photoVersion: null`. Повторное удаление фото своего существующего автомобиля тоже возвращает `200 Vehicle` с `null`.
- `GET` без токена даёт `401`; роль сотрудника — `403`; чужой автомобиль или отсутствие фото при `GET` — `404`. При недоступности хранилища возможен `503`.
- Фото автомобиля и вложения заказа — разные функции: у них разные права, маршруты и лимиты. PDF допустим для вложения заказа, но не для фото автомобиля.

Добавьте модуль `frontend/src/api/vehiclePhotos.ts`:

```ts
import { apiRequest } from './client';
import type { Vehicle } from '../features/client/types';

export const vehiclePhotosApi = {
  upload(token: string, vehicleId: number, file: File) {
    const body = new FormData();
    body.append('file', file);
    return apiRequest<Vehicle>(`/vehicles/${vehicleId}/photo`, {
      method: 'POST', token, body,
    });
  },
  get: (token: string, vehicleId: number, signal?: AbortSignal) =>
    apiRequest(`/vehicles/${vehicleId}/photo`, {
      token, signal, responseType: 'blob',
    }),
  remove: (token: string, vehicleId: number) =>
    apiRequest<Vehicle>(`/vehicles/${vehicleId}/photo`, { method: 'DELETE', token }),
};
```

Для `FormData` не задавайте `Content-Type` вручную: браузер добавит multipart boundary. В JSON автомобиля не передавайте `File`, Base64 или `photoVersion` как изменение фото. Локальная проверка файла может ограничивать MIME и `file.size <= 5 * 1024 * 1024`; сервер дополнительно проверяет фактический формат и размеры изображения.

### 5.3. Отображение фото и иконки

Прямой `<img src="http://localhost:8080/api/v1/vehicles/3/photo">` не добавит Bearer-заголовок. Сначала получите Blob через API, затем создайте локальный URL. Пример хука для `frontend/src/features/client/useVehiclePhoto.ts`:

```ts
import { useEffect, useState } from 'react';
import { vehiclePhotosApi } from '../../api/vehiclePhotos';
import { useAuth } from '../../context/AuthContext';
import type { Vehicle } from './types';

export function useVehiclePhoto(vehicle: Vehicle) {
  const { withAuth } = useAuth();
  const { id, photoVersion } = vehicle;
  const key = `${id}/${photoVersion}`;
  const [image, setImage] = useState<{ key: string; url: string }>();

  useEffect(() => {
    if (!photoVersion) return;
    const controller = new AbortController();
    let url: string | undefined;
    withAuth((token) => vehiclePhotosApi.get(token, id, controller.signal)).then(
      (blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setImage({ key, url });
      },
      () => {
        // Пока фото недоступно, компонент показывает иконку машины.
      },
    );
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, photoVersion, key, withAuth]);

  return image?.key === key ? image.url : undefined;
}
```

При `photoVersion: null` запрос фото не нужен. Если хук ещё не вернул URL, показывайте иконку из существующего [Icon](../frontend/src/components/ui/Icon.tsx) с `name="car"`. Также переключайтесь на иконку при `img.onError`: браузер может не декодировать полученный файл. Для локального предпросмотра выбранного `File` используйте отдельный `URL.createObjectURL(file)` и освобождайте его при замене, отмене или закрытии формы.

Кеш фото, если он вводится на frontend, привязывайте как минимум к `{vehicleId, photoVersion}` и очищайте при выходе пользователя. После успешной замены или удаления обновите `Vehicle` во всех списках. Изменение `photoVersion` должно привести к повторной загрузке фото; `null` сразу возвращает иконку. Сетевой ответ фото имеет `Cache-Control: private, no-store`.

### 5.4. Сохранение машины с необязательным фото

Сохранение полей автомобиля и загрузка фото — две отдельные операции, общей транзакции между ними нет:

1. Отправьте поля в `POST /vehicles` или `PATCH /vehicles/{id}`.
2. Сразу сохраните возвращённый `Vehicle` и его `id` в локальном состоянии.
3. Если выбран файл, вызовите `POST /vehicles/{id}/photo` для этого ID и замените данные автомобиля ответом.
4. Если фото загрузить не удалось, автомобиль уже существует. Покажите отдельное сообщение о фото; повторяйте загрузку по сохранённому ID. Повторный `POST /vehicles` создаст лишний автомобиль.

Пример функции из отдельного модуля в `frontend/src/api/`:

```ts
import { bookingApi } from './booking';
import type { VehicleInput } from './booking';
import { vehiclePhotosApi } from './vehiclePhotos';

export async function saveVehicleWithPhoto(
  token: string,
  fields: VehicleInput,
  photo?: File,
  existingId?: number,
) {
  let vehicle = existingId === undefined
    ? await bookingApi.createVehicle(token, fields)
    : await bookingApi.updateVehicle(token, existingId, fields);

  try {
    if (photo) vehicle = await vehiclePhotosApi.upload(token, vehicle.id, photo);
    return { vehicle, photoError: null };
  } catch (photoError) {
    return { vehicle, photoError };
  }
}
```

Ошибка сохранения полей выходит из функции как исключение. Ошибка фото возвращается отдельно вместе с уже сохранённым автомобилем. Если запрос завершился сетевой ошибкой и результат загрузки неизвестен, обновите `GET /vehicles` перед повтором.

В форме редактирования различайте три состояния: фото не меняли, выбран новый `File`, пользователь выбрал «Убрать фото». В первом случае запрос фото не отправляется, во втором нужен `POST`, в третьем — `DELETE`. Отмена формы сама по себе не должна удалять сохранённое фото. Обычный `PATCH /vehicles/{id}` сохраняет существующее фото и возвращает прежний `photoVersion`.

## 6. Записи на обслуживание

| Метод и путь | Доступ | Тело / результат |
| --- | --- | --- |
| `GET /appointments` | `client`, `master`, `admin` | `Appointment[]`. Клиент видит свои записи; сотрудники — все. |
| `POST /appointments` | `client` | `{vehicleId, serviceId, bayId, date, time, problemDescription}` → `201 Appointment`. |
| `GET /appointments/{id}/availability?date=YYYY-MM-DD` | Клиент-владелец | `{date, serviceId, slots}` — доступность для переноса с исходной длительностью записи. |
| `POST /appointments/{id}/reschedule` | Клиент-владелец | `{date, time, bayId}` → `200 Appointment`. |
| `POST /appointments/{id}/cancel` | Клиент-владелец | Без тела → `200 Appointment`. |
| `PATCH /appointments/{id}/status` | `master`, `admin` | `{status: "confirmed"}` → `200 Appointment`. |

`GET /appointments` принимает необязательные `status=created|confirmed|cancelled`, `date=YYYY-MM-DD`, `q`, `mechanicId` (ID либо `unassigned`), `limit` и `offset`. Фильтры можно сочетать. Порядок — `startsAt DESC, id DESC`; по умолчанию 200 элементов на страницу. Как получать продолжение — в разделе 7.1.

Пример создания записи:

```http
POST /api/v1/appointments
Authorization: Bearer <accessToken>
Content-Type: application/json

{"vehicleId":3,"serviceId":1,"bayId":2,"date":"2027-01-15","time":"09:30","problemDescription":"Посторонний шум при запуске двигателя"}
```

`problemDescription` — от 10 до 500 символов. `vehicleId` должен принадлежать текущему клиенту, `serviceId` — доступной услуге, `bayId` — активному посту. Дату, время и пост берите из `GET /availability`.

Поля `Appointment`: `id`, `clientId`, `clientName`, `clientEmail`, `clientPhone`, `vehicleId`, `vehicleName`, `licensePlate`, `serviceId`, `serviceName`, `bayId`, `date`, `time`, `startsAt`, `endsAt`, `problemDescription`, `status`, `orderId`, `orderStatus`. `date` (`YYYY-MM-DD`) и `time` (`HH:mm`) уже представлены в московском времени; `startsAt`/`endsAt` — строки даты-времени ISO 8601.

`orderId: number | null` и `orderStatus: 'created' | 'in_progress' | 'completed' | 'cancelled' | null` возвращаются во всех ответах записи и не принимаются в теле создания/переноса. Оба равны `null`, пока заказ не создан. Кнопку создания заказа показывайте только при `orderId === null` и неотменённой записи; открывайте существующий заказ через `GET /orders/{orderId}`, даже если его нет на загруженных страницах. Перенос показывайте только для будущей неотменённой записи с `orderStatus === null` или `created`. Отмена доступна и после назначенного времени, если запись не отменена и заказ отсутствует либо остаётся в `created`: наступление времени не означает фактическое начало обслуживания. Сервер повторно проверяет правила при сохранении; после изменения заказа обновляйте список записей.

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
  "status": "created",
  "orderId": null,
  "orderStatus": null
}
```

Статусы записи: `created` → `confirmed`; `created`/`confirmed` → `cancelled` через маршрут отмены клиента либо при отмене заказа сотрудником. Подтверждение возможно только из `created`. Клиент может переносить будущую запись, пока связанный заказ отсутствует либо остаётся в `created`. Отменить такую неотменённую запись можно независимо от назначенного времени, до фактического начала заказа. Отмена записи также отменяет такой заказ. Отмена заказа отменяет связанную запись в той же транзакции и освобождает её слот. Миграция `000004_cancelled_order_appointments` исправляет старые активные записи при уже отменённых заказах; её откат не открывает записи заново. Повторная отмена и запрещённый перенос дают `409`.

### 6.1. Получение времени для переноса

Для новой записи используйте публичный `GET /availability?date=...&serviceId=...`. **Для переноса существующей записи используйте `GET /appointments/{id}/availability?date=...` с токеном клиента.**

Новый маршрут берёт длительность из сохранённой записи, а не из текущего каталога, и исключает саму переносимую запись из занятых интервалов. Поэтому можно выбрать время, пересекающееся с её прежним интервалом. Другие записи продолжают блокировать время. Изменение длительности или отключение услуги администратором не мешает перенести старую запись.

Формат успешного ответа совпадает с публичной доступностью: `{date, serviceId, slots: [{time, bayId}]}`. `serviceId` отправлять не нужно: сервер определяет его по записи. После выбора отправьте прежний `POST /appointments/{id}/reschedule` с `{date, time, bayId}`; сервер повторно проверяет возможность переноса и пересечения.

Пример метода для [bookingApi](../frontend/src/api/booking.ts):

```ts
const getRescheduleAvailability = (
  token: string,
  appointmentId: number,
  date: string,
  signal?: AbortSignal,
) => apiRequest<{ date: string; serviceId: number; slots: Slot[] }>(
  `/appointments/${appointmentId}/availability?${new URLSearchParams({ date })}`,
  { token, signal },
);
```

Подключите этот метод в [useBookingSlots](../frontend/src/features/client/useBookingSlots.ts) для [формы переноса](../frontend/src/features/client/RescheduleAppointmentForm.tsx), передавая ID записи и выполняя запрос через `withAuth`. В ключ запроса включайте ID записи, дату и текущий сеанс; старые запросы отменяйте при изменении выбора. Создание новой записи продолжает использовать публичный метод.

Ошибки: `400 invalid_request` — неверная дата; `401` — требуется вход; `403` — роль сотрудника; `404 not_found` — запись отсутствует или принадлежит другому клиенту; `409 not_reschedulable` — запись отменена, уже началась либо связанный заказ вышел из `created`. При `409` обновите записи и заказы, при конфликте сохранения заново запросите слоты. Предварительный список слотов не резервирует время.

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

Клиент видит свои заказы, механик — заказы с хотя бы одной назначенной ему работой, мастер и администратор — все. Сортировка — `createdAt DESC, id DESC`, по умолчанию 100 заказов на страницу. Для продолжения доступны `limit` и `offset` (раздел 7.1). Каждый элемент списка уже содержит полную структуру `Order`; дополнительные запросы деталей для заполнения строки не нужны. Backend загружает страницу четырьмя SQL-запросами независимо от числа заказов, плюс проверка токена.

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

Дополнительные работы и запчасти добавляются, пока заказ в `created` или `in_progress`. `name` — 2–150 символов, `quantity` — целое от 1 до 1000, `unitPrice` — положительная цена. Позиции не имеют маршрутов редактирования и удаления.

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

### 7.1. Пагинация записей и заказов

Оба списка сохраняют прежний формат тела — массив `Appointment[]` или `Order[]`. Обёртки `{items, total}` нет. Старые запросы без параметров работают и возвращают первую страницу.

| Параметр/заголовок | Значение |
| --- | --- |
| Query `limit` | Целое от 1 до 200; по умолчанию 200 для записей и 100 для заказов. |
| Query `offset` | Целое от 0 до 2147483647; по умолчанию 0. |
| Response `X-Page-Limit` | Применённый размер страницы. |
| Response `X-Page-Offset` | Применённое смещение. |
| Response `X-Has-More` | Строка `true` или `false`: есть ли следующая страница. |
| Response `X-Next-Offset` | Смещение следующей страницы; отсутствует, когда продолжения нет. |

Заголовки доступны браузеру через `Access-Control-Expose-Headers` для разрешённого CORS origin. Неверные, пустые или повторяющиеся параметры пагинации дают `400 invalid_pagination`. Смещение за концом списка даёт `200 []` и `X-Has-More: false`. Правила доступа и фильтры применяются к каждой странице. Общего количества записей сервер не возвращает.

Примеры: `GET /orders?status=completed&limit=50&offset=0`, затем тот же запрос с `offset` из `X-Next-Offset`; `GET /appointments?date=2027-01-15&limit=50&offset=0`. Сохраняйте фильтры при переходах. При смене фильтров и после изменений данных начинайте с `offset=0`. Второй ключ сортировки `id` обеспечивает определённый порядок при одинаковых датах; offset-пагинация не фиксирует снимок списка при параллельных изменениях.

Существующий `apiRequest` возвращает только тело. Для постраничного экрана понадобится доступ к заголовкам: расширьте клиент либо добавьте такой отдельный метод. `API_BASE` — тот же базовый URL из настроек приложения, `ApiError` импортируется из `api/client`:

```ts
type Page<T> = { items: T[]; nextOffset: number | null };

async function fetchPage<T>(
  path: '/appointments' | '/orders',
  token: string,
  query: URLSearchParams,
  signal?: AbortSignal,
): Promise<Page<T>> {
  const response = await fetch(`${API_BASE}${path}?${query}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new ApiError(response.status, data.error?.code ?? 'http_error',
      data.error?.message ?? 'Ошибка загрузки списка');
  }
  if (!Array.isArray(data)) throw new Error('Ожидался массив');
  const more = response.headers.get('X-Has-More');
  const rawNext = response.headers.get('X-Next-Offset');
  if (more !== 'true' && more !== 'false') throw new Error('Нет заголовка пагинации');
  const nextOffset = more === 'true' && rawNext !== null ? Number(rawNext) : null;
  if (more === 'true' && (nextOffset === null || !Number.isSafeInteger(nextOffset)
      || nextOffset <= Number(query.get('offset') ?? 0))) {
    throw new Error('Некорректное продолжение списка');
  }
  return { items: data as T[], nextOffset };
}
```

Вызовите метод через `withAuth`, например с `new URLSearchParams({ limit: '50', offset: '0' })`, и продолжайте, пока `nextOffset !== null`; не считайте первую страницу всей историей. В текущем frontend `apiRequest` уже поддерживает `json-with-headers`, а `fetchPage` и `usePaginatedList` обеспечивают загрузку следующих страниц. Отменяйте запросы при смене фильтра/пользователя.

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

Допускаются JPEG (`.jpg`, `.jpeg`), PNG (`.png`) и PDF (`.pdf`) размером от 1 байта до 10 МиБ. Сервер сверяет расширение с содержимым; максимум 10 вложений на заказ. Загружать файлы можно, пока заказ в `created` или `in_progress`. Мастер и администратор могут удалить ошибочное вложение в любом статусе заказа. Скачивание доступно по праву на заказ независимо от его статуса. Для скачивания через `fetch` читайте успешный ответ как `Blob`, а не JSON. Недоступное файловое хранилище даёт `503`.

## 9. Сотрудники и администрирование

| Метод и путь | Доступ | Тело / результат |
| --- | --- | --- |
| `GET /staff` | `master`, `admin` | `User[]` сотрудников. Необязательный фильтр `role=mechanic|master|admin|manager`. |
| `POST /staff` | `admin` | `{name, email, phone, password, role}` → `201 User`. Роль обязательна: `mechanic`, `master`, `admin` или `manager`. |

Для экрана назначения работ сначала получите механиков через `GET /staff?role=mechanic`, затем передайте выбранный `id` как `mechanicId`. Данные, роль и доступ изменяются через `PATCH /staff/{id}` (см. раздел 13). Физического удаления сотрудников нет, чтобы сохранялась история работ.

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
| `503` | Недоступна база при проверке токена/health или файловое хранилище. | Сохранить сеанс, показать временную ошибку и разрешить повтор запроса. |

Проверяйте `response.ok` до разбора успешной модели. Для `204` тело отсутствует. `error.code` предназначен для логики интерфейса, `error.message` — серверное пояснение; русские пользовательские сообщения можно сопоставлять с кодами на фронте. При проверке Bearer-токена отсутствующий пользователь по-прежнему даёт `401`, а сбой запроса к БД — `503 database_unavailable`. Выход из сеанса выполняйте при `401`, не при `503`.

Для новых функций учитывайте контекст ошибки: `409 conflict` при сохранении раздела означает занятое название, `422 invalid_relation` у услуги — несуществующий раздел, `422 invalid_photo` — недопустимое фото. Не переводите любой `409` как «Эта электронная почта уже используется»: в восстановленном `apiErrorMessage` это сообщение нужно ограничить регистрацией/изменением email. При `404` загрузки фото показывайте иконку автомобиля; остальные ошибки загрузки допускают повторную попытку.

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
3. Пока заказ в `created` или `in_progress`: добавить работы и запчасти, назначить механиков из `GET /staff?role=mechanic`.
4. `PATCH /orders/{id}/status` со значением `in_progress`.
5. Механики переводят назначенные работы через `PATCH /orders/{id}/works/{workId}/status`.
6. После завершения всех работ мастер переводит заказ в `completed`.

### Обновление данных после изменений

Текущий frontend обновляет связанные списки после своих изменений. Уведомления о действиях других пользователей опрашиваются каждые 15 секунд; WebSocket/SSE не используются. После успешного запроса заменяйте объект ответом сервера и повторно загружайте связанные списки:

| Изменение | Какие данные обновить |
| --- | --- |
| Создание/переименование раздела | Разделы; после переименования также каталоги услуг, содержащие `categoryName`. |
| Создание/изменение услуги | Публичный и административный каталоги. При PATCH отсутствие `categoryId` сохраняет раздел, явный `null` снимает его. |
| Создание/изменение автомобиля | Список автомобилей; видимые записи и заказы, если в них отображается изменённое название. |
| Загрузка/удаление фото | Заменить автомобиль ответом сервера; обновить Blob URL по новому `photoVersion`, освободить старый URL. |
| Создание/перенос/отмена записи | Записи и свободное время; после отмены также заказы, поскольку связанный заказ в `created` отменяется вместе с записью. |
| Изменение заказа или его работ | Список заказов и открытые детали заказа. |

Для изменений от другого пользователя можно повторять загрузку при возврате фокуса на вкладку либо опрашивать сервер, пока экран видим. Отменяйте устаревшие запросы через `AbortController`, чтобы поздний ответ не затёр актуальные данные. Фоновая загрузка не должна сбрасывать введённую форму.

## 12. Ограничения текущего API

- Нет refresh-токена, серверного logout и восстановления пароля.
- Списки записей и заказов постраничные: до 200 элементов за запрос, продолжение через `offset`; общего количества и курсорной пагинации нет.
- Нет отдельных маршрутов получения записи по ID, списка постов, удаления автомобиля, изменения или удаления позиции заказа.
- Данные услуг и работ передаются числовыми ценами в рублях; перед отправкой не преобразуйте их в копейки.
- Полная спецификация полей, параметров и схем ответов: [openapi.yaml](openapi.yaml). Инструкция по запуску: [README.md](README.md).

## 13. Проверка интеграции новых функций

1. Создать автомобиль с `toyota` / `camry` и отдельным числовым годом: в карточке должны появиться `Toyota` / `Camry` из ответа сервера. Без фото отображается иконка.
2. Под администратором создать и переименовать раздел. Дубликат названия с другим регистром должен дать понятную ошибку; клиент не должен видеть кнопки управления разделами.
3. Создать услугу в разделе, затем изменить цену и переключить доступность: `categoryId` должен сохраниться. Старые услуги с `null` отображаются в «Без раздела».
4. Проверить каталог с количеством услуг больше трёх: все доступные услуги отображаются в своих разделах, недоступные остаются только в административном каталоге.
5. Загрузить JPEG/PNG, перезагрузить страницу, заменить фото и удалить его. После удаления приходит `200 Vehicle` с `photoVersion: null`, а карточка снова показывает иконку.
6. Проверить отклонение PDF, пустого файла и фото больше 5 МиБ. Не путать ограничения фото автомобиля с вложениями заказа. Отклонённая замена не должна убирать прежнее фото.
7. Проверить отсутствие доступа к фото без токена и под другим пользователем. После выхода очищать Blob URL и пользовательский кеш фотографий.
8. При ошибке загрузки фото после успешного создания машины оставить сохранённый автомобиль в списке. Повторять только загрузку фото по его ID, чтобы не создавать дубликаты.
9. Проверить обновление связанных списков после изменений и при возвращении на вкладку: новые названия, статусы и фото должны появляться без ручной перезагрузки страницы.
10. Изменить длительность услуги или отключить её после создания записи. Форма переноса должна получать слоты через `/appointments/{id}/availability`, сохранять исходную длительность и позволять выбрать время с пересечением собственного прежнего интервала.
11. Проверить историю с более чем 200 записями и 100 заказами, переходы с фильтрами и пустую последнюю страницу. Все данные доступны через продолжение, чужие записи не появляются ни на одной странице.
12. Проверить пароли `Иван` (отказ), `пароль12` (успех), 36 русских букв (72 байта, успех), 37 русских букв (74 байта, отказ). При `503 database_unavailable` сеанс и введённая форма сохраняются.


## 13. Склад, статистика, уведомления и управление сотрудниками

Функции включены миграцией `000005_requirements`, которая автоматически применяется при запуске backend. Старые позиции запчастей остаются внешними покупками (`inventoryPartId` отсутствует), складские остатки по ним не создаются. Старые завершённые заказы получают `completed_at` из `updated_at`; это приближение для исторической статистики. Уведомления создаются для новых операций после миграции.

### 13.1. Список записей и доступные действия

`GET /appointments` принимает `status`, `date`, `q`, `mechanicId`, `limit`, `offset`. Поиск `q` выполняется на сервере по имени, email, телефону, марке/модели и госномеру. `mechanicId` — положительный ID либо строка `unassigned`; последний вариант выбирает записи без назначенных работ, включая записи без заказа. Клиенту фильтр исполнителя не применяется. `GET /orders` также принимает `mechanicId=unassigned`. Передавайте фильтры с каждым запросом страницы; после их изменения начинайте с `offset=0`.

На frontend отдельно используйте `canManageAppointment` для переноса и `canCancelAppointment` для отмены. Отмена допустима после назначенного времени, пока фактически не начат заказ. При заказе `in_progress`, `completed` или `cancelled` клиент не может отменить запись.

### 13.2. Склад

Доступ: `master` и `admin`. В интерфейсе — `/inventory`.

| Запрос | Тело / результат |
| --- | --- |
| `GET /inventory` | `StockPart[]` всех складских позиций. |
| `POST /inventory` | `{name, sku, quantity, unitPrice}` → `201 StockPart`. |
| `POST /inventory/{id}/movements` | `{quantity, note}` → `200 StockPart`; количество — изменение остатка, например `5` (приход) или `-2` (списание). |
| `GET /inventory/{id}/movements?limit=50&offset=0` | `StockMovement[]` и обычные заголовки пагинации. |
| `POST /orders/{id}/parts` | `{inventoryPartId, quantity}` → `201 Order`; сервер берёт название и цену со склада и атомарно списывает количество. |

Название — 2–150 символов, артикул — 1–80, артикулы уникальны без учёта регистра. При создании остаток — целое 0–1 000 000 000, цена — 0,01–10 000 000 ₽. Движение — ненулевое целое от −1 000 000 до 1 000 000, причина — 2–500 символов. Отрицательный остаток запрещён, при нехватке — `409 insufficient_stock`. Одновременные списания защищены блокировками БД. Количество детали в заказе — 1–1000.

Для деталей, приобретённых вне склада, остаётся прежнее тело `{name, quantity, unitPrice}`; такое добавление не меняет склад. `inventoryPartId` в ответе присутствует только у складской детали. Название и цена заказа фиксируются при списании. Отмена заказа или связанной записи возвращает складские детали ровно один раз и записывает движение возврата. Завершение заказа не вызывает повторного списания.

```ts
export type StockPart = {
  id: number;
  name: string;
  sku: string;
  quantity: number;
  unitPrice: number;
};
export type StockMovement = {
  id: number;
  quantity: number;
  note: string;
  orderId: number | null;
  createdAt: string;
};
```

### 13.3. Статистика

Новая роль — `manager` (руководитель). Администратор создаёт её через `POST /staff`. Руководителю доступны свой профиль и статистика; права администратора или мастера ему не выдаются. `admin` также видит статистику. Экран — `/reports`.

`GET /reports?from=2026-12-01&to=2026-12-31` возвращает объект:

```ts
export type Report = {
  appointments: number;
  orders: number;
  completedOrders: number;
  revenue: number;
  popularServices: { serviceId: number; name: string; orders: number }[];
  employees: {
    id: number;
    name: string;
    pending: number;
    inProgress: number;
    completed: number;
  }[];
};
```

Обе даты обязательны, конец включителен, границы трактуются по `Europe/Moscow`; обратный период даёт `422`. Записи считаются по дате обслуживания, заказы и популярность услуг — по дате создания заказа. Завершённые заказы и выручка считаются по фактической дате завершения. Выручка — стоимость выполненных работ и использованных деталей завершённых заказов, а не учёт платежей. Популярность исключает отменённые заказы, возвращается топ-20 услуг. Загрузка — количество назначенных работ каждого статуса в неотменённых заказах, созданных за период. Разделы отчёта читаются из единого снимка БД.

### 13.4. Уведомления

Канал — личный кабинет клиента. Экран `/notifications`, ссылка и сообщение о новых уведомлениях доступны в кабинете. Новые данные запрашиваются через TanStack Query каждые 15 секунд, пока вкладка активна; при возврате фокуса данные обновляются. Email/SMS не отправляются.

| Запрос | Результат |
| --- | --- |
| `GET /notifications?limit=50&offset=0` | `Notification[]` только текущего клиента, новые первыми; заголовки пагинации как у записей. |
| `PATCH /notifications/{id}/read` | `204`; помечает своё уведомление прочитанным, повторный вызов безопасен; чужой ID даёт `404`. |

```ts
export type Notification = {
  id: number;
  appointmentId: number;
  orderId: number | null;
  message: string;
  createdAt: string;
  readAt: string | null;
};
```

Уведомления создаются при создании/подтверждении/переносе/отмене записи и при создании/изменении статуса заказа. Запись уведомления входит в транзакцию изменения: при откате операции уведомление также откатывается. После отметки прочтения обновляйте список. Индикация новых сообщений учитывает последние 50 уведомлений; предыдущие доступны постранично.

### 13.5. Сотрудники

`User` теперь содержит `isActive: boolean`, роль может быть `manager`. `GET /staff` без фильтра возвращает и заблокированных сотрудников; `GET /staff?role=mechanic` возвращает активных механиков для назначения.

Администратор обновляет сотрудника через `PATCH /staff/{id}`:

```json
{
  "name": "Иван Механик",
  "email": "mechanic@example.com",
  "phone": "+79991234567",
  "role": "mechanic",
  "isActive": false
}
```

Все поля обязательны. Пароль этим запросом не изменяется. Самоблокировка и понижение собственной роли запрещены (`409 self_change_denied`); сохраняется хотя бы один активный администратор (`409 last_admin`). Перед блокировкой механика или сменой его роли нужно переназначить незавершённые работы (`409 active_assignments`). Блокировка запрещает новый вход и использование старых JWT. Физически сотрудники не удаляются, выполненные работы остаются в истории.

### 13.6. Клиент запросов и запуск

Новые модули используют `src/api/operations.ts` (Axios), кеширование и опрос — TanStack Query. Ключи запросов включают пользователя и параметры, кеш очищается при выходе. Существующие методы API сохраняют совместимость. После складского изменения обновляйте остатки и журнал, после добавления детали — заказ и остатки, после отмены — записи, заказы и остатки.

`docker compose up -d --build` теперь запускает также frontend: приложение открывается на `https://localhost`, API доступен через тот же источник `/api/v1`. Для работы через Vite сохранён локальный HTTP API. Настройка доверия локальному сертификату и публичного домена описана в [README](../README.md).
