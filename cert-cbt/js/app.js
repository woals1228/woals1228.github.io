/* ==========================================================================
   자격증 CBT — app.js
   Vanilla JS SPA (hash routing) · 번들 데이터(window.__CERT_CBT_DATA__) 사용
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.__CERT_CBT_DATA__;
  var CFG = window.CERT_CBT_CONFIG || {};
  var PREFIX = CFG.storagePrefix || 'certcbt.v1';
  var OPT_MARKS = ['①', '②', '③', '④'];
  var CERT_CATEGORIES = ['IT·데이터', '전기·설비', '안전·소방·방재', '건설·토목·환경', '기계·중장비', '생활·조리'];

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */
  var ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (m) { return ESC_MAP[m]; });
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function uid() { return Math.random().toString(36).slice(2, 9) + Date.now().toString(36); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtClock(sec) {
    var s = Math.max(0, Math.floor(Number(sec) || 0));
    return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
  }
  function fmtDateShort(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return (d.getMonth() + 1) + '.' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function truncate(str, n) {
    str = String(str || '');
    return str.length > n ? str.slice(0, n - 1) + '…' : str;
  }

  /* ------------------------------------------------------------------------
     Data accessors
     ------------------------------------------------------------------------ */
  function certById(id) {
    for (var i = 0; i < DATA.certs.length; i++) if (DATA.certs[i].id === id) return DATA.certs[i];
    return null;
  }
  function questionsOf(certId) { return DATA.questions[certId] || []; }
  function allQuestions() {
    var out = [];
    Object.keys(DATA.questions).forEach(function (k) { out = out.concat(DATA.questions[k] || []); });
    return out;
  }
  function questionById(certId, qid) {
    var list = questionsOf(certId);
    for (var i = 0; i < list.length; i++) if (list[i].id === qid) return list[i];
    return null;
  }
  function perQuestionSec(cert) {
    return Math.round((cert.criteria.timeMinutes * 60) / cert.criteria.totalQuestions);
  }
  function calcTimeLimitSec(cert, qCount) {
    return Math.round((qCount * cert.criteria.timeMinutes * 60) / cert.criteria.totalQuestions);
  }

  /* ------------------------------------------------------------------------
     Home search & category filter
     ------------------------------------------------------------------------ */
  function normalizeQuery(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function certSearchText(cert) {
    var cr = cert.criteria || {};
    var subjects = (cr.subjects || []).map(function (s) { return s.name + ' ' + (s.officialName || ''); }).join(' ');
    return normalizeQuery([cert.name, cert.shortName, cert.field, cert.tagline, subjects].join(' '));
  }
  function certMatchScore(cert, query) {
    var q = normalizeQuery(query);
    if (!q) return 1;
    var hay = certSearchText(cert);
    var tokens = q.split(' ');
    if (!tokens.every(function (tok) { return hay.indexOf(tok) !== -1; })) return 0;
    var name = normalizeQuery(cert.name + ' ' + cert.shortName);
    var field = normalizeQuery(cert.field || '');
    var score = 1;
    if (name.indexOf(q) !== -1) score += 10;
    else if (tokens.every(function (tok) { return name.indexOf(tok) !== -1; })) score += 8;
    if (field.indexOf(q) !== -1) score += 4;
    return score;
  }
  function certMatchesQuery(cert, query) {
    return certMatchScore(cert, query) > 0;
  }
  function filteredCerts() {
    var cat = state.home.category || '전체';
    var q = state.home.query || '';
    var list = [];
    DATA.certs.forEach(function (cert, i) {
      if (cat !== '전체' && cert.category !== cat) return;
      var score = certMatchScore(cert, q);
      if (score > 0) list.push({ cert: cert, score: score, i: i });
    });
    list.sort(function (a, b) { return b.score - a.score || a.i - b.i; });
    return list.map(function (x) { return x.cert; });
  }
  function categoryCount(cat, query) {
    return DATA.certs.filter(function (cert) {
      return (cat === '전체' || cert.category === cat) && certMatchesQuery(cert, query);
    }).length;
  }
  function buildHomeToolbar() {
    var q = state.home.query || '';
    var active = state.home.category || '전체';
    var tabs = ['전체'].concat(CERT_CATEGORIES).map(function (cat) {
      var n = categoryCount(cat, q);
      return '<button type="button" role="tab" class="category-tab' + (active === cat ? ' active' : '') + '" ' +
        'data-action="home-category" data-category="' + esc(cat) + '" aria-selected="' + (active === cat) + '">' +
        esc(cat) + ' <small>' + n + '</small></button>';
    }).join('');
    return '<div class="cert-toolbar" data-home-toolbar>' +
      '<div class="search-box">' +
      '<span class="search-icon" aria-hidden="true">🔍</span>' +
      '<input type="search" id="cert-search" class="cert-search-input" placeholder="종목명·분야 검색 (예: 소방, 토목, 빅데이터, 조리)" ' +
      'aria-label="종목명 또는 분야 검색" autocomplete="off" spellcheck="false" value="' + esc(q) + '">' +
      '<button type="button" class="search-clear" id="cert-search-clear" data-action="clear-search" aria-label="검색어 지우기"' + (q ? '' : ' hidden') + '>✕</button>' +
      '</div>' +
      '<div class="category-tabs" role="tablist" aria-label="분야별 카테고리 필터">' + tabs + '</div>' +
      '<div class="cert-result-row"><p class="cert-count" id="cert-count" aria-live="polite"></p>' +
      '<button type="button" class="btn ghost sm" id="cert-reset" data-action="reset-home-filter" hidden>필터 초기화</button></div>' +
      '</div>';
  }
  function updateHomeResults() {
    var grid = $('#cert-grid');
    if (!grid) return;
    var list = filteredCerts();
    var qRaw = String(state.home.query || '').trim();
    var q = normalizeQuery(qRaw);
    var cat = state.home.category || '전체';
    grid.innerHTML = list.map(renderCertCard).join('');
    var countEl = $('#cert-count');
    if (countEl) {
      var label = '전체 ' + DATA.certs.length + '종목';
      if (q || cat !== '전체') {
        var parts = [];
        if (cat !== '전체') parts.push(cat);
        if (qRaw) parts.push("'" + qRaw + "'");
        label = parts.join(' · ') + ' 검색 결과 ' + list.length + '종목';
      }
      countEl.textContent = label;
    }
    var empty = $('#cert-empty');
    if (empty) {
      empty.hidden = list.length > 0;
      var emptyQ = $('#cert-empty-query');
      if (emptyQ) emptyQ.textContent = qRaw ? "'" + qRaw + "'" : '';
    }
    var clearBtn = $('#cert-search-clear');
    if (clearBtn) clearBtn.hidden = !state.home.query;
    var resetBtn = $('#cert-reset');
    if (resetBtn) resetBtn.hidden = !(q || cat !== '전체');
    $all('.category-tab').forEach(function (tab) {
      var c = tab.getAttribute('data-category');
      var active = c === cat;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      var small = tab.querySelector('small');
      if (small) small.textContent = String(categoryCount(c, state.home.query));
    });
  }

  /* ------------------------------------------------------------------------
     Local storage (오답노트 · 응시 기록 · 키워드 제보 대기열)
     ------------------------------------------------------------------------ */
  function storeGet(key, fallback) {
    try {
      var raw = localStorage.getItem(PREFIX + '.' + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function storeSet(key, val) {
    try { localStorage.setItem(PREFIX + '.' + key, JSON.stringify(val)); } catch (e) { /* storage full or blocked */ }
  }
  function getAttempts() {
    var a = storeGet('attempts', []);
    return Array.isArray(a) ? a : [];
  }
  function addAttempt(attempt) {
    var list = getAttempts();
    list.unshift(attempt);
    storeSet('attempts', list.slice(0, 50));
  }
  function getWrongMap() {
    var m = storeGet('wrong', {});
    return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
  }
  function saveWrongMap(m) { storeSet('wrong', m); }
  function wrongKeyOf(certId, qid) { return certId + ':' + qid; }
  function addWrong(certId, qid, chosen) {
    var m = getWrongMap();
    var k = wrongKeyOf(certId, qid);
    var prev = m[k] || { certId: certId, questionId: qid, wrongCount: 0 };
    m[k] = {
      certId: certId, questionId: qid, chosen: chosen,
      wrongCount: (prev.wrongCount || 0) + 1,
      lastWrongAt: new Date().toISOString()
    };
    saveWrongMap(m);
  }
  function removeWrong(certId, qid) {
    var m = getWrongMap();
    delete m[wrongKeyOf(certId, qid)];
    saveWrongMap(m);
  }
  function wrongEntries(certId) {
    var m = getWrongMap();
    var list = Object.keys(m).map(function (k) { return m[k]; }).filter(function (e) {
      return e && (!certId || e.certId === certId);
    });
    list.sort(function (a, b) { return String(b.lastWrongAt || '').localeCompare(String(a.lastWrongAt || '')); });
    return list;
  }
  function wrongCount(certId) { return wrongEntries(certId).length; }
  function getLocalReports() {
    var a = storeGet('reports', []);
    return Array.isArray(a) ? a : [];
  }
  function addLocalReport(item) {
    var list = getLocalReports();
    list.unshift(item);
    storeSet('reports', list.slice(0, 50));
  }

  /* ------------------------------------------------------------------------
     App state
     ------------------------------------------------------------------------ */
  var state = {
    route: { name: 'home', param: null },
    session: null,
    result: null,
    exam: { sheetOpen: false, confirm: null },
    reviewFilter: 'all',
    notebookFilter: 'all',
    notebookOpen: {},
    report: { cert: '', subject: '', success: null },
    home: { query: '', category: '전체' },
    scrollToAfterRender: null
  };
  var tickerId = null;

  function showToast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.hidden = true; }, 220);
    }, 2300);
  }

  /* ------------------------------------------------------------------------
     Routing
     ------------------------------------------------------------------------ */
  function parseRoute() {
    var raw = (location.hash || '').replace(/^#\/?/, '');
    var parts = raw.split('/');
    return { name: parts[0] || 'home', param: parts[1] || null };
  }

  function onRoute() {
    var route = parseRoute();

    if (route.name === 'exam' && !state.session) {
      state.route = { name: 'home', param: null };
      try { history.replaceState(null, '', '#/'); } catch (e) { location.hash = '#/'; }
      render();
      return;
    }
    if (state.session && route.name !== 'exam') {
      state.session = null;
      state.exam = { sheetOpen: false, confirm: null };
    }
    if (route.name === 'result' && !state.result) {
      try {
        var saved = sessionStorage.getItem(PREFIX + '.lastResult');
        if (saved) state.result = JSON.parse(saved);
      } catch (e) { /* ignore */ }
    }
    state.route = route;
    render();
    window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------------------
     Ads
     ------------------------------------------------------------------------ */
  var adsScriptLoaded = false;
  function renderAd(key) {
    var ads = CFG.adsense || {};
    var slot = ads.slots ? ads.slots[key] : '';
    if (ads.enabled && ads.client && slot) {
      return '<div class="ad-slot ad-live" data-ad="live"><ins class="adsbygoogle" style="display:block" ' +
        'data-ad-client="' + esc(ads.client) + '" data-ad-slot="' + esc(slot) + '" ' +
        'data-ad-format="auto" data-full-width-responsive="true"></ins></div>';
    }
    return '<div class="ad-slot ad-placeholder" role="note" aria-label="광고 영역" data-ad-key="' + esc(key) + '">' +
      '<span class="ad-tag">AD</span><span>애드센스 광고 슬롯 · <code>' + esc(key) + '</code></span></div>';
  }
  function hydrateAds() {
    var lives = $all('.adsbygoogle');
    if (!lives.length) return;
    var ads = CFG.adsense || {};
    if (!adsScriptLoaded) {
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(ads.client || '');
      s.crossOrigin = 'anonymous';
      document.head.appendChild(s);
      adsScriptLoaded = true;
    }
    lives.forEach(function () {
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* ignore */ }
    });
  }

  /* ------------------------------------------------------------------------
     Shared partials
     ------------------------------------------------------------------------ */
  function footerHTML() {
    return '<footer class="footer">' +
      '<p><strong>' + esc(CFG.appName || '자격증 CBT') + '</strong> — ' + esc(DATA.criteriaBasis || '') + '</p>' +
      '<p>모든 문항은 큐넷(Q-Net) 공개 출제기준의 과목·주요항목을 바탕으로 <strong>자체 제작</strong>한 연습용 문제입니다. 실제 시험 문제의 복제·변형이 아니며, 한국산업인력공단 및 출제기관과 무관합니다. 공식 출제기준과 시험 일정은 <a href="https://www.q-net.or.kr" target="_blank" rel="noopener">Q-Net</a>에서 확인하세요.</p>' +
      '<p>문항 데이터 v' + esc(DATA.schemaVersion || '1.0.0') + ' · 기준 ' + esc(DATA.updatedAt || '') + ' · 프로토타입 ' + esc(CFG.version || '') + '</p>' +
      '</footer>';
  }

  function renderNotFound() {
    return '<div class="empty-state"><div class="big" aria-hidden="true">🧭</div>' +
      '<h3>페이지를 찾을 수 없습니다</h3>' +
      '<p>주소가 바뀌었거나 없는 종목입니다. 종목 선택으로 돌아가 다시 시작해 주세요.</p>' +
      '<a class="btn primary" href="#/">종목 선택으로</a></div>' + footerHTML();
  }

  /* ------------------------------------------------------------------------
     Books (쿠팡 파트너스 추천 교재 자동 매칭)
     ------------------------------------------------------------------------ */
  function pickBooks(certId, preferredSubject, limit) {
    var items = (DATA.books.items || []).filter(function (b) { return b.certId === certId; });
    var n = limit || 2;
    var specific = preferredSubject ? items.filter(function (b) {
      return Array.isArray(b.subjects) && b.subjects.indexOf(preferredSubject) !== -1;
    }) : [];
    var general = items.filter(function (b) { return Array.isArray(b.subjects) && b.subjects.indexOf('*') !== -1; });
    var others = items.filter(function (b) { return specific.indexOf(b) === -1 && general.indexOf(b) === -1; });
    var seen = {};
    var out = [];
    specific.concat(general, others).forEach(function (b) {
      if (out.length < n && !seen[b.id]) { seen[b.id] = true; out.push(b); }
    });
    return out;
  }
  function bookUrl(b) {
    if (b.coupangUrl) return b.coupangUrl;
    var base = (CFG.coupangPartners && CFG.coupangPartners.searchBase) || 'https://www.coupang.com/np/search?q=';
    return base + encodeURIComponent(b.keyword || b.title || '');
  }
  function renderBooks(certId, preferredSubject, limit) {
    var cert = certById(certId);
    if (!cert) return '';
    var items = pickBooks(certId, preferredSubject, limit || 2);
    if (!items.length) return '';
    var disclosure = (DATA.books && DATA.books.disclosure) || (CFG.coupangPartners && CFG.coupangPartners.disclosure) || '';
    var note = preferredSubject
      ? '약점 과목 \'' + esc(preferredSubject) + '\'에 맞춘 카드를 먼저 배치했습니다. (성적 분석 자동 매칭)'
      : '종목 대표 교재 카드입니다. 결과 화면에서는 약점 과목에 맞춰 자동 매칭됩니다.';
    return '<section class="books-banner" data-books-cert="' + esc(certId) + '">' +
      '<div class="books-head"><div>' +
      '<span class="eyebrow">추천 교재 · 쿠팡 파트너스</span>' +
      '<h3>' + esc(cert.name) + ' 추천 교재</h3>' +
      '<p class="books-note">' + note + '</p>' +
      '</div><span class="chip subtle">제휴 링크</span></div>' +
      '<div class="books-grid">' + items.map(function (b) {
        return '<a class="book-card" href="' + esc(bookUrl(b)) + '" target="_blank" rel="sponsored nofollow noopener" data-book-id="' + esc(b.id) + '">' +
          '<span class="book-tag">' + esc(b.tag || '추천') + '</span>' +
          '<strong>' + esc(b.title) + '</strong>' +
          '<span class="book-sub">' + esc(b.subtitle || '') + '</span>' +
          '<span class="book-kw">🔎 \'' + esc(b.keyword) + '\' 검색</span>' +
          '<span class="book-cta">쿠팡에서 찾기 →</span>' +
          '</a>';
      }).join('') + '</div>' +
      '<p class="disclosure">' + esc(disclosure) + ' · 카드 제목은 특정 출판사·ISBN을 지정하지 않은 추천 검색 카테고리이며, 운영자가 발급된 제휴 딥링크로 교체할 수 있습니다.</p>' +
      '</section>';
  }

  /* ------------------------------------------------------------------------
     HOME
     ------------------------------------------------------------------------ */
  function renderCertCard(cert) {
    var cr = cert.criteria;
    var qs = questionsOf(cert.id);
    var limitMin = Math.round(calcTimeLimitSec(cert, qs.length) / 60);
    var last = getAttempts().filter(function (a) { return a.certId === cert.id; })[0];
    return '<article class="cert-card" data-cert-id="' + esc(cert.id) + '" data-category="' + esc(cert.category || '') + '" style="--cert-color:' + esc(cert.color) + '">' +
      '<div class="cert-top">' +
      '<span class="cert-emoji" aria-hidden="true">' + esc(cert.emoji) + '</span>' +
      '<div><span class="cert-chips"><span class="chip subtle">' + esc(cert.field) + '</span>' +
      (cert.category ? '<span class="chip subtle cert-cat-chip">' + esc(cert.category) + '</span>' : '') + '</span><h3>' + esc(cert.name) + '</h3></div>' +
      '</div>' +
      '<p class="cert-tagline">' + esc(cert.tagline) + '</p>' +
      '<ul class="cert-meta">' +
      '<li><strong>' + cr.subjects.length + '과목 · ' + cr.totalQuestions + '문항</strong> · ' + cr.timeMinutes + '분</li>' +
      '<li>합격기준 ' + (cr.hasSubjectFail
        ? '과목 ' + cr.subjectMinScore + '점 이상 · 평균 ' + cr.passScore + '점 이상'
        : '평균 ' + cr.passScore + '점 이상 (과락 없음)') + '</li>' +
      '<li>샘플 모의고사 ' + qs.length + '문항 · 실전 환산 ' + limitMin + '분</li>' +
      '</ul>' +
      '<div class="cert-last' + (last ? '' : ' muted') + '">' +
      (last
        ? '<span>최근 응시 ' + esc(fmtDateShort(last.at)) + ' · ' + last.score + '점</span>' +
          '<span class="badge ' + (last.passed ? 'pass' : 'fail') + '">' + (last.passed ? '합격' : '불합격') + '</span>'
        : '<span>아직 응시 기록이 없습니다</span>') +
      '</div>' +
      '<button type="button" class="btn primary" data-action="go-cert" data-cert="' + esc(cert.id) + '">출제기준 보고 모의고사 시작 →</button>' +
      '</article>';
  }

  function renderHome() {
    var certs = DATA.certs;
    var totalQ = allQuestions().length;
    var wc = wrongCount();
    var attempts = getAttempts();
    var recent = attempts.slice(0, 3).map(function (a) {
      var cert = certById(a.certId);
      return '<div class="attempt-item">' +
        '<div class="who"><strong>' + esc(a.certName || (cert && cert.name) || a.certId) + '</strong>' +
        '<span>' + esc(fmtDateShort(a.at)) + ' · ' + a.correct + '/' + a.total + '문항 · ' + (a.mode === 'practice' ? '연습' : '실전') + ' 모드</span></div>' +
        '<div><strong>' + a.score + '점</strong> <span class="badge ' + (a.passed ? 'pass' : 'fail') + '">' + (a.passed ? '합격' : '불합격') + '</span></div>' +
        '</div>';
    }).join('');
    var gisaCount = certs.filter(function (c) { return c.criteria.grade === '기사'; }).length;
    var sanCount = certs.filter(function (c) { return c.criteria.grade === '산업기사'; }).length;
    var funcCount = certs.filter(function (c) { return c.criteria.grade === '기능사'; }).length;
    var otherCount = certs.length - gisaCount - sanCount - funcCount;
    var gradeSummary = '기사 ' + gisaCount +
      (sanCount ? ' · 산업기사 ' + sanCount : '') +
      (funcCount ? ' · 기능사 ' + funcCount : '') +
      (otherCount ? ' · 기타 ' + otherCount : '');

    return '<section class="hero">' +
      '<div class="hero-copy">' +
      '<span class="eyebrow">2027년 출제기준 반영 · 자체 제작 모의고사</span>' +
      '<h1>' + certs.length + '개 국가기술자격,<br>한 곳에서 실전처럼 풀어보세요</h1>' +
      '<p class="lead">큐넷·시행기관 공식 출제기준의 과목과 주요항목에 맞춰 직접 만든 4지선다 모의고사입니다. 종목명·분야 검색과 분야별 필터로 원하는 자격증을 찾고, 타이머·즉시 채점·보기별 해설·오답노트·종목별 추천 교재까지 한 화면에서 이어집니다.</p>' +
      '<div class="hero-stats">' +
      '<div class="hero-stat"><strong>' + certs.length + '종목</strong><span>' + esc(gradeSummary) + '</span></div>' +
      '<div class="hero-stat"><strong>' + totalQ + '문항</strong><span>종목별 자체 창작 샘플</span></div>' +
      '<div class="hero-stat"><strong>' + wc + '개</strong><span>내 오답노트에 저장됨</span></div>' +
      '</div>' +
      '<div class="hero-actions">' +
      '<button type="button" class="btn primary" data-action="scroll-certs">종목 선택하기</button>' +
      '<a class="btn ghost" href="#/notebook">오답노트</a>' +
      '</div>' +
      '</div>' +
      '<div class="hero-art" aria-hidden="true">' +
      '<div class="mock-sheet">' +
      '<div class="mock-sheet-top"><span><span class="dot"></span>실전 CBT</span><span>03 / 12</span></div>' +
      '<div class="mock-q">다음 중 생성(Creational) 패턴에 해당하지 않는 것은?</div>' +
      '<div class="mock-opt">① 싱글턴 패턴</div>' +
      '<div class="mock-opt">② 팩토리 메서드 패턴</div>' +
      '<div class="mock-opt">③ 추상 팩토리 패턴</div>' +
      '<div class="mock-opt on">④ 옵저버 패턴</div>' +
      '<div class="mock-opt ok">✓ 정답 ④ · 행위 패턴</div>' +
      '</div>' +
      '</div>' +
      '</section>' +
      renderAd('homeTop') +
      '<section class="section" id="certs">' +
      '<div class="section-head"><h2>종목 선택</h2><p>종목명·분야로 검색하거나 분야별 카테고리로 좁혀 원하는 종목을 찾아보세요. 카드를 누르면 출제기준 확인과 모의고사 시작으로 이어집니다.</p></div>' +
      buildHomeToolbar() +
      '<div class="cert-grid" id="cert-grid">' + filteredCerts().map(renderCertCard).join('') + '</div>' +
      '<div class="empty-state cert-empty" id="cert-empty"' + (filteredCerts().length ? ' hidden' : '') + '>' +
      '<div class="big" aria-hidden="true">🔎</div><h3>검색 결과가 없습니다</h3>' +
      '<p><strong id="cert-empty-query"></strong>와 일치하는 종목이 없습니다. 다른 키워드로 검색하거나 필터를 초기화해 보세요.</p>' +
      '<button type="button" class="btn primary" data-action="reset-home-filter">전체 종목 보기</button></div>' +
      '</section>' +
      '<section class="section">' +
      '<div class="section-head"><h2>이어서 하기</h2><p>학습 기록은 이 브라우저에 저장됩니다.</p></div>' +
      '<div class="quick-grid">' +
      '<a class="quick-card" href="#/notebook">' +
      '<span class="quick-icon" aria-hidden="true">📕</span>' +
      '<h3>오답노트 <span class="chip ' + (wc ? 'danger' : 'subtle') + '">' + wc + '개</span></h3>' +
      '<p>' + (wc ? '틀린 문항을 다시 풀고 맞히면 목록에서 정리됩니다.' : '모의고사를 풀면 틀린 문항이 여기에 자동으로 쌓입니다.') + '</p>' +
      '<span class="go">오답노트 열기 →</span>' +
      '</a>' +
      '<a class="quick-card" href="#/report">' +
      '<span class="quick-icon" aria-hidden="true">🗣️</span>' +
      '<h3>기출 키워드 제보</h3>' +
      '<p>실제 시험에서 본 키워드나 주제를 남겨 주세요. 새 문항과 해설 보강에 활용됩니다.</p>' +
      '<span class="go">제보하러 가기 →</span>' +
      '</a>' +
      '<div class="quick-card" style="cursor:default">' +
      '<span class="quick-icon" aria-hidden="true">🕘</span>' +
      '<h3>최근 응시 기록</h3>' +
      (recent ? '<div class="attempt-list">' + recent + '</div>'
        : '<p>아직 응시 기록이 없습니다. 위에서 종목을 골라 첫 모의고사를 시작해 보세요.</p>') +
      '</div>' +
      '</div>' +
      '</section>' +
      renderAd('homeBottom') +
      footerHTML();
  }

  /* ------------------------------------------------------------------------
     CERT DETAIL / SETUP
     ------------------------------------------------------------------------ */
  var OFFICIAL_ICONS = { public: '📝', criteria: '📋', info: '🏛️', exam: '📝' };

  function renderOfficialLinks(cert) {
    var links = cert.officialLinks || [];
    if (!links.length) return '';
    var items = links.map(function (l) {
      return '<a class="official-link" data-kind="' + esc(l.kind) + '" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' +
        '<span class="official-icon" aria-hidden="true">' + (OFFICIAL_ICONS[l.kind] || '🔗') + '</span>' +
        '<span class="official-text"><strong>' + esc(l.label) + '</strong><small>' + esc(l.desc) + '</small></span>' +
        '<span class="official-go" aria-hidden="true">바로가기 ↗</span>' +
        '</a>';
    }).join('');
    return '<section class="block-card official-card" id="official-links">' +
      '<div class="block-head"><h2>공식 기출·공개문제 바로가기</h2><p>큐넷·시행기관 공식 페이지로 새 창에서 열립니다.</p></div>' +
      '<div class="official-links">' + items + '</div>' +
      (cert.officialNote ? '<p class="setup-note official-note">' + esc(cert.officialNote) + '</p>' : '') +
      '</section>';
  }

  function renderCert(certId) {
    var cert = certById(certId);
    if (!cert) return renderNotFound();
    var cr = cert.criteria;
    var qs = questionsOf(cert.id);
    var limitSec = calcTimeLimitSec(cert, qs.length);
    var limitMin = Math.round(limitSec / 60);
    var counts = {};
    qs.forEach(function (q) { counts[q.subject] = (counts[q.subject] || 0) + 1; });

    var subjRows = cr.subjects.map(function (s) {
      return '<tr>' +
        '<td class="subj-name">' + esc(s.name) + '</td>' +
        '<td class="subj-num">' + s.questions + '문항</td>' +
        '<td><div class="topic-chips">' + s.topics.map(function (t) { return '<span class="chip">' + esc(t) + '</span>'; }).join('') + '</div></td>' +
        '</tr>';
    }).join('');

    var prevHtml = '';
    if (cr.previous) {
      prevHtml = '<details class="more"><summary>이전 기준 보기 (' + esc(cr.previous.effectiveFrom) + ' ~ ' + esc(cr.previous.effectiveTo) + ')</summary>' +
        '<div class="more-body">' + cr.previous.subjects.length + '과목 · ' + cr.previous.totalQuestions + '문항 · ' + cr.previous.timeMinutes + '분<br>' +
        '과목: ' + cr.previous.subjects.map(esc).join(', ') + '</div></details>';
    }
    var setupMeta = cr.subjects.map(function (s) {
      return '<span class="chip primary">' + esc(s.name) + ' ' + (counts[s.name] || 0) + '</span>';
    }).join('');
    var sourceLinks = (cr.sources || []).map(function (s) {
      return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label) + '</a>';
    }).join(' · ');

    return '<a class="back-link" href="#/">← 종목 선택으로</a>' +
      '<section class="cert-hero" style="--cert-color:' + esc(cert.color) + '">' +
      '<div class="cert-hero-head">' +
      '<span class="cert-emoji" aria-hidden="true">' + esc(cert.emoji) + '</span>' +
      '<div><span class="chip subtle">' + esc(cert.field) + (cert.category ? ' · ' + esc(cert.category) : '') + ' · ' + esc(cr.grade) + '</span>' +
      '<h1>' + esc(cert.name) + '</h1>' +
      '<p class="tagline">' + esc(cert.tagline) + '</p></div>' +
      '</div>' +
      '<div class="cert-hero-facts">' +
      '<div class="fact"><span>시험 방식</span><strong>' + esc(cr.method) + '</strong></div>' +
      '<div class="fact"><span>문항 · 시간</span><strong>' + cr.totalQuestions + '문항 · ' + cr.timeMinutes + '분</strong></div>' +
      '<div class="fact"><span>합격기준</span><strong>' + (cr.hasSubjectFail
        ? '과목 ' + cr.subjectMinScore + ' · 평균 ' + cr.passScore : '평균 ' + cr.passScore + ' (과락 없음)') + '</strong></div>' +
      '<div class="fact"><span>출제기준 적용기간</span><strong>' + esc(cr.effectiveFrom) + ' ~ ' + esc(cr.effectiveTo) + '</strong></div>' +
      '</div>' +
      '</section>' +
      renderAd('certTop') +
      renderOfficialLinks(cert) +
      '<section class="block-card">' +
      '<div class="block-head"><h2>공식 출제기준</h2><p>출처: ' + sourceLinks + '</p></div>' +
      '<div class="table-wrap"><table class="subj-table">' +
      '<thead><tr><th>과목</th><th>문항</th><th>주요항목</th></tr></thead>' +
      '<tbody>' + subjRows + '</tbody></table></div>' +
      (cr.changes2027 ? '<div class="notice" style="margin-top:12px"><span class="ico" aria-hidden="true">📌</span><div><strong>2027년 변경점</strong> — ' + esc(cr.changes2027) + '</div></div>' : '') +
      '<p class="setup-note"><strong>합격기준 안내</strong> — ' + esc(cr.passNote) + '<br><strong>실기</strong> — ' + esc(cr.practical) + '</p>' +
      prevHtml +
      '</section>' +
      '<section class="block-card">' +
      '<div class="block-head"><h2>샘플 모의고사 시작</h2><p>자체 제작 ' + qs.length + '문항 · 실전 환산 ' + limitMin + '분 (문항당 ' + perQuestionSec(cert) + '초)</p></div>' +
      '<div class="setup-meta">' + setupMeta + '</div>' +
      '<div class="setup-modes" role="radiogroup" aria-label="응시 모드 선택">' +
      '<label class="radio-card"><input type="radio" name="exam-mode" value="exam" checked>' +
      '<strong>실전 모드</strong><small>타이머 종료 시 자동 제출 · 제출 후 일괄 채점과 전체 해설 · 실제 시험처럼 답안 수정 가능</small></label>' +
      '<label class="radio-card"><input type="radio" name="exam-mode" value="practice">' +
      '<strong>연습 모드 (즉시 채점)</strong><small>보기를 고르는 즉시 정답 여부와 보기별 상세 해설 표시 · 틀리면 오답노트에 자동 저장</small></label>' +
      '</div>' +
      '<button type="button" class="btn primary block" data-action="start-exam" data-cert="' + esc(cert.id) + '">' + esc(cert.name) + ' 모의고사 시작 →</button>' +
      '<p class="setup-note">샘플 문항은 실제 시험 ' + cr.totalQuestions + '문항 중 핵심 유형만 추린 것입니다. 점수는 샘플 문항을 100점으로 환산해 표시하며, 실제 시험의 합격 기준(' + (cr.hasSubjectFail ? '과목당 40점·평균 60점' : '평균 60점') + ' 이상)을 같은 방식으로 적용합니다.</p>' +
      '</section>' +
      renderBooks(cert.id, null, 2) +
      renderAd('certBottom') +
      footerHTML();
  }

  /* ------------------------------------------------------------------------
     EXAM SESSION
     ------------------------------------------------------------------------ */
  function startSession(certId, mode, opts) {
    var cert = certById(certId);
    if (!cert) return;
    var options = opts || {};
    var qs = (options.questions && options.questions.length ? options.questions.slice() : questionsOf(certId).slice());
    if (!qs.length) return;
    var limit = options.timeLimitSec || calcTimeLimitSec(cert, qs.length);
    var now = Date.now();
    state.session = {
      id: uid(),
      certId: certId,
      mode: mode === 'practice' ? 'practice' : 'exam',
      fromNotebook: !!options.fromNotebook,
      questions: qs,
      answers: qs.map(function () { return null; }),
      graded: qs.map(function () { return false; }),
      flags: qs.map(function () { return false; }),
      current: 0,
      startedAt: now,
      timeLimitSec: limit,
      deadlineAt: now + limit * 1000,
      finished: false
    };
    state.exam = { sheetOpen: false, confirm: null };
    state.result = null;
    if (location.hash === '#/exam') onRoute(); else location.hash = '#/exam';
  }

  function startWrongPractice(certId) {
    var entries = wrongEntries(certId);
    if (!entries.length) { showToast('복습할 오답이 없습니다.'); return; }
    var idSet = {};
    entries.forEach(function (e) { idSet[e.questionId] = true; });
    var list = questionsOf(certId).filter(function (q) { return idSet[q.id]; });
    if (!list.length) { showToast('복습할 문항을 찾지 못했습니다.'); return; }
    startSession(certId, 'practice', { questions: list, fromNotebook: true });
  }

  function smoothQuestionHTML(q, idx, opts) {
    var graded = !!opts.graded;
    var chosen = opts.chosen;
    var interactive = !!opts.interactive;
    var optsHtml = q.options.map(function (opt, i) {
      var cls = [];
      if (!graded && chosen === i) cls.push('selected');
      if (graded) {
        if (i === q.answerIndex) cls.push('correct');
        else if (i === chosen) cls.push('wrong');
        else cls.push('dim');
      }
      var tags = '';
      if (graded) {
        if (i === q.answerIndex) tags += '<span class="tag ok">정답</span>';
        if (i === chosen && i === q.answerIndex) tags += '<span class="tag ok">내 선택</span>';
        if (i === chosen && i !== q.answerIndex) tags += '<span class="tag no">내 선택</span>';
      }
      var expPrefix = i === q.answerIndex ? '✓' : '·';
      var expCls = i === q.answerIndex ? 'ok' : (i === chosen ? 'no' : '');
      var exp = graded
        ? '<span class="opt-exp ' + expCls + '">' + expPrefix + ' ' + esc(q.optionExplanations[i]) + '</span>'
        : '';
      var inner = '<span class="opt-mark" aria-hidden="true">' + OPT_MARKS[i] + '</span>' +
        '<span class="opt-body"><span class="opt-text">' + esc(opt) +
        (tags ? '<span class="opt-tags">' + tags + '</span>' : '') + '</span>' + exp + '</span>';
      if (interactive) {
        return '<button type="button" class="opt ' + cls.join(' ') + '" data-action="select-option" data-index="' + i + '" ' +
          'aria-pressed="' + (chosen === i) + '"' + (graded ? ' disabled' : '') + '>' + inner + '</button>';
      }
      return '<div class="opt ' + cls.join(' ') + '">' + inner + '</div>';
    }).join('');

    var codeHtml = q.code ? '<pre class="q-code" aria-label="문제 코드"><code>' + esc(q.code) + '</code></pre>' : '';
    var showNum = opts.showNum !== false;
    var html = '<h2 class="q-title">' + (showNum ? '<span class="q-num">' + (idx + 1) + '.</span>' : '') +
      '<span>' + esc(q.question).replace(/\n/g, '<br>') + '</span></h2>' + codeHtml +
      '<div class="opts">' + optsHtml + '</div>';
    return { html: html, isCorrect: graded && chosen === q.answerIndex };
  }

  function sheetGridHTML(s) {
    var isPractice = s.mode === 'practice';
    return '<div class="sheet-grid" role="group" aria-label="문항 번호">' + s.questions.map(function (q, i) {
      var answered = s.answers[i] !== null;
      var graded = isPractice && s.graded[i];
      var cls = ['sheet-cell'];
      if (answered) cls.push('answered');
      if (i === s.current) cls.push('current');
      if (s.flags[i]) cls.push('flagged');
      if (graded) cls.push(s.answers[i] === q.answerIndex ? 'correct' : 'wrong');
      return '<button type="button" class="' + cls.join(' ') + '" data-action="goto-question" data-index="' + i + '" ' +
        'aria-label="' + (i + 1) + '번 문항' + (answered ? ' (답안 있음)' : '') + (s.flags[i] ? ' (검토 표시)' : '') + '">' + (i + 1) + '</button>';
    }).join('') + '</div>';
  }

  function sheetLegendHTML(s) {
    var isPractice = s.mode === 'practice';
    return '<div class="sheet-legend">' +
      '<span><i class="legend-dot answered"></i>응답</span>' +
      '<span><i class="legend-dot"></i>미응답</span>' +
      '<span><i class="legend-dot flag"></i>검토 표시</span>' +
      (isPractice
        ? '<span><i class="legend-dot" style="background:var(--ok-50);border-color:var(--ok)"></i>정답</span>' +
          '<span><i class="legend-dot" style="background:var(--danger-50);border-color:var(--danger)"></i>오답</span>'
        : '') +
      '</div>';
  }

  function renderExam() {
    var s = state.session;
    if (!s) return renderNotFound();
    var cert = certById(s.certId);
    var idx = s.current;
    var q = s.questions[idx];
    var total = s.questions.length;
    var chosen = s.answers[idx];
    var isPractice = s.mode === 'practice';
    var graded = isPractice && s.graded[idx];
    var answeredCount = s.answers.filter(function (a) { return a !== null; }).length;
    var diffDots = '●'.repeat(q.difficulty) + '○'.repeat(3 - q.difficulty);
    var isLast = idx === total - 1;
    var qHTML = smoothQuestionHTML(q, idx, { graded: graded, chosen: chosen, interactive: true });
    var explainHtml = '';
    if (graded) {
      var ok = chosen === q.answerIndex;
      explainHtml = '<div class="explain-box" data-explain="practice">' +
        '<div class="explain-head">' +
        '<span class="explain-verdict ' + (ok ? 'ok' : 'no') + '">' +
        (ok ? '정답입니다!' : '아쉬워요 — 오답노트에 저장했어요') + '</span>' +
        '<span class="answer-badge">정답 ' + OPT_MARKS[q.answerIndex] + '</span>' +
        '</div>' +
        '<p>' + esc(q.explanation) + '</p>' +
        '<div class="kw-row"><span>핵심 키워드</span>' + q.keywords.map(function (k) { return '<span class="chip">' + esc(k) + '</span>'; }).join('') + '</div>' +
        '<div class="basis-line">출제기준: ' + esc(q.basis) + '</div>' +
        '<button type="button" class="btn ghost sm" data-action="retry-question">이 문항 다시 풀기</button>' +
        '</div>';
    }
    var primaryNav = isLast
      ? '<button type="button" class="btn primary" data-action="submit-exam">' + (isPractice ? '전체 결과 보기 →' : '제출하고 채점하기 →') + '</button>'
      : '<button type="button" class="btn primary" data-action="next-question">다음 문항 →</button>';

    var side = '<aside class="exam-side">' +
      '<div class="side-card">' +
      '<h3>답안표 <small>' + answeredCount + '/' + total + ' 응답</small></h3>' +
      sheetGridHTML(s) + sheetLegendHTML(s) +
      '<p class="side-note">' + (isPractice
        ? '보기를 선택하면 즉시 채점되고 해설이 열립니다. 틀린 문항은 오답노트에 저장됩니다.'
        : '답안표에서 번호를 눌러 원하는 문항으로 바로 이동할 수 있습니다. 제출하면 틀린 문항이 오답노트에 자동 저장됩니다.') + '</p>' +
      '<button type="button" class="btn primary block" data-action="submit-exam">' + (isPractice ? '전체 결과 보기' : '제출하고 채점') + '</button>' +
      '</div>' +
      renderAd('examSide') +
      '<div class="side-card"><h3>시험 정보</h3>' +
      '<p class="side-note" style="margin-top:0"><strong>' + esc(cert.name) + '</strong><br>' +
      '샘플 ' + total + '문항 · ' + (isPractice ? '연습 모드(즉시 채점)' : '실전 모드(문항당 ' + perQuestionSec(cert) + '초 환산)') + '<br>' +
      '합격기준: ' + (cert.criteria.hasSubjectFail ? '과목 ' + cert.criteria.subjectMinScore + '점 · 평균 ' + cert.criteria.passScore + '점' : '평균 ' + cert.criteria.passScore + '점') + '</p>' +
      '<div class="basis-line">모든 문항은 공개 출제기준을 바탕으로 자체 제작한 연습용 문제입니다.</div>' +
      '</div>' +
      '</aside>';

    return '<div class="exam-top"><div class="exam-top-inner">' +
      '<button type="button" class="btn ghost sm" data-action="leave-exam">✕ 나가기</button>' +
      '<div class="exam-top-center">' +
      '<span class="chip ' + (isPractice ? 'ok' : 'primary') + '">' + (isPractice ? '연습 · 즉시 채점' : '실전 모드') + '</span>' +
      '<span class="exam-title">' + esc(cert.name) + ' 샘플 모의고사</span>' +
      '</div>' +
      '<div class="timer" id="timerBox" aria-label="타이머"><span aria-hidden="true">⏱</span><strong id="timerText">' +
      (isPractice ? '00:00' : fmtClock(Math.ceil((s.deadlineAt - Date.now()) / 1000))) + '</strong></div>' +
      '<button type="button" class="btn primary sm" data-action="submit-exam">제출</button>' +
      '</div></div>' +
      '<div class="exam-layout">' +
      '<div class="exam-main"><section class="q-panel" aria-live="polite">' +
      '<div class="q-progress-row">' +
      '<span class="q-count">문제 <strong>' + (idx + 1) + '</strong> / ' + total + '</span>' +
      '<div class="progress" aria-hidden="true"><i style="width:' + Math.round(((idx + 1) / total) * 100) + '%"></i></div>' +
      '<button type="button" class="flag-btn ' + (s.flags[idx] ? 'on' : '') + '" data-action="toggle-flag" aria-pressed="' + !!s.flags[idx] + '">' +
      (s.flags[idx] ? '★ 검토 표시됨' : '☆ 검토 표시') + '</button>' +
      '</div>' +
      '<div class="q-meta">' +
      '<span class="chip primary">' + esc(q.subject) + '</span>' +
      '<span class="chip subtle">' + esc(q.topic.split(' > ')[0]) + '</span>' +
      '<span class="diff" aria-label="난이도 ' + q.difficulty + '">난이도 ' + diffDots + '</span>' +
      '</div>' +
      qHTML.html +
      explainHtml +
      '<div class="exam-nav">' +
      '<button type="button" class="btn ghost" data-action="prev-question"' + (idx === 0 ? ' disabled' : '') + '>← 이전</button>' +
      '<button type="button" class="btn ghost" data-action="toggle-sheet">답안표 <span class="muted small">(' + answeredCount + '/' + total + ')</span></button>' +
      primaryNav +
      '</div>' +
      '</section>' +
      '<p class="setup-note" style="margin-top:12px">' + esc(cert.name) + ' · 자체 제작 샘플 모의고사 · 실제 시험은 ' + cert.criteria.totalQuestions + '문항 ' + cert.criteria.timeMinutes + '분입니다.</p>' +
      '</div>' +
      side +
      '</div>';
  }

  function renderModal() {
    var root = $('#modal-root');
    if (!root) return;
    var html = '';
    if (state.exam.sheetOpen && state.session) {
      var s = state.session;
      var answeredCount = s.answers.filter(function (a) { return a !== null; }).length;
      html = '<div class="modal-backdrop" data-backdrop="1"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" data-modal="sheet">' +
        '<div class="modal-head"><h3 id="sheetTitle">답안표 · ' + answeredCount + '/' + s.questions.length + ' 응답</h3>' +
        '<button type="button" class="modal-close" data-action="close-modal" aria-label="닫기">✕</button></div>' +
        sheetGridHTML(s) + sheetLegendHTML(s) +
        '<div class="modal-actions">' +
        '<button type="button" class="btn ghost" data-action="close-modal">계속 풀기</button>' +
        '<button type="button" class="btn primary" data-action="submit-exam">' + (s.mode === 'practice' ? '전체 결과 보기' : '제출하고 채점') + '</button>' +
        '</div></div></div>';
    } else if (state.exam.confirm) {
      var c = state.exam.confirm;
      if (c.type === 'submit') {
        html = '<div class="modal-backdrop" data-backdrop="1"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="confirmTitle">' +
          '<div class="modal-head"><h3 id="confirmTitle">제출할까요?</h3>' +
          '<button type="button" class="modal-close" data-action="close-modal" aria-label="닫기">✕</button></div>' +
          '<p>' + (c.unanswered > 0
            ? '아직 풀지 않은 문항이 <strong>' + c.unanswered + '개</strong> 있습니다. 미응답 문항은 오답으로 처리됩니다. 그래도 제출할까요?'
            : '모든 문항에 답했습니다. 채점하고 결과를 볼까요?') + '</p>' +
          '<div class="modal-actions">' +
          '<button type="button" class="btn ghost" data-action="close-modal">계속 풀기</button>' +
          '<button type="button" class="btn primary" data-action="confirm-submit">제출하기</button>' +
          '</div></div></div>';
      } else if (c.type === 'leave') {
        html = '<div class="modal-backdrop" data-backdrop="1"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="confirmTitle">' +
          '<div class="modal-head"><h3 id="confirmTitle">시험을 중단할까요?</h3>' +
          '<button type="button" class="modal-close" data-action="close-modal" aria-label="닫기">✕</button></div>' +
          '<p>지금 나가면 선택한 답안과 진행 상황이 저장되지 않습니다.</p>' +
          '<div class="modal-actions">' +
          '<button type="button" class="btn ghost" data-action="close-modal">계속 풀기</button>' +
          '<button type="button" class="btn danger-soft" data-action="confirm-leave">나가기</button>' +
          '</div></div></div>';
      }
    }
    root.innerHTML = html;
    document.body.style.overflow = html ? 'hidden' : '';
  }

  function closeModal() {
    state.exam.sheetOpen = false;
    state.exam.confirm = null;
    renderModal();
  }

  /* ------------------------------------------------------------------------
     GRADING / RESULT
     ------------------------------------------------------------------------ */
  function computeResult(s, reason, elapsed) {
    var cert = certById(s.certId);
    var cr = cert.criteria;
    var total = s.questions.length;
    var correct = 0;
    var subjectStats = {};
    var topicStats = {};
    var topicOrder = [];

    var perQuestion = s.questions.map(function (q, i) {
      var chosen = s.answers[i];
      var isCorrect = chosen === q.answerIndex;
      if (isCorrect) correct += 1;
      if (!subjectStats[q.subject]) subjectStats[q.subject] = { subject: q.subject, total: 0, correct: 0 };
      subjectStats[q.subject].total += 1;
      if (isCorrect) subjectStats[q.subject].correct += 1;
      var topicKey = q.topic.split(' > ')[0];
      if (!topicStats[topicKey]) { topicStats[topicKey] = { topic: topicKey, total: 0, correct: 0 }; topicOrder.push(topicKey); }
      topicStats[topicKey].total += 1;
      if (isCorrect) topicStats[topicKey].correct += 1;
      return { qid: q.id, chosen: chosen, correct: isCorrect };
    });

    var subjectRows = cr.subjects.map(function (sub) {
      var st = subjectStats[sub.name] || { subject: sub.name, total: 0, correct: 0 };
      var score = st.total ? Math.round((st.correct / st.total) * 100) : 0;
      var failed = !!cr.hasSubjectFail && score < cr.subjectMinScore;
      return { subject: sub.name, total: st.total, correct: st.correct, score: score, failed: failed };
    });
    var topicRows = topicOrder.map(function (t) {
      var st = topicStats[t];
      return { topic: t, total: st.total, correct: st.correct, score: st.total ? Math.round((st.correct / st.total) * 100) : 0 };
    });

    var score = total ? Math.round((correct / total) * 100) : 0;
    var avgOk = score >= cr.passScore;
    var failSubjects = subjectRows.filter(function (r) { return r.failed; });
    var passed = avgOk && failSubjects.length === 0;
    var failReasons = [];
    if (!avgOk) failReasons.push('평균 ' + score + '점 < 합격선 ' + cr.passScore + '점');
    failSubjects.forEach(function (r) {
      failReasons.push(r.subject + ' ' + r.score + '점 (과락 기준 ' + cr.subjectMinScore + '점)');
    });

    var weak = null;
    subjectRows.forEach(function (r) {
      if (r.total > 0 && (!weak || r.score < weak.score)) weak = r;
    });
    var weakSubject = (subjectRows.length > 1 && weak && weak.score < 100) ? weak.subject : null;

    return {
      certId: s.certId,
      certName: cert.name,
      mode: s.mode,
      fromNotebook: !!s.fromNotebook,
      questionIds: s.questions.map(function (q) { return q.id; }),
      answers: s.answers.slice(),
      perQuestion: perQuestion,
      total: total,
      correct: correct,
      score: score,
      passed: passed,
      failReasons: failReasons,
      subjectRows: subjectRows,
      topicRows: topicRows,
      weakSubject: weakSubject,
      elapsedSec: elapsed,
      timeLimitSec: s.timeLimitSec,
      reason: reason || 'submit',
      at: new Date().toISOString()
    };
  }

  function finishSession(reason) {
    var s = state.session;
    if (!s || s.finished) return;
    s.finished = true;
    var now = Date.now();
    var elapsedRaw = Math.max(0, Math.round((now - s.startedAt) / 1000));
    var elapsed = s.mode === 'exam' ? Math.min(s.timeLimitSec, elapsedRaw) : elapsedRaw;

    // 실전 모드는 제출 시점에 오답노트 반영 (연습 모드는 선택 즉시 반영됨)
    if (s.mode === 'exam') {
      s.questions.forEach(function (q, i) {
        var chosen = s.answers[i];
        if (chosen !== null && chosen !== q.answerIndex) addWrong(s.certId, q.id, chosen);
      });
    }

    var result = computeResult(s, reason, elapsed);
    addAttempt({
      id: uid(), certId: s.certId, certName: result.certName, mode: s.mode,
      score: result.score, passed: result.passed, correct: result.correct, total: result.total,
      elapsedSec: elapsed, at: result.at
    });

    state.result = result;
    try { sessionStorage.setItem(PREFIX + '.lastResult', JSON.stringify(result)); } catch (e) { /* ignore */ }
    state.session = null;
    state.exam = { sheetOpen: false, confirm: null };
    state.reviewFilter = 'all';
    renderModal();

    if (location.hash === '#/result') onRoute(); else location.hash = '#/result';
    if (reason === 'timeout') setTimeout(function () { showToast('시험 시간이 종료되어 자동 제출되었습니다.'); }, 250);
  }

  function renderReviewItem(q, num, chosen, opts) {
    var closed = smoothQuestionHTML(q, num - 1, { graded: true, chosen: chosen, interactive: false, showNum: true });
    var isCorrect = chosen === q.answerIndex;
    var unanswered = chosen === null || chosen === undefined;
    var resultLabel = isCorrect ? '정답' : (unanswered ? '미응답' : '오답');
    var openAttr = opts && opts.openDefault ? ' open' : '';
    return '<details class="review-item ' + (isCorrect ? 'right' : 'wrong') + '"' + openAttr + '>' +
      '<summary>' +
      '<span class="rv-num" aria-hidden="true">' + num + '</span>' +
      '<span class="rv-q">' +
      '<span class="rv-q-text">' + esc(truncate(q.question, 74)) + '</span>' +
      '<span class="rv-q-meta"><span class="chip subtle">' + esc(q.subject) + '</span>' +
      '<span>내 답 ' + (unanswered ? '없음' : OPT_MARKS[chosen]) + ' · 정답 ' + OPT_MARKS[q.answerIndex] + '</span></span>' +
      '</span>' +
      '<span class="rv-res ' + (isCorrect ? 'ok' : 'no') + '">' + resultLabel + '</span>' +
      '</summary>' +
      '<div class="rv-body">' + closed.html +
      '<div class="explain-box">' +
      '<div class="explain-head"><span>정답 해설</span><span class="answer-badge">정답 ' + OPT_MARKS[q.answerIndex] + '</span></div>' +
      '<p>' + esc(q.explanation) + '</p>' +
      '<div class="kw-row"><span>핵심 키워드</span>' + q.keywords.map(function (k) { return '<span class="chip">' + esc(k) + '</span>'; }).join('') + '</div>' +
      '<div class="basis-line">출제기준: ' + esc(q.basis) + '</div>' +
      '</div>' +
      '</div>' +
      '</details>';
  }

  function renderResult() {
    var r = state.result;
    if (!r) {
      return '<div class="empty-state"><div class="big" aria-hidden="true">📄</div>' +
        '<h3>표시할 결과가 없습니다</h3>' +
        '<p>모의고사를 먼저 풀어 주세요. 결과는 시험을 제출하면 이 화면에 표시됩니다.</p>' +
        '<a class="btn primary" href="#/">종목 선택으로</a></div>' + footerHTML();
    }
    var cert = certById(r.certId);
    if (!cert) return renderNotFound();
    var cr = cert.criteria;
    var byId = {};
    questionsOf(r.certId).forEach(function (q) { byId[q.id] = q; });
    var itemsAll = r.perQuestion.map(function (pq, i) {
      return { pq: pq, q: byId[pq.qid], num: i + 1 };
    }).filter(function (it) { return !!it.q; });
    var wrongList = itemsAll.filter(function (it) { return !it.pq.correct; });
    var showItems = state.reviewFilter === 'wrong' ? wrongList : itemsAll;
    var gradedAsExam = !r.fromNotebook;
    var verdictHtml;
    if (gradedAsExam) {
      verdictHtml = '<div class="verdict ' + (r.passed ? 'pass' : 'fail') + '">' + (r.passed ? '합격' : '불합격') + '</div>';
    } else {
      verdictHtml = '<div class="verdict pass">복습 완료</div>';
    }
    var modeLabel = r.fromNotebook ? '오답 복습' : (r.mode === 'practice' ? '연습 모드 · 즉시 채점' : '실전 모드');
    var reasonsHtml = '';
    if (gradedAsExam && !r.passed && r.failReasons.length) {
      reasonsHtml = '<div class="result-fail-reasons">' + r.failReasons.map(function (x) {
        return '<span class="chip danger">' + esc(x) + '</span>';
      }).join('') + '</div>';
    } else if (gradedAsExam && r.passed) {
      reasonsHtml = '<div class="result-fail-reasons"><span class="chip ok">합격 기준 충족 — ' +
        (cr.hasSubjectFail ? '과목별 ' + cr.subjectMinScore + '점 이상 · 평균 ' + cr.passScore + '점 이상' : '평균 ' + cr.passScore + '점 이상') + '</span></div>';
    }

    // 과목별(또는 기능사 단일 과목이면 주요항목별) 성적표
    var breakdown;
    if (r.subjectRows.length > 1) {
      breakdown = r.subjectRows.map(function (row) {
        var low = cr.hasSubjectFail && row.score < cr.subjectMinScore;
        var badge = cr.hasSubjectFail
          ? '<span class="badge ' + (row.score >= cr.subjectMinScore ? 'pass' : 'fail') + '">' + (row.score >= cr.subjectMinScore ? '통과' : '과락') + '</span>'
          : '<span class="badge pass">' + row.correct + '/' + row.total + '</span>';
        return '<div class="bd-row">' +
          '<div class="bd-subj">' + esc(row.subject) + ' <span class="muted small">' + row.correct + '/' + row.total + '</span></div>' +
          '<div class="bd-bar ' + (low ? 'low' : '') + '" aria-hidden="true"><i style="width:' + row.score + '%"></i></div>' +
          '<div class="bd-score">' + row.score + '점</div>' +
          '<div class="bd-badge">' + badge + '</div>' +
          '</div>';
      }).join('');
    } else {
      breakdown = (r.topicRows || []).map(function (t) {
        return '<div class="bd-row">' +
          '<div class="bd-subj">' + esc(t.topic) + ' <span class="muted small">' + t.correct + '/' + t.total + '</span></div>' +
          '<div class="bd-bar" aria-hidden="true"><i style="width:' + t.score + '%"></i></div>' +
          '<div class="bd-score">' + t.score + '점</div>' +
          '<div class="bd-badge"><span class="badge ' + (t.score >= 60 ? 'pass' : 'fail') + '">' + (t.score >= 60 ? '양호' : '보강') + '</span></div>' +
          '</div>';
      }).join('');
    }
    var breakdownTitle = r.subjectRows.length > 1 ? '과목별 성적' : '주요항목별 성적';
    var breakdownNote = r.subjectRows.length > 1
      ? '합격기준: ' + (cr.hasSubjectFail ? '과목당 ' + cr.subjectMinScore + '점 이상 · 전 과목 평균 ' + cr.passScore + '점 이상' : '평균 ' + cr.passScore + '점 이상') +
        ' · 샘플 문항을 100점으로 환산한 점수입니다.'
      : cert.name + '는 단일 과목이며 과목별 과락 없이 평균 ' + cr.passScore + '점 이상이면 합격입니다. 주요항목(' + (r.topicRows || []).length + '개)별 정답률을 함께 보여드립니다.';

    // 오답노트 기반 다시 풀기 버튼
    var notebookN = wrongCount(r.certId);
    var reviewCards = showItems.map(function (it) {
      return renderReviewItem(it.q, it.num, it.pq.chosen, { openDefault: state.reviewFilter === 'wrong' });
    }).join('');

    return '<section class="result-hero ' + (gradedAsExam && !r.passed ? 'fail' : '') + '">' +
      '<div class="result-main">' +
      '<span class="eyebrow">모의고사 결과 · ' + modeLabel + '</span>' +
      '<div class="result-score-line"><span class="score-num">' + r.score + '<small>점</small></span>' +
      '<span class="chip subtle">' + esc(cert.name) + '</span></div>' +
      '<div class="result-sub">' + r.correct + ' / ' + r.total + '문항 정답 · 소요 시간 ' + fmtClock(r.elapsedSec) +
      ' · ' + esc(fmtDateShort(r.at)) + (r.reason === 'timeout' ? ' · 시간 종료 자동 제출' : '') + '</div>' +
      reasonsHtml +
      '<p class="result-note">샘플 ' + r.total + '문항을 100점으로 환산한 점수입니다. 실제 필기는 ' + cr.totalQuestions + '문항 · ' + cr.timeMinutes + '분이며, 합격기준은 ' +
      (cr.hasSubjectFail ? '과목당 ' + cr.subjectMinScore + '점 이상·평균 ' + cr.passScore + '점 이상' : '평균 ' + cr.passScore + '점 이상(과락 없음)') + '입니다.' +
      (r.fromNotebook ? ' 오답 복습 세션은 합격 판정에 사용하지 않습니다.' : '') + '</p>' +
      '</div>' +
      verdictHtml +
      '</section>' +
      '<div class="result-actions">' +
      '<button type="button" class="btn primary" data-action="retry-exam">같은 종목 다시 풀기</button>' +
      (notebookN > 0
        ? '<button type="button" class="btn soft" data-action="practice-wrong-btn" data-cert="' + esc(r.certId) + '">오답노트에서 다시 풀기 (' + notebookN + '문항)</button>'
        : '') +
      '<a class="btn ghost" href="#/cert/' + esc(r.certId) + '">출제기준 · 다른 모드</a>' +
      '<a class="btn ghost" href="#/notebook">오답노트</a>' +
      '</div>' +
      '<section class="block-card">' +
      '<div class="block-head"><h2>' + breakdownTitle + '</h2><p>' + r.total + '문항 기준</p></div>' +
      '<div class="bd-list">' + breakdown + '</div>' +
      '<p class="bd-foot">' + esc(breakdownNote) + '</p>' +
      '</section>' +
      renderAd('resultTop') +
      renderBooks(r.certId, r.weakSubject, 2) +
      '<section class="section" id="reviewSection">' +
      '<div class="section-head"><h2>문항별 채점 · 보기별 해설</h2>' +
      '<div class="seg" role="tablist" aria-label="문항 필터">' +
      '<button type="button" role="tab" aria-selected="' + (state.reviewFilter === 'all') + '" class="' + (state.reviewFilter === 'all' ? 'active' : '') + '" data-action="set-review-filter" data-filter="all">전체 ' + itemsAll.length + '</button>' +
      '<button type="button" role="tab" aria-selected="' + (state.reviewFilter === 'wrong') + '" class="' + (state.reviewFilter === 'wrong' ? 'active' : '') + '" data-action="set-review-filter" data-filter="wrong">틀린 문항 ' + wrongList.length + '</button>' +
      '</div></div>' +
      '<p class="setup-note" style="margin-top:-4px;margin-bottom:10px">문항을 누르면 원문·보기별 해설·출제기준이 펼쳐집니다. 틀린 문항은 오답노트에 자동 저장되어 있습니다.</p>' +
      (reviewCards ? '<div class="review-list">' + reviewCards + '</div>'
        : '<div class="empty-state"><div class="big" aria-hidden="true">🎉</div><h3>틀린 문항이 없습니다!</h3><p>모든 문항을 맞혔어요. 다른 모드나 다른 종목에도 도전해 보세요.</p></div>') +
      '</section>' +
      renderAd('resultBottom') +
      '<div class="result-actions" style="justify-content:center"><a class="btn ghost" href="#/">종목 선택으로</a></div>' +
      footerHTML();
  }

  /* ------------------------------------------------------------------------
     NOTEBOOK (오답노트)
     ------------------------------------------------------------------------ */
  function renderNoteCard(entry, q) {
    var key = wrongKeyOf(entry.certId, entry.questionId);
    var open = !!state.notebookOpen[key];
    var closed = smoothQuestionHTML(q, 0, { graded: true, chosen: null, interactive: false, showNum: false });
    return '<article class="note-card" data-note-key="' + esc(key) + '">' +
      '<div class="note-card-head">' +
      '<div class="note-card-title">' + esc(truncate(q.question, 84)) + '</div>' +
      '<div class="note-card-actions">' +
      '<button type="button" class="btn ghost sm" data-action="toggle-notebook" data-key="' + esc(key) + '" aria-expanded="' + open + '">' + (open ? '문제·해설 접기' : '문제·해설 보기') + '</button>' +
      '<button type="button" class="btn danger-soft sm" data-action="remove-notebook" data-cert="' + esc(entry.certId) + '" data-qid="' + esc(entry.questionId) + '">삭제</button>' +
      '</div>' +
      '</div>' +
      '<div class="note-card-meta" style="padding:0 15px 12px">' +
      '<span class="chip primary">' + esc(q.subject) + '</span>' +
      q.keywords.map(function (k) { return '<span class="chip subtle">' + esc(k) + '</span>'; }).join('') +
      '<span>오답 ' + (entry.wrongCount || 1) + '회 · 최근 ' + esc(fmtDate(entry.lastWrongAt)) + '</span>' +
      '</div>' +
      (open
        ? '<div class="note-body">' + closed.html +
          '<div class="explain-box">' +
          '<div class="explain-head"><span>정답 해설</span><span class="answer-badge">정답 ' + OPT_MARKS[q.answerIndex] + '</span></div>' +
          '<p>' + esc(q.explanation) + '</p>' +
          '<div class="kw-row"><span>핵심 키워드</span>' + q.keywords.map(function (k) { return '<span class="chip">' + esc(k) + '</span>'; }).join('') + '</div>' +
          '<div class="basis-line">출제기준: ' + esc(q.basis) + '</div>' +
          '</div>' +
          '</div>'
        : '') +
      '</article>';
  }

  function renderNotebook() {
    var filter = state.notebookFilter || 'all';
    var allCount = wrongCount();
    var counts = {};
    DATA.certs.forEach(function (c) { counts[c.id] = wrongCount(c.id); });
    // 필터 중이던 종목의 오답이 모두 정리되면 전체 보기로 되돌린다.
    if (filter !== 'all' && !counts[filter]) { filter = 'all'; state.notebookFilter = 'all'; }
    var entries = wrongEntries(filter === 'all' ? null : filter);

    var filterChips = '<button type="button" class="filter-chip ' + (filter === 'all' ? 'active' : '') + '" data-action="notebook-filter" data-cert="all">전체 <small>' + allCount + '</small></button>';
    DATA.certs.forEach(function (c) {
      if (counts[c.id] > 0 || filter === c.id) {
        filterChips += '<button type="button" class="filter-chip ' + (filter === c.id ? 'active' : '') + '" data-action="notebook-filter" data-cert="' + esc(c.id) + '">' + esc(c.name) + ' <small>' + counts[c.id] + '</small></button>';
      }
    });

    var body;
    if (!entries.length) {
      body = '<div class="empty-state"><div class="big" aria-hidden="true">📗</div>' +
        '<h3>오답노트가 비어 있습니다</h3>' +
        '<p>모의고사에서 틀린 문항이 생기면 여기에 자동으로 저장됩니다. 연습 모드에서 즉시 채점해도 틀린 문항이 쌓입니다.</p>' +
        '<a class="btn primary" href="#/">모의고사 풀러 가기</a></div>';
    } else {
      var groups = '';
      DATA.certs.forEach(function (cert) {
        var list = entries.filter(function (e) { return e.certId === cert.id; });
        if (!list.length) return;
        var cards = list.map(function (e) {
          var q = questionById(cert.id, e.questionId);
          return q ? renderNoteCard(e, q) : '';
        }).join('');
        groups += '<section class="note-group">' +
          '<div class="note-group-head">' +
          '<h2><span aria-hidden="true">' + esc(cert.emoji) + '</span> ' + esc(cert.name) + ' <span class="chip subtle">' + list.length + '문항</span></h2>' +
          '<button type="button" class="btn soft sm" data-action="practice-wrong-btn" data-cert="' + esc(cert.id) + '">오답만 다시 풀기 →</button>' +
          '</div>' + cards +
          '</section>';
      });
      body = groups;
    }

    return '<div class="page-head">' +
      '<span class="eyebrow">복습</span>' +
      '<h1>오답노트</h1>' +
      '<p>틀린 문항은 자동으로 저장됩니다. <strong>오답만 다시 풀기</strong>는 연습 모드로 열리며, 맞히면 해당 문항이 오답노트에서 정리됩니다.</p>' +
      '</div>' +
      renderAd('notebookTop') +
      '<div class="filter-row"><div class="filter-chips">' + filterChips + '</div></div>' +
      body +
      footerHTML();
  }

  /* ------------------------------------------------------------------------
     KEYWORD REPORT (기출 키워드 제보 · Supabase)
     ------------------------------------------------------------------------ */
  function isSupabaseConfigured() {
    return !!(CFG.supabase && CFG.supabase.url && CFG.supabase.anonKey);
  }

  function renderReport() {
    var info = state.report || { cert: '', subject: '', success: null };
    var supabaseOn = isSupabaseConfigured();
    var cert = info.cert ? certById(info.cert) : null;
    var recent = getLocalReports();
    var success = info.success;
    var maxKw = (CFG.report && CFG.report.maxKeywordLength) || 80;
    var maxDetail = (CFG.report && CFG.report.maxDetailLength) || 500;

    var subjectOptions = cert
      ? '<option value="">잘 모르겠음 / 전체</option>' + cert.criteria.subjects.map(function (s) {
          return '<option value="' + esc(s.name) + '"' + (info.subject === s.name ? ' selected' : '') + '>' + esc(s.name) + '</option>';
        }).join('')
      : '<option value="">종목을 먼저 선택하세요</option>';

    return '<div class="page-head">' +
      '<span class="eyebrow">수험생 참여</span>' +
      '<h1>기출 키워드 제보</h1>' +
      '<p>실제 CBT 시험에서 보았던 키워드나 주제를 남겨 주세요. 제보는 새 모의고사 문항과 해설을 보강하는 데 쓰입니다. 문항 전문이나 정답을 몰라도 괜찮습니다. 키워드 한 줄이면 충분합니다.</p>' +
      '</div>' +
      '<div class="report-layout">' +
      '<section class="form-card">' +
      '<div id="report-status" aria-live="polite">' +
      (success
        ? '<div class="alert success" id="report-success"><span aria-hidden="true">✅</span><div><strong>\'' + esc(success.keyword) + '\' 제보가 접수되었습니다.</strong><br>' +
          (success.mode === 'supabase'
            ? 'Supabase 테이블에 저장되었습니다. 감사합니다!'
            : '프로토타입 모드라 이 브라우저에 임시 저장했습니다. Supabase를 연결하면 이 화면에서 바로 전송됩니다.') +
          (success.remoteError ? ' <br><span class="muted">(원격 전송 실패: ' + esc(success.remoteError) + ' — 로컬에 보관됨)</span>' : '') +
          '</div></div>'
        : '') +
      '</div>' +
      '<form id="report-form" novalidate>' +
      '<div class="field">' +
      '<label for="report-cert">종목<span class="req">*</span></label>' +
      '<select id="report-cert" name="cert_id" required>' +
      '<option value="">종목을 선택하세요</option>' +
      DATA.certs.map(function (c) {
        return '<option value="' + esc(c.id) + '"' + (info.cert === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
      }).join('') +
      '</select>' +
      '</div>' +
      '<div class="field-row">' +
      '<div class="field">' +
      '<label for="report-subject">과목 · 항목</label>' +
      '<select id="report-subject" name="subject"' + (cert ? '' : ' disabled') + '>' + subjectOptions + '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="report-round">회차 · 시험일 <span class="hint">선택</span></label>' +
      '<input type="text" id="report-round" name="exam_round" maxlength="40" placeholder="예: 2027년 1회 / 2027-03-07">' +
      '</div>' +
      '</div>' +
      '<div class="field">' +
      '<label for="report-keyword">키워드<span class="req">*</span></label>' +
      '<input type="text" id="report-keyword" name="keyword" required maxlength="' + maxKw + '" placeholder="예: RAID 5 패리티, 위기경보 4단계, 리프트 실" autocomplete="off">' +
      '<div class="counter"><span id="keyword-count">0</span> / ' + maxKw + '</div>' +
      '</div>' +
      '<div class="field">' +
      '<label for="report-detail">기억나는 내용 <span class="hint">선택</span></label>' +
      '<textarea id="report-detail" name="detail" maxlength="' + maxDetail + '" placeholder="문항에서 본 보기, 헷갈렸던 부분, 계산 문제였는지 등을 자유롭게 적어 주세요."></textarea>' +
      '<div class="counter"><span id="detail-count">0</span> / ' + maxDetail + '</div>' +
      '</div>' +
      '<div class="field-row">' +
      '<div class="field">' +
      '<label for="report-reporter">닉네임 <span class="hint">선택</span></label>' +
      '<input type="text" id="report-reporter" name="reporter" maxlength="30" placeholder="익명으로 남겨도 됩니다" autocomplete="off">' +
      '</div>' +
      '<div class="field">' +
      '<label for="report-email">이메일 <span class="hint">선택</span></label>' +
      '<input type="email" id="report-email" name="contact_email" maxlength="100" placeholder="답변을 받고 싶다면" autocomplete="email">' +
      '</div>' +
      '</div>' +
      '<label class="check-row" for="report-consent">' +
      '<input type="checkbox" id="report-consent" name="consent" required>' +
      '<span>제보한 키워드와 내용을 모의고사 문항·해설 보강을 위해 활용하는 데 동의합니다. <span class="muted">(동의하지 않으면 제출할 수 없습니다)</span></span>' +
      '</label>' +
      '<button type="submit" class="btn primary block" id="report-submit">제보 보내기</button>' +
      '</form>' +
      '</section>' +
      '<aside class="info-card">' +
      '<span class="status-pill ' + (supabaseOn ? 'live' : '') + '"><span class="dot"></span>' + (supabaseOn ? 'Supabase 연결됨 · 익명 INSERT' : '프로토타입 모드 · 브라우저에 임시 저장') + '</span>' +
      '<h3>제보는 이렇게 쓰여요</h3>' +
      '<ol class="steps">' +
      '<li><span class="n">1</span><span>키워드를 남기면 종목·과목별로 모아 집계합니다.</span></li>' +
      '<li><span class="n">2</span><span>출제기준의 해당 항목에 새 자체 창작 문항과 보기별 해설을 보강합니다.</span></li>' +
      '<li><span class="n">3</span><span>반영된 문항은 다음 모의고사 업데이트에 포함됩니다.</span></li>' +
      '</ol>' +
      '<ul class="privacy-list">' +
      '<li>로그인 없이 익명으로 제보할 수 있습니다.</li>' +
      '<li>닉네임·이메일은 선택 입력이며, 공개되지 않습니다.</li>' +
      '<li>수집된 제보는 문항 개선 목적으로만 사용합니다.</li>' +
      '<li>프로토타입 모드에서는 브라우저(localStorage)에만 저장됩니다.</li>' +
      '</ul>' +
      '<div class="recent-reports">' +
      '<h4>이 브라우저의 최근 제보</h4>' +
      (recent.length
        ? '<ul>' + recent.slice(0, 8).map(function (r) {
            var c = certById(r.payload.cert_id);
            return '<li><span class="kw">' + esc(r.payload.keyword) + '</span><span class="meta">' + esc(c ? c.name : '') + ' · ' + esc(fmtDateShort(r.at)) + ' ' +
              (r.status === 'sent' ? '<span class="chip ok">전송 완료</span>' : '<span class="chip accent">전송 대기</span>') + '</span></li>';
          }).join('') + '</ul>'
        : '<p class="small muted">아직 제보 기록이 없습니다.</p>') +
      '</div>' +
      '</aside>' +
      '</div>' +
      renderAd('reportBottom') +
      footerHTML();
  }

  function syncReportSubjectSelect(certId) {
    var sel = $('#report-subject');
    if (!sel) return;
    var cert = certById(certId);
    if (!cert) {
      sel.disabled = true;
      sel.innerHTML = '<option value="">종목을 먼저 선택하세요</option>';
      state.report.cert = '';
      state.report.subject = '';
      return;
    }
    sel.disabled = false;
    sel.innerHTML = '<option value="">잘 모르겠음 / 전체</option>' + cert.criteria.subjects.map(function (s) {
      return '<option value="' + esc(s.name) + '">' + esc(s.name) + '</option>';
    }).join('');
    state.report.cert = certId;
    state.report.subject = '';
  }

  function handleReportSubmit(form) {
    var certSel = $('#report-cert');
    var subjSel = $('#report-subject');
    var roundInput = $('#report-round');
    var keywordInput = $('#report-keyword');
    var detailInput = $('#report-detail');
    var reporterInput = $('#report-reporter');
    var emailInput = $('#report-email');
    var consent = $('#report-consent');
    var statusBox = $('#report-status');
    if (!certSel || !keywordInput) return;

    var keyword = keywordInput.value.trim();
    var detail = detailInput.value.trim();
    var email = emailInput ? emailInput.value.trim() : '';
    var maxKw = (CFG.report && CFG.report.maxKeywordLength) || 80;
    var maxDetail = (CFG.report && CFG.report.maxDetailLength) || 500;
    var errors = [];
    if (!certSel.value) errors.push('종목을 선택해 주세요.');
    if (keyword.length < 2) errors.push('키워드를 2자 이상 입력해 주세요.');
    if (keyword.length > maxKw) errors.push('키워드는 ' + maxKw + '자 이하로 입력해 주세요.');
    if (detail.length > maxDetail) errors.push('내용은 ' + maxDetail + '자 이하로 입력해 주세요.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('이메일 형식이 올바르지 않습니다.');
    if (consent && !consent.checked) errors.push('제보 내용 활용에 동의해 주세요.');

    if (errors.length) {
      if (statusBox) {
        statusBox.innerHTML = '<div class="alert error" role="alert"><span aria-hidden="true">⚠️</span><div>' + errors.map(esc).join('<br>') + '</div></div>';
      }
      return;
    }

    var payload = {
      cert_id: certSel.value,
      exam_round: roundInput && roundInput.value.trim() ? roundInput.value.trim() : null,
      subject: subjSel && !subjSel.disabled && subjSel.value ? subjSel.value : null,
      keyword: keyword,
      detail: detail || null,
      reporter: reporterInput && reporterInput.value.trim() ? reporterInput.value.trim() : null,
      contact_email: email || null,
      source: 'cert-cbt-web'
    };

    var submitBtn = $('#report-submit');
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = '보내는 중…'; }

    function finalize(remoteOk, remoteError) {
      addLocalReport({ id: uid(), at: new Date().toISOString(), status: remoteOk ? 'sent' : 'pending', payload: payload });
      state.report = { cert: '', subject: '', success: { keyword: keyword, mode: remoteOk ? 'supabase' : 'local', remoteError: remoteError || '' } };
      render();
      var ok = $('#report-success');
      if (ok && ok.scrollIntoView) ok.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast(remoteOk ? '키워드 제보가 전송되었습니다.' : '키워드 제보가 임시 저장되었습니다.');
    }

    if (isSupabaseConfigured()) {
      var url = CFG.supabase.url.replace(/\/+$/, '') + '/rest/v1/' + (CFG.supabase.table || 'keyword_reports');
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': CFG.supabase.anonKey,
          'Authorization': 'Bearer ' + CFG.supabase.anonKey,
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify(payload)
      }).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        finalize(true, '');
      }).catch(function (err) {
        finalize(false, String((err && err.message) || err));
      });
    } else {
      finalize(false, '');
    }
  }

  /* ------------------------------------------------------------------------
     TIMER
     ------------------------------------------------------------------------ */
  function updateTimerUI() {
    var s = state.session;
    if (!s) return;
    var box = $('#timerBox');
    var txt = $('#timerText');
    if (!box || !txt) return;
    if (s.mode === 'exam') {
      var remain = Math.max(0, Math.ceil((s.deadlineAt - Date.now()) / 1000));
      txt.textContent = fmtClock(remain);
      var lowThreshold = Math.max(60, Math.floor(s.timeLimitSec * 0.1));
      box.classList.toggle('low', remain <= lowThreshold);
      if (remain <= 0 && !s.finished) finishSession('timeout');
    } else {
      var elapsed = Math.max(0, Math.floor((Date.now() - s.startedAt) / 1000));
      txt.textContent = fmtClock(elapsed);
    }
  }
  function ensureTicker() {
    if (tickerId) return;
    tickerId = setInterval(function () {
      if (state.session && state.route.name === 'exam') updateTimerUI();
    }, 500);
  }

  /* ------------------------------------------------------------------------
     RENDER
     ------------------------------------------------------------------------ */
  function titleForRoute() {
    var base = CFG.appName || '자격증 CBT';
    var r = state.route;
    if (r.name === 'cert' && certById(r.param)) return certById(r.param).name + ' · ' + base;
    if (r.name === 'exam' && state.session) return '모의고사 응시 중 · ' + base;
    if (r.name === 'result') return '채점 결과 · ' + base;
    if (r.name === 'notebook') return '오답노트 · ' + base;
    if (r.name === 'report') return '기출 키워드 제보 · ' + base;
    return base + ' — 국가기술자격 필기 모의고사';
  }

  function hydrateShell() {
    var n = wrongCount();
    ['#navWrongBadge', '#tabWrongBadge'].forEach(function (sel) {
      var el = $(sel);
      if (!el) return;
      el.hidden = n === 0;
      el.textContent = n > 99 ? '99+' : String(n);
    });
    var active = '';
    if (state.route.name === 'notebook') active = 'notebook';
    else if (state.route.name === 'report') active = 'report';
    else if (state.route.name === 'home' || state.route.name === 'cert') active = 'home';
    $all('[data-nav]').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-nav') === active);
    });
    document.title = titleForRoute();
  }

  function render() {
    var app = $('#app');
    if (!app) return;
    var r = state.route;
    var viewKey = r.name + '|' + (r.param || '');
    var html = '';
    var inExam = false;
    switch (r.name) {
      case 'home': html = renderHome(); break;
      case 'cert': html = renderCert(r.param); break;
      case 'exam': html = renderExam(); inExam = true; break;
      case 'result': html = renderResult(); break;
      case 'notebook': html = renderNotebook(); break;
      case 'report': html = renderReport(); break;
      default: html = renderNotFound();
    }
    app.innerHTML = '<div class="view' + (viewKey !== render._lastKey ? ' view-enter' : '') + '">' + html + '</div>';
    render._lastKey = viewKey;
    if (r.name === 'home') updateHomeResults();
    document.body.classList.toggle('in-exam', inExam);
    renderModal();
    hydrateShell();
    hydrateAds();
    if (inExam) updateTimerUI();
    if (state.scrollToAfterRender) {
      var target = document.getElementById(state.scrollToAfterRender);
      state.scrollToAfterRender = null;
      if (target && target.scrollIntoView) target.scrollIntoView({ block: 'start' });
    }
  }

  /* ------------------------------------------------------------------------
     EVENT DELEGATION
     ------------------------------------------------------------------------ */
  function onDocumentClick(e) {
    // 백드롭 클릭 시 닫기
    var backdrop = e.target.classList && e.target.classList.contains('modal-backdrop') ? e.target : null;
    if (backdrop) { closeModal(); return; }

    var el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el) return;
    var action = el.getAttribute('data-action');
    var s = state.session;

    switch (action) {
      case 'go-cert':
        location.hash = '#/cert/' + el.getAttribute('data-cert');
        break;

      case 'start-exam': {
        var certId = el.getAttribute('data-cert');
        var checked = document.querySelector('.setup-modes input[name="exam-mode"]:checked');
        var mode = checked ? checked.value : 'exam';
        startSession(certId, mode);
        break;
      }

      case 'select-option': {
        if (!s) return;
        var i = Number(el.getAttribute('data-index'));
        var idx = s.current;
        var q = s.questions[idx];
        if (s.mode === 'practice') {
          if (s.graded[idx]) return;
          s.answers[idx] = i;
          s.graded[idx] = true;
          if (i !== q.answerIndex) {
            addWrong(s.certId, q.id, i);
          } else if (s.fromNotebook) {
            var existed = !!getWrongMap()[wrongKeyOf(s.certId, q.id)];
            if (existed) {
              removeWrong(s.certId, q.id);
              showToast('정답! 오답노트에서 정리했어요.');
            }
          }
          render();
          var exp = document.querySelector('[data-explain="practice"]');
          if (exp && exp.scrollIntoView) exp.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } else {
          s.answers[idx] = i;
          render();
        }
        break;
      }

      case 'retry-question': {
        if (!s) return;
        s.graded[s.current] = false;
        s.answers[s.current] = null;
        render();
        break;
      }

      case 'prev-question':
        if (!s) return;
        if (s.current > 0) { s.current -= 1; }
        render();
        break;

      case 'next-question':
        if (!s) return;
        if (s.current < s.questions.length - 1) { s.current += 1; }
        render();
        window.scrollTo(0, 0);
        break;

      case 'goto-question':
        if (!s) return;
        s.current = Number(el.getAttribute('data-index'));
        state.exam.sheetOpen = false;
        render();
        window.scrollTo(0, 0);
        break;

      case 'toggle-flag':
        if (!s) return;
        s.flags[s.current] = !s.flags[s.current];
        render();
        break;

      case 'toggle-sheet':
        if (!s) return;
        state.exam.sheetOpen = !state.exam.sheetOpen;
        state.exam.confirm = null;
        renderModal();
        break;

      case 'close-modal':
        closeModal();
        break;

      case 'submit-exam': {
        if (!s) return;
        var unanswered = s.answers.filter(function (a) { return a === null; }).length;
        state.exam.sheetOpen = false;
        state.exam.confirm = { type: 'submit', unanswered: unanswered };
        renderModal();
        break;
      }

      case 'confirm-submit':
        closeModal();
        finishSession('submit');
        break;

      case 'leave-exam':
        if (!s) return;
        state.exam.sheetOpen = false;
        state.exam.confirm = { type: 'leave' };
        renderModal();
        break;

      case 'confirm-leave': {
        var cid = s ? s.certId : (state.result ? state.result.certId : null);
        state.session = null;
        state.exam = { sheetOpen: false, confirm: null };
        renderModal();
        if (cid) location.hash = '#/cert/' + cid; else location.hash = '#/';
        break;
      }

      case 'set-review-filter':
        state.reviewFilter = el.getAttribute('data-filter') || 'all';
        state.scrollToAfterRender = 'reviewSection';
        render();
        break;

      case 'retry-exam':
        if (state.result) startSession(state.result.certId, state.result.mode, {});
        break;

      case 'practice-wrong-btn': {
        var pcid = el.getAttribute('data-cert');
        if (pcid) startWrongPractice(pcid);
        break;
      }

      case 'notebook-filter':
        state.notebookFilter = el.getAttribute('data-cert') || 'all';
        render();
        break;

      case 'toggle-notebook': {
        var key = el.getAttribute('data-key');
        state.notebookOpen[key] = !state.notebookOpen[key];
        render();
        break;
      }

      case 'home-category':
        state.home.category = el.getAttribute('data-category') || '전체';
        updateHomeResults();
        break;

      case 'clear-search': {
        state.home.query = '';
        var sEl = $('#cert-search');
        if (sEl) { sEl.value = ''; updateHomeResults(); sEl.focus(); } else { updateHomeResults(); }
        break;
      }

      case 'reset-home-filter': {
        state.home.query = '';
        state.home.category = '전체';
        var sEl2 = $('#cert-search');
        if (sEl2) sEl2.value = '';
        updateHomeResults();
        break;
      }

      case 'scroll-certs': {
        var certsEl = document.getElementById('certs');
        if (certsEl && certsEl.scrollIntoView) certsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
      }

      case 'remove-notebook': {
        var rcert = el.getAttribute('data-cert');
        var rqid = el.getAttribute('data-qid');
        if (rcert && rqid) {
          removeWrong(rcert, rqid);
          delete state.notebookOpen[wrongKeyOf(rcert, rqid)];
          showToast('오답노트에서 삭제했어요.');
          render();
        }
        break;
      }

      default:
        break;
    }
  }

  function onDocumentChange(e) {
    var t = e.target;
    if (!t || !t.id) return;
    if (t.id === 'report-cert') {
      syncReportSubjectSelect(t.value);
    } else if (t.id === 'report-subject') {
      state.report.subject = t.value;
    }
  }

  function onDocumentInput(e) {
    var t = e.target;
    if (!t || !t.id) return;
    if (t.id === 'cert-search') {
      state.home.query = t.value;
      updateHomeResults();
      return;
    }
    if (t.id === 'report-keyword') {
      var kc = $('#keyword-count');
      if (kc) kc.textContent = String(t.value.length);
    } else if (t.id === 'report-detail') {
      var dc = $('#detail-count');
      if (dc) dc.textContent = String(t.value.length);
    }
  }

  function onDocumentSubmit(e) {
    var form = e.target;
    if (form && form.id === 'report-form') {
      e.preventDefault();
      handleReportSubmit(form);
    }
  }

  /* ------------------------------------------------------------------------
     BOOT
     ------------------------------------------------------------------------ */
  function boot() {
    var app = $('#app');
    if (!DATA) {
      if (app) app.innerHTML = '<p class="loading">데이터를 불러오지 못했습니다. data-bundle.js 파일을 확인해 주세요.</p>';
      return;
    }
    var bn = $('#brandName');
    if (bn && CFG.appName) bn.textContent = CFG.appName;
    window.addEventListener('hashchange', onRoute);
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('change', onDocumentChange);
    document.addEventListener('input', onDocumentInput);
    document.addEventListener('submit', onDocumentSubmit);
    ensureTicker();
    onRoute();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
