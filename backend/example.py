"""
Football Live Streaming API - Python Examples
https://rapidapi.com/football-live-streaming-api

Get live football matches with streaming links from 50+ leagues.
"""

import os
from datetime import datetime

import httpx
from dotenv import load_dotenv

load_dotenv()

RAPIDAPI_HOST = os.getenv("RAPIDAPI_HOST", "football-live-streaming-api.p.rapidapi.com").strip()
API_URL = f"https://{RAPIDAPI_HOST}"
HEADERS = {
    "X-RapidAPI-Key": os.getenv("RAPIDAPI_KEY", "").strip(),
    "X-RapidAPI-Host": RAPIDAPI_HOST,
}

if not HEADERS["X-RapidAPI-Key"]:
    raise SystemExit("RAPIDAPI_KEY belum di-set. Salin .env.example menjadi .env lalu isi nilainya.")


def _get_matches(params):
    response = httpx.get(f"{API_URL}/matches", headers=HEADERS, params=params, timeout=25)
    response.raise_for_status()
    return response.json()


def get_live_matches(page=1):
    """Fetch currently live matches."""
    return _get_matches({"status": "live", "page": page})


def get_matches_by_date(date_str, page=1):
    """
    Fetch matches for a specific date.
    date_str format: DDMMYYYY (e.g., '15022026')
    """
    return _get_matches({"date": date_str, "page": page})


def get_upcoming_matches(page=1):
    """Fetch upcoming (not yet started) matches."""
    return _get_matches({"status": "vs", "page": page})


def get_leagues(page=1):
    """Fetch all available leagues with match counts."""
    response = httpx.get(f"{API_URL}/leagues", headers=HEADERS, params={"page": page}, timeout=25)
    response.raise_for_status()
    return response.json()


def get_direct_streams(page=1):
    """Fetch matches filtered to only include direct (non-DRM) streams."""
    return _get_matches({"type": "direct", "page": page})


if __name__ == "__main__":
    # --- Example 1: Get live matches & stream links ---
    print("=" * 60)
    print("LIVE MATCHES & STREAM LINKS")
    print("=" * 60)

    try:
        data = get_live_matches()
        matches = data.get("matches", [])
        pagination = data.get("pagination", {})

        if not matches:
            print("Tidak ada pertandingan live saat ini.")
        else:
            for match in matches:
                home_score = match.get("homeTeamScore", "0")
                away_score = match.get("awayTeamScore", "0")
                score = f"{home_score} - {away_score}"
                
                print(f"Match: {match.get('home_team_name')} [{score}] {match.get('away_team_name')}")
                print(f"League: {match.get('league_name')}")
                
                # Menampilkan link stream dari array servers
                servers = match.get("servers", [])
                if servers:
                    print("  Stream Links:")
                    for idx, server in enumerate(servers, start=1):
                        if isinstance(server, dict):
                            stream_url = server.get("url") or server.get("stream_url") or "No URL"
                            server_name = server.get("name", f"Server {idx}")
                        else:
                            stream_url = str(server)
                            server_name = f"Server {idx}"
                        print(f"    - [{server_name}]: {stream_url}")
                else:
                    print("  Stream Links: Tidak ada server streaming tersedia.")
                print("-" * 40)

            print(f"Page {pagination.get('page', 1)} of {pagination.get('totalPages', 1)} "
                  f"({pagination.get('total', len(matches))} total matches)\n")

    except httpx.HTTPStatusError as err:
        print(f"HTTP Error: {err}")
        print("Pastikan Anda sudah menekan 'Subscribe' ke paket Free/Basic di dashboard RapidAPI.")
    except Exception as e:
        print(f"Terjadi error: {e}")

    # --- Example 2: Get today's matches ---
    print("=" * 60)
    print("TODAY'S MATCHES")
    print("=" * 60)

    try:
        today = datetime.now().strftime("%d%m%Y")
        data = get_matches_by_date(today)

        for match in data.get("matches", [])[:5]:  # Menampilkan 5 teratas
            status = match.get("match_status", "N/A").upper()
            print(f"  [{status}] {match.get('home_team_name')} vs {match.get('away_team_name')}")
            print(f"  League: {match.get('league_name')}\n")
    except Exception as e:
        print(f"Gagal mengambil pertandingan hari ini: {e}")

    # --- Example 3: Get leagues ---
    print("=" * 60)
    print("AVAILABLE LEAGUES")
    print("=" * 60)

    try:
        data = get_leagues()
        for league in data.get("leagues", []):
            print(f"  {league.get('name')}: {league.get('matches')} matches "
                  f"({league.get('live')} live, {league.get('upcoming')} upcoming)")

        print(f"\nTotal: {data.get('pagination', {}).get('total', 0)} leagues")
    except Exception as e:
        print(f"Gagal mengambil daftar liga: {e}")