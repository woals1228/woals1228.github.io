/* ==========================================================================
   온기 베이커리 카페 — menu.json 로더 · 메뉴 탭 · QR 생성 · 인쇄
   ========================================================================== */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var DATA = null;
  var activeCategory = null;
  var toastTimer = null;

  /* ---------- 유틸 ---------- */
  function won(n) {
    return Number(n).toLocaleString('ko-KR') + '원';
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function setText(id, value) {
    var el = $(id);
    if (el) el.textContent = value == null ? '' : value;
  }

  /* 줄바꿈(\n)을 <br>로 바꿔 넣는다. 텍스트 노드는 textContent로만 다룬다. */
  function setMultiline(id, value) {
    var el = $(id);
    if (!el) return;
    el.textContent = '';
    String(value || '').split('\n').forEach(function (line, i) {
      if (i > 0) el.appendChild(document.createElement('br'));
      el.appendChild(document.createTextNode(line));
    });
  }

  function showToast(message) {
    var el = $('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.classList.remove('show');
    }, 2200);
  }

  /* ---------- 매장 정보 렌더 ---------- */
  function renderShop(shop) {
    if (!shop) return;

    setText('hero-kicker', shop.kicker);
    setText('hero-title', shop.name);
    setMultiline('hero-tagline', shop.tagline);
    document.title = shop.name + ' | QR 메뉴판 · 고양 덕양구 도래울';

    var hours0 = (shop.hours && shop.hours[0]) || null;
    setText('quick-hours', hours0 ? hours0.time : '');
    setText('quick-address', shop.shortAddress || shop.address);
    setText('quick-parking', shop.parkingShort || String(shop.parking || '').split('/')[0].trim());

    /* 영업시간 */
    var hoursList = $('hours-list');
    if (hoursList) {
      hoursList.textContent = '';
      (shop.hours || []).forEach(function (h) {
        var row = document.createElement('div');
        row.className = 'hours-row';
        var dt = document.createElement('dt');
        dt.textContent = h.day;
        var dd = document.createElement('dd');
        dd.appendChild(document.createTextNode(h.time));
        if (h.note) {
          var small = document.createElement('small');
          small.textContent = h.note;
          dd.appendChild(small);
        }
        row.appendChild(dt);
        row.appendChild(dd);
        hoursList.appendChild(row);
      });
    }
    setText('hours-note', shop.hoursNote || '');

    /* 오시는 길 */
    setText('shop-address', shop.address);
    setText('shop-address-detail', shop.addressDetail || '');
    setText('shop-transit', shop.transit || '');
    setText('shop-parking', shop.parking || '');
    setText('sample-notice', shop.sampleNotice || '');

    var phoneLink = $('shop-phone-link');
    if (phoneLink) {
      phoneLink.textContent = shop.phone || '';
      phoneLink.href = 'tel:' + String(shop.phone || '').replace(/[^0-9+]/g, '');
    }

    var query = encodeURIComponent(shop.address || '');
    var naver = $('naver-map-link');
    if (naver) naver.href = 'https://map.naver.com/p/search/' + query;
    var kakao = $('kakao-map-link');
    if (kakao) kakao.href = 'https://map.kakao.com/link/search/' + query;

    /* SNS */
    if (shop.instagram) {
      var ig = $('instagram-link');
      if (ig) ig.href = shop.instagram.url || '#';
      var sp = $('smartplace-link');
      if (sp && shop.smartplace) sp.href = shop.smartplace.url || '#';
      setText(
        'sns-handle',
        [shop.instagram.label + ' ' + shop.instagram.handle, shop.smartplace ? shop.smartplace.handle : '']
          .filter(Boolean).join(' · ')
      );
    }

    /* 제작 문의 */
    var inq = window.__INQUIRY__ || null;
    if (inq) renderInquiry(inq);

    /* 인쇄 포스터 */
    setText('poster-name', shop.name);
    setText('poster-foot', shop.qrNote || '카메라로 QR을 비추면 메뉴판이 바로 열립니다');
  }

  function renderInquiry(inq) {
    setText('inquiry-kicker', inq.kicker);
    setMultiline('inquiry-title', inq.title);
    setText('inquiry-desc', inq.description);
    setText('inquiry-note', inq.contactNote);
    setText('inquiry-price-label', inq.priceLabel);
    setText('inquiry-price', inq.price);
    setText('inquiry-price-note', inq.priceNote);

    var list = $('inquiry-includes');
    if (list) {
      list.textContent = '';
      (inq.includes || []).forEach(function (line) {
        var li = document.createElement('li');
        li.textContent = line;
        list.appendChild(li);
      });
    }

    var mail = $('inquiry-mail');
    if (mail && inq.contactEmail) {
      mail.href = 'mailto:' + inq.contactEmail + '?subject=' + encodeURIComponent('[홈페이지·QR 메뉴판 제작 문의]');
    }
  }

  /* ---------- 메뉴 탭 ---------- */
  function renderTabs(data) {
    var tabsEl = $('menu-tabs');
    if (!tabsEl) return;
    tabsEl.textContent = '';
    var cats = data.categories || [];
    cats.forEach(function (cat, idx) {
      var count = (data.items || []).filter(function (it) { return it.category === cat.id; }).length;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tab';
      btn.id = 'tab-' + cat.id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-controls', 'menu-panel');
      btn.setAttribute('aria-selected', 'false');
      btn.tabIndex = -1;
      btn.dataset.category = cat.id;

      var label = document.createElement('span');
      label.textContent = (cat.emoji ? cat.emoji + ' ' : '') + cat.label;
      var cnt = document.createElement('span');
      cnt.className = 'tab-count';
      cnt.textContent = String(count);
      btn.appendChild(label);
      btn.appendChild(cnt);

      btn.addEventListener('click', function () { selectCategory(cat.id, false); });
      btn.addEventListener('keydown', function (ev) {
        var dir = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
        if (!dir) return;
        ev.preventDefault();
        var next = cats[(idx + dir + cats.length) % cats.length];
        selectCategory(next.id, true);
      });

      tabsEl.appendChild(btn);
    });

    if (cats.length) selectCategory(cats[0].id, false);
  }

  function selectCategory(catId, focusTab) {
    activeCategory = catId;
    var tabs = document.querySelectorAll('#menu-tabs .tab');
    tabs.forEach(function (t) {
      var on = t.dataset.category === catId;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      if (on && focusTab) t.focus();
    });
    var panel = $('menu-panel');
    if (panel) panel.setAttribute('aria-labelledby', 'tab-' + catId);
    renderMenu(catId);
  }

  function renderMenu(catId) {
    var panel = $('menu-panel');
    if (!panel || !DATA) return;

    var items = (DATA.items || []).filter(function (it) { return it.category === catId; });
    var featured = items.filter(function (it) { return !!it.image; });
    var rest = items.filter(function (it) { return !it.image; });

    var html = '';

    if (featured.length) {
      html += '<div class="featured-grid">';
      featured.forEach(function (it) {
        html +=
          '<article class="dish-card">' +
            '<div class="dish-media">' +
              '<img src="' + esc(it.image) + '" alt="' + esc(it.name) + '" width="900" height="675" loading="lazy" decoding="async">' +
              (it.badge ? '<span class="badge">' + esc(it.badge) + '</span>' : '') +
            '</div>' +
            '<div class="dish-body">' +
              '<div class="dish-top">' +
                '<h3 class="dish-name">' + esc(it.name) + '</h3>' +
                '<span class="dish-price">' + esc(won(it.price)) + '</span>' +
              '</div>' +
              (it.desc ? '<p class="dish-desc">' + esc(it.desc) + '</p>' : '') +
            '</div>' +
          '</article>';
      });
      html += '</div>';
    }

    if (rest.length) {
      if (featured.length) {
        html += '<p class="list-title">그 외 메뉴</p>';
      }
      html += '<ul class="menu-list">';
      rest.forEach(function (it) {
        html +=
          '<li class="menu-row">' +
            '<div class="menu-row-main">' +
              '<div class="menu-row-name">' + esc(it.name) +
                (it.badge ? '<span class="badge">' + esc(it.badge) + '</span>' : '') +
              '</div>' +
              (it.desc ? '<p class="menu-row-desc">' + esc(it.desc) + '</p>' : '') +
            '</div>' +
            '<span class="menu-row-price">' + esc(won(it.price)) + '</span>' +
          '</li>';
      });
      html += '</ul>';
    }

    if (!items.length) {
      html = '<p class="empty">준비된 메뉴가 없습니다.</p>';
    }

    panel.innerHTML = html;

    /* 탭 전환 시 짧게 페이드 */
    panel.style.animation = 'none';
    void panel.offsetHeight;
    panel.style.animation = '';
  }

  /* ---------- QR 코드 ---------- */
  function currentQrUrl() {
    var u = location.href.split('#')[0].split('?')[0];
    if (!/^https?:\/\//i.test(u)) u = 'https://woals1228.github.io/shop-demo/';
    return u;
  }

  function buildQrMatrix(text) {
    /* qrcode-generator: typeNumber 0 = 자동 버전 선택, 오류정정 M */
    var qr = window.qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    var n = qr.getModuleCount();
    var rows = [];
    for (var r = 0; r < n; r++) {
      var row = '';
      for (var c = 0; c < n; c++) row += qr.isDark(r, c) ? '1' : '0';
      rows.push(row);
    }
    return { size: n, rows: rows };
  }

  function qrSvg(matrix) {
    var quiet = 4;
    var total = matrix.size + quiet * 2;
    var d = '';
    for (var r = 0; r < matrix.size; r++) {
      var row = matrix.rows[r];
      for (var c = 0; c < matrix.size; c++) {
        if (row.charAt(c) === '1') {
          d += 'M' + (c + quiet) + ',' + (r + quiet) + 'h1v1h-1z';
        }
      }
    }
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" ' +
      'shape-rendering="crispEdges" role="img" aria-label="메뉴판 QR 코드">' +
      '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/>' +
      '<path d="' + d + '" fill="#1f1610"/>' +
      '</svg>'
    );
  }

  var qrState = null;

  function renderQr() {
    var url = currentQrUrl();
    var box = $('qr-box');
    if (!box || typeof window.qrcode !== 'function') return;
    try {
      var matrix = buildQrMatrix(url);
      qrState = { url: url, matrix: matrix };
      var svg = qrSvg(matrix);
      box.innerHTML = svg;
      box.setAttribute('aria-label', '메뉴판 QR 코드 — ' + url);
      var posterQr = $('poster-qr');
      if (posterQr) posterQr.innerHTML = svg;
      setText('qr-url', url);
      setText('poster-url', url);
      var caption = $('qr-caption');
      if (caption && DATA && DATA.shop && DATA.shop.qrCaption) caption.textContent = DATA.shop.qrCaption;
    } catch (err) {
      box.innerHTML = '<p class="muted small">QR을 만들지 못했습니다.</p>';
      console.error(err);
    }
  }

  function downloadQr() {
    if (!qrState) return;
    var m = qrState.matrix;
    var quiet = 4;
    var total = m.size + quiet * 2;
    var target = 1024;
    var px = Math.max(2, Math.floor(target / total));
    var dim = px * total;
    var canvas = document.createElement('canvas');
    canvas.width = dim;
    canvas.height = dim;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dim, dim);
    ctx.fillStyle = '#1f1610';
    for (var r = 0; r < m.size; r++) {
      for (var c = 0; c < m.size; c++) {
        if (m.rows[r].charAt(c) === '1') {
          ctx.fillRect((c + quiet) * px, (r + quiet) * px, px, px);
        }
      }
    }
    var name = 'qr-menu-ongi-bakery.png';
    function trigger(url, revoke) {
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (revoke) window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      showToast('QR 이미지를 저장했습니다');
    }
    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (blob) trigger(URL.createObjectURL(blob), true);
        else trigger(canvas.toDataURL('image/png'), false);
      }, 'image/png');
    } else {
      trigger(canvas.toDataURL('image/png'), false);
    }
  }

  /* ---------- 주소 복사 ---------- */
  function copyAddress() {
    var text = (DATA && DATA.shop && DATA.shop.address) || '';
    if (!text) return;
    function done() { showToast('주소가 복사되었습니다'); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); }
      catch (e) { showToast('주소를 직접 선택해 복사해 주세요'); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else {
      fallback();
    }
  }

  /* ---------- 이벤트 연결 ---------- */
  function bindActions() {
    var printBtn = $('qr-print');
    if (printBtn) printBtn.addEventListener('click', function () { window.print(); });

    var dlBtn = $('qr-download');
    if (dlBtn) dlBtn.addEventListener('click', downloadQr);

    var copyBtn = $('copy-address');
    if (copyBtn) copyBtn.addEventListener('click', copyAddress);

    /* qrcode.min.js가 늦게 로드된 경우를 대비해 한 번 더 시도 */
    window.addEventListener('load', function () {
      if (!qrState) renderQr();
    });
  }

  /* ---------- 시작 ---------- */
  function init() {
    fetch('menu.json', { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('menu.json HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        DATA = data;
        window.__INQUIRY__ = data.inquiry || null;
        renderShop(data.shop || {});
        renderTabs(data);
        renderQr();
        bindActions();
      })
      .catch(function (err) {
        var panel = $('menu-panel');
        if (panel) panel.innerHTML = '<p class="empty">메뉴를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>';
        console.error(err);
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
