"""Exercise the running Compose stack: python backend/scripts/smoke.py."""

import base64
import json
import os
import secrets
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

BASE = sys.argv[1] if len(sys.argv) > 1 else os.getenv("AUTOSERVICE_API_BASE", "http://localhost:8080/api/v1")
SUFFIX = secrets.token_hex(4)


def call(method, path, data=None, token=None, content_type="application/json"):
    body = None if data is None else (json.dumps(data).encode() if content_type == "application/json" else data)
    headers = {"Content-Type": content_type}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(BASE + path, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            payload = response.read()
            try:
                return response.status, json.loads(payload) if payload else None
            except (json.JSONDecodeError, UnicodeDecodeError):
                return response.status, payload
    except urllib.error.HTTPError as error:
        payload = error.read()
        try:
            return error.code, json.loads(payload)
        except (json.JSONDecodeError, UnicodeDecodeError):
            return error.code, payload


def expect(method, path, data=None, token=None, status=200, content_type="application/json"):
    actual, payload = call(method, path, data, token, content_type)
    assert actual == status, (method, path, actual, payload)
    return payload


admin = expect("POST", "/auth/login", {"email": "admin@autoservice.local", "password": "admin12345"})["accessToken"]
category = expect("POST", "/service-categories", {"name": f"Раздел {SUFFIX}", "description": "Тестовая группа"}, admin, 201)
assert any(c["id"] == category["id"] for c in expect("GET", "/service-categories"))
expect("POST", "/service-categories", {"name": category["name"]}, admin, 409)
service = expect("POST", "/services", {"name": f"Диагностика {SUFFIX}", "description": "Проверка", "price": 2500, "durationMinutes": 60, "categoryId": category["id"]}, admin, 201)
assert service["categoryId"] == category["id"] and service["categoryName"] == category["name"]
service_body = {key: service[key] for key in ("name", "description", "price", "durationMinutes", "isAvailable")}
assert expect("PATCH", f"/services/{service['id']}", service_body, admin)["categoryId"] == category["id"]
assert expect("PATCH", f"/services/{service['id']}", {**service_body, "categoryId": None}, admin)["categoryId"] is None
service = expect("PATCH", f"/services/{service['id']}", {**service_body, "categoryId": category["id"]}, admin)
renamed_category = expect("PATCH", f"/service-categories/{category['id']}", {"name": f"Диагностика {SUFFIX}", "description": "Обновлено"}, admin)
assert next(s for s in expect("GET", "/services") if s["id"] == service["id"])["categoryName"] == renamed_category["name"]
email = f"client-{SUFFIX}@example.com"
expect("POST", "/auth/register", {"name": "Тест Клиент", "email": email, "phone": "+79991234567", "password": "Иван"}, status=422)
expect("POST", "/auth/register", {"name": "Тест Клиент", "email": email, "phone": "+79991234567", "password": "testpass123"}, status=201)
client = expect("POST", "/auth/login", {"email": email, "password": "testpass123"})["accessToken"]
expect("POST", "/service-categories", {"name": "Запрещено"}, client, 403)
expect("PATCH", f"/service-categories/{category['id']}", {"name": "Запрещено"}, client, 403)
other_email = f"other-{SUFFIX}@example.com"
expect("POST", "/auth/register", {"name": "Другой Клиент", "email": other_email, "phone": "+79991234569", "password": "testpass123"}, status=201)
other_client = expect("POST", "/auth/login", {"email": other_email, "password": "testpass123"})["accessToken"]
vehicle = expect("POST", "/vehicles", {"brand": "toyota", "model": "camry", "year": 2020, "licensePlate": "A123BC78"}, client, 201)
assert vehicle["brand"] == "Toyota" and vehicle["model"] == "Camry" and vehicle["year"] == 2020
assert vehicle["photoVersion"] is None
photo_path = f"/vehicles/{vehicle['id']}/photo"
expect("GET", photo_path, token=client, status=404)
car_photo = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==")
photo_boundary = "autoservice-photo-" + SUFFIX
photo_content_type = f"multipart/form-data; boundary={photo_boundary}"


def photo_form(data):
    return (f'--{photo_boundary}\r\nContent-Disposition: form-data; name="file"; filename="car.png"\r\nContent-Type: image/png\r\n\r\n'.encode() + data + f"\r\n--{photo_boundary}--\r\n".encode())


photo_vehicle = expect("POST", photo_path, photo_form(car_photo), client, content_type=photo_content_type)
assert photo_vehicle["photoVersion"]
assert expect("GET", photo_path, token=client) == car_photo
expect("GET", photo_path, status=401)
expect("GET", photo_path, token=other_client, status=404)
expect("GET", photo_path, token=admin, status=403)
expect("POST", photo_path, photo_form(car_photo), other_client, 404, photo_content_type)
expect("DELETE", photo_path, token=other_client, status=404)
expect("POST", photo_path, photo_form(b"%PDF-1.4"), client, 422, photo_content_type)
expect("POST", photo_path, photo_form(car_photo[:33]), client, 422, photo_content_type)
assert next(v for v in expect("GET", "/vehicles", token=client) if v["id"] == vehicle["id"])["photoVersion"] == photo_vehicle["photoVersion"]
replacement = expect("POST", photo_path, photo_form(car_photo), client, content_type=photo_content_type)
assert replacement["photoVersion"] != photo_vehicle["photoVersion"]
updated_vehicle = expect("PATCH", f"/vehicles/{vehicle['id']}", {"brand": " TOYOTA ", "model": " CAMRY ", "year": 2020, "licensePlate": "A123BC78"}, client)
assert updated_vehicle["brand"] == "Toyota" and updated_vehicle["model"] == "Camry"
assert updated_vehicle["photoVersion"] == replacement["photoVersion"]
assert expect("DELETE", photo_path, token=client)["photoVersion"] is None
expect("GET", photo_path, token=client, status=404)
date = (datetime.now(timezone(timedelta(hours=3))) + timedelta(days=1)).date().isoformat()
slots = expect("GET", f"/availability?date={date}&serviceId={service['id']}")["slots"]
assert slots, "No free slots"
slot = slots[0]
booking = {"vehicleId": vehicle["id"], "serviceId": service["id"], "bayId": slot["bayId"], "date": date, "time": slot["time"], "problemDescription": "Проверить ходовую часть"}
appointment = expect("POST", "/appointments", booking, client, 201)
expect("POST", "/appointments", booking, client, 409)
assert any(a["id"] == appointment["id"] for a in expect("GET", "/appointments", token=client))
reschedule_path = f"/appointments/{appointment['id']}/availability?date={date}"
expect("GET", reschedule_path, status=401)
expect("GET", reschedule_path, token=other_client, status=404)
expect("PATCH", f"/services/{service['id']}", {**service_body, "durationMinutes": 540, "isAvailable": False}, admin)
assert slot in expect("GET", reschedule_path, token=client)["slots"]
expect("PATCH", f"/services/{service['id']}", service_body, admin)

mechanic_email = f"mechanic-{SUFFIX}@example.com"
mechanic_user = expect("POST", "/staff", {"name": "Тест Механик", "email": mechanic_email, "phone": "+79991234568", "password": "testpass123", "role": "mechanic"}, admin, 201)
mechanic = expect("POST", "/auth/login", {"email": mechanic_email, "password": "testpass123"})["accessToken"]
order = expect("POST", "/orders", {"appointmentId": appointment["id"]}, admin, 201)
assert order["actualTotal"] == 2500 and len(order["works"]) == 1, order
linked_appointment = next(a for a in expect("GET", "/appointments", token=client) if a["id"] == appointment["id"])
assert linked_appointment["orderId"] == order["id"] and linked_appointment["orderStatus"] == "created"
expect("POST", "/orders", {"appointmentId": appointment["id"]}, admin, 409)
order = expect("POST", f"/orders/{order['id']}/works", {"name": "Дополнительная работа", "quantity": 2, "unitPrice": 500}, admin, 201)
order = expect("POST", f"/orders/{order['id']}/parts", {"name": "Фильтр", "quantity": 1, "unitPrice": 800}, admin, 201)
assert order["actualTotal"] == 4300, order
work_ids = [work["id"] for work in order["works"]]
for work_id in work_ids:
    order = expect("PATCH", f"/orders/{order['id']}/works/{work_id}/assignee", {"mechanicId": mechanic_user["id"]}, admin)
mechanic_order = next(o for o in expect("GET", "/orders", token=mechanic) if o["id"] == order["id"])
assert len(mechanic_order["works"]) == 2 and len(mechanic_order["parts"]) == 1, mechanic_order
assert any(o["id"] == order["id"] for o in expect("GET", f"/orders?date={date}&q={vehicle['licensePlate']}&mechanicId={mechanic_user['id']}", token=admin))
assert any(a["id"] == appointment["id"] for a in expect("GET", f"/appointments?date={date}&status=created", token=admin))
expect("GET", f"/orders/{order['id']}", token=client)
expect("GET", f"/orders/{order['id']}", token=other_client, status=403)
assert expect("GET", "/orders", token=other_client) == []
expect("PATCH", f"/vehicles/{vehicle['id']}", {"brand": "Kia", "model": "Rio", "year": 2018, "licensePlate": "B123BC78"}, other_client, 404)
expect("POST", f"/orders/{order['id']}/works", {"name": "Чужая работа", "quantity": 1, "unitPrice": 1}, client, 403)

pdf = b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n"
boundary = "autoservice-" + SUFFIX
multipart = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"report.pdf\"\r\nContent-Type: application/pdf\r\n\r\n".encode() + pdf + f"\r\n--{boundary}--\r\n".encode())
attachment = expect("POST", f"/orders/{order['id']}/attachments", multipart, admin, 201, f"multipart/form-data; boundary={boundary}")
download = expect("GET", f"/orders/{order['id']}/attachments/{attachment['id']}", token=client)
assert download == pdf
expect("DELETE", f"/orders/{order['id']}/attachments/{attachment['id']}", token=client, status=403)
expect("DELETE", f"/orders/{order['id']}/attachments/{attachment['id']}", token=admin, status=204)

