# 모바일 청첩장 템플릿 — data.json 편집 안내

이 폴더는 **정적 HTML 한 장**으로 만든 모바일 청첩장입니다.
`data.json` 파일 하나만 고치면 이름 · 예식일 · 장소 · 인사말 · 사진 · 지도 링크 · 계좌 · 방명록 · 참석 여부(RSVP) · 하단 문의까지 전부 바뀝니다.
서버 · 데이터베이스 · 빌드 도구가 필요 없고, GitHub Pages 같은 정적 호스팅에 폴더째 올리면 바로 열립니다.

## 파일 구성

```
wedding-demo/
├── index.html      화면 뼈대 + <head> 메타태그(og:title / og:description / og:image)
├── data.json       ★ 모든 내용이 들어 있는 템플릿 데이터 (여기만 고치면 됩니다)
├── style.css       디자인 (크림·샴페인 골드 / 모바일 390px 우선 / 최대 폭 440px)
├── app.js          data.json 을 읽어 화면을 그리는 스크립트
├── TEMPLATE.md     이 안내 문서
└── img/
    ├── cover.jpg         아치 포토 커버 사진 (권장 720×1080, 세로)
    ├── gallery_01~06.jpg 갤러리 사진 6장 (정사각 720×720 권장)
    └── og-cover.png      카카오톡 공유 미리보기 이미지 (1200×630)
```

## 로컬에서 미리보기

`fetch`로 `data.json`을 읽기 때문에 `index.html`을 파일로 바로 여는 대신, 폴더에서 간단한 서버를 띄워 엽니다.

```bash
cd wedding-demo
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000/  (개발자도구 → 모바일 390×844)
```

## data.json 필드

| 섹션 | 키 | 설명 |
|---|---|---|
| `meta` | `title` / `description` / `ogTitle` / `ogDescription` / `ogImage` | 브라우저 탭 제목, 검색 설명, 공유 카드 문구·이미지 |
| `couple.groom` · `couple.bride` | `name` `nameEn` `father` `mother` `order` | 신랑·신부 이름, 영문 이름, 혼주 성함, 아들/딸 |
| `cover` | `overline` `sub` `photo` `photoAlt` `photoPosition` `captionLeft` `captionRight` `scrollHint` | 표지 문구, 아치 사진 경로, 사진 위치(`50% 32%`), 캡션 |
| `wedding` | `date` `dateDisplay` `timeDisplay` `dateKoLong` `venue` `hall` `address` `addressFull` | **`date`는 `2027-05-15T13:00:00+09:00` 형식** — 카운트다운·달력이 이 값으로 자동 계산됩니다 |
| `countdown` | `enabled` `label` `units` `passedText` | 카운트다운 표시 여부와 문구. 예식이 지나면 `passedText` 표시 |
| `invitation` | `label` `parentsFormat` `heading` `messageLines` `emphasizeLastLine` `calendarNote` `weekdays` `months` | 혼주 문장 형식(`{father}` `{mother}` `{order}` `{name}`), 인사말 줄 목록, 마지막 줄 강조, 달력 아래 문구 |
| `gallery` | `label` `title` `lead` `items[]` | `items` 각각 `src` `alt` `caption` — 개수 제한 없음(3열 격자) |
| `location` | `label` `title` `lead` `map` `info[]` | `map`의 `lat` `lng`(좌표), `pin.x` `pin.y`(약도 위 핀 위치 %), `roads.horizontal` `roads.vertical`(약도 도로명), `buttons[]`(네이버지도·카카오맵·티맵 링크) |
| `location.info[]` | `key` `lines[]` | 지하철·버스·주차·셔틀 안내. `lines` 안에는 `<b>굵게</b>` 태그를 쓸 수 있습니다 |
| `rsvp` | `enabled` `label` `title` `desc` `labels` `attendLabel` `absentLabel` `partyOptions` `submitLabel` `note` `toast` `previewTitle` `previewNote` | 참석 여부 폼 문구. 데모에서는 실제 전송 없이 토스트 + 미리보기 카드만 표시 |
| `gift` | `enabled` `label` `title` `lead` `toggleText` `tabs` `copyLabel` `copiedLabel` `copyToast` `note` `hint` `accounts` | `accounts.groom[]` · `accounts.bride[]` 각각 `bank` `number` `holder` `badge` `copy`(복사될 값) |
| `guestbook` | `enabled` `label` `title` `desc` `placeholderName` `placeholderMessage` `submitLabel` `note` `toast` `entries[]` | 방명록 UI. 데모에서는 입력한 글이 화면에만 추가되고 저장되지 않음 |
| `footer` | `namesEn` `lines[]` `mark` | 맨 아래 영문 이름·문구·THANK YOU |
| `contactCta` | `pill` `title` `desc` `plans[]` `ctaLabel` `ctaUrl` `note` `sampleNote` | 하단 제작 문의 영역. `plans[]`는 `name` `price` `items` `note` `badge` |

