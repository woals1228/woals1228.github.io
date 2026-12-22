# 수익화 구조 · Supabase 키워드 제보 설계

프로토타입에는 세 가지 수익·성장 장치가 **동작하는 형태**로 들어가 있다.
외부 계정 연동에 필요한 키(애드센스 클라이언트·광고 단위 ID, 쿠팡 파트너스 딥링크, Supabase URL·anon key)만 비워 두었고, 키가 없을 때는 자리 표시(placeholder) 또는 로컬 저장으로 안전하게 폴백한다.

| 장치 | 구현 위치 | 키 미설정 시 동작 |
|---|---|---|
| ① 쿠팡 파트너스 추천 교재 카드(자동 매칭) | `data/books.json`, `js/app.js` (`pickBooks`/`renderBooks`), `js/config.js` (`coupangPartners`) | 키워드 기반 일반 쿠팡 검색 링크 + 필수 고지 문구 표시 |
| ② 애드센스 광고 슬롯 9곳 | `js/config.js` (`adsense.slots`), `renderAd()`/`hydrateAds()` | `AD · 애드센스 광고 슬롯 · <key>` 점선 자리 표시 |
| ③ 수험생 기출 키워드 제보 | `#/report` 화면, `supabase/keyword_reports.sql`, `js/config.js` (`supabase`) | 브라우저 `localStorage` 대기열에 저장(최대 50건, "전송 대기") |

---

## ① 쿠팡 파트너스 추천 교재 카드 — 자동 매칭

### 카탈로그 (`data/books.json`)

```json
{
  "disclosure": "이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.",
  "matchingPolicy": "...",
  "items": [
    {
      "id": "info-subject-dev",
      "certId": "info-engineer",
      "subjects": ["소프트웨어 개발"],
      "tag": "개정 과목",
      "title": "정보처리기사 소프트웨어 개발 집중 교재",
      "subtitle": "설계+개발 통합 과목 대비",
      "keyword": "정보처리기사 소프트웨어 개발",
      "coupangUrl": ""
    }
  ]
}
```

| 필드 | 설명 |
|---|---|
| `id` | 카드 고유 ID (검증·로그용) |
| `certId` | 종목 ID |
| `subjects` | 매칭 대상 과목명 배열. `["*"]`는 종목 대표(전 과목 공통) 카드 |
| `tag` | 카드 상단 라벨 (대표 교재 / 단기 완성 / 약점 과목 / 개정 과목 등) |
| `title` / `subtitle` | 카드 문구. 특정 출판사·ISBN·가격을 약속하지 않는 **추천 검색 카테고리** 표현 |
| `keyword` | 쿠팡 검색 대체 링크에 쓰는 검색어 |
| `coupangUrl` | **쿠팡 파트너스에서 발급받은 딥링크(제휴 URL)**. 비어 있으면 `searchBase + keyword` 검색 링크 사용 |

### 자동 매칭 규칙 (`pickBooks(certId, preferredSubject, limit)`)

1. 해당 종목의 카드만 필터링한다.
2. `preferredSubject`(약점 과목)가 있으면 `subjects`에 그 과목이 포함된 카드를 **최우선**으로 놓는다.
3. 그다음 종목 대표 카드(`subjects: ["*"]`)를 채우고, 부족하면 나머지 카드로 채운다(중복 제거, 기본 2장).
4. 노출 위치
   - **종목 상세 화면**: 대표 카드 2장 (`preferredSubject = null`)
   - **결과 화면**: 약점 과목이 있으면 그 과목 카드 + 대표 카드. 약점 과목이 없으면(100점 등) 대표 카드 2장.
     - 약점 과목 = 과목별 환산 점수가 가장 낮은 과목(단일 과목 기능사는 약점 과목 없음 → 대표 카드)
   - 예: 정보처리기사에서 '소프트웨어 개발 67점'이 최저이면 `info-subject-dev` 카드가 첫 번째에 노출된다.

### 링크·고지 규칙

- `bookUrl(book)`: `book.coupangUrl`이 있으면 그대로, 없으면 `config.coupangPartners.searchBase + encodeURIComponent(book.keyword)`.
- 링크는 `target="_blank"` + `rel="sponsored nofollow noopener"`.
- 배너 하단에 **필수 고지 문구**를 항상 표시한다: "이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다."
- 카드 제목이 특정 교재의 실재를 보장하지 않으므로 "추천 검색 카테고리이며 운영자가 발급된 제휴 딥링크로 교체할 수 있다"는 안내를 함께 둔다.
- **운영 절차**: 쿠팡 파트너스 가입 → 상품/검색 링크 발급 → `data/books.json`의 해당 `coupangUrl`에 입력 → `python3 tools/build_bundle.py` 실행. (이 프로토타입 작업에서는 쿠팡 계정을 건드리지 않았다.)

