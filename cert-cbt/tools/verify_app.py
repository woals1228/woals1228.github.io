#!/usr/bin/env python3
"""통합 자격증 CBT 프로토타입 동작 검증 (Playwright + 로컬 HTTP 서버).

검증 항목:
  - 홈(종목 20개) / 종목 실시간 검색 / 분야별 카테고리 필터 / 20개 종목 출제기준 화면 / 공식 기출·공개문제 링크 / 추천 교재 배너 / 애드센스 슬롯 자리
  - 실전 모드: 타이머, 답안 선택, 답안표 이동, 검토 표시, 제출 확인, 채점·과락 판정, 문항별 해설, 필터
  - 연습 모드: 즉시 채점, 보기별 상세 해설, 오답노트 자동 저장, 다시 풀기
  - 오답노트: 목록·필터·펼치기·삭제, 오답만 다시 풀기(맞히면 정리)
  - 기출 키워드 제보: 유효성 검사, 로컬 저장, Supabase 미설정(프로토타입) 안내
  - 신규 종목 응시·채점(건축기사 실전, 한식조리기능사 연습)과 단일 과목 주요항목별 성적
  - 모바일 뷰포트: 홈 검색·카테고리 탭·하단 탭바, 답안표 모달, 응시/결과 화면
  - 타이머 만료 자동 제출(Playwright clock)
  - 전 과정 콘솔 에러/페이지 에러 0건
"""
from __future__ import annotations

import functools
import http.server
import json
import os
import sys
import threading
import time
import traceback
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "screenshots"
LIB_HINT = "/workspace/work/ebook/apt/sysroot/usr/lib/x86_64-linux-gnu"

if Path(LIB_HINT).is_dir():
    cur = os.environ.get("LD_LIBRARY_PATH", "")
    if LIB_HINT not in cur.split(":"):
        os.environ["LD_LIBRARY_PATH"] = (LIB_HINT + (":" + cur if cur else ""))

from playwright.sync_api import sync_playwright  # noqa: E402

RESULTS: list[tuple[bool, str]] = []
CONSOLE_ISSUES: list[str] = []
PAGE_ERRORS: list[str] = []

ALL_CERTS = [
    "정보처리기사", "전기기사", "산업안전기사", "방재기사", "지게차운전기능사",
    "건설안전기사", "소방설비기사(전기분야)", "소방설비기사(기계분야)", "건축기사", "토목기사",
    "위험물산업기사", "빅데이터분석기사", "대기환경기사", "굴착기운전기능사", "한식조리기능사",
    "컴퓨터활용능력 1급", "컴퓨터활용능력 2급", "전기기능사", "전기산업기사", "제빵기능사",
]


def check(cond: bool, msg: str) -> bool:
    RESULTS.append((bool(cond), msg))
    print(("  PASS  " if cond else "  FAIL  ") + msg)
    return bool(cond)


def section(title: str) -> None:
    print("\n=== " + title + " ===")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):  # noqa: D401
        pass


def start_server() -> tuple[http.server.ThreadingHTTPServer, str]:
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}"


def attach_listeners(pg, tag: str) -> None:
    def on_pageerror(err):
        PAGE_ERRORS.append(f"[{tag}] {err}")

    def on_console(msg):
        if msg.type == "error":
            CONSOLE_ISSUES.append(f"[{tag}] {msg.text}")

    pg.on("pageerror", on_pageerror)
    pg.on("console", on_console)


def hash_to(pg, h: str, wait_sel: str | None = None) -> None:
    pg.evaluate("(h) => { location.hash = h; window.scrollTo(0, 0); }", h)
    pg.wait_for_timeout(180)
    if wait_sel:
        pg.wait_for_selector(wait_sel)


def shot(pg, name: str, full_page: bool = False) -> None:
    pg.wait_for_timeout(340)  # 페이드/모달 애니메이션 완료 대기
    pg.screenshot(path=str(SHOTS / name), full_page=full_page)
    print(f"  [shot] screenshots/{name}")


def storage(pg, key: str, fallback):
    raw = pg.evaluate("(k) => localStorage.getItem(k)", key)
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


def answer_current(pg, answer_index: int, wrong: bool = False) -> None:
    target = (answer_index + 1) % 4 if wrong else answer_index
    pg.locator(".q-panel button[data-action='select-option']").nth(target).click()
    pg.wait_for_timeout(70)


def verify_home(pg, base: str) -> None:
    section("1. 홈 · 종목 선택")
    pg.goto(base + "/index.html", wait_until="networkidle")
    pg.wait_for_selector(".cert-card")
    check("자격증 CBT" in pg.title(), "홈 타이틀에 앱 이름 표시")
    check(pg.locator(".cert-card").count() == 20, "종목 카드 20개 렌더링")
    names = pg.locator(".cert-card h3").all_inner_texts()
    check(names == ALL_CERTS, f"종목 카드 순서/이름 일치 ({len(names)}개)")
    check(pg.locator(".cert-card .cert-cat-chip").count() == 20, "종목 카드마다 카테고리 칩 표시")
    check(pg.locator(".ad-placeholder[data-ad-key='homeTop']").count() == 1, "홈 상단 애드센스 슬롯 자리(homeTop)")
    check(pg.locator(".ad-placeholder[data-ad-key='homeBottom']").count() == 1, "홈 하단 애드센스 슬롯 자리(homeBottom)")
    check(pg.locator("#navWrongBadge").is_hidden(), "오답 0개일 때 배지 숨김")
    hero = pg.locator(".hero-stats").inner_text()
    check("20종목" in hero and "513문항" in hero, f"히어로 통계에 20종목·513문항 표시 ({hero.replace(chr(10), ' ')})")
    check("기사 11" in hero and "산업기사 2" in hero and "기능사 5" in hero, f"히어로 등급별 요약({hero.replace(chr(10), ' ')})")
    check("20개 국가기술자격" in pg.locator(".hero h1").inner_text(), "히어로 제목에 20개 종목 표시")
    shot(pg, "01-home-desktop.png")
    shot(pg, "01b-home-desktop-full.png", full_page=True)


def verify_search_filter(pg) -> None:
    section("2. 홈 종목 실시간 검색 · 분야별 카테고리 필터")
    hash_to(pg, "#/", "#cert-grid")
    pg.wait_for_selector(".cert-card")
    check(pg.locator("#cert-search").count() == 1, "종목 실시간 검색바 렌더링")
    check(pg.locator("#cert-search").get_attribute("placeholder").find("검색") >= 0, "검색바 안내 문구 표시")
    tabs = [t.split("\n")[0].strip() for t in pg.locator(".category-tab").all_inner_texts()]
    check(tabs == ["전체", "IT·데이터", "전기·설비", "안전·소방·방재", "건설·토목·환경", "기계·중장비", "생활·조리"],
          f"분야별 카테고리 필터 탭 7개 {tabs}")
    check(pg.locator("#cert-count").inner_text() == "전체 20종목", "초기 결과 라벨 '전체 20종목'")

    # 카테고리 필터
    pg.locator(".category-tab[data-category='안전·소방·방재']").click()
    pg.wait_for_timeout(160)
    cats = pg.locator(".cert-card h3").all_inner_texts()
    check(len(cats) == 6, f"안전·소방·방재 필터 → 6종목 ({cats})")
    check(set(cats) == {"산업안전기사", "방재기사", "건설안전기사", "소방설비기사(전기분야)",
                        "소방설비기사(기계분야)", "위험물산업기사"}, "안전·소방·방재 카테고리 구성")
    check("안전·소방·방재" in pg.locator("#cert-count").inner_text(), "필터 적용 결과 라벨 표시")
    pg.locator(".category-tab[data-category='IT·데이터']").click()
    pg.wait_for_timeout(140)
    it = pg.locator(".cert-card h3").all_inner_texts()
    check(it == ["정보처리기사", "빅데이터분석기사", "컴퓨터활용능력 1급", "컴퓨터활용능력 2급"],
          f"IT·데이터 필터 → 4종목 {it}")
    pg.locator(".category-tab[data-category='생활·조리']").click()
    pg.wait_for_timeout(140)
    check(pg.locator(".cert-card h3").all_inner_texts() == ["한식조리기능사", "제빵기능사"], "생활·조리 필터 → 한식조리기능사·제빵기능사")
    pg.locator(".category-tab[data-category='전기·설비']").click()
    pg.wait_for_timeout(140)
    check(pg.locator(".cert-card h3").all_inner_texts() == ["전기기사", "전기기능사", "전기산업기사"],
          "전기·설비 필터 → 전기기사·전기기능사·전기산업기사")
    pg.locator(".category-tab[data-category='전체']").click()
    pg.wait_for_timeout(140)
    check(pg.locator(".cert-card").count() == 20, "전체 탭 → 20종목 복귀")

    # 실시간 종목명 검색
    pg.fill("#cert-search", "소방")
    pg.wait_for_timeout(160)
    sn = pg.locator(".cert-card h3").all_inner_texts()
    check(sn == ["소방설비기사(전기분야)", "소방설비기사(기계분야)"], f"'소방' 검색 → 소방설비기사 2종목 우선 {sn}")
    check("'소방' 검색 결과 2종목" in pg.locator("#cert-count").inner_text(), "'소방' 검색 결과 라벨")
    check(pg.evaluate("document.activeElement && document.activeElement.id") == "cert-search", "검색 입력 중 포커스 유지")
    check(pg.locator("#cert-search-clear").is_visible(), "검색어 지우기 버튼 표시")
    shot(pg, "01c-home-search-filter.png")

    for query, expected in [("토목", ["토목기사"]), ("빅데이터", ["빅데이터분석기사"]),
                            ("한식", ["한식조리기능사"]), ("굴착", ["굴착기운전기능사"])]:
        pg.fill("#cert-search", query)
        pg.wait_for_timeout(120)
        got = pg.locator(".cert-card h3").all_inner_texts()
        check(got == expected, f"'{query}' 검색 → {expected} (실제 {got})")
    pg.fill("#cert-search", "기능사")
    pg.wait_for_timeout(120)
    fn = pg.locator(".cert-card h3").all_inner_texts()
    check(set(fn) == {"지게차운전기능사", "굴착기운전기능사", "한식조리기능사", "전기기능사", "제빵기능사"} and len(fn) == 5,
          f"'기능사' 검색 → 기능사 5종목 {fn}")

    # 카테고리 + 검색어 조합
    pg.fill("#cert-search", "소방")
    pg.wait_for_timeout(120)
    pg.locator(".category-tab[data-category='건설·토목·환경']").click()
    pg.wait_for_timeout(140)
    check(pg.locator(".cert-card").count() == 0 and pg.locator("#cert-empty").is_visible(),
          "카테고리+검색 조합 결과 없음 → 빈 상태 표시")
    pg.locator("#cert-empty [data-action='reset-home-filter']").click()
    pg.wait_for_timeout(160)
    check(pg.locator(".cert-card").count() == 20 and pg.locator("#cert-search").input_value() == "",
          "빈 상태 '전체 종목 보기' → 검색어·필터 초기화")
    check(pg.locator("#cert-empty").is_hidden() and pg.locator("#cert-reset").is_hidden(), "초기화 후 빈 상태·초기화 버튼 숨김")

    # 검색 없는 결과
    pg.fill("#cert-search", "존재하지않는종목")
    pg.wait_for_timeout(140)
    check(pg.locator(".cert-card").count() == 0 and pg.locator("#cert-empty").is_visible(), "일치 종목 없으면 빈 상태 표시")
    check("존재하지않는종목" in pg.locator("#cert-empty").inner_text(), "빈 상태에 검색어 표시")
    pg.locator("#cert-search-clear").click()
    pg.wait_for_timeout(140)
    check(pg.locator(".cert-card").count() == 20 and pg.locator("#cert-search").input_value() == "", "검색어 지우기 버튼 → 전체 복귀")

    # 검색어 유지 상태로 종목 상세 → 뒤로
    pg.fill("#cert-search", "소방")
    pg.wait_for_timeout(140)
    pg.locator(".cert-card[data-cert-id='fire-protection-electrical-engineer'] button[data-action='go-cert']").click()
    pg.wait_for_selector(".cert-hero")
    check("소방설비기사(전기분야)" == pg.locator(".cert-hero h1").inner_text().strip(), "검색 결과 카드에서 종목 상세 이동")
    pg.locator(".back-link").click()
    pg.wait_for_selector(".cert-card")
    pg.wait_for_timeout(140)
    check(pg.locator(".cert-card").count() == 2 and pg.locator("#cert-search").input_value() == "소방",
          "상세에서 돌아와도 검색어·필터 상태 유지")
    pg.locator("#cert-reset").click()
    pg.wait_for_timeout(140)
    check(pg.locator(".cert-card").count() == 20, "필터 초기화 버튼 → 20종목")

    # 히어로 '종목 선택하기' 스크롤 버튼 (해시 라우팅 오류 없음)
    pg.evaluate("window.scrollTo(0, 0)")
    pg.locator(".hero-actions [data-action='scroll-certs']").click()
    pg.wait_for_timeout(350)
    check(pg.evaluate("location.hash") in ("", "#/"), "히어로 '종목 선택하기' 버튼이 라우트를 깨지 않음")
    check(pg.evaluate("window.scrollY") > 100, "히어로 '종목 선택하기' 버튼이 종목 목록으로 스크롤")
    pg.evaluate("window.scrollTo(0, 0)")