expect("PATCH", f"/orders/{order['id']}/status", {"status": "in_progress"}, admin)
expect("PATCH", f"/orders/{order['id']}/status", {"status": "completed"}, admin, 409)
expect("PATCH", f"/orders/{order['id']}/status", {"status": "completed"}, mechanic, 403)
expect("PATCH", f"/orders/{order['id']}/works/{work_ids[0]}/status", {"status": "in_progress"}, admin, 403)
for work_id in work_ids:
    expect("PATCH", f"/orders/{order['id']}/works/{work_id}/status", {"status": "in_progress"}, mechanic)
    expect("PATCH", f"/orders/{order['id']}/works/{work_id}/status", {"status": "completed"}, mechanic)
expect("PATCH", f"/orders/{order['id']}/status", {"status": "completed"}, admin)
expect("PATCH", f"/orders/{order['id']}/status", {"status": "in_progress"}, admin, 409)
expect("POST", f"/appointments/{appointment['id']}/cancel", token=client, status=409)

later_date = (datetime.now(timezone(timedelta(hours=3))) + timedelta(days=2)).date().isoformat()
later_slot = expect("GET", f"/availability?date={later_date}&serviceId={service['id']}")["slots"][0]
parallel_booking = {**booking, "date": later_date, "time": later_slot["time"], "bayId": later_slot["bayId"]}
with ThreadPoolExecutor(max_workers=2) as executor:
    results = list(executor.map(lambda _: call("POST", "/appointments", parallel_booking, client), range(2)))
