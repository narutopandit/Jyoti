"""Local read-only JSON endpoints for Jyoti Pandey dashboard."""
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
import json, os
ROOT=Path(__file__).resolve().parent
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        paths={'/api/summary':'summary.json','/api/transactions':'transactions.json'}
        if self.path=='/health':
            body=json.dumps({'status':'ok','service':'jyoti-dashboard-api'}).encode('utf-8'); code=200
        elif self.path in paths:
            body=(ROOT/paths[self.path]).read_bytes();code=200
        else:
            body=b'{"error":"not_found"}';code=404
        self.send_response(code);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Access-Control-Allow-Origin','http://localhost:5173');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def do_OPTIONS(self):
        self.send_response(204);self.send_header('Access-Control-Allow-Origin','http://localhost:5173');self.send_header('Access-Control-Allow-Methods','GET, OPTIONS');self.send_header('Access-Control-Allow-Headers','Content-Type');self.end_headers()
if __name__=='__main__':
    port=int(os.environ.get('API_PORT','8768'))
    print(f'API on http://localhost:{port}',flush=True)
    ThreadingHTTPServer(('127.0.0.1',port),Handler).serve_forever()