def verify_cert_pages(pg, base: str) -> None:
    section("3. 20개 종목 출제기준 · 공식 링크 · 교재 배너 · 시작 화면")
    expected = {
        "info-engineer": ("정보처리기사", 4, "80문항 · 120분"),
        "electrical-engineer": ("전기기사", 5, "100문항 · 150분"),
        "industrial-safety-engineer": ("산업안전기사", 5, "100문항 · 150분"),
        "disaster-prevention-engineer": ("방재기사", 4, "80문항 · 120분"),
        "forklift-operator": ("지게차운전기능사", 1, "60문항 · 60분"),
        "construction-safety-engineer": ("건설안전기사", 5, "100문항 · 150분"),
        "fire-protection-electrical-engineer": ("소방설비기사(전기분야)", 4, "80문항 · 120분"),
        "fire-protection-mechanical-engineer": ("소방설비기사(기계분야)", 4, "80문항 · 120분"),
        "architectural-engineer": ("건축기사", 4, "80문항 · 120분"),
        "civil-engineer": ("토목기사", 6, "120문항 · 180분"),
        "hazardous-materials-industrial-engineer": ("위험물산업기사", 3, "60문항 · 90분"),
        "bigdata-analysis-engineer": ("빅데이터분석기사", 4, "80문항 · 120분"),
        "air-environment-engineer": ("대기환경기사", 4, "80문항 · 120분"),
        "excavator-operator": ("굴착기운전기능사", 1, "60문항 · 60분"),
        "korean-cuisine-craftsman": ("한식조리기능사", 1, "60문항 · 60분"),
        "computer-literacy-1": ("컴퓨터활용능력 1급", 3, "60문항 · 60분"),
        "computer-literacy-2": ("컴퓨터활용능력 2급", 2, "40문항 · 40분"),
        "electrical-craftsman": ("전기기능사", 1, "60문항 · 60분"),
        "electrical-industrial-engineer": ("전기산업기사", 5, "100문항 · 150분"),
        "baking-craftsman": ("제빵기능사", 1, "60문항 · 60분"),
    }
    for cid, (name, subj_n, fact) in expected.items():
        hash_to(pg, "#/cert/" + cid, ".cert-hero")
        check(pg.locator(".cert-hero h1").inner_text().strip() == name, f"[{name}] 제목 표시")
        check(pg.locator(".subj-table tbody tr").count() == subj_n, f"[{name}] 출제기준 과목 {subj_n}개 행")
        check(fact in pg.locator(".cert-hero-facts").inner_text(), f"[{name}] 문항·시간 '{fact}' 표시")
        check(pg.locator(".setup-meta .chip").count() == subj_n, f"[{name}] 샘플 모의고사 과목 배분 칩 {subj_n}개")
        check(pg.locator(".books-banner .book-card").count() >= 2, f"[{name}] 추천 교재 카드 2개 이상")
        check(pg.locator(".ad-placeholder[data-ad-key='certTop']").count() == 1 and
              pg.locator(".ad-placeholder[data-ad-key='certBottom']").count() == 1, f"[{name}] 애드센스 슬롯(certTop/Bottom)")
        check(pg.locator("button[data-action='start-exam']").count() == 1, f"[{name}] 모의고사 시작 버튼")
        check(pg.locator(".radio-card input[name='exam-mode']").count() == 2, f"[{name}] 모드 선택(실전/연습) 2개")
        # 공식 기출·공개문제 바로가기 섹션 (2026-12-23)
        check(pg.locator("#official-links h2").inner_text().strip() == "공식 기출·공개문제 바로가기",
              f"[{name}] 공식 기출·공개문제 바로가기 섹션")
        links = pg.locator(".official-links a.official-link")
        check(links.count() >= 2, f"[{name}] 공식 링크 {links.count()}개")
        link_meta = pg.evaluate("""() => Array.from(document.querySelectorAll('.official-links a.official-link')).map(a => ({href: a.href, target: a.target, rel: a.rel}))""")
        hosts_ok = all(l["href"].startswith("https://www.q-net.or.kr/") or l["href"].startswith("https://license.korcham.net/") or l["href"].startswith("https://www.dataq.or.kr/")
                       for l in link_meta)
        check(hosts_ok and all(l["target"] == "_blank" and "noopener" in (l["rel"] or "") for l in link_meta),
              f"[{name}] 공식 링크 도메인·새 창 설정")
        check(pg.locator(".official-note").count() == 1 and len(pg.locator(".official-note").inner_text()) > 10,
              f"[{name}] 공식 링크 안내 문구")
        if cid == "disaster-prevention-engineer":
            shot(pg, "03-cert-disaster.png")
        if cid == "info-engineer":
            shot(pg, "03a-cert-info.png")
            pg.locator(".books-banner").scroll_into_view_if_needed()
            pg.wait_for_timeout(120)
            shot(pg, "03b-cert-books.png")
        if cid == "architectural-engineer":
            shot(pg, "03d-cert-architecture.png")
        if cid == "fire-protection-electrical-engineer":
            shot(pg, "03f-cert-fire-elec.png")

    # 2027 변경점·개정 기준 문구 확인
    checks = [
        ("disaster-prevention-engineer", "2027년 변경점", ["4과목", "80문항"]),
        ("construction-safety-engineer", "2027년 변경점", ["5과목 100문항", "2026년 1월 1일"]),
        ("architectural-engineer", "2027년 변경점", ["4과목 80문항", "건축관계법규"]),
        ("civil-engineer", "2027년 변경점", ["6과목 120문항", "2028년"]),
        ("hazardous-materials-industrial-engineer", "2027년 변경점", ["3과목 60문항", "2025년 1월 1일"]),
        ("bigdata-analysis-engineer", "2027년 변경점", ["주성분분석", "제14회"]),
        ("air-environment-engineer", "2027년 변경점", ["4과목 80문항", "대기환경관리"]),
        ("fire-protection-electrical-engineer", "2027년 변경점", ["4과목 80문항", "화재안전기술기준"]),
        ("fire-protection-mechanical-engineer", "2027년 변경점", ["4과목 80문항", "소방유체역학"]),
        ("computer-literacy-1", "2027년 변경점", ["Windows 11", "인공지능(AI) 기초 활용"]),
        ("computer-literacy-2", "2027년 변경점", ["Windows 11", "인공지능(AI) 기초 활용"]),
        ("electrical-craftsman", "2027년 변경점", ["인입선 및 배전선공사", "60문항"]),
        ("electrical-industrial-engineer", "2027년 변경점", ["5과목 100문항", "회로이론"]),
        ("baking-craftsman", "2027년 변경점", ["60문항·60분", "4개"]),
    ]
    for cid, heading, needles in checks:
        hash_to(pg, "#/cert/" + cid, ".cert-hero")
        notice = pg.locator(".notice").inner_text()
        check(heading in notice and all(n in notice for n in needles),
              f"[{cid}] 2027 기준 안내 문구 ({', '.join(needles)})")
    # 이전 기준 보기 보존 확인
    for cid, needle in [("construction-safety-engineer", "6과목"), ("architectural-engineer", "건축관계법규"),
                        ("air-environment-engineer", "대기환경 관계 법규"), ("hazardous-materials-industrial-engineer", "일반화학"),
                        ("bigdata-analysis-engineer", "2024-01-01"), ("computer-literacy-1", "2024-01-01"),
                        ("electrical-craftsman", "2024-01-01"), ("baking-craftsman", "2023-01-01")]:
        hash_to(pg, "#/cert/" + cid, ".cert-hero")
        prev = pg.locator("details.more").text_content() or ""
        check(needle in prev, f"[{cid}] 이전 기준 보기 포함: {needle}")

    # 주요항목 개수·과락 없음 확인 (기능사)
    topic_expect = [
        ("forklift-operator", 9, "과락 없음"),
        ("excavator-operator", 6, "과락 없음"),
        ("korean-cuisine-craftsman", 16, "과락 없음"),
        ("civil-engineer", 12, "과목 40 · 평균 60"),
        ("architectural-engineer", 3 + 7 + 6 + 5, "과목 40 · 평균 60"),
        ("electrical-craftsman", 20, "과락 없음"),
        ("baking-craftsman", 4, "과락 없음"),
        ("computer-literacy-1", 3 + 7 + 6, "과목 40 · 평균 60"),
        ("computer-literacy-2", 3 + 7, "과목 40 · 평균 60"),
        ("electrical-industrial-engineer", 8 + 7 + 7 + 9 + 5, "과목 40 · 평균 60"),
    ]
    for cid, n_topics, fact in topic_expect:
        hash_to(pg, "#/cert/" + cid, ".cert-hero")
        check(pg.locator(".topic-chips .chip").count() == n_topics, f"[{cid}] 출제기준 주요항목 {n_topics}개 표시")
        check(fact in pg.locator(".cert-hero-facts").inner_text(), f"[{cid}] 합격기준 문구 '{fact}'")

    # 2026-12-22 문항 확충: 종목별 문항 뱅크·화면 표기 확인
    total_loaded = pg.evaluate("() => Object.values(window.__CERT_CBT_DATA__.questions).reduce((a, b) => a + b.length, 0)")
    check(total_loaded == 513, f"전체 문항 뱅크 513문항 로드 (실제 {total_loaded})")
    expanded = {
        "info-engineer": 37, "electrical-engineer": 37, "industrial-safety-engineer": 37,
        "disaster-prevention-engineer": 100, "civil-engineer": 100, "architectural-engineer": 30,
        "fire-protection-electrical-engineer": 20, "fire-protection-mechanical-engineer": 20,
        "computer-literacy-1": 12, "computer-literacy-2": 12, "electrical-craftsman": 12,
        "electrical-industrial-engineer": 12, "baking-craftsman": 12,
    }
    for cid, n in expanded.items():
        hash_to(pg, "#/cert/" + cid, ".cert-hero")
        loaded = pg.evaluate("(id) => window.__CERT_CBT_DATA__.questions[id].length", cid)
        check(loaded == n, f"[{cid}] 문항 뱅크 {n}문항 로드 (실제 {loaded})")
        app_text = pg.locator("#app").inner_text()
        check(f"자체 제작 {n}문항" in app_text, f"[{cid}] 종목 화면에 '자체 제작 {n}문항' 표시")


