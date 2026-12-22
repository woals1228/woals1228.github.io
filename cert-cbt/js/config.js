/* 통합 자격증 CBT — 운영 설정 (프로토타입 기본값)
 * 배포 전에 아래 값만 채우면 광고·제휴·제보 수집이 켜집니다.
 *  - adsense.enabled = true, adsense.client = "ca-pub-..." , slots.* 에 광고 단위 ID
 *  - data/books.json items[].coupangUrl 에 쿠팡 파트너스 발급 딥링크 (비어 있으면 키워드 검색으로 연결)
 *  - supabase.url / supabase.anonKey (anon 키는 공개되어도 되는 키이며, 테이블은 INSERT 전용 RLS)
 */
window.CERT_CBT_CONFIG = {
  version: "0.1.0-prototype",
  appName: "자격증 CBT",
  appTagline: "국가기술자격 필기 모의고사",
  storagePrefix: "certcbt.v1",

  adsense: {
    enabled: false,
    client: "",
    slots: {
      homeTop: "",
      homeBottom: "",
      certTop: "",
      certBottom: "",
      examSide: "",
      resultTop: "",
      resultBottom: "",
      notebookTop: "",
      reportBottom: ""
    }
  },

  coupangPartners: {
    // 개별 교재 카드 링크는 data/books.json 의 coupangUrl 에 발급된 파트너스 딥링크를 넣는다.
    // 비어 있으면 아래 searchBase + keyword 로 검색 링크를 만든다.
    searchBase: "https://www.coupang.com/np/search?q=",
    disclosure: "이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다."
  },

  supabase: {
    url: "",
    anonKey: "",
    table: "keyword_reports"
  },

  report: {
    maxKeywordLength: 80,
    maxDetailLength: 500
  }
};
