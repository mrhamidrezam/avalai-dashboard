import datetime, json, re, sys, webbrowser, urllib.request as http
from urllib.error import HTTPError
from urllib.parse import urlencode
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parent / "web"


class NoRedirect(http.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(url, key, payload=None):
    req = http.Request(
        "https://api.avalai.ir" + url,
        json.dumps(payload).encode() if payload else None,
        {
            "Authorization": "Bearer " + key,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    with http.build_opener(NoRedirect()).open(req, timeout=30) as res:
        return json.load(res, parse_float=str)


def report(q):
    key = q["key"].strip()
    if not re.fullmatch(r"[!-~]{5,512}", key):
        raise ValueError()
    path = "/user/v1/transactions"
    if q["mode"] == "org":
        path = "/v1/organization/transactions"
    if q["mode"] == "project":
        if not re.fullmatch(r"proj_[\w-]+", q["project"]):
            raise ValueError()
        path = "/v1/projects/" + q["project"] + "/transactions"
    args = dict(page=max(1, int(q["page"])), page_size=500)
    if q.get("api_key_id"):
        import uuid

        args["api_key_id"] = str(uuid.UUID(q["api_key_id"]))
    if q["hours"]:
        args["hours_ago"] = int(q["hours"])
    else:
        for field in ("start_date", "end_date"):
            args[field] = datetime.date.fromisoformat(q[field]).isoformat()
        args["start_date"] = (
            datetime.date.fromisoformat(args["start_date"]) - datetime.timedelta(days=1)
        ).isoformat()
    result = fetch(path + "?" + urlencode(args), key)
    rows = result["transactions"]
    ids = [t["id"] for t in rows if (t.get("cost") or {}).get("unit") is None]
    warning = None
    if ids:
        try:
            details = fetch(path + "/lookup", key, {"transaction_ids": ids})
            byid = {t["id"]: t for t in details["transactions"]}
            for t in rows:
                detail = byid.get(t["id"], {})
                if detail:
                    tokens = {**(t.get("tokens") or {}), **(detail.get("tokens") or {})}
                    t.update(detail)
                    t["tokens"] = tokens
        except HTTPError as e:
            warning = e.code
        except Exception:
            warning = 502
    balance = None
    if args["page"] == 1 and q["mode"] == "personal":
        try:
            balance = fetch("/user/v1/credit", key).get("remaining_irt")
        except Exception:
            pass
    return dict(
        rows=rows,
        warning=warning,
        total=result.get("total"),
        balance=balance,
        more=result.get("has_more")
        if result.get("has_more") is not None
        else (
            args["page"] * (result.get("page_size") or 500) < result["total"]
            if result.get("total") is not None
            else len(rows) == 500
        ),
    )


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def respond(self, status, data, mime="application/json"):
        body = data if isinstance(data, bytes) else json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        )
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get("Host") != self.server.host:
            return self.respond(403, {})
        files = {
            "/dashboard.woff2": (
                "fonts/local.woff2"
                if (ROOT / "fonts/local.woff2").is_file()
                else "fonts/Vazirmatn.woff2",
                "font/woff2",
            ),
            "/": ("index.html", "text/html"),
            "/app.js": ("app.js", "text/javascript"),
            "/style.css": ("style.css", "text/css"),
        }
        if self.path not in files:
            return self.respond(404, {})
        name, mime = files[self.path]
        self.respond(200, (ROOT / name).read_bytes(), mime)

    def do_POST(self):
        if (
            self.path != "/report"
            or self.headers.get("Host") != self.server.host
            or self.headers.get("Origin") != "http://" + self.server.host
            or self.headers.get("Content-Type") != "application/json"
        ):
            return self.respond(403, {})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size < 4096:
                raise ValueError()
            data = report(json.loads(self.rfile.read(size)))
        except HTTPError as e:
            return self.respond(e.code, {})
        except ValueError:
            return self.respond(400, {})
        except Exception:
            return self.respond(502, {})
        self.respond(200, data)


if __name__ == "__main__":
    for port in range(18761, 18800):
        try:
            server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    else:
        sys.exit("No available local port in the range 18761-18799.")
    server.host = f"127.0.0.1:{port}"
    url = "http://" + server.host + "/"
    print(
        "AvalAI Dashboard",
        url,
        "\nKeep this window open. Close it to stop.",
        flush=True,
    )
    if "--test" not in sys.argv:
        webbrowser.open(url)
    server.serve_forever()