def verify_info_exam(pg, base: str) -> None:
    section("4. 실전 모드 풀이 (정보처리기사 · 타이머 · 답안표 · 제출 · 채점)")
    hash_to(pg, "#/cert/info-engineer", ".cert-hero")
    pg.locator("button[data-action='start-exam']").click()
    pg.wait_for_selector(".q-panel")
    check(pg.evaluate("location.hash") == "#/exam", "시험 시작 시 #/exam 라우트로 이동")
    check("실전 모드" in pg.locator(".exam-top").inner_text(), "상단 바에 '실전 모드' 표시")
    check("문제 1 / 37" in pg.locator(".q-count").inner_text().replace("\n", " "), "진행 표시 '문제 1 / 37'")
    check("생성(Creational)" in pg.locator(".q-title").inner_text(), "1번 문항(디자인 패턴) 표시")
    check(pg.locator(".q-panel button[data-action='select-option']").count() == 4, "보기 4개 렌더링")
    t1 = pg.locator("#timerText").inner_text()
    try:
        pg.wait_for_function("(t) => { const el = document.querySelector('#timerText'); return el && el.textContent !== t; }", arg=t1, timeout=4000)
    except Exception:
        pass
    t2 = pg.locator("#timerText").inner_text()
    check(t1 != t2 and t1 != "00:00", f"타이머 카운트다운 동작 ({t1} → {t2})")
    check(pg.locator(".tabbar").is_hidden() and pg.locator(".topbar").is_hidden(), "응시 중 탭바·상단바 숨김")
    check(pg.locator(".exam-side .sheet-cell").count() == 37, "데스크톱 사이드바 답안표 37칸")

    # 검토 표시
    pg.locator("button[data-action='toggle-flag']").click()
    check("검토 표시됨" in pg.locator("button[data-action='toggle-flag']").inner_text(), "검토 표시(별표) 토글")
    pg.locator("button[data-action='toggle-flag']").click()

    # 답안표 모달 → 이동
    pg.locator(".exam-nav button[data-action='toggle-sheet']").click()
    pg.wait_for_selector("[data-modal='sheet']")
    check(pg.locator("[data-modal='sheet'] .sheet-cell").count() == 37, "답안표 모달 37칸")
    pg.locator("[data-modal='sheet'] .sheet-cell[data-index='2']").click()
    pg.wait_for_timeout(120)
    check(pg.locator("[data-modal='sheet']").count() == 0, "답안표에서 문항 이동 시 모달 닫힘")
    check("문제 3 / 37" in pg.locator(".q-count").inner_text().replace("\n", " "), "답안표에서 3번 문항으로 이동")
    pg.locator(".exam-nav button[data-action='toggle-sheet']").click()
    pg.locator("[data-modal='sheet'] .sheet-cell[data-index='0']").click()
    pg.wait_for_timeout(120)

    # 문항 풀이: 0, 4번 오답 / 나머지 정답 → 10/12 = 83점
    qs = pg.evaluate("window.__CERT_CBT_DATA__.questions['info-engineer']")
    check(len(qs) == 37, "정보처리기사 문항 37개 로드")
    wrong_set = {0, 4}
    answer_current(pg, qs[0]["answerIndex"], wrong=True)
    check(pg.locator(".opt.selected").count() == 1 and pg.locator(".explain-box").count() == 0,
          "실전 모드: 보기 선택만 표시(즉시 채점/해설 없음)")
    shot(pg, "04-exam-info-q1.png")

    for idx in range(1, len(qs)):
        pg.locator(".exam-nav button[data-action='next-question']").click()
        pg.wait_for_timeout(50)
        answer_current(pg, qs[idx]["answerIndex"], wrong=(idx in wrong_set))
    check("문제 37 / 37" in pg.locator(".q-count").inner_text().replace("\n", " "), "37번 문항까지 진행")
    check(pg.locator(".exam-nav button[data-action='submit-exam']").count() == 1, "마지막 문항에서 제출 버튼 전환")
    check(pg.locator(".exam-side h3 small").inner_text().strip().startswith("37/37"), "답안표 응답 카운트 37/37")

    # 제출 확인 모달
    pg.locator(".exam-top [data-action='submit-exam']").click()
    pg.wait_for_selector(".modal[role='dialog']")
    check("제출할까요?" in pg.locator(".modal").inner_text(), "제출 확인 모달 표시")
    check("모든 문항에 답했습니다" in pg.locator(".modal").inner_text(), "전 문항 응답 시 확인 문구")
    shot(pg, "05-submit-modal.png")
    pg.locator("[data-action='confirm-submit']").click()
    pg.wait_for_function("location.hash === '#/result'")
    pg.wait_for_selector(".result-hero")
    pg.wait_for_timeout(150)

    # 결과 확인
    check(pg.locator(".score-num").inner_text().replace("\n", "").startswith("95"), "환산 점수 95점 표시")
    check(pg.locator(".verdict").inner_text().strip() == "합격" and "pass" in pg.locator(".verdict").get_attribute("class"),
          "합격 판정 배지 표시")
    check("35 / 37문항 정답" in pg.locator(".result-sub").inner_text(), "맞힌 문항 35/37 표시")
    scores = [x.strip() for x in pg.locator(".bd-row .bd-score").all_inner_texts()]
    check(scores == ["90점", "89점", "100점", "100점"], f"과목별 점수 {scores}")
    badges = [x.strip() for x in pg.locator(".bd-row .bd-badge").all_inner_texts()]
    check(badges == ["통과", "통과", "통과", "통과"], f"과목별 통과/과락 배지 {badges}")
    check(pg.locator(".review-item").count() == 37, "문항별 해설 37개 렌더링")
    check(pg.locator(".review-item.wrong").count() == 2 and pg.locator(".rv-res.no").count() == 2, "오답 2문항 표시")
    # 교재 자동 매칭(약점 과목: 데이터베이스 구축 — 8/9 = 89점이 가장 낮음)
    books = pg.locator(".books-banner")
    check("데이터베이스 구축" in books.inner_text() and "약점 과목" in books.inner_text(), "약점 과목 맞춤 교재 자동 매칭 안내")
    first_book_id = pg.locator(".book-card").first.get_attribute("data-book-id")
    check(first_book_id == "info-subject-db", f"약점 과목 교재 카드 우선 배치 ({first_book_id})")
    href = pg.locator(".book-card").first.get_attribute("href")
    rel = pg.locator(".book-card").first.get_attribute("rel")
    check(href.startswith("https://www.coupang.com/np/search?q=") and "sponsored" in (rel or ""), "쿠팡 검색 링크 + sponsored 표기")
    check("쿠팡 파트너스 활동" in books.inner_text(), "쿠팡 파트너스 고지 문구 표시")
    check(pg.locator(".ad-placeholder[data-ad-key='resultTop']").count() == 1 and
          pg.locator(".ad-placeholder[data-ad-key='resultBottom']").count() == 1, "결과 화면 애드센스 슬롯(resultTop/Bottom)")
    pg.evaluate("window.scrollTo(0, 0)")
    pg.wait_for_timeout(120)
    shot(pg, "06-result-top.png")
    shot(pg, "06b-result-full.png", full_page=True)

    # 로컬 저장 확인
    attempts = storage(pg, "certcbt.v1.attempts", [])
    wrong_map = storage(pg, "certcbt.v1.wrong", {})
    check(len(attempts) == 1 and attempts[0]["score"] == 95 and attempts[0]["passed"] is True, "응시 기록 localStorage 저장(95점·합격)")
    check(set(wrong_map.keys()) == {"info-engineer:ie-01", "info-engineer:ie-05"}, f"오답노트 2건 자동 저장 {sorted(wrong_map.keys())}")
    check(pg.locator("#navWrongBadge").is_visible() and pg.locator("#navWrongBadge").inner_text() == "2", "상단 오답노트 배지 2 표시")

    # 오답 필터 + 해설 펼침
    pg.locator("[data-action='set-review-filter'][data-filter='wrong']").click()
    pg.wait_for_timeout(180)
    check(pg.locator(".review-item").count() == 2, "필터 '틀린 문항만' → 2문항")
    check(pg.locator(".review-item[open]").count() == 2, "틀린 문항은 해설이 기본 펼침")
    check(pg.locator(".review-item").first.locator(".opt-exp").count() == 4, "보기별 상세 해설 4개 표시(오답 복습)")
    check("디자인 패턴" in pg.locator(".review-item").first.inner_text(), "오답 해설 내용 표시(디자인 패턴)")
    pg.wait_for_timeout(200)
    shot(pg, "07-result-review-wrong.png")
    pg.evaluate("window.scrollTo(0, 0)")
    pg.locator("[data-action='set-review-filter'][data-filter='all']").click()
    pg.wait_for_timeout(180)
    check(pg.locator(".review-item").count() == 37, "필터 '전체' → 37문항")


