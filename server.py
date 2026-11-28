"""Serve the app menu and drawing studio on port 8002."""

import argparse
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


PUBLIC = Path(__file__).resolve().parent / "public"
PORT = 8002


class MenuHandler(SimpleHTTPRequestHandler):
    def list_directory(self, path):
        self.send_error(HTTPStatus.NOT_FOUND)
        return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bind", default="0.0.0.0", help="IPv4 address to listen on")
    args = parser.parse_args()
    handler = partial(MenuHandler, directory=PUBLIC)
    try:
        with ThreadingHTTPServer((args.bind, PORT), handler) as server:
            print(f"Serving the app menu on {args.bind}:{PORT}", flush=True)
            print(f"Open http://localhost:{PORT}/ on this machine.", flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    except OSError as error:
        parser.exit(1, f"Could not serve on {args.bind}:{PORT}: {error}\n")


if __name__ == "__main__":
    main()