---

## ② 애드센스 광고 슬롯 (9곳)

`js/config.js`:

```js
adsense: {
  enabled: false,          // true로 바꾸면 실제 광고 <ins> 태그 삽입
  client: "",              // 예: "ca-pub-1234567890123456"
  slots: {
    homeTop: "", homeBottom: "",
    certTop: "", certBottom: "",
    examSide: "",
    resultTop: "", resultBottom: "",
    notebookTop: "",
    reportBottom: ""
  }
}
```

| 슬롯 key | 화면 | 위치 | 권장 형식 |
|---|---|---|---|
| `homeTop` | 홈 | 히어로 아래 | 반응형 디스플레이 |
| `homeBottom` | 홈 | 푸터 위 | 반응형 디스플레이 |
| `certTop` | 종목 상세 | 종목 헤더 아래 | 반응형 디스플레이 |
| `certBottom` | 종목 상세 | 추천 교재 배너 아래 | 반응형 디스플레이 |
| `examSide` | 응시 화면 | 데스크톱 사이드바(답안표 아래), 모바일 숨김 | 고정/정사각 |
| `resultTop` | 결과 화면 | 성적표 아래 | 반응형 디스플레이 |
| `resultBottom` | 결과 화면 | 문항별 해설 아래 | 반응형 디스플레이 |
| `notebookTop` | 오답노트 | 페이지 헤더 아래 | 반응형 디스플레이 |
| `reportBottom` | 키워드 제보 | 폼·안내 카드 아래 | 반응형 디스플레이 |

- 광고 코드 삽입: `renderAd(key)`가 `enabled && client && slots[key]`일 때 `<ins class="adsbygoogle" data-ad-client data-ad-slot data-ad-format="auto" data-full-width-responsive="true">`를 출력하고, `hydrateAds()`가 최초 1회 `adsbygoogle.js?client=...` 스크립트를 넣은 뒤 `adsbygoogle.push({})`를 호출한다.
- **배치 원칙**: 문제 지문·보기 안에는 광고를 넣지 않는다(오클릭 유도·학습 방해 방지). 응시 화면에는 사이드바 1곳(`examSide`)만 둔다. "추천 교재(제휴)"와 "광고(AD)"는 라벨과 스타일로 시각적으로 구분한다.
- 프로토타입 검증에서는 `enabled=false` 상태로 각 화면에 `data-ad-key`가 붙은 자리 표시가 렌더링되는지 확인했다.

---

## ③ 수험생 기출 키워드 제보 (Supabase)

### 목적

수험생이 실제 CBT에서 본 키워드·주제를 익명으로 제보하면, 종목·과목별로 집계해 **새 자체 창작 문항·보기별 해설을 보강**하는 우선순위로 쓴다. (문제 복원이 아니라 키워드 수요 조사)

### 데이터베이스

- SQL: `supabase/keyword_reports.sql` (SQL Editor에서 1회 실행)
- 테이블: `public.keyword_reports`

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | uuid PK | `gen_random_uuid()` |
| `created_at` | timestamptz | 기본 `now()` |
| `cert_id` | text NOT NULL | 15개 종목 ID 중 하나 (CHECK) |
| `exam_round` | text NULL | 회차/시험일 (≤40자, 선택) |
| `subject` | text NULL | 과목·항목 (≤80자, 선택) |
| `keyword` | text NOT NULL | 키워드 2~80자 |
| `detail` | text NULL | 기억나는 내용 ≤500자 |
| `reporter` | text NULL | 닉네임 ≤30자 (선택) |
| `contact_email` | text NULL | 이메일 ≤100자 (선택, `@` 포함 CHECK) |
| `source` | text DEFAULT `'cert-cbt-web'` | 유입 경로 |
| `status` | text DEFAULT `'new'` | `new` → `reviewing` → `adopted` / `rejected` |
| `admin_note` | text NULL | 운영 메모 |

