#!/usr/bin/env python3
"""신규 5종목 계산 문항 검산 — Python assert 로 계산 결과와 정답 보기를 대조한다."""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "questions"

CHECKS = [
    # (certId, questionId, 정답 보기에 포함되어야 할 문자열, 계산 assert 함수)
    ("computer-literacy-1", "cl-03", "35", lambda: format(int("110101", 2), "X") == "35"),
    ("computer-literacy-1", "cl-05", "B", lambda: ("A" if 85 >= 90 else ("B" if 85 >= 80 else "C")) == "B"),
    ("computer-literacy-1", "cl-11", "20개", lambda: 5 * 4 == 20),
    ("computer-literacy-2", "cm-02", "12", lambda: int("1100", 2) == 12),
    ("computer-literacy-2", "cm-07", "12.35", lambda: round(12.3456, 2) == 12.35),
    ("electrical-craftsman", "ec-01", "2Ω", lambda: (3 * 6) / (3 + 6) == 2),
    ("electrical-craftsman", "ec-02", "0.6 N", lambda: abs(9e9 * 2e-6 * 3e-6 / 0.3 ** 2 - 0.6) < 1e-9),
    ("electrical-craftsman", "ec-03", "16.7", lambda: abs(1000 / 60 - 16.6667) < 0.01),
    ("electrical-craftsman", "ec-04", "200 J", lambda: 2 ** 2 * 5 * 10 == 200),
    ("electrical-craftsman", "ec-05", "440 V", lambda: 2200 / 5 == 440),
    ("electrical-craftsman", "ec-06", "1,800 rpm", lambda: 120 * 60 / 4 == 1800),
    ("electrical-industrial-engineer", "ei-02", "3.98×10⁶", lambda: abs(0.5 / (4 * math.pi * 1e-7 * 1000 * 1e-4) / 1e6 - 3.979) < 0.01),
    ("electrical-industrial-engineer", "ei-04", "7,840 kW", lambda: abs(9.8 * 20 * 50 * 0.8 - 7840) < 1e-6),
    ("electrical-industrial-engineer", "ei-06", "2,000 MVA", lambda: 100 / 5 * 100 == 2000),
    ("electrical-industrial-engineer", "ei-08", "4%", lambda: abs((1500 - 1440) / 1500 - 0.04) < 1e-12),
    ("electrical-industrial-engineer", "ei-09", "40 W", lambda: 2 ** 2 * 10 == 40),
    ("electrical-industrial-engineer", "ei-10", "2,771 W", lambda: round(math.sqrt(3) * 200 * 10 * 0.8) == 2771),
    ("baking-craftsman", "bk-04", "26℃", lambda: 27 * 3 - (24 + 25 + 6) == 26),
    ("baking-craftsman", "bk-05", "2.2 mL/g", lambda: 2200 / 1000 == 2.2),
]


def main() -> int:
    errors = 0
    cache: dict[str, dict] = {}
    for cid, qid, needle, calc in CHECKS:
        if cid not in cache:
            doc = json.loads((DATA / f"{cid}.json").read_text(encoding="utf-8"))
            cache[cid] = {q["id"]: q for q in doc["questions"]}
        q = cache[cid].get(qid)
        if q is None:
            print(f"FAIL {cid}/{qid}: 문항 없음")
            errors += 1
            continue
        answer = q["options"][q["answerIndex"]]
        ok_calc = bool(calc())
        ok_ans = needle in answer
        if ok_calc and ok_ans:
            print(f"PASS {cid}/{qid}: 계산 assert OK · 정답 보기 '{answer}'")
        else:
            print(f"FAIL {cid}/{qid}: calc={ok_calc} answer='{answer}' (needle='{needle}')")
            errors += 1
    print(f"\n검산 {len(CHECKS) - errors}/{len(CHECKS)} 통과")
    return 0 if errors == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
