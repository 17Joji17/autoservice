"""Check the isolated compose.check.yaml stack. Pass its root CA PEM as argv[1]."""

import http.client
import json
import secrets
import ssl
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

context = ssl.create_default_context(cafile=sys.argv[1])
base = "https://localhost:18443"


def call(method, path, body=None, token=None, status=200):
    data = None if body is None else json.dumps(body).encode()
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    request = urllib.request.Request(base + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, context=context, timeout=10) as response:
            assert response.status == status, (path, response.status)
            raw = response.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        assert error.code == status, (path, error.code, error.read())
        return None


assert call("GET", "/health")["status"] == "ok"
with urllib.request.urlopen(base + "/client?section=vehicles", context=context) as response:
    assert b'<div id="root">' in response.read()
connection = http.client.HTTPConnection("localhost", 18082)
connection.request("GET", "/")
response = connection.getresponse()
assert response.status == 308 and response.getheader("Location").startswith("https://localhost")
connection.close()

api = "/api/v1"
suffix = secrets.token_hex(4)
admin = call("POST", api + "/auth/login", {"email": "admin@autoservice.local", "password": "admin12345"})["accessToken"]
account = {"name": "TLS Клиент", "email": f"tls-{suffix}@test.local", "phone": "+79991234567", "password": "testpass123"}
call("POST", api + "/auth/register", account, status=201)
client = call("POST", api + "/auth/login", account)["accessToken"]
car = call("POST", api + "/vehicles", {"brand": "toyota", "model": "camry", "year": 2020, "licensePlate": "TLS12378"}, client, 201)
service = call("GET", api + "/services")[0]
date = (datetime.now(timezone(timedelta(hours=3))) + timedelta(days=5)).date().isoformat()
slot = call("GET", api + f'/availability?date={date}&serviceId={service["id"]}')["slots"][0]
appointment = call("POST", api + "/appointments", dict(vehicleId=car["id"], serviceId=service["id"], date=date, problemDescription="Проверить автомобиль через HTTPS", **slot), client, 201)
order = call("POST", api + "/orders", {"appointmentId": appointment["id"]}, admin, 201)
part = call("POST", api + "/inventory", {"name": "TLS Фильтр", "sku": "TLS-" + suffix, "quantity": 2, "unitPrice": 500}, admin, 201)
call("POST", api + f'/orders/{order["id"]}/parts', {"inventoryPartId": part["id"], "quantity": 1}, admin, 201)
call("PATCH", api + f'/orders/{order["id"]}/status', {"status": "cancelled"}, admin)
assert next(item for item in call("GET", api + "/inventory", token=admin) if item["id"] == part["id"])["quantity"] == 2
notifications = call("GET", api + "/notifications", token=client)
assert any("отменён" in item["message"] for item in notifications)
call("PATCH", api + f'/notifications/{notifications[0]["id"]}/read', token=client, status=204)
manager = {"name": "TLS Руководитель", "email": f"manager-{suffix}@test.local", "phone": "+79991234568", "password": "testpass123", "role": "manager"}
call("POST", api + "/staff", manager, admin, 201)
manager_token = call("POST", api + "/auth/login", manager)["accessToken"]
today = datetime.now(timezone(timedelta(hours=3))).date().isoformat()
report = call("GET", api + f"/reports?from={today}&to={date}", token=manager_token)
assert report["completedOrders"] >= 1
call("GET", api + "/inventory", token=manager_token, status=403)
print("HTTPS certificate verified; HTTP redirects; SPA and API proxy work; inventory consumption/return, notifications and manager reports passed")