def verify_disaster_practice(pg, base: str) -> None:
    section("5. 연습 모드 즉시 채점·보기별 해설 (방재기사)")
    hash_to(pg, "#/cert/disaster-prevention-engineer", ".cert-hero")
    pg.locator(".radio-card input[name='exam-mode'][value='practice']").check()
    pg.locator("button[data-action='start-exam']").click()
    pg.wait_for_selector(".q-panel")
    check("연습 · 즉시 채점" in pg.locator(".exam-top").inner_text(), "상단 바에 '연습 · 즉시 채점' 표시")
    qs = pg.evaluate("window.__CERT_CBT_DATA__.questions['disaster-prevention-engineer']")
    check(len(qs) == 100 and qs[0]["subject"] == "재난관리", "방재기사 100문항 로드")
    # 1번 문항에 일부러 오답 선택
    wrong_pick = (qs[0]["answerIndex"] + 1) % 4
    pg.locator(".q-panel button[data-action='select-option']").nth(wrong_pick).click()
    pg.wait_for_timeout(250)
    check(pg.locator(".explain-box[data-explain='practice']").count() == 1, "보기 선택 즉시 채점·해설 표시")
    check("아쉬워요" in pg.locator(".explain-box").inner_text(), "오답 안내 문구 표시")
    check(pg.locator(".q-panel .opt-exp").count() == 4, "보기별 상세 해설 4개 표시")
    check(pg.locator(".q-panel .opt.correct").count() == 1 and pg.locator(".q-panel .opt.wrong").count() == 1, "정답/오답 보기 색 구분")
    check(pg.locator(".answer-badge").inner_text().strip().startswith("정답"), "정답 보기 번호 배지")
    check(pg.locator(".q-panel button[data-action='select-option']").first.is_disabled(), "채점 후 보기 잠금")
    wrong_map = storage(pg, "certcbt.v1.wrong", {})
    check("disaster-prevention-engineer:dp-01" in wrong_map, "연습 모드 오답이 오답노트에 즉시 저장")
    pg.evaluate("window.scrollTo(0, 0)")
    pg.wait_for_timeout(120)
    shot(pg, "08-practice-explain.png")

    # 이 문항 다시 풀기 → 정답
    pg.locator("button[data-action='retry-question']").click()
    pg.wait_for_timeout(120)
    check(pg.locator(".explain-box").count() == 0, "'이 문항 다시 풀기'로 초기화")
    pg.locator(".q-panel button[data-action='select-option']").nth(qs[0]["answerIndex"]).click()
    pg.wait_for_timeout(200)
    check("정답입니다" in pg.locator(".explain-box").inner_text(), "재시도 정답 시 즉시 정답 안내")

    # 나머지 문항 모두 정답
    for idx in range(1, len(qs)):
        pg.locator(".exam-nav button[data-action='next-question']").click()
        pg.wait_for_timeout(40)
        answer_current(pg, qs[idx]["answerIndex"], wrong=False)
        if idx == 1:
            pg.wait_for_timeout(150)
            check("정답입니다" in pg.locator(".explain-box").inner_text(), "2번 문항 즉시 채점 동작")
    pg.locator(".exam-top [data-action='submit-exam']").click()
    pg.wait_for_selector(".modal[role='dialog']")
    pg.locator("[data-action='confirm-submit']").click()
    pg.wait_for_function("location.hash === '#/result'")
    pg.wait_for_selector(".result-hero")
    pg.wait_for_timeout(150)
    check(pg.locator(".score-num").inner_text().replace("\n", "").startswith("100"), "연습 모드 결과 100점")
    check(pg.locator(".verdict").inner_text().strip() == "합격", "연습 모드 결과 합격 배지")
    check(pg.locator(".review-item").count() == 100 and pg.locator(".review-item.wrong").count() == 0, "연습 모드 결과: 100문항 모두 정답")
    check(pg.locator(".bd-row").count() == 4, "방재기사 과목별 성적 4과목")
    first_book_id = pg.locator(".book-card").first.get_attribute("data-book-id")
    check(first_book_id == "disaster-general-1", f"100점(약점 과목 없음) 시 종목 대표 교재 노출 ({first_book_id})")
    check("오답노트에서 다시 풀기" in pg.locator(".result-actions").first.inner_text(), "결과 화면에 오답노트 복습 버튼")


def verify_notebook(pg, base: str) -> None:
    section("6. 오답노트 · 오답만 다시 풀기(맞히면 정리)")
    hash_to(pg, "#/notebook", ".page-head")
    check(pg.locator(".note-card").count() == 3, "오답노트 3건(정보처리기사 2 + 방재기사 1)")
    check(pg.locator(".note-group").count() == 2, "종목별 2개 그룹 표시")
    chips = pg.locator(".filter-chips").inner_text().replace("\n", " ")
    check("전체 3" in chips and "방재기사 1" in chips and "정보처리기사 2" in chips, f"필터 칩 카운트 {chips}")
    shot(pg, "09-notebook.png")
    # 방재기사 필터 → 펼치기
    pg.locator("[data-action='notebook-filter'][data-cert='disaster-prevention-engineer']").click()
    pg.wait_for_timeout(150)
    check(pg.locator(".note-card").count() == 1, "방재기사 필터 → 1건")
    pg.locator("[data-action='toggle-notebook']").click()
    pg.wait_for_timeout(150)
    check(pg.locator(".note-body .opt-exp").count() == 4, "오답노트 펼침 시 보기별 해설 4개")
    pg.locator("[data-action='toggle-notebook']").click()
    pg.wait_for_timeout(100)
    # 오답만 다시 풀기
    pg.locator("[data-action='practice-wrong-btn']").click()
    pg.wait_for_selector(".q-panel")
    check("문제 1 / 1" in pg.locator(".q-count").inner_text().replace("\n", " "), "오답 복습 세션 1문항 시작")
    pg.locator(".q-panel button[data-action='select-option']").nth(0).click()
    pg.wait_for_timeout(220)
    check("오답노트에서 정리했어요" in pg.locator("#toast").inner_text(), "복습에서 정답 → 오답노트 정리 토스트")
    wrong_map = storage(pg, "certcbt.v1.wrong", {})
    check("disaster-prevention-engineer:dp-01" not in wrong_map, "정답 맞힌 문항 오답노트에서 제거됨")
    pg.locator(".exam-top [data-action='submit-exam']").click()
    pg.wait_for_selector(".modal[role='dialog']")
    pg.locator("[data-action='confirm-submit']").click()
    pg.wait_for_function("location.hash === '#/result'")
    pg.wait_for_selector(".result-hero")
    pg.wait_for_timeout(150)
    check(pg.locator(".verdict").inner_text().strip() == "복습 완료", "오답 복습 결과 '복습 완료' 배지")
    check("합격 판정에 사용하지 않습니다" in pg.locator(".result-note").inner_text(), "오답 복습은 합격 판정 미사용 안내")
    # 오답노트 돌아가서 삭제
    hash_to(pg, "#/notebook", ".page-head")
    check(pg.locator(".note-card").count() == 2, "오답노트 2건(정보처리기사만 남음)")
    pg.locator("[data-action='notebook-filter'][data-cert='all']").click()
    pg.wait_for_timeout(150)
    pg.locator("[data-action='remove-notebook']").first.click()
    pg.wait_for_timeout(150)
    check(pg.locator(".note-card").count() == 1, "오답노트 삭제 동작 → 1건")
    check("삭제했어요" in pg.locator("#toast").inner_text(), "삭제 토스트 표시")


