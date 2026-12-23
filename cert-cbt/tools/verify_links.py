#!/usr/bin/env python3
"""data/certs.json 의 officialLinks 공식 기출·공개문제 링크 실제 접속 검증.

- 모든 링크에 GET 요청을 보내 HTTP 200 인지 확인한다.
- 큐넷 종목 정보(crf005)는 페이지에 '취득방법' 또는 '기본정보'가 있는지 본다.
- 큐넷 출제기준 검색(cst006 code=1202)은 검색어가 schText 로 미리 채워지는지 본다.
- 큐넷 공개문제 상세(cst006 code=1204)는 '공개문제'와 종목명이 페이지에 있는지 본다.
- 대한상공회의소(korcham)·한국데이터산업진흥원(dataq)은 종목명이 포함되는지 본다.
"""
from __future__ import annotations

import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CERTS = ROOT / "data" / "certs.json"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125 Safari/537.36"}


def fetch(url: str, timeout: int = 40) -> tuple[int, str, str]:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
        final = r.geturl()
        status = r.status
    text = ""
    for enc in ("utf-8", "euc-kr"):
        try:
            text = raw.decode(enc)
            break
        except Exception:
            continue
    if not text:
        text = raw.decode("utf-8", "ignore")
    return status, final, text


def base_name(name: str) -> str:
    return name.split("(")[0].strip()


def check_link(cert: dict, link: dict) -> tuple[bool, str]:
    url = link["url"]
    name = cert["name"]
    try:
        status, final, text = fetch(url)
    except Exception as e:  # noqa: BLE001
        return False, f"요청 실패: {e}"
    if status != 200:
        return False, f"HTTP {status}"
    host = urllib.parse.urlparse(final).netloc
    if host == "www.q-net.or.kr":
        if "crf005.do" in final:
            ok = ("취득방법" in text) or ("기본정보" in text)
            return ok, "종목 정보 페이지" if ok else "종목 정보 표지 없음"
        if "cst006.do" in final and "artlSeq=" in final:
            ok = ("공개문제" in text) and (base_name(name) in text)
            return ok, "공개문제 상세" if ok else "공개문제 제목 표지 없음"
        if "cst006.do" in final and "code=1202" in final:
            want = name
            ok = f'var schText = "{want}"' in text
            if not ok and name.startswith("컴퓨터활용능력"):
                ok = "컴퓨터활용능력" in text
            return ok, "출제기준 검색어 채움" if ok else "검색어(schText) 불일치"
        return True, "큐넷"
    if host == "license.korcham.net":
        ok = "컴퓨터활용능력" in text
        return ok, "대한상공회의소" if ok else "컴활 문구 없음"
    if host == "www.dataq.or.kr":
        ok = "빅데이터분석기사" in text
        return ok, "K-DATA" if ok else "시험 안내 문구 없음"
    return False, f"예상하지 않은 도메인 {host}"


def main() -> int:
    doc = json.loads(CERTS.read_text(encoding="utf-8"))
    certs = doc["certs"]
    only = sys.argv[1] if len(sys.argv) > 1 else None
    total = ok_count = 0
    fails: list[str] = []
    for cert in certs:
        if only and cert["id"] != only:
            continue
        for link in cert.get("officialLinks", []):
            total += 1
            ok, note = check_link(cert, link)
            if ok:
                ok_count += 1
            else:
                fails.append(f"{cert['id']} · {link['label']} · {link['url']} → {note}")
            print(("  OK   " if ok else "  FAIL ") + f"{cert['id']} · {link['label']} ({note})")
            time.sleep(0.15)
    print(f"\n링크 검증 {ok_count}/{total} 통과")
    for f in fails:
        print("  FAILED:", f)
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(main())
