import asyncio

from api import app, animekita_engine
from fastapi.testclient import TestClient


def test_anime_endpoints_sync():
    client = TestClient(app)

    r = client.get("/anime/new", params={"page": "1"})
    print("GET /anime/new ->", r.status_code)

    r = client.get("/anime/movies")
    print("GET /anime/movies ->", r.status_code)

    r = client.get("/anime/schedule")
    print("GET /anime/schedule ->", r.status_code)

    r = client.get("/anime/list")
    print("GET /anime/list ->", r.status_code)

    r = client.get("/anime/genre/action", params={"page": "1"})
    print("GET /anime/genre/action ->", r.status_code)

    r = client.get("/anime/search", params={"q": "naruto"})
    print("GET /anime/search ->", r.status_code)

    r = client.get("/anime/detail", params={"url": "naruto-shippuden"})
    print("GET /anime/detail ->", r.status_code)

    r = client.get("/anime/episode", params={"url": "naruto-shippuden-episode-1", "reso": "720p"})
    print("GET /anime/episode ->", r.status_code)


if __name__ == "__main__":
    test_anime_endpoints_sync()