def verify_report(pg, base: str) -> None:
    section("7. 기출 키워드 제보 폼 (로컬 저장 · 검증)")
    hash_to(pg, "#/report", ".page-head")
    check("프로토타입 모드" in pg.locator(".status-pill").inner_text(), "Supabase 미설정 시 프로토타입 모드 안내")
    check(pg.locator("#report-subject").is_disabled(), "종목 선택 전 과목 셀렉트 비활성")
    pg.select_option("#report-cert", "info-engineer")
    pg.wait_for_timeout(100)
    check(pg.locator("#report-subject").is_enabled(), "종목 선택 시 과목 셀렉트 활성화")
    subj_opts = pg.locator("#report-subject option").all_inner_texts()
    check(len(subj_opts) == 5 and "데이터베이스 구축" in subj_opts, f"정보처리기사 과목 옵션 4개+전체 {subj_opts}")
    # 빈 제출 → 검증 오류
    pg.locator("#report-submit").click()
    pg.wait_for_timeout(150)
    check(pg.locator("#report-status .alert.error").count() == 1, "필수값 누락 시 오류 안내")
    check(len(storage(pg, "certcbt.v1.reports", [])) == 0, "검증 실패 시 저장 안 됨")
    # 정상 작성
    pg.select_option("#report-subject", "데이터베이스 구축")
    pg.fill("#report-round", "2027년 1회")
    pg.fill("#report-keyword", "RAID 5 패리티")
    pg.fill("#report-detail", "보기 각각이 맞는지 헷갈렸어요. 패리티 분산 문제였습니다.")
    pg.fill("#report-reporter", "수험생A")
    check(pg.locator("#keyword-count").inner_text() == str(len("RAID 5 패리티")), "키워드 글자 수 카운터")
    pg.check("#report-consent")
    pg.locator("#report-submit").click()
    pg.wait_for_selector("#report-success")
    pg.wait_for_timeout(150)
    check("RAID 5 패리티" in pg.locator("#report-success").inner_text(), "제보 접수 성공 메시지")
    check("프로토타입 모드" in pg.locator("#report-success").inner_text(), "로컬 임시 저장 안내 표시")
    reports = storage(pg, "certcbt.v1.reports", [])
    check(len(reports) == 1 and reports[0]["status"] == "pending", "제보가 localStorage 대기열에 저장")
    check(reports[0]["payload"]["cert_id"] == "info-engineer" and reports[0]["payload"]["subject"] == "데이터베이스 구축"
          and reports[0]["payload"]["keyword"] == "RAID 5 패리티", "제보 payload 필드 정확")
    check("RAID 5 패리티" in pg.locator(".recent-reports").inner_text() and "전송 대기" in pg.locator(".recent-reports").inner_text(),
          "최근 제보 목록에 '전송 대기' 표시")
    check(pg.locator(".ad-placeholder[data-ad-key='reportBottom']").count() == 1, "제보 화면 애드센스 슬롯")
    pg.evaluate("window.scrollTo(0, 0)")
    pg.wait_for_timeout(120)
    shot(pg, "10-report.png")
    shot(pg, "10b-report-full.png", full_page=True)


def verify_new_cert_exam(pg, base: str) -> None:
    section("8. 신규 종목 응시·채점 (건축기사 실전 · 한식조리기능사 연습)")
    # 건축기사 실전 모드: 30문항, 0·4번 오답 → 93점
    hash_to(pg, "#/cert/architectural-engineer", ".cert-hero")
    pg.locator("button[data-action='start-exam']").click()
    pg.wait_for_selector(".q-panel")
    qs = pg.evaluate("window.__CERT_CBT_DATA__.questions['architectural-engineer']")
    check(len(qs) == 30, "건축기사 문항 30개 로드")
    check("문제 1 / 30" in pg.locator(".q-count").inner_text().replace("\n", " "), "건축기사 30문항 진행 표시")
    check(pg.locator(".exam-side .sheet-cell").count() == 30, "건축기사 사이드바 답안표 30칸")
    check(pg.locator("#timerText").inner_text().startswith("45:") or pg.locator("#timerText").inner_text().startswith("44:"),
          f"건축기사 환산 타이머 45분 시작 ({pg.locator('#timerText').inner_text()})")
    wrong_set = {0, 4}
    for idx in range(len(qs)):
        answer_current(pg, qs[idx]["answerIndex"], wrong=(idx in wrong_set))
        if idx < len(qs) - 1:
            pg.locator(".exam-nav button[data-action='next-question']").click()
            pg.wait_for_timeout(45)
    pg.locator(".exam-top [data-action='submit-exam']").click()
    pg.wait_for_selector(".modal[role='dialog']")
    pg.locator("[data-action='confirm-submit']").click()
    pg.wait_for_function("location.hash === '#/result'")
    pg.wait_for_selector(".result-hero")
    pg.wait_for_timeout(150)
    check(pg.locator(".score-num").inner_text().replace("\n", "").startswith("93"), "건축기사 결과 93점")
    check(pg.locator(".verdict").inner_text().strip() == "합격", "건축기사 합격 배지")
    check("28 / 30문항 정답" in pg.locator(".result-sub").inner_text(), "건축기사 28/30문항 정답 표시")
    scores = [x.strip() for x in pg.locator(".bd-row .bd-score").all_inner_texts()]
    check(scores == ["88점", "88점", "100점", "100점"], f"건축기사 과목별 점수 {scores}")
    check(pg.locator(".review-item").count() == 30 and pg.locator(".review-item.wrong").count() == 2,
          "건축기사 문항별 해설 30개·오답 2문항")
    wrong_map = storage(pg, "certcbt.v1.wrong", {})
    check("architectural-engineer:ar-01" in wrong_map and "architectural-engineer:ar-05" in wrong_map,
          "건축기사 오답 2건 오답노트 자동 저장")
    pg.evaluate("window.scrollTo(0, 0)")
    pg.wait_for_timeout(120)
    shot(pg, "14-new-exam-result.png")

    # 오답노트에 신규 종목 그룹·필터 동작
    hash_to(pg, "#/notebook", ".page-head")
    check(pg.locator(".note-group").count() >= 2, f"오답노트에 신규 종목 그룹 표시 ({pg.locator('.note-group').count()}개)")
    pg.locator("[data-action='notebook-filter'][data-cert='architectural-engineer']").click()
    pg.wait_for_timeout(150)
    check(pg.locator(".note-card").count() == 2, "오답노트 건축기사 필터 → 2건")

    # 한식조리기능사 연습 모드 전부 정답 → 단일 과목 주요항목별 성적
    hash_to(pg, "#/cert/korean-cuisine-craftsman", ".cert-hero")
    pg.locator(".radio-card input[name='exam-mode'][value='practice']").check()
    pg.locator("button[data-action='start-exam']").click()
    pg.wait_for_selector(".q-panel")
    kq = pg.evaluate("window.__CERT_CBT_DATA__.questions['korean-cuisine-craftsman']")
    check(len(kq) == 10, "한식조리기능사 문항 10개 로드")
    for idx in range(10):
        answer_current(pg, kq[idx]["answerIndex"], wrong=False)
        pg.wait_for_timeout(60)
        if idx < 9:
            pg.locator(".exam-nav button[data-action='next-question']").click()
            pg.wait_for_timeout(60)
    pg.locator(".exam-top [data-action='submit-exam']").click()
    pg.wait_for_selector(".modal[role='dialog']")
    pg.locator("[data-action='confirm-submit']").click()
    pg.wait_for_function("location.hash === '#/result'")
    pg.wait_for_selector(".result-hero")
    pg.wait_for_timeout(150)
    check(pg.locator(".score-num").inner_text().replace("\n", "").startswith("100"), "한식조리기능사 연습 결과 100점")
    check(pg.locator(".verdict").inner_text().strip() == "합격", "한식조리기능사 합격 배지")
    check("주요항목별 성적" in pg.locator("#app").inner_text(), "한식조리기능사 단일 과목 → 주요항목별 성적 표시")
    check(pg.locator(".bd-row").count() == 8, f"한식조리기능사 주요항목별 성적 {pg.locator('.bd-row').count()}행")
    foot = pg.locator(".bd-foot").inner_text()
    check("한식조리기능사는 단일 과목" in foot and "주요항목(8개)" in foot, f"단일 과목 안내 문구 동적 표시: {foot[:60]}…")
    pg.evaluate("window.scrollTo(0, 0)")
    pg.wait_for_timeout(120)
    shot(pg, "15-korean-cuisine-result.png")


