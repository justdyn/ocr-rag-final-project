import json
import os
from pathlib import Path
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread

import pytest


@pytest.mark.parametrize("confirmation", ["tidak", "SIMPAN", "batas"])
def test_agent_cli_respects_tool_results_and_save_confirmation(tmp_path, confirmation):
    replies = [
        ("bukti", {"id": "A"}),
        ("total", {"ids": ["A", "B"]}),
        ("lampiran", {}),
    ]
    requests = []

    class Gateway(BaseHTTPRequestHandler):
        def do_POST(self):
            requests.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            if replies or confirmation == "batas":
                name, args = replies.pop(0) if replies else ("bukti", {"id": "A"})
                message = {"role": "assistant", "content": None, "tool_calls": [{
                    "id": name, "type": "function",
                    "function": {"name": name, "arguments": json.dumps(args)},
                }]}
            else:
                message = {"role": "assistant", "content": "Rp300.000 [A, B]. Daftar hadir kurang [F]."}
            body = json.dumps({"choices": [{"message": message}]}).encode()
            self.send_response(200)
            self.end_headers()
            self.wfile.write(body)

    with HTTPServer(("127.0.0.1", 0), Gateway) as gateway:
        worker = Thread(target=gateway.serve_forever, daemon=True)
        worker.start()
        try:
            repo = Path(__file__).resolve().parents[2]
            output = tmp_path / "draft.txt"
            result = subprocess.run(
                [sys.executable, str(repo / "docs/course-agent.py"),
                 "Periksa A dan B serta lampiran", "--save", str(output)],
                input=confirmation + "\n", text=True, capture_output=True, timeout=15,
                env={**os.environ, "LLM_BASE_URL": f"http://127.0.0.1:{gateway.server_port}",
                     "LLM_API_KEY": "test", "LLM_MODEL": "test"},
            )
        finally:
            gateway.shutdown()
            worker.join()

    if confirmation == "batas":
        assert result.returncode == 1
        assert "Batas enam langkah tercapai" in result.stderr
        assert len(requests) == 6
        assert not output.exists()
        return

    assert result.returncode == 0, result.stderr
    assert "Rp300.000" in result.stdout
    if confirmation == "SIMPAN":
        assert output.read_text(encoding="utf-8") == "Rp300.000 [A, B]. Daftar hadir kurang [F].\n"
    else:
        assert not output.exists()
    tool_results = [m for m in requests[-1]["messages"] if m["role"] == "tool"]
    assert [m["tool_call_id"] for m in tool_results] == ["bukti", "total", "lampiran"]
    assert json.loads(tool_results[1]["content"])["total_rupiah"] == 300000