assert sorted(status for status, _ in results) == [201, 409], results
parallel_appointment = next(payload for status, payload in results if status == 201)
expect("POST", f"/appointments/{parallel_appointment['id']}/cancel", token=client)

free_slot = expect("GET", f"/availability?date={later_date}&serviceId={service['id']}")["slots"][0]
cancel_booking = {**booking, "date": later_date, "time": free_slot["time"], "bayId": free_slot["bayId"]}
cancel_appointment = expect("POST", "/appointments", cancel_booking, client, 201)
cancel_order = expect("POST", "/orders", {"appointmentId": cancel_appointment["id"]}, admin, 201)
expect("POST", f"/appointments/{cancel_appointment['id']}/cancel", token=client)
assert expect("GET", f"/orders/{cancel_order['id']}", token=admin)["status"] == "cancelled"

cancel_by_staff = expect("POST", "/appointments", cancel_booking, client, 201)
staff_order = expect("POST", "/orders", {"appointmentId": cancel_by_staff["id"]}, admin, 201)
expect("PATCH", f"/orders/{staff_order['id']}/status", {"status": "cancelled"}, admin)
assert next(a for a in expect("GET", "/appointments", token=client) if a["id"] == cancel_by_staff["id"])["status"] == "cancelled"
assert free_slot in expect("GET", f"/availability?date={later_date}&serviceId={service['id']}")["slots"]

print("smoke passed: auth, Unicode passwords, roles, service categories, vehicle names/photos, concurrent booking, reschedule availability, cancellation, orders, pricing, S3 attachments, transitions")