def verify_new_2026_certs(pg, base: str) -> None:
    section("8b. 신규 5종목 응시·채점 (컴활 1급 실전 · 전기기능사 연습)")
    # 컴퓨터활용능력 1급 실전 모드: 12문항(3과목×4), 1번만 오답 → 92점
    hash_to(pg, "#/cert/computer-literacy-1", ".cert-hero")
    pg.locator("button[data-action='start-exam']").click()
    pg.wait_for_selector(".q-panel")
    cqs = pg.evaluate("window.__CERT_CBT_DATA__.questions['computer-literacy-1']")
    check(len(cqs) == 12 and cqs[0]["subject"] == "컴퓨터 일반", "컴활 1급 12문항 로드 · 첫 문항 과목은 컴퓨터 일반")
    check("문제 1 / 12" in pg.locator(".q-count").inner_text().replace("\n", " "), "컴활 1급 12문항 진행 표시")
    check(pg.locator(".exam-side .sheet-cell").count() == 12, "컴활 1급 사이드바 답안표 12칸")
    check(pg.locator("#timerText").inner_text().startswith("12:0") or pg.locator("#timerText").inner_text().startswith("11:5"),
          f"컴활 1급 환산 타이머 12분 시작 ({pg.locator('#timerText').inner_text()})")
    for idx in range(len(cqs)):
        answer_current(pg, cqs[idx]["answerIndex"], wrong=(idx == 0))
        if idx < len(cqs) - 1:
            pg.locator(".exam-nav button[data-action='next-question']").click()
            pg.wait_for_timeout(45)
    pg.locator(".exam-top [data-action='submit-exam']").click()
    pg.wait_for_selector(".modal[role='dialog']")
    pg.locator("[data-action='confirm-submit']").click()
    pg.wait_for_function("location.hash === '#/result'")
    pg.wait_for_selector(".result-hero")
    pg.wait_for_timeout(150)
    check(pg.locator(".score-num").inner_text().replace("\n", "").startswith("92"), "컴활 1급 결과 92점")
    check(pg.locator(".verdict").inner_text().strip() == "합격", "컴활 1급 합격 배지")
    check("11 / 12문항 정답" in pg.locator(".result-sub").inner_text(), "컴활 1급 11/12문항 정답 표시")
    scores = [x.strip() for x in pg.locator(".bd-row .bd-score").all_inner_texts()]
    check(scores == ["75점", "100점", "100점"], f"컴활 1급 과목별 점수 {scores}")
    check(pg.locator(".review-item").count() == 12 and pg.locator(".review-item.wrong").count() == 1,
          "컴활 1급 문항별 해설 12개 · 오답 1문항")
    wrong_map = storage(pg, "certcbt.v1.wrong", {})
    check("computer-literacy-1:cl-01" in wrong_map, "컴활 1급 오답이 오답노트에 저장")
    pg.evaluate("window.scrollTo(0, 0)")
    pg.wait_for_timeout(120)
    shot(pg, "16-computer1-result.png")

    # 전기기능사 연습 모드 전부 정답 → 단일 과목 주요항목별 성적
    hash_to(pg, "#/cert/electrical-craftsman", ".cert-hero")
    pg.locator(".radio-card input[name='exam-mode'][value='practice']").check()
    pg.locator("button[data-action='start-exam']").click()
    pg.wait_for_selector(".q-panel")
    eqs = pg.evaluate("window.__CERT_CBT_DATA__.questions['electrical-craftsman']")
    check(len(eqs) == 12, "전기기능사 12문항 로드")
    for idx in range(len(eqs)):
        answer_current(pg, eqs[idx]["answerIndex"], wrong=False)
        pg.wait_for_timeout(50)
        if idx < len(eqs) - 1:
            pg.locator(".exam-nav button[data-action='next-question']").click()
            pg.wait_for_timeout(45)
    pg.locator(".exam-top [data-action='submit-exam']").click()
    pg.wait_for_selector(".modal[role='dialog']")
    pg.locator("[data-action='confirm-submit']").click()
    pg.wait_for_function("location.hash === '#/result'")
    pg.wait_for_selector(".result-hero")
    pg.wait_for_timeout(150)
    check(pg.locator(".score-num").inner_text().replace("\n", "").startswith("100"), "전기기능사 연습 결과 100점")
    check(pg.locator(".verdict").inner_text().strip() == "합격", "전기기능사 합격 배지")
    check("주요항목별 성적" in pg.locator("#app").inner_text(), "전기기능사 단일 과목 → 주요항목별 성적 표시")
    check(pg.locator(".bd-row").count() >= 8, f"전기기능사 주요항목별 성적 {pg.locator('.bd-row').count()}행")
    foot = pg.locator(".bd-foot").inner_text()
    check("전기기능사는 단일 과목" in foot, f"전기기능사 단일 과목 안내 문구: {foot[:50]}…")
    pg.evaluate("window.scrollTo(0, 0)")
    pg.wait_for_timeout(120)
    shot(pg, "17-electric-craftsman-result.png")


def verify_timer_timeout(browser, base: str) -> None:
    section("9. 타이머 만료 자동 제출 (Playwright clock)")
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    pg = ctx.new_page()
    attach_listeners(pg, "clock")
    pg.clock.install()
    pg.goto(base + "/index.html#/cert/forklift-operator")
    pg.wait_for_selector(".cert-hero")
    pg.locator("button[data-action='start-exam']").click()
    pg.wait_for_selector(".q-panel")
    t0 = pg.locator("#timerText").inner_text().strip()
    check(t0 == "12:00" or t0.startswith("11:"),
          f"지게차 환산 타이머 12분 시작 ({t0})")
    pg.clock.fast_forward(13 * 60 * 1000 + 500)
    pg.wait_for_timeout(400)
    try:
        pg.wait_for_selector(".result-hero", timeout=4000)
        ok = True
    except Exception:
        ok = False
    check(ok and pg.evaluate("location.hash") == "#/result", "시간 종료 시 자동으로 결과 화면 제출")
    if ok:
        check("시간 종료 자동 제출" in pg.locator(".result-sub").inner_text(), "자동 제출 표시 문구")
        check(pg.locator(".verdict").inner_text().strip() == "불합격", "미응답 0점 → 불합격 판정")
        check("2개" in pg.locator(".result-fail-reasons").inner_text() or "과락" in pg.locator(".result-fail-reasons").inner_text()
              or "평균 0점" in pg.locator(".result-fail-reasons").inner_text(), "불합격 사유 표시")
    ctx.close()


