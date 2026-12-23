#!/usr/bin/env python3
"""data/*.json 무결성 검사: 문항 수·과목 매핑·정답/해설 누락·교재 매칭·중복 ID."""
from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
ID_RE = re.compile(r"^[a-z]{2}-\d{2,3}$")
MIN_PER_CERT = 10
MIN_PER_SUBJECT = 2
EXPECTED_CERT_COUNT = 20
MIN_TOTAL_QUESTIONS = 513
ALLOWED_CATEGORIES = ["IT·데이터", "전기·설비", "안전·소방·방재", "건설·토목·환경", "기계·중장비", "생활·조리"]
OFFICIAL_HOSTS = ("www.q-net.or.kr", "license.korcham.net", "www.dataq.or.kr")
OFFICIAL_KINDS = ("public", "criteria", "info", "exam")


def load(path: Path):
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def main() -> int:
    errors: list[str] = []
    warnings: list[str] = []

    certs_doc = load(DATA / "certs.json")
    certs = certs_doc["certs"]
    books_doc = load(DATA / "books.json")

    if len(certs) != EXPECTED_CERT_COUNT:
        errors.append(f"종목 수가 {EXPECTED_CERT_COUNT}가 아님: {len(certs)}")
    cert_ids = [c["id"] for c in certs]
    if len(set(cert_ids)) != len(cert_ids):
        errors.append("certs.json 종목 ID 중복")

    # 검색·카테고리 필터용 메타데이터와 스키마 enum 동기화 검사
    schema = load(DATA / "schema.json")
    schema_enum = schema.get("properties", {}).get("certId", {}).get("enum", [])
    if schema_enum != cert_ids:
        errors.append(f"schema.json certId enum이 certs.json 종목 목록과 다름 ({len(schema_enum)}개 vs {len(cert_ids)}개)")
    cat_counts: Counter[str] = Counter()
    for cert in certs:
        for key in ("name", "shortName", "field", "category", "emoji", "color", "tagline"):
            if not str(cert.get(key, "")).strip():
                errors.append(f"[{cert.get('id')}] {key} 누락")
        if cert.get("category") not in ALLOWED_CATEGORIES:
            errors.append(f"[{cert.get('id')}] category '{cert.get('category')}' 이(가) 허용 목록에 없음")
        else:
            cat_counts[cert["category"]] += 1
        # 공식 기출·공개문제 바로가기 링크 (2026-12-23 추가)
        links = cert.get("officialLinks")
        if not isinstance(links, list) or len(links) < 2:
            errors.append(f"[{cert.get('id')}] officialLinks 2개 미만")
        else:
            for i, link in enumerate(links):
                where = f"[{cert.get('id')}] officialLinks[{i}]"
                if not str(link.get("label", "")).strip() or not str(link.get("desc", "")).strip():
                    errors.append(f"{where}: label/desc 누락")
                if link.get("kind") not in OFFICIAL_KINDS:
                    errors.append(f"{where}: kind '{link.get('kind')}' 오류")
                url = str(link.get("url", ""))
                if not url.startswith("https://"):
                    errors.append(f"{where}: url 은 https:// 여야 함 ({url})")
                elif not any(url.startswith("https://" + h + "/") for h in OFFICIAL_HOSTS):
                    errors.append(f"{where}: 공식 출처 도메인이 아님 ({url})")
        if not str(cert.get("officialNote", "")).strip():
            errors.append(f"[{cert.get('id')}] officialNote 누락")
    for cat in ALLOWED_CATEGORIES:
        if cat_counts[cat] == 0:
            errors.append(f"카테고리 '{cat}'에 종목이 없음")
    print("카테고리별 종목 수: " + ", ".join(f"{c} {cat_counts[c]}" for c in ALLOWED_CATEGORIES))

    cert_by_id = {c["id"]: c for c in certs}
    seen_ids: dict[str, str] = {}
    seen_questions: dict[str, str] = {}
    total_questions = 0

    for cert in certs:
        cid = cert["id"]
        cr = cert.get("criteria", {})
        for key in ("effectiveFrom", "effectiveTo", "method", "totalQuestions", "timeMinutes", "passScore", "subjects"):
            if key not in cr:
                errors.append(f"[{cid}] criteria.{key} 누락")
        subject_names = [s["name"] for s in cr.get("subjects", [])]
        if len(subject_names) != len(set(subject_names)):
            errors.append(f"[{cid}] 과목명 중복")
        declared = sum(s.get("questions", 0) for s in cr.get("subjects", []))
        if declared != cr.get("totalQuestions"):
            errors.append(f"[{cid}] 과목별 문항 합({declared}) != totalQuestions({cr.get('totalQuestions')})")

        qpath = DATA / "questions" / f"{cid}.json"
        if not qpath.exists():
            errors.append(f"[{cid}] 문항 파일 없음: {qpath}")
            continue
        qdoc = load(qpath)
        if qdoc.get("certId") != cid:
            errors.append(f"[{cid}] 문항 파일 certId 불일치: {qdoc.get('certId')}")
        if not qdoc.get("criteriaApplied"):
            errors.append(f"[{cid}] criteriaApplied 누락")
        qs = qdoc.get("questions", [])
        total_questions += len(qs)
        if len(qs) < MIN_PER_CERT:
            errors.append(f"[{cid}] 문항 수 {len(qs)} < 최소 {MIN_PER_CERT}")

        subj_counter: Counter[str] = Counter()
        for i, q in enumerate(qs, start=1):
            where = f"[{cid}] {q.get('id', f'#{i}')}"
            qid = q.get("id", "")
            if not ID_RE.match(qid):
                errors.append(f"{where}: id 형식 오류")
            if qid in seen_ids:
                errors.append(f"{where}: 문항 ID 중복 ({seen_ids[qid]})")
            seen_ids[qid] = cid
            if q.get("certId") != cid:
                errors.append(f"{where}: certId 불일치")
            subj = q.get("subject", "")
            if subj not in subject_names:
                errors.append(f"{where}: 과목 '{subj}' 이(가) certs.json 과목명과 불일치 {subject_names}")
            subj_counter[subj] += 1
            if not q.get("topic"):
                errors.append(f"{where}: topic 누락")
            if q.get("difficulty") not in (1, 2, 3):
                errors.append(f"{where}: difficulty 범위 오류")
            if len(q.get("question", "")) < 5:
                errors.append(f"{where}: question 누락/짧음")
            qtext = re.sub(r"\s+", " ", str(q.get("question", "")).strip())
            if qtext in seen_questions:
                errors.append(f"{where}: 문항 발문 중복 ({seen_questions[qtext]})")
            seen_questions[qtext] = qid
            opts = q.get("options", [])
            if len(opts) != 4 or any(not str(o).strip() for o in opts):
                errors.append(f"{where}: options 4개 필요")
            if len(set(opts)) != len(opts):
                errors.append(f"{where}: 보기 중복")
            ai = q.get("answerIndex")
            if not isinstance(ai, int) or not (0 <= ai <= 3):
                errors.append(f"{where}: answerIndex 오류")
            oex = q.get("optionExplanations", [])
            if len(oex) != 4 or any(not str(o).strip() for o in oex):
                errors.append(f"{where}: optionExplanations 4개 필요")
            if len(q.get("explanation", "")) < 20:
                errors.append(f"{where}: explanation 누락/짧음")
            kws = q.get("keywords", [])
            if not (1 <= len(kws) <= 5) or any(not str(k).strip() for k in kws):
                errors.append(f"{where}: keywords 오류")
            if q.get("source") != "self-authored":
                errors.append(f"{where}: source != self-authored")
            if not q.get("basis"):
                errors.append(f"{where}: basis 누락")
            extra = set(q.keys()) - {
                "id", "certId", "subject", "topic", "difficulty", "question", "code", "codeLang",
                "options", "answerIndex", "optionExplanations", "explanation", "keywords", "source",
                "basis", "revision",
            }
            if extra:
                warnings.append(f"{where}: 알 수 없는 필드 {sorted(extra)}")

        for sname in subject_names:
            if subj_counter[sname] < MIN_PER_SUBJECT:
                errors.append(f"[{cid}] 과목 '{sname}' 샘플 문항 {subj_counter[sname]}개 < 목표 {MIN_PER_SUBJECT}")
        print(f"  {cert['name']:<14} 문항 {len(qs):>2}개 · " + ", ".join(f"{k} {v}" for k, v in subj_counter.items()))

    # 교재 검증
    items = books_doc.get("items", [])
    if not books_doc.get("disclosure"):
        errors.append("books.json disclosure 누락")
    by_cert = Counter(b.get("certId") for b in items)
    for cid in cert_ids:
        if by_cert[cid] < 2:
            errors.append(f"[{cid}] 교재 카드 {by_cert[cid]}개 < 2")
    book_ids = set()
    for b in items:
        where = f"[books] {b.get('id')}"
        if b.get("id") in book_ids:
            errors.append(f"{where}: 교재 ID 중복")
        book_ids.add(b.get("id"))
        cid = b.get("certId")
        if cid not in cert_by_id:
            errors.append(f"{where}: 알 수 없는 certId {cid}")
            continue
        snames = {s["name"] for s in cert_by_id[cid]["criteria"]["subjects"]}
        subs = b.get("subjects", [])
        if not subs or any(s != "*" and s not in snames for s in subs):
            errors.append(f"{where}: subjects 매핑 오류 {subs}")
        if not b.get("keyword") or not b.get("title"):
            errors.append(f"{where}: title/keyword 누락")
        url = b.get("coupangUrl", "")
        if url and not url.startswith("https://"):
            errors.append(f"{where}: coupangUrl 은 https:// 여야 함")

    if total_questions < MIN_TOTAL_QUESTIONS:
        errors.append(f"전체 문항 수 {total_questions} < 최소 {MIN_TOTAL_QUESTIONS}")

    print(f"총 문항 {total_questions}개 / 교재 카드 {len(items)}개 / 종목 {len(certs)}개")
    for w in warnings:
        print("WARN:", w)
    if errors:
        print(f"\n실패: 오류 {len(errors)}건")
        for e in errors:
            print(" -", e)
        return 1
    print("검증 통과 ✅")
    return 0


if __name__ == "__main__":
    sys.exit(main())
