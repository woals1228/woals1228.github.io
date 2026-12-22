#!/usr/bin/env python3
"""data/*.json 을 브라우저에서 file:// 로도 바로 열 수 있게 js/data-bundle.js 로 묶는다."""
from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


def load(path: Path):
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def main() -> int:
    certs_doc = load(DATA / "certs.json")
    books_doc = load(DATA / "books.json")

    questions = {}
    for cert in certs_doc["certs"]:
        qpath = DATA / "questions" / f"{cert['id']}.json"
        qdoc = load(qpath)
        questions[cert["id"]] = qdoc["questions"]

    bundle = {
        "generatedAt": datetime.now().astimezone().isoformat(timespec="seconds"),
        "schemaVersion": certs_doc.get("schemaVersion", "1.0.0"),
        "criteriaBasis": certs_doc.get("criteriaBasis", ""),
        "updatedAt": certs_doc.get("updatedAt", ""),
        "certs": certs_doc["certs"],
        "questions": questions,
        "books": books_doc,
    }

    out = ROOT / "js" / "data-bundle.js"
    payload = json.dumps(bundle, ensure_ascii=False, separators=(",", ":"))
    out.write_text(
        "/* 자동 생성 파일 — tools/build_bundle.py 로 data/*.json 에서 생성. 직접 수정하지 말 것. */\n"
        "window.__CERT_CBT_DATA__ = " + payload + ";\n",
        encoding="utf-8",
    )
    total_q = sum(len(v) for v in questions.values())
    print(f"wrote {out.relative_to(ROOT)} ({out.stat().st_size:,} bytes) — certs={len(certs_doc['certs'])}, questions={total_q}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