def verify_mobile(browser, base: str) -> None:
    section("10. 모바일 뷰포트 (390×844) 홈 검색·카테고리·응시·답안표·결과")
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    attach_listeners(pg, "mobile")
    pg.goto(base + "/index.html", wait_until="networkidle")
    pg.wait_for_selector(".cert-card")
    check(pg.locator(".tabbar").is_visible(), "모바일 하단 탭바 표시")
    check(pg.locator(".top-nav").is_hidden(), "모바일 상단 메뉴 숨김")
    check(pg.locator(".hero .hero-art").is_hidden(), "모바일 히어로 목업 숨김")
    check(pg.locator(".cert-card").count() == 20, "모바일 홈 종목 카드 20개")
    check(pg.locator("#cert-search").is_visible(), "모바일 검색바 표시")
    tabs_overflow = pg.evaluate("(() => { const el = document.querySelector('.category-tabs'); return el && el.scrollWidth > el.clientWidth; })()")
    check(bool(tabs_overflow), "모바일 카테고리 탭 가로 스크롤 가능")
    vp = pg.evaluate("({iw: innerWidth, sw: document.documentElement.scrollWidth})")
    check(vp["iw"] == 390 and vp["sw"] <= 390, f"모바일 홈 가로 넘침 없음 {vp}")
    pg.fill("#cert-search", "한식")
    pg.wait_for_timeout(150)
    check(pg.locator(".cert-card h3").all_inner_texts() == ["한식조리기능사"], "모바일 '한식' 검색 → 한식조리기능사")
    pg.locator("#cert-search-clear").click()
    pg.wait_for_timeout(150)
    check(pg.locator(".cert-card").count() == 20, "모바일 검색어 지우기 → 20종목")
    shot(pg, "02-home-mobile.png")
    shot(pg, "02b-home-mobile-full.png", full_page=True)

    hash_to(pg, "#/cert/forklift-operator", ".cert-hero")
    check("60문항 · 60분" in pg.locator(".cert-hero-facts").inner_text(), "모바일 지게차 출제기준 표시")
    shot(pg, "03c-cert-forklift-mobile.png")

    hash_to(pg, "#/cert/korean-cuisine-craftsman", ".cert-hero")
    check(pg.locator(".topic-chips .chip").count() == 16, "모바일 한식조리기능사 주요항목 16개 표시")
    check("과락 없음" in pg.locator(".cert-hero-facts").inner_text(), "모바일 한식조리기능사 과락 없음 표시")
    vp2 = pg.evaluate("({iw: innerWidth, sw: document.documentElement.scrollWidth})")
    check(vp2["sw"] <= 390, f"모바일 한식조리기능사 출제기준 화면 가로 넘침 없음 {vp2}")
    shot(pg, "03e-cert-korean-cuisine-mobile.png")

    # 모바일 신규 종목 + 공식 기출·공개문제 링크
    hash_to(pg, "#/cert/computer-literacy-1", ".cert-hero")
    check(pg.locator(".official-links a.official-link").count() == 4, "모바일 컴활 1급 공식 링크 4개")
    check(pg.locator(".official-links a.official-link").first.is_visible(), "모바일 공식 링크 카드 표시")
    vp3 = pg.evaluate("({iw: innerWidth, sw: document.documentElement.scrollWidth})")
    check(vp3["sw"] <= 390, f"모바일 컴활 1급 출제기준·공식 링크 가로 넘침 없음 {vp3}")
    shot(pg, "03g-cert-computer1-mobile.png")

    hash_to(pg, "#/cert/electrical-craftsman", ".cert-hero")
    check(pg.locator(".official-links a.official-link").count() == 3, "모바일 전기기능사 공식 링크 3개")
    check("공개문제" in pg.locator(".official-links").inner_text(), "모바일 전기기능사 공개문제 링크 표시")
    vp4 = pg.evaluate("({iw: innerWidth, sw: document.documentElement.scrollWidth})")
    check(vp4["sw"] <= 390, f"모바일 전기기능사 화면 가로 넘침 없음 {vp4}")
    shot(pg, "03h-cert-electric-craftsman-mobile.png")

    hash_to(pg, "#/cert/forklift-operator", ".cert-hero")
    pg.locator("button[data-action='start-exam']").click()
    pg.wait_for_selector(".q-panel")
    check(pg.locator(".exam-side").is_hidden(), "모바일에서 사이드바 숨김")
    check(pg.locator(".tabbar").is_hidden(), "응시 중 탭바 숨김")
    qs = pg.evaluate("window.__CERT_CBT_DATA__.questions['forklift-operator']")
    pg.locator(".q-panel button[data-action='select-option']").nth(qs[0]["answerIndex"]).click()
    pg.wait_for_timeout(120)
    shot(pg, "11-exam-mobile.png")
    pg.locator(".exam-nav button[data-action='toggle-sheet']").click()
    pg.wait_for_selector("[data-modal='sheet']")
    check(pg.locator("[data-modal='sheet'] .sheet-cell").count() == 12, "모바일 답안표 모달 12칸")
    shot(pg, "12-answer-sheet-mobile.png")
    pg.locator("[data-modal='sheet'] .sheet-cell[data-index='1']").click()
    pg.wait_for_timeout(150)
    check("문제 2 / 12" in pg.locator(".q-count").inner_text().replace("\n", " "), "모바일 답안표에서 2번 문항 이동")

    # 나가기 확인 모달
    pg.locator(".exam-top [data-action='leave-exam']").click()
    pg.wait_for_selector(".modal[role='dialog']")
    check("시험을 중단할까요?" in pg.locator(".modal").inner_text(), "응시 중 나가기 확인 모달")
    pg.locator("[data-action='confirm-leave']").click()
    pg.wait_for_timeout(200)
    check(pg.evaluate("location.hash") == "#/cert/forklift-operator", "나가기 후 종목 화면 복귀")

    # 모바일 전체 응시 → 결과
    pg.locator("button[data-action='start-exam']").click()
    pg.wait_for_selector(".q-panel")
    for idx in range(12):
        answer_current(pg, qs[idx]["answerIndex"], wrong=False)
        if idx < 11:
            pg.locator(".exam-nav button[data-action='next-question']").click()
            pg.wait_for_timeout(60)
    vp = pg.evaluate("({iw: innerWidth, sw: document.documentElement.scrollWidth, q: document.querySelector('.q-count').textContent.replace(/\\s+/g,' ').trim()})")
    check(vp["iw"] == 390 and vp["sw"] <= 390, f"모바일 마지막 문항에서도 가로 넘침 없음 {vp}")
    check("문제 12 / 12" in vp["q"], "모바일 12번 문항 진행")
    pg.locator(".exam-top [data-action='submit-exam']").click()
    pg.wait_for_selector(".modal[role='dialog']")
    pg.locator("[data-action='confirm-submit']").click()
    pg.wait_for_function("location.hash === '#/result'")
    pg.wait_for_selector(".result-hero")
    pg.wait_for_timeout(150)
    check(pg.locator(".score-num").inner_text().replace("\n", "").startswith("100"), "모바일 지게차 실전 100점")
    check(pg.locator(".verdict").inner_text().strip() == "합격", "모바일 결과 합격 배지")
    check(pg.locator(".bd-row").count() >= 9, f"지게차 주요항목별 성적 행 {pg.locator('.bd-row').count()}개")
    check("주요항목별 성적" in pg.locator("#app").inner_text(), "지게차 단일 과목 → 주요항목별 성적 표시")
    pg.evaluate("window.scrollTo(0, 0)")
    pg.wait_for_timeout(120)
    shot(pg, "13-result-mobile.png")
    ctx.close()


def main() -> int:
    SHOTS.mkdir(exist_ok=True)
    httpd, base = start_server()
    print("server:", base, "root:", ROOT)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--no-sandbox"])
            ctx = browser.new_context(viewport={"width": 1280, "height": 900})
            pg = ctx.new_page()
            attach_listeners(pg, "desktop")
            verify_home(pg, base)
            verify_search_filter(pg)
            verify_cert_pages(pg, base)
            verify_info_exam(pg, base)
            verify_disaster_practice(pg, base)
            verify_notebook(pg, base)
            verify_report(pg, base)
            verify_new_cert_exam(pg, base)
            verify_new_2026_certs(pg, base)
            ctx.close()
            verify_timer_timeout(browser, base)
            verify_mobile(browser, base)
            browser.close()
    except Exception:
        traceback.print_exc()
        RESULTS.append((False, "예외 발생: " + traceback.format_exc(limit=2).splitlines()[-1]))
    finally:
        httpd.shutdown()

    section("11. 콘솔/페이지 에러")
    check(len(PAGE_ERRORS) == 0, f"pageerror 0건 (실제 {len(PAGE_ERRORS)}) {PAGE_ERRORS[:3]}")
    check(len(CONSOLE_ISSUES) == 0, f"console.error 0건 (실제 {len(CONSOLE_ISSUES)}) {CONSOLE_ISSUES[:3]}")

    passed = sum(1 for ok, _ in RESULTS if ok)
    failed = [(ok, m) for ok, m in RESULTS if not ok]
    print("\n" + "=" * 62)
    print(f"검증 결과: {passed}/{len(RESULTS)} 통과 · 실패 {len(failed)}건")
    for _, m in failed:
        print("  FAILED:", m)
    summary = {
        "verifiedAt": time.strftime("%Y-%m-%d %H:%M:%S%z"),
        "passed": passed,
        "total": len(RESULTS),
        "failed": [m for _, m in failed],
        "checks": [{"ok": ok, "label": m} for ok, m in RESULTS],
        "pageErrors": PAGE_ERRORS,
        "consoleErrors": CONSOLE_ISSUES,
    }
    (SHOTS / "verification-summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
