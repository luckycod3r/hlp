from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from localbuddy.db import (
    create_profile,
    init_db,
    list_categories,
    list_profiles,
    search_profiles,
    update_profile,
)


ROOT = Path(__file__).resolve().parent
WEB_DIR = ROOT / "web"


class LocalBuddyHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def do_GET(self):
        parsed = urlparse(self.path)

        if parsed.path == "/api/profiles":
            return self.send_json(list_profiles())

        if parsed.path == "/api/search":
            query = parse_qs(parsed.query)
            return self.send_json(
                search_profiles(
                    q=query.get("q", [""])[0],
                    can_teach=query.get("can_teach", [""])[0],
                    wants_to_learn=query.get("wants_to_learn", [""])[0],
                )
            )

        if parsed.path == "/api/categories":
            return self.send_json(list_categories())

        if parsed.path.startswith("/api/"):
            return self.send_error(404, "API route not found")

        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)

        if parsed.path == "/api/profiles":
            payload = self.read_json()
            return self.send_json(create_profile(payload), status=201)

        return self.send_error(404, "API route not found")

    def do_PUT(self):
        parsed = urlparse(self.path)

        if parsed.path.startswith("/api/profiles/"):
            profile_id = int(parsed.path.rsplit("/", 1)[-1])
            payload = self.read_json()
            profile = update_profile(profile_id, payload)
            if profile is None:
                return self.send_error(404, "Profile not found")
            return self.send_json(profile)

        return self.send_error(404, "API route not found")

    def read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length).decode("utf-8")
        if not raw:
            return {}
        return json.loads(raw)

    def send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    init_db()
    server = ThreadingHTTPServer(("localhost", 8000), LocalBuddyHandler)
    print("LocalBuddy is running at http://localhost:8000")
    server.serve_forever()


if __name__ == "__main__":
    main()
