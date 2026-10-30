from api import app
from fastapi.testclient import TestClient

c = TestClient(app)
r = c.get('/anime/new?page=1')
d = r.json()
print(type(d))
if isinstance(d, list) and d:
    print(d[0])