- **RLS**: `alter table ... enable row level security`.
  - 정책 `keyword_reports anon insert`: `anon`, `authenticated`에 **INSERT만** 허용. `with check`로 `status='new'`, `source='cert-cbt-web'`, 종목 enum, 길이 제한을 강제한다.
  - `revoke all ... from anon, authenticated; grant insert ... to anon, authenticated;` → 익명은 읽기·수정·삭제 불가. 조회·관리는 `service_role`(대시보드·서버)만.
  - 집계 뷰 `keyword_report_stats`(cert_id·subject·status별 건수)도 `service_role` 전용.

### 클라이언트 (`#/report`)

- 폼 필드: 종목(필수) · 과목/항목(종목 선택 시 활성, "잘 모르겠음/전체" 허용) · 회차/시험일(선택) · 키워드(필수, 2~80자, 글자 수 카운터) · 기억나는 내용(선택, ≤500자) · 닉네임(선택) · 이메일(선택, 형식 검증) · 활용 동의 체크(필수).
- 전송 payload:

```json
{
  "cert_id": "info-engineer",
  "exam_round": "2027년 1회",
  "subject": "데이터베이스 구축",
  "keyword": "RAID 5 패리티",
  "detail": "보기 각각이 맞는지 헷갈렸어요. 패리티 분산 문제였습니다.",
  "reporter": "수험생A",
  "contact_email": null,
  "source": "cert-cbt-web"
}
```

- 요청: `POST {SUPABASE_URL}/rest/v1/{table}`
  - 헤더 `apikey: <anonKey>`, `Authorization: Bearer <anonKey>`, `Content-Type: application/json`, `Prefer: return=minimal`
  - 응답 `res.ok`이면 성공. 실패(네트워크·4xx/5xx) 시 로컬 대기열에 `status: "pending"`으로 보관하고 성공 메시지에 원인을 함께 표시한다.
- **프로토타입 모드(키 미설정)**: 서버 호출 없이 `localStorage["certcbt.v1.reports"]`에 `{id, at, status:'pending', payload}`로 저장(최대 50건). 제보 화면 사이드 카드의 상태 표시(프로토타입 모드 / Supabase 연결됨)와 "이 브라우저의 최근 제보" 목록에 `전송 대기` / `전송 완료` 칩으로 나타난다.
- **개인정보 최소화**: 로그인 불필요, 닉네임·이메일은 선택. 수집 목적은 문항 보강으로 한정하고 동의 체크 없이는 제출 불가. anon key는 공개되어도 되는 키이며, `service_role` 키는 절대 프런트에 넣지 않는다.

### 설정 절차 (배포 전)

1. Supabase 프로젝트 생성 → `supabase/keyword_reports.sql` 실행.
2. `js/config.js`의 `supabase.url`, `supabase.anonKey` 입력 (테이블명 기본 `keyword_reports`).
3. 제보 1건을 실제로 보내 Supabase Table Editor에서 `status='new'` 행이 생기는지 확인.
4. 운영에서는 `keyword_report_stats` 또는 운영 쿼리로 주간 키워드 빈도를 보고, `status`를 `adopted`로 바꾸며 새 문항에 반영한다. (예: 같은 키워드가 여러 제보에 등장하면 우선순위 상향)

### 다음 단계(프로토타입 범위 밖)

- 로컬 대기열(`pending`)의 자동 재전송(온라인 복귀 시) 및 중복 제출 방지(간단한 rate limit).
- 제보 키워드와 문항 `keywords`를 매칭해 이미 다뤄진 키워드는 안내 문구 표시.
- 제보 통계를 운영 대시보드(관리자 페이지)로 시각화.

---

## 배포 전 설정 체크리스트

- [ ] `data/books.json` 모든 `coupangUrl`에 실제 쿠팡 파트너스 딥링크 입력 → `build_bundle.py`
- [ ] `js/config.js` `adsense.enabled=true`, `client`, 9개 `slots` ID 입력
- [ ] `js/config.js` `supabase.url`, `supabase.anonKey` 입력, SQL 실행 완료
- [ ] 실제 호스팅 도메인(예: GitHub Pages)에서 HTTPS 제공, 애드센스 `ads.txt`·도메인 심사 확인
- [ ] 개인정보 처리방침·이용 안내에 키워드 제보 수집 항목(선택 닉네임·이메일, 목적) 추가
- [ ] 문항 추가 시 `validate_data.py`·`verify_app.py` 통과 후 배포
