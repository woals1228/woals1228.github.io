/* ==========================================================================
   모바일 청첩장 — 렌더 스크립트
   data.json 하나만 고치면 이름 · 예식일 · 장소 · 사진 · 계좌 · 방명록 ·
   참석 여부 폼 · 지도 링크 · 제작 문의까지 전부 바뀝니다.
   ========================================================================== */
(function () {
  'use strict';

  var DATA_URL = 'data.json';

  var state = {
    data: null,
    galleryIndex: 0,
    attend: 'yes',
    cdTimer: null,
    gbEntries: []
  };

  /* ---------- 유틸 ---------- */
  function qs(sel, root) { return (root || document).querySelector(sel); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function todayDot() {
    var d = new Date();
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
  }

  var toastTimer = null;
  function showToast(text) {
    if (!text) return;
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }

  function copyText(text) {
    return new Promise(function (resolve) {
      var fallback = function () {
        var ok = false;
        try {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.top = '-1000px';
          ta.style.left = '0';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          ta.setSelectionRange(0, text.length);
          ok = document.execCommand('copy');
          document.body.removeChild(ta);
        } catch (err) { ok = false; }
        resolve(ok);
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }, fallback);
      } else {
        fallback();
      }
    });
  }

  /* ---------- head 메타 (og / twitter / title) ---------- */
  function setMeta(attr, key, value) {
    if (!value) return;
    var el = document.head.querySelector('meta[' + attr + '="' + key + '"]');
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', value);
  }

  function applyHead(d) {
    var m = d.meta || {};
    if (m.title) document.title = m.title;
    if (m.lang) document.documentElement.lang = m.lang;
    setMeta('name', 'description', m.description);
    setMeta('property', 'og:title', m.ogTitle || m.title);
    setMeta('property', 'og:description', m.ogDescription || m.description);
    setMeta('property', 'og:site_name', m.siteName);
    setMeta('name', 'twitter:title', m.ogTitle || m.title);
    setMeta('name', 'twitter:description', m.ogDescription || m.description);
    if (m.ogImage) {
      var abs = '';
      try { abs = new URL(m.ogImage, location.href).href; } catch (e) { abs = m.ogImage; }
      setMeta('property', 'og:image', abs);
      setMeta('name', 'twitter:image', abs);
    }
  }

  /* ---------- 1. COVER ---------- */
  var HEART_SVG = '<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21S1 14.2 1 7.4C1 3.5 3.9 1 7.2 1c2 0 3.8 1 4.8 2.7C13 2 14.8 1 16.8 1 20.1 1 23 3.5 23 7.4 23 14.2 12 21 12 21z"/></svg>';

  function formatDateHtml(s) {
    var parts = String(s || '').trim().split(/\s+/);
    var dow = '';
    if (parts.length > 1 && /^[A-Z]{2,4}$/.test(parts[parts.length - 1])) dow = parts.pop();
    var main = parts.join(' ').replace(/\./g, '<span class="dot">.</span>');
    return main + (dow ? ' <span class="dow">' + esc(dow) + '</span>' : '');
  }

  function renderCover(d) {
    var g = d.couple.groom, b = d.couple.bride, w = d.wedding, c = d.cover || {};
    var root = document.getElementById('cover');
    root.innerHTML =
      '<div class="overline">' + esc(c.overline) + '</div>' +
      '<h1 class="names">' +
        '<span class="name">' + esc(g.name) + '</span>' +
        '<span class="heart" aria-hidden="true"><i class="line"></i>' + HEART_SVG + '<i class="line"></i></span>' +
        '<span class="name">' + esc(b.name) + '</span>' +
      '</h1>' +
      '<div class="sub">' + esc(c.sub) + '</div>' +
      '<div class="arch-wrap"><div class="arch">' +
        '<img class="photo" src="' + esc(c.photo) + '" alt="' + esc(c.photoAlt || '') + '" style="object-position:' + esc(c.photoPosition || '50% 32%') + '" fetchpriority="high">' +
        '<div class="veil"></div>' +
      '</div></div>' +
      '<div class="arch-caption">' + esc(c.captionLeft) + '<span class="sep">·</span>' + esc(c.captionRight) + '</div>' +
      '<div class="date-block">' +
        '<div class="d">' + formatDateHtml(w.dateDisplay) + '</div>' +
        '<div class="venue">' + esc(w.timeDisplay) + ' · ' + esc(w.venue) + ' ' + esc(w.hall) + '</div>' +
      '</div>' +
      '<div class="rule" aria-hidden="true"></div>' +
      '<a class="scroll-hint" href="#invitation" aria-label="인사말로 이동">' +
        '<svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 1l5 5 5-5" fill="none" stroke="#B89B72" stroke-width="1"/></svg>' +
        '<span>' + esc(c.scrollHint || 'SCROLL') + '</span>' +
      '</a>';
  }

  /* ---------- 2. COUNTDOWN ---------- */
  function renderCountdown(d) {
    var root = document.getElementById('countdown');
    var cd = d.countdown || {};
    if (cd.enabled === false) { root.remove(); return; }
    var w = d.wedding;
    var units = cd.units || ['DAYS', 'HOURS', 'MIN', 'SEC'];
    root.innerHTML =
      '<div class="cd-label">' + esc(cd.label) + '</div>' +
      '<div class="cd-date">' + esc(w.dateDisplay) + ' · ' + esc(w.timeDisplay) + '</div>' +
      '<div class="cd-grid" id="cdGrid">' +
        units.map(function (u, i) {
          return '<div class="cd-cell"><div class="cd-num" id="cdNum' + i + '">00</div><div class="cd-unit">' + esc(u) + '</div></div>';
        }).join('') +
      '</div>' +
      '<p class="cd-passed" id="cdPassed" hidden>' + esc(cd.passedText || '') + '</p>';
    tickCountdown();
    clearInterval(state.cdTimer);
    state.cdTimer = setInterval(tickCountdown, 1000);
  }

  function tickCountdown() {
    if (!state.data) return;
    var grid = document.getElementById('cdGrid');
    var passed = document.getElementById('cdPassed');
    if (!grid) return;
    var target = new Date(state.data.wedding.date).getTime();
    if (isNaN(target)) return;
    var diff = target - Date.now();
    if (diff <= 0) {
      grid.hidden = true;
      if (passed) passed.hidden = false;
      return;
    }
    grid.hidden = false;
    if (passed) passed.hidden = true;
    var days = Math.floor(diff / 86400000);
    var hours = Math.floor((diff % 86400000) / 3600000);
    var mins = Math.floor((diff % 3600000) / 60000);
    var secs = Math.floor((diff % 60000) / 1000);
    var vals = [days, hours, mins, secs];
    for (var i = 0; i < vals.length; i++) {
      var n = document.getElementById('cdNum' + i);
      if (n) n.textContent = i === 0 ? String(vals[i]) : pad2(vals[i]);
    }
  }

  /* ---------- 3. INVITATION ---------- */
  function fmtParents(format, p) {
    return esc(format || '{father} · {mother} 의 {order} {name}')
      .replace('{father}', '<b>' + esc(p.father) + '</b>')
      .replace('{mother}', '<b>' + esc(p.mother) + '</b>')
      .replace('{order}', esc(p.order))
      .replace('{name}', '<b>' + esc(p.name) + '</b>');
  }

  function parseYmd(dateStr) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ''));
    if (m) return [+m[1], +m[2], +m[3]];
    var dt = new Date(dateStr);
    if (isNaN(dt.getTime())) return null;
    return [dt.getFullYear(), dt.getMonth() + 1, dt.getDate()];
  }

  function buildCalendar(w, inv) {
    var ymd = parseYmd(w.date);
    if (!ymd) return '';
    var y = ymd[0], m = ymd[1], day = ymd[2];
    var firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    var daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var wd = inv.weekdays || ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    var months = inv.months || ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    var html = '<div class="calendar">' +
      '<div class="cal-head"><div class="m">' + esc((months[m - 1] || '') + ' ' + day) + '</div><div class="y">' + y + '</div></div>' +
      '<div class="cal-grid">';
    wd.forEach(function (name, i) {
      html += '<div class="wd' + (i === 0 ? ' sun' : '') + '">' + esc(name) + '</div>';
    });
    for (var i = 0; i < firstDow; i++) html += '<div class="cell" aria-hidden="true"></div>';
    for (var dd = 1; dd <= daysInMonth; dd++) {
      var dow = (firstDow + dd - 1) % 7;
      if (dd === day) html += '<div class="cell on" aria-current="date"><span>' + dd + '</span></div>';
      else html += '<div class="cell' + (dow === 0 ? ' sun' : '') + '">' + dd + '</div>';
    }
    html += '</div><div class="cal-note">' + esc(inv.calendarNote || '') + '</div></div>';
    return html;
  }

  function renderInvitation(d) {
    var inv = d.invitation || {};
    var g = d.couple.groom, b = d.couple.bride, w = d.wedding;
    var root = document.getElementById('invitation');
    var lines = (inv.messageLines || []).map(function (line, i, arr) {
      var content = esc(line);
      if (inv.emphasizeLastLine && i === arr.length - 1) content = '<span class="em">' + content + '</span>';
      return content;
    });
    root.innerHTML =
      '<div class="label">' + esc(inv.label) + '</div>' +
      '<div class="parents">' +
        '<div class="pair">' + fmtParents(inv.parentsFormat, g) + '</div>' +
        '<div class="pair">' + fmtParents(inv.parentsFormat, b) + '</div>' +
      '</div>' +
      '<h2>' + esc(inv.heading) + '</h2>' +
      '<p class="msg">' + lines.join('<br>') + '</p>' +
      buildCalendar(w, inv) +
      '<div class="place-line">' +
        '<div class="n">' + esc(w.venue) + '</div>' +
        '<div class="a">' + esc(w.address) + ' · ' + esc(w.hall) + '</div>' +
      '</div>';
  }

  /* ---------- 4. GALLERY ---------- */
  function renderGallery(d) {
    var g = d.gallery || {};
    var root = document.getElementById('gallery');
    var items = g.items || [];
    if (!items.length) { root.remove(); return; }
    root.innerHTML =
      '<div class="label">' + esc(g.label) + '</div>' +
      '<h2>' + esc(g.title) + '</h2>' +
      (g.lead ? '<p class="lead">' + esc(g.lead) + '</p>' : '') +
      '<div class="gal-grid">' +
        items.map(function (it, i) {
          return '<button class="gal-item" type="button" data-index="' + i + '" aria-label="' + esc(it.caption || ('사진 ' + (i + 1))) + ' 크게 보기">' +
            '<img src="' + esc(it.src) + '" alt="' + esc(it.alt || it.caption || '') + '" loading="lazy" decoding="async">' +
          '</button>';
        }).join('') +
      '</div>';
    root.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.gal-item') : null;
      if (btn) openModal(parseInt(btn.getAttribute('data-index'), 10) || 0);
    });
  }

  function updateModal() {
    var items = (state.data.gallery && state.data.gallery.items) || [];
    var n = items.length;
    if (!n) return;
    state.galleryIndex = ((state.galleryIndex % n) + n) % n;
    var it = items[state.galleryIndex];
    var img = document.getElementById('modalImg');
    img.src = it.src;
    img.alt = it.alt || it.caption || '';
    document.getElementById('modalCap').textContent = it.caption || '';
    document.getElementById('modalCount').textContent = (state.galleryIndex + 1) + ' / ' + n;
  }

  function openModal(i) {
    state.galleryIndex = i;
    updateModal();
    var modal = document.getElementById('galleryModal');
    modal.hidden = false;
    document.body.classList.add('modal-open');
    var closeBtn = document.getElementById('modalClose');
    if (closeBtn) closeBtn.focus();
  }

  function closeModal() {
    var modal = document.getElementById('galleryModal');
    modal.hidden = true;
    document.body.classList.remove('modal-open');
  }

  function stepModal(step) {
    state.galleryIndex += step;
    updateModal();
  }

  /* ---------- 5. LOCATION + RSVP ---------- */
  var NAV_ICONS = {
    naver: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6.8-7.1 6.8-11.4A6.8 6.8 0 0 0 5.2 9.6C5.2 13.9 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    kakao: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.6 9.4 4.2l5.2 2.4L21 4.2v13.2L14.6 19.8l-5.2-2.4L3 19.8z"/><path d="M9.4 4.2v13.2M14.6 6.6v13.2"/></svg>',
    tmap: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 15.2V12l1.9-4.6h11.2L19.5 12v3.2"/><path d="M4.5 12h15"/><circle cx="7.6" cy="16.7" r="1.5"/><circle cx="16.4" cy="16.7" r="1.5"/></svg>'
  };

  function buildMap(loc) {
    var m = loc.map || {};
    var px = (m.pin && m.pin.x != null) ? m.pin.x : 38.7;
    var py = (m.pin && m.pin.y != null) ? m.pin.y : 46;
    var roads = m.roads || {};
    return '' +
      '<div class="map">' +
        '<svg class="roads" viewBox="0 0 372 196" preserveAspectRatio="none" aria-hidden="true">' +
          '<rect x="0" y="0" width="372" height="196" fill="#EFE8DA"/>' +
          '<g stroke="#E2D6C0" stroke-width="1">' +
            '<path d="M0 34 H372 M0 74 H372 M0 118 H372 M0 158 H372"/>' +
            '<path d="M42 0 V196 M108 0 V196 M176 0 V196 M244 0 V196 M312 0 V196"/>' +
          '</g>' +
          '<g fill="#E7DCC7">' +
            '<rect x="50" y="42" width="50" height="24" rx="2"/>' +
            '<rect x="118" y="42" width="50" height="24" rx="2"/>' +
            '<rect x="252" y="42" width="52" height="24" rx="2"/>' +
            '<rect x="50" y="126" width="50" height="24" rx="2"/>' +
            '<rect x="186" y="126" width="50" height="24" rx="2"/>' +
            '<rect x="252" y="126" width="52" height="24" rx="2"/>' +
          '</g>' +
          '<g fill="#E2DBC4"><rect x="186" y="42" width="50" height="24" rx="2"/></g>' +
          '<path d="M0 90 H372" stroke="#D9C9AC" stroke-width="13"/>' +
          '<path d="M0 90 H372" stroke="#FFFDF8" stroke-width="9" stroke-dasharray="14 10"/>' +
          '<path d="M144 0 V196" stroke="#D9C9AC" stroke-width="11"/>' +
          '<path d="M144 0 V196" stroke="#FFFDF8" stroke-width="7" stroke-dasharray="12 9"/>' +
          '<text x="10" y="120" font-family="Cormorant Garamond, serif" font-size="8.5" fill="#AC9D82" letter-spacing="1.6">' + esc(roads.horizontal || '') + '</text>' +
          '<text x="152" y="186" font-family="Cormorant Garamond, serif" font-size="8.5" fill="#AC9D82" letter-spacing="2">' + esc(roads.vertical || '') + '</text>' +
        '</svg>' +
        '<svg class="pin" style="left:' + px + '%;top:' + py + '%" viewBox="0 0 26 32" aria-hidden="true">' +
          '<path d="M13 31C13 31 25 19.5 25 12A12 12 0 1 0 1 12C1 19.5 13 31 13 31Z" fill="#B89B72"/>' +
          '<circle cx="13" cy="12" r="4.4" fill="#FFFDF8"/>' +
        '</svg>' +
        '<div class="pin-label" style="left:' + px + '%;top:' + py + '%"><div class="txt">' + esc(m.name || '') + '</div></div>' +
      '</div>';
  }

  function renderLocation(d) {
    var loc = d.location || {};
    var root = document.getElementById('location');
    var buttons = (loc.map && loc.map.buttons || []).map(function (b) {
      var icon = NAV_ICONS[b.key] || NAV_ICONS.naver;
      var target = b.newTab ? ' target="_blank" rel="noopener"' : '';
      return '<a class="nav-btn" href="' + esc(b.href) + '"' + target + '>' + icon + '<span>' + esc(b.label) + '</span></a>';
    }).join('');
    var info = (loc.info || []).map(function (row) {
      return '<div class="row"><div class="k">' + esc(row.key) + '</div><div class="v">' + (row.lines || []).join('<br>') + '</div></div>';
    }).join('');
    root.innerHTML =
      '<div class="label">' + esc(loc.label) + '</div>' +
      '<h2>' + esc(loc.title) + '</h2>' +
      '<p class="lead">' + (loc.lead || []).map(esc).join('<br>') + '</p>' +
      buildMap(loc) +
      '<div class="nav-row">' + buttons + '</div>' +
      '<div class="info">' + info + '</div>' +
      '<div id="rsvpMount"></div>';
    renderRsvp(d);
  }

  function renderRsvp(d) {
    var r = d.rsvp || {};
    var mount = document.getElementById('rsvpMount');
    if (!mount) return;
    if (r.enabled === false) { mount.remove(); return; }
    var L = r.labels || {};
    mount.innerHTML =
      '<div class="rsvp" id="rsvp">' +
        '<div class="label">' + esc(r.label) + '</div>' +
        '<h3>' + esc(r.title) + '</h3>' +
        '<p class="desc">' + (r.desc || []).map(esc).join('<br>') + '</p>' +
        '<form id="rsvpForm" novalidate>' +
          '<div class="field">' +
            '<label for="rsvpName">' + esc(L.name) + '</label>' +
            '<input id="rsvpName" name="name" type="text" autocomplete="name" maxlength="30" placeholder="' + esc(L.namePlaceholder || '') + '">' +
          '</div>' +
          '<div class="field">' +
            '<label>' + esc(L.attend) + '</label>' +
            '<div class="choice" role="group" aria-label="' + esc(L.attend) + '">' +
              '<button type="button" class="opt sel" data-attend="yes" aria-pressed="true">' + esc(r.attendLabel || L.attendYes) + '</button>' +
              '<button type="button" class="opt" data-attend="no" aria-pressed="false">' + esc(r.absentLabel || L.attendNo) + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="field" id="rsvpPartyField">' +
            '<label for="rsvpParty">' + esc(L.party) + '</label>' +
            '<select id="rsvpParty">' +
              (r.partyOptions || []).map(function (o) { return '<option>' + esc(o) + '</option>'; }).join('') +
            '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label for="rsvpMsg">' + esc(L.message) + '</label>' +
            '<textarea id="rsvpMsg" maxlength="200" placeholder="' + esc(L.messagePlaceholder || '') + '"></textarea>' +
          '</div>' +
          '<button class="submit" type="submit">' + esc(r.submitLabel) + '</button>' +
          '<div class="note">' + esc(r.note) + '</div>' +
        '</form>' +
        '<div class="rsvp-preview" id="rsvpPreview" hidden></div>' +
      '</div>';
    bindRsvp(r);
  }

  function bindRsvp(r) {
    var form = document.getElementById('rsvpForm');
    if (!form) return;
    var L = r.labels || {};
    var opts = [].slice.call(form.querySelectorAll('.opt'));
    var partyField = document.getElementById('rsvpPartyField');
    state.attend = 'yes';

    opts.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.attend = btn.getAttribute('data-attend');
        opts.forEach(function (o) {
          var on = o === btn;
          o.classList.toggle('sel', on);
          o.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (partyField) partyField.classList.toggle('is-hidden', state.attend === 'no');
      });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var nameInput = document.getElementById('rsvpName');
      var name = nameInput.value.trim();
      if (!name) {
        showToast(L.nameRequired || '성함을 입력해 주세요.');
        nameInput.focus();
        return;
      }
      var attend = state.attend === 'yes';
      var partySel = document.getElementById('rsvpParty');
      var partyText = partySel && partySel.options.length ? partySel.options[partySel.selectedIndex].textContent : '';
      var msg = document.getElementById('rsvpMsg').value.trim();
      var pv = document.getElementById('rsvpPreview');
      pv.hidden = false;
      pv.innerHTML =
        '<div class="pv-head"><span class="pv-check" aria-hidden="true">✓</span>' + esc(r.previewTitle) + '</div>' +
        '<dl class="pv-list">' +
          '<div><dt>' + esc(L.name) + '</dt><dd>' + esc(name) + '</dd></div>' +
          '<div><dt>' + esc(L.attend) + '</dt><dd>' + esc(attend ? (r.attendLabel || L.attendYes) : (r.absentLabel || L.attendNo)) + '</dd></div>' +
          (attend ? '<div><dt>' + esc(L.party) + '</dt><dd>' + esc(partyText) + '</dd></div>' : '') +
          '<div><dt>' + esc(L.message) + '</dt><dd>' + esc(msg || r.previewEmptyMessage || '') + '</dd></div>' +
        '</dl>' +
        '<p class="pv-note">' + esc(r.previewNote) + '</p>';
      showToast(r.toast);
      if (pv.scrollIntoView) pv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  /* ---------- 6. GIFT ---------- */
  function renderGift(d) {
    var g = d.gift || {};
    var root = document.getElementById('gift');
    if (!g || g.enabled === false) { root.remove(); return; }
    var tabs = g.tabs || { groom: '신랑측', bride: '신부측' };
    var sides = ['groom', 'bride'];
    var tabsHtml = sides.map(function (s, i) {
      return '<button class="tab' + (i === 0 ? ' on' : '') + '" type="button" role="tab" aria-selected="' + (i === 0) + '" data-side="' + s + '">' + esc(tabs[s] || s) + '</button>';
    }).join('');
    var acctsHtml = sides.map(function (s, i) {
      var list = (g.accounts && g.accounts[s]) || [];
      return '<div class="acct' + (i === 0 ? ' on' : '') + '" data-side="' + s + '">' +
        list.map(function (a) {
          return '<div class="acct-row"><div>' +
            '<div class="bank">' + esc(a.bank) + (a.badge ? '<span class="badge">' + esc(a.badge) + '</span>' : '') + '</div>' +
            '<div class="num">' + esc(a.number) + '</div>' +
            '<div class="who">예금주 ' + esc(a.holder) + '</div>' +
            '</div>' +
            '<button class="copy" type="button" data-copy="' + esc(a.copy || a.number) + '">' + esc(g.copyLabel || '복사') + '</button>' +
          '</div>';
        }).join('') +
      '</div>';
    }).join('');

    root.innerHTML =
      '<div class="label">' + esc(g.label) + '</div>' +
      '<h2>' + esc(g.title) + '</h2>' +
      '<p class="lead">' + (g.lead || []).map(esc).join('<br>') + '</p>' +
      '<div class="gift-card" id="giftCard">' +
        '<button class="gift-toggle" type="button" id="giftToggle" aria-expanded="false" aria-controls="giftBody">' +
          '<span class="t">' + esc(g.toggleText || '축의금 계좌 안내') + '</span>' +
          '<svg class="chev" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 1l5 5 5-5" fill="none" stroke="#B89B72" stroke-width="1"/></svg>' +
        '</button>' +
        '<div class="gift-body" id="giftBody">' +
          '<div class="tabs" role="tablist">' + tabsHtml + '</div>' +
          acctsHtml +
          '<div class="gift-note">' + esc(g.hint || '') + '</div>' +
        '</div>' +
      '</div>' +
      '<p class="gift-sample">' + esc(g.note || '') + '</p>';

    var card = document.getElementById('giftCard');
    var toggle = document.getElementById('giftToggle');
    toggle.addEventListener('click', function () {
      var open = card.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    var tabBtns = [].slice.call(root.querySelectorAll('.tab'));
    var accts = [].slice.call(root.querySelectorAll('.acct'));
    tabBtns.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var side = tab.getAttribute('data-side');
        tabBtns.forEach(function (t) {
          var on = t === tab;
          t.classList.toggle('on', on);
          t.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        accts.forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-side') === side); });
      });
    });

    [].slice.call(root.querySelectorAll('.copy')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var value = btn.getAttribute('data-copy') || '';
        copyText(value).then(function (ok) {
          if (ok) {
            var before = btn.getAttribute('data-label') || btn.textContent;
            btn.setAttribute('data-label', before);
            btn.textContent = g.copiedLabel || '복사됨';
            clearTimeout(btn._timer);
            btn._timer = setTimeout(function () { btn.textContent = before; }, 1500);
            showToast(g.copyToast || '복사되었습니다.');
          } else {
            showToast(g.copyFailToast || '복사가 안 되면 계좌번호를 길게 눌러 선택해 주세요.');
          }
        });
      });
    });
  }

  /* ---------- 7. GUESTBOOK ---------- */
  function renderGuestbook(d) {
    var gb = d.guestbook || {};
    var root = document.getElementById('guestbook');
    if (!gb || gb.enabled === false) { root.remove(); return; }
    root.innerHTML =
      '<div class="label">' + esc(gb.label) + '</div>' +
      '<h2>' + esc(gb.title) + '</h2>' +
      (gb.desc ? '<p class="lead">' + esc(gb.desc) + '</p>' : '') +
      '<form class="gb-form" id="gbForm" novalidate>' +
        '<input id="gbName" type="text" maxlength="20" placeholder="' + esc(gb.placeholderName || '성함') + '" aria-label="' + esc(gb.placeholderName || '성함') + '" autocomplete="name">' +
        '<textarea id="gbMessage" maxlength="200" placeholder="' + esc(gb.placeholderMessage || '축하의 한마디') + '" aria-label="' + esc(gb.placeholderMessage || '축하의 한마디') + '"></textarea>' +
        '<button class="submit" type="submit">' + esc(gb.submitLabel || '남기기') + '</button>' +
      '</form>' +
      (gb.note ? '<p class="gb-note">' + esc(gb.note) + '</p>' : '') +
      '<div class="gb-list" id="gbList"></div>';

    state.gbEntries = (gb.entries || []).slice();
    paintGuestbook();

    document.getElementById('gbForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var nameInput = document.getElementById('gbName');
      var msgInput = document.getElementById('gbMessage');
      var name = nameInput.value.trim();
      var message = msgInput.value.trim();
      if (!name) { showToast(gb.nameRequired || '성함을 입력해 주세요.'); nameInput.focus(); return; }
      if (!message) { showToast(gb.messageRequired || '축하의 한마디를 입력해 주세요.'); msgInput.focus(); return; }
      state.gbEntries.unshift({ name: name, message: message, date: todayDot() });
      paintGuestbook();
      nameInput.value = '';
      msgInput.value = '';
      showToast(gb.toast || '');
    });
  }

  function paintGuestbook() {
    var gb = (state.data && state.data.guestbook) || {};
    var list = qs('#gbList');
    if (!list) return;
    var entries = state.gbEntries || [];
    if (!entries.length) {
      list.innerHTML = '<div class="gb-empty">' + esc(gb.emptyText || '') + '</div>';
      return;
    }
    list.innerHTML = entries.map(function (en) {
      return '<div class="gb-item">' +
        '<div class="gb-top"><span class="gb-who">' + esc(en.name) + '</span><span class="gb-date">' + esc(en.date || '') + '</span></div>' +
        '<p class="gb-text">' + esc(en.message) + '</p>' +
      '</div>';
    }).join('');
  }

  /* ---------- 8. FOOTER ---------- */
  function renderFooter(d) {
    var f = d.footer || {};
    var root = document.getElementById('footer');
    root.innerHTML =
      '<div class="names">' + esc(f.namesEn) + '</div>' +
      '<div class="petit">' + (f.lines || []).map(esc).join('<br>') + '</div>' +
      '<div class="mark">' + esc(f.mark) + '</div>';
  }

  /* ---------- 9. CONTACT CTA ---------- */
  function renderContact(d) {
    var c = d.contactCta;
    var root = document.getElementById('contact');
    if (!c) { root.remove(); return; }
    root.innerHTML =
      '<span class="pill">' + esc(c.pill) + '</span>' +
      '<h2>' + esc(c.title) + '</h2>' +
      '<p class="desc">' + esc(c.desc) + '</p>' +
      '<div class="plans">' +
        (c.plans || []).map(function (p) {
          return '<div class="plan' + (p.badge ? ' reco' : '') + '">' +
            '<div class="plan-top"><span class="pn">' + esc(p.name) + (p.badge ? '<span class="badge">' + esc(p.badge) + '</span>' : '') + '</span>' +
            '<span class="pp">' + esc(p.price) + '</span></div>' +
            '<p class="pi">' + esc(p.items) + '</p>' +
            '<p class="pnote">' + esc(p.note) + '</p>' +
          '</div>';
        }).join('') +
      '</div>' +
      '<a class="cta-btn" href="' + esc(c.ctaUrl) + '" target="_blank" rel="noopener">' + esc(c.ctaLabel) + '</a>' +
      '<p class="note">' + esc(c.note) + '<br>' + esc(c.sampleNote) + '</p>';
  }

  /* ---------- 정적 이벤트 (모달 · 키보드) ---------- */
  function bindStatic() {
    var modal = document.getElementById('galleryModal');
    document.getElementById('modalClose').addEventListener('click', closeModal);
    document.getElementById('modalPrev').addEventListener('click', function () { stepModal(-1); });
    document.getElementById('modalNext').addEventListener('click', function () { stepModal(1); });
    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    document.addEventListener('keydown', function (e) {
      if (modal.hidden) return;
      if (e.key === 'Escape') closeModal();
      else if (e.key === 'ArrowLeft') stepModal(-1);
      else if (e.key === 'ArrowRight') stepModal(1);
    });
  }

  /* ---------- 시작 ---------- */
  function init(d) {
    state.data = d;
    applyHead(d);
    renderCover(d);
    renderCountdown(d);
    renderInvitation(d);
    renderGallery(d);
    renderLocation(d);
    renderGift(d);
    renderGuestbook(d);
    renderFooter(d);
    renderContact(d);
    bindStatic();
    document.documentElement.classList.add('is-ready');
  }

  function boot() {
    fetch(DATA_URL, { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(init)
      .catch(function () {
        var root = document.getElementById('cover');
        if (root) {
          root.innerHTML = '<div class="overline">WEDDING INVITATION</div>' +
            '<p style="margin-top:40px;font-size:13px;line-height:2;color:#6B6156;text-align:center;">청첩장 내용을 불러오지 못했어요.<br>잠시 후 다시 열어 주세요.</p>';
        }
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