`"enabled": false` 로 두면 해당 섹션(카운트다운·RSVP·계좌·방명록)이 통째로 빠집니다. `contactCta`를 지우면 하단 문의 영역이 빠집니다.

## 지도 버튼 3종 링크 만드는 법

`location.map.buttons[]`의 `href`를 아래 형식으로 바꾸면 됩니다. (`이름`과 `좌표`는 URL 인코딩)

- **네이버 지도** — `https://map.naver.com/p/search/장소이름` 또는 `https://map.naver.com/p/search/주소`
- **카카오맵** — `https://map.kakao.com/link/to/장소이름,위도,경도` (길찾기로 열림)
- **티맵** — `tmap://route?goalname=장소이름&goalx=경도&goaly=위도` (티맵 앱이 있을 때 앱으로 열림)

## 사진 바꾸기

- `img/cover.jpg` — 아치형 프레임에 들어가는 세로 사진(720×1080 정도). 얼굴이 위쪽 1/3에 오도록 자르면 예쁩니다.
- `img/gallery_01~06.jpg` — 정사각(720×720). 파일명을 유지한 채 덮어쓰거나 `gallery.items[].src`를 고쳐 쓰세요.
- 사진 용량은 한 장에 100~200KB 정도로 줄이면 모바일에서 빨리 열립니다.

## 카카오톡 공유 미리보기(OG)

- 크롤러는 JavaScript를 실행하지 않으므로 **`index.html` `<head>`의 `og:title` · `og:description` · `og:image` 도 직접 고쳐야** 합니다.
- `og:image`는 `https://내도메인/wedding-demo/img/og-cover.png` 처럼 **전체 주소(1200×630)** 로 적습니다.
- 카카오 디벨로퍼스의 [도구 → URL 디버거](https://developers.kakao.com/tool/debugger/shared)에서 주소를 넣으면 캐시를 새로 고칠 수 있습니다.

## 실제 주문 제작 시 바꿔야 할 데모 문구

이 폴더는 **가상 샘플**입니다. 실제 청첩장을 만들 때는 아래를 꼭 바꾸세요.

1. `couple` · `couple` 혼주 · `wedding` · `location` — 실제 이름·일시·장소·주소·좌표
2. `cover.photo` · `gallery.items` — 실제 신랑·신부 사진
3. `gift.accounts` — 실제 계좌 (지금은 `0000-00-000000 (가상 샘플)` 데모 값)
4. `gift.note` · `contactCta.sampleNote` — "가상 샘플" 안내 문구 제거
5. `index.html`의 `og:*` 태그와 `canonical`, `meta description`
6. RSVP 실제 회신 수신(메일 발송 등)은 정적 페이지 범위 밖이라 별도 연결이 필요합니다.

## 하단 제작 문의 영역 빼기

실제 고객에게 납품할 때는 `data.json`에서 `contactCta` 항목을 지우면 하단 "제작 문의" 영역이 사라집니다.
