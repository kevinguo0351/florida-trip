'use strict';
/* Mobile layer: bottom tab bar, bottom sheets, full-screen map with swipeable stop carousel,
   swipeable kanban, photo swiping, back-button support, haptics. Relies on globals from app.js. */
(() => {
const mq = matchMedia('(max-width:760px)');
const isM = () => mq.matches;
const vib = (ms = 8) => { try { navigator.vibrate?.(ms); } catch {} };

Object.assign(UI.zh, { m: {
  tOverview:'总览', tMap:'地图', tDays:'行程', tBoard:'看板', tMore:'更多',
  map:'在地图上看', nav:'导航去这里', prev:'上一站', next:'下一站', close:'关闭',
  expand:'⤢ 全屏地图', moveTo:'移动到', today:'今天', all:'全部', swipe:'← 左右滑动查看 →',
  day:'当天', stopOf:'第 {i}/{n} 站', tapHint:'点地图进入全屏', photoHint:'左右滑动换图 · 下滑关闭'
}});
Object.assign(UI.en, { m: {
  tOverview:'Overview', tMap:'Map', tDays:'Days', tBoard:'Board', tMore:'More',
  map:'Show on map', nav:'Navigate here', prev:'Prev', next:'Next', close:'Close',
  expand:'⤢ Full map', moveTo:'Move to', today:'Today', all:'All', swipe:'← swipe →',
  day:'Day', stopOf:'Stop {i}/{n}', tapHint:'Tap map for full screen', photoHint:'Swipe for next · swipe down to close'
}});
const tm = k => t('m.' + k);

/* ---------- history-backed layers (Android back button closes sheets) ---------- */
const layers = []; let popping = false;
function pushLayer(id, close) { layers.push({ id, close }); history.pushState({ ftLayer: layers.length }, ''); }
function popLayer() { if (layers.length) history.back(); }
addEventListener('popstate', () => { const l = layers.pop(); if (l) { popping = true; l.close(); popping = false; } });
function topIs(id) { return layers.at(-1)?.id === id; }

/* ---------- data helpers ---------- */
function allKeys() { return trip.days.flatMap(d => d.stops.map((_, i) => `${d.date}:${i}`)); }
function getStop(key) {
  if (key.startsWith('extra:')) return { s: trip.extras[+key.split(':')[1]], extra: true };
  const [date, i] = key.split(':'); const d = trip.days.find(x => x.date === date);
  return { s: d.stops[+i], d, i: +i };
}

/* ---------- static chrome ---------- */
function build() {
  const tab = document.createElement('nav');
  tab.id = 'tabbar'; tab.className = 'tabbar'; tab.setAttribute('aria-label', 'Quick nav');
  tab.innerHTML = `
    <button type="button" data-go="#dashboard-section"><span>📊</span><b data-i18n="m.tOverview"></b></button>
    <button type="button" data-go="map"><span>🗺️</span><b data-i18n="m.tMap"></b></button>
    <button type="button" data-go="#timeline"><span>📅</span><b data-i18n="m.tDays"></b></button>
    <button type="button" data-go="#kanban-section"><span>✅</span><b data-i18n="m.tBoard"></b></button>
    <button type="button" data-go="more"><span>☰</span><b data-i18n="m.tMore"></b></button>`;
  document.body.appendChild(tab);

  const back = document.createElement('div'); back.id = 'sheet-backdrop'; document.body.appendChild(back);
  const sheet = document.createElement('section');
  sheet.id = 'sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true');
  sheet.innerHTML = '<div class="sheet-grip" aria-hidden="true"></div><div id="sheet-body"></div>';
  document.body.appendChild(sheet);

  const shell = document.querySelector('.map-shell');
  shell.insertAdjacentHTML('beforeend', `
    <button type="button" class="map-expand" id="map-expand" data-i18n="m.expand"></button>
    <button type="button" class="map-full-close" id="map-full-close" aria-label="close">×</button>
    <div class="map-daystrip" id="map-daystrip"></div>
    <div class="map-carousel" id="map-carousel"></div>`);

  document.querySelector('#gantt-section .panel').insertAdjacentHTML('afterbegin', '<p class="swipe-hint" data-i18n="m.swipe"></p>');
  document.querySelector('#gantt-day').insertAdjacentHTML('beforebegin', '<p class="swipe-hint" data-i18n="m.swipe"></p>');
  document.querySelector('#kanban').insertAdjacentHTML('beforebegin', '<div id="k-tabs" class="k-tabs"></div>');
}

/* ---------- bottom sheet ---------- */
const sheetEl = () => $('sheet');
function openSheet(html, kind) {
  const sh = sheetEl();
  $('sheet-body').innerHTML = html; sh.dataset.kind = kind; sh.scrollTop = 0;
  if (!topIs('sheet')) {
    sh.classList.add('open'); $('sheet-backdrop').classList.add('open'); document.documentElement.classList.add('locked');
    pushLayer('sheet', () => { sh.classList.remove('open'); sh.style.transform = ''; $('sheet-backdrop').classList.remove('open'); if (!document.querySelector('.map-shell.full')) document.documentElement.classList.remove('locked'); });
  }
  vib();
}

/* stop sheet */
let sheetKey = null;
function stopSheet(key) {
  sheetKey = key;
  const { s, d, i, extra } = getStop(key);
  const c = creditFor(s);
  let pos = '', nav = '';
  if (!extra) {
    const keys = allKeys(), k = keys.indexOf(key);
    pos = `<p class="sh-day" style="--c:${d.color}"><b>${shortDate(d.date)} ${esc(d.dow)}</b> · ${esc(d.title)}<span>${tm('stopOf').replace('{i}', i + 1).replace('{n}', d.stops.length)}</span></p>`;
    nav = `<div class="sh-pager"><button type="button" data-sh-go="${keys[k - 1] || ''}" ${k ? '' : 'disabled'}>‹ ${tm('prev')}</button><button type="button" data-sh-go="${keys[k + 1] || ''}" ${k < keys.length - 1 ? '' : 'disabled'}>${tm('next')} ›</button></div>`;
  } else {
    const n = trip.extras.length, j = +key.split(':')[1];
    nav = `<div class="sh-pager"><button type="button" data-sh-go="${j ? 'extra:' + (j - 1) : ''}" ${j ? '' : 'disabled'}>‹ ${tm('prev')}</button><button type="button" data-sh-go="${j < n - 1 ? 'extra:' + (j + 1) : ''}" ${j < n - 1 ? '' : 'disabled'}>${tm('next')} ›</button></div>`;
  }
  const html = `${pos}
    <div class="sh-media">${media(s, 'sh-img')}</div>
    ${c ? `<div class="credit">${creditLine(c)}</div>` : ''}
    <p class="stop-time">${esc(s.time || t('extra'))} · ${emoji[s.cat] || '📍'}</p>
    <h3 class="sh-title">${esc(s.name)}</h3>
    <p class="sh-note">${esc(s.note)}</p>
    ${(s.tags || []).length ? `<div class="tags">${s.tags.map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div>` : ''}
    <div class="sh-actions">
      <a class="btn primary" href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}" target="_blank" rel="noopener noreferrer">🧭 ${tm('nav')}</a>
      <button type="button" class="btn" data-sh-map="${key}">🗺️ ${tm('map')}</button>
    </div>${nav}`;
  openSheet(html, 'stop');
  if (!extra) { $$('.stop-button.hot').forEach(b => b.classList.remove('hot')); document.querySelector(`.stop-button[data-stop="${key}"]`)?.classList.add('hot'); }
}

/* kanban action sheet */
function kanbanSheet(id) {
  const x = TASKS.find(r => r[0] === id), st = kanbanState()[id], pi = PEOPLE.indexOf(x[1]);
  openSheet(`<p class="sh-day" style="--c:${palette[pi * 2]}"><b><span class="avatar sm" style="--c:${palette[pi * 2]}">${x[1][0]}</span>${x[1]}</b> · ⏰ ${x[2]}</p>
    <h3 class="sh-title">${esc(lang === 'en' ? x[4] : x[3])}</h3>
    <p class="muted small">${tm('moveTo')}</p>
    <div class="sh-status">${['todo', 'doing', 'done'].map(c => `<button type="button" class="k-move ${c}" data-k-move="${c}" aria-pressed="${c === st}"><span class="k-dot ${c}"></span>${t('cols.' + c)}</button>`).join('')}</div>`, 'kanban');
  sheetEl().dataset.task = id;
}

/* navigator ("More") as sheet */
function moreSheet() {
  const items = $$('#nav-list > li').map(li => li.outerHTML).join('');
  openSheet(`<div class="nav-title">${t('navigator')}</div><ol class="sheet-nav">${items}</ol>`, 'nav');
}

/* ---------- full-screen map ---------- */
const shell = () => document.querySelector('.map-shell');
function openMap(key) {
  if (!map) return;
  const sh = shell();
  if (!sh.classList.contains('full')) {
    sh.classList.add('full'); document.documentElement.classList.add('locked');
    map.dragging.enable(); map.touchZoom.enable();
    pushLayer('map', closeMapNow);
    renderStrip(); renderCarousel();
    setTimeout(() => { map.invalidateSize(); if (!key) selectDay(selected, false, true); }, 60);
  }
  if (key) setTimeout(() => focusKey(key, true), 120);
  vib();
}
function closeMapNow() {
  const sh = shell(); sh.classList.remove('full');
  if (!topIs('sheet')) document.documentElement.classList.remove('locked');
  if (isM() && L.Browser.mobile) map.dragging.disable();
  setTimeout(() => { map.invalidateSize(); selectDay(selected, false, true); }, 60);
}
function renderStrip() {
  $('map-daystrip').innerHTML = `<button type="button" data-strip="all" aria-pressed="${selected === 'all'}">${tm('all')}</button>` +
    trip.days.map(d => `<button type="button" data-strip="${d.date}" style="--c:${d.color}" aria-pressed="${selected === d.date}">${shortDate(d.date)}</button>`).join('');
  centerIn($('map-daystrip'), $('map-daystrip').querySelector('[aria-pressed=true]'));
}
let carIO, flyT;
function renderCarousel() {
  const car = $('map-carousel');
  if (selected === 'all') {
    car.innerHTML = trip.days.map(d => { const dr = driving(d.date); return `<article class="car-card day" data-car-day="${d.date}" style="--c:${d.color}"><b>${shortDate(d.date)} ${esc(d.dow)}</b><h4>${esc(d.title)}</h4><p>🚗 ${dr.km} ${t('km')} · ${duration(dr.min)} · 📍 ${d.stops.length}</p></article>`; }).join('');
  } else {
    const d = trip.days.find(x => x.date === selected);
    car.innerHTML = d.stops.map((s, i) => `<article class="car-card" data-car="${d.date}:${i}" style="--c:${d.color}">${media(s, 'car-img')}<div><span class="stop-time">${i + 1} · ${esc(s.time)}</span><h4>${esc(s.name)}</h4><p>${esc(s.note)}</p></div></article>`).join('');
  }
  car.scrollLeft = 0;
  carIO?.disconnect();
  carIO = new IntersectionObserver(es => {
    const v = es.find(e => e.isIntersecting); if (!v || !shell().classList.contains('full')) return;
    $$('.car-card.on').forEach(c => c.classList.remove('on')); v.target.classList.add('on');
    clearTimeout(flyT); flyT = setTimeout(() => { if (v.target.dataset.car) focusKey(v.target.dataset.car, false); }, 160);
  }, { root: car, threshold: .7 });
  $$('.car-card', car).forEach(c => carIO.observe(c));
}
let hotKey = null;
function focusKey(key, scrollCard) {
  const m = markers.get(key); if (!m) return;
  if (hotKey) hot(hotKey, false); hot(key, true); hotKey = key;
  const car = $('map-carousel'), z = Math.max(map.getZoom(), 13);
  const off = shell().classList.contains('full') ? (car.offsetHeight / 2 + 10) : 0;
  const p = map.project(m.getLatLng(), z).add([0, off]);
  map.flyTo(map.unproject(p, z), z, { duration: motion ? .6 : 0 });
  if (scrollCard) { const c = car.querySelector(`[data-car="${key}"]`); if (c) car.scrollTo({ left: c.offsetLeft - (car.clientWidth - c.offsetWidth) / 2, behavior: motion ? 'smooth' : 'auto' }); }
}
function centerIn(box, el) { if (box && el) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: motion ? 'smooth' : 'auto' }); }

/* ---------- hooks from app.js ---------- */
window.onDaySelected = date => {
  if (!isM()) return;
  centerIn($('day-selector'), $('day-selector').querySelector(`[data-day="${date}"]`));
  if (shell()?.classList.contains('full')) { renderStrip(); renderCarousel(); }
};
window.onMarkerClick = key => {
  if (!isM()) return;
  if (shell().classList.contains('full')) { map.closePopup(); focusKey(key, true); }
};
window.onMapReady = () => {
  map.on('click', () => { if (isM() && !shell().classList.contains('full')) openMap(); });
  if (shell().classList.contains('full')) { map.dragging.enable(); renderStrip(); renderCarousel(); }
};
window.onKanban = () => {
  const st = kanbanState();
  $('k-tabs').innerHTML = ['todo', 'doing', 'done'].map((c, i) => `<button type="button" data-ktab="${i}"><span class="k-dot ${c}"></span>${t('cols.' + c)} <b>${$$(`.k-col[data-col=${c}] .k-card`).length}</b></button>`).join('');
  syncKTabs();
};
function syncKTabs() {
  const kb = $('kanban'), w = kb.firstElementChild?.offsetWidth || 1, i = Math.round(kb.scrollLeft / (w + 12));
  $$('#k-tabs button').forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
}
window.onRendered = () => {
  // "today" badge if we're on the trip
  const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const pill = document.querySelector(`#day-selector [data-day="${today}"]`);
  if (pill) { pill.classList.add('today'); pill.dataset.today = tm('today'); }
  initDaySpy();
};
let daySpy;
function initDaySpy() {
  daySpy?.disconnect();
  daySpy = new IntersectionObserver(es => {
    if (!isM() || Date.now() < programmaticUntil || shell()?.classList.contains('full')) return;
    const v = es.filter(x => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (v && v.target.dataset.date !== selected) selectDay(v.target.dataset.date, false, false);
  }, { rootMargin: '-30% 0px -60% 0px' });
  $$('.day-card').forEach(c => daySpy.observe(c));
}

/* ---------- gestures ---------- */
function swipe(el, { onStart, onMove, onEnd, canStart = () => true }) {
  let x0, y0, axis = null, active = false;
  el.addEventListener('touchstart', e => { if (e.touches.length !== 1 || !canStart(e)) return; active = true; axis = null; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; onStart?.(); }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (!active) return; const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
    if (!axis && Math.hypot(dx, dy) > 10) axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (axis) onMove?.(axis, dx, dy, e);
  }, { passive: true });
  el.addEventListener('touchend', e => { if (!active) return; active = false; const t0 = e.changedTouches[0]; onEnd?.(axis, t0.clientX - x0, t0.clientY - y0); });
}

let lbKeys = [], lbIdx = 0;
function showPhoto(i) {
  lbIdx = (i + lbKeys.length) % lbKeys.length; const k = lbKeys[lbIdx], c = credits[k];
  const btn = document.querySelector(`[data-photo="${CSS.escape(k)}"]`), img = $('lightbox-image');
  img.hidden = false; img.src = c.file; img.alt = btn?.querySelector('img')?.alt || '';
  $('lightbox-caption').innerHTML = `<p>${esc(img.alt)} <span class="muted small">${lbIdx + 1}/${lbKeys.length}</span></p><p class="credit">${creditLine(c)}</p><p class="muted small lb-hint">${tm('photoHint')}</p>`;
  vib(5);
}

/* ---------- events ---------- */
function bind() {
  mq.addEventListener('change', () => { if (!isM() && shell().classList.contains('full')) popLayer(); });

  $('tabbar').addEventListener('click', e => {
    const b = e.target.closest('[data-go]'); if (!b) return; vib();
    const g = b.dataset.go;
    if (g === 'map') return openMap();
    if (g === 'more') return moreSheet();
    document.querySelector(g)?.scrollIntoView({ behavior: motion ? 'smooth' : 'auto', block: 'start' });
  });

  $('sheet-backdrop').addEventListener('click', popLayer);
  $('sheet').addEventListener('click', e => {
    const go = e.target.closest('[data-sh-go]');
    if (go && go.dataset.shGo) { stopSheet(go.dataset.shGo); return; }
    const mp = e.target.closest('[data-sh-map]');
    if (mp) { const key = mp.dataset.shMap; popLayer(); setTimeout(() => { if (key.startsWith('extra:')) { $('extras-toggle').checked = true; extraLayer.addTo(map); openMap(); setTimeout(() => { const m = markers.get(key); map.flyTo(m.getLatLng(), 14); m.openPopup(); }, 200); } else { selectDay(key.split(':')[0], false, false); openMap(key); } }, 80); return; }
    const mv = e.target.closest('[data-k-move]');
    if (mv) { moveTask(sheetEl().dataset.task, mv.dataset.kMove, e); vib(15); popLayer(); return; }
    const a = e.target.closest('.sheet-nav a');
    if (a) {
      e.preventDefault(); popLayer();
      setTimeout(() => { if (a.dataset.navday) selectDay(a.dataset.navday, true, false); else document.querySelector(a.hash)?.scrollIntoView({ behavior: motion ? 'smooth' : 'auto' }); }, 90);
    }
  });
  // drag sheet down to close, swipe sideways for prev/next stop
  const sh = $('sheet');
  swipe(sh, {
    canStart: () => sh.scrollTop <= 0,
    onMove: (axis, dx, dy) => { if (axis === 'y' && dy > 0) { sh.style.transition = 'none'; sh.style.transform = `translateY(${dy}px)`; } },
    onEnd: (axis, dx, dy) => {
      sh.style.transition = ''; sh.style.transform = '';
      if (axis === 'y' && dy > 90) popLayer();
      else if (axis === 'x' && Math.abs(dx) > 60 && sh.dataset.kind === 'stop') { const b = sh.querySelectorAll('[data-sh-go]')[dx < 0 ? 1 : 0]; if (b && b.dataset.shGo) stopSheet(b.dataset.shGo); }
    }
  });

  // full map controls
  $('map-expand').addEventListener('click', () => openMap());
  $('map-full-close').addEventListener('click', popLayer);
  $('map-daystrip').addEventListener('click', e => { const b = e.target.closest('[data-strip]'); if (b) { vib(); selectDay(b.dataset.strip, false, true); } });
  $('map-carousel').addEventListener('click', e => {
    const c = e.target.closest('.car-card'); if (!c) return;
    if (c.dataset.carDay) { vib(); selectDay(c.dataset.carDay, false, true); }
    else if (c.classList.contains('on')) stopSheet(c.dataset.car);
    else focusKey(c.dataset.car, true);
  });

  // kanban swipe tabs
  $('kanban').addEventListener('scroll', () => requestAnimationFrame(syncKTabs), { passive: true });
  $('k-tabs').addEventListener('click', e => { const b = e.target.closest('[data-ktab]'); if (!b) return; const kb = $('kanban'), col = kb.children[+b.dataset.ktab]; kb.scrollTo({ left: col.offsetLeft - kb.offsetLeft, behavior: motion ? 'smooth' : 'auto' }); });

  // gallery: swipe between photos, swipe down to close
  $('gallery').addEventListener('click', e => { const b = e.target.closest('[data-photo]'); if (!b) return; lbKeys = $$('#gallery [data-photo]').map(x => x.dataset.photo); lbIdx = lbKeys.indexOf(b.dataset.photo); if (isM()) setTimeout(() => showPhoto(lbIdx), 0); });
  const lb = $('lightbox'); const lbImg = $('lightbox-image');
  swipe(lb, {
    onMove: (axis, dx, dy) => { lbImg.style.transition = 'none'; lbImg.style.transform = axis === 'x' ? `translateX(${dx}px)` : `translateY(${Math.max(0, dy)}px)`; lbImg.style.opacity = axis === 'y' ? String(1 - Math.min(.6, Math.max(0, dy) / 300)) : '1'; },
    onEnd: (axis, dx, dy) => { lbImg.style.transition = ''; lbImg.style.transform = ''; lbImg.style.opacity = ''; if (axis === 'x' && Math.abs(dx) > 50 && lbKeys.length) showPhoto(lbIdx + (dx < 0 ? 1 : -1)); else if (axis === 'y' && dy > 100) lb.close(); }
  });

  // dialogs participate in back-button history
  [$('lightbox'), $('ledger-dialog')].forEach(dlg => {
    new MutationObserver(() => { if (dlg.open && !topIs(dlg.id)) pushLayer(dlg.id, () => dlg.close()); }).observe(dlg, { attributes: true, attributeFilter: ['open'] });
    dlg.addEventListener('close', () => { if (!popping && topIs(dlg.id)) history.back(); });
  });

  // auto-hiding top bar + active tab
  let lastY = scrollY, ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false; const y = scrollY;
      if (isM()) {
        if (y > lastY + 6 && y > 160) document.body.classList.add('tb-hide');
        else if (y < lastY - 6 || y < 60) document.body.classList.remove('tb-hide');
        const probe = innerHeight * .35; let cur = null;
        for (const [sel, i] of [['#dashboard-section', 0], ['#gantt-section', 0], ['.map-column', 1], ['#timeline', 2], ['#kanban-section', 3], ['#team-section', 4]]) {
          const el = document.querySelector(sel); if (el && el.getBoundingClientRect().top < probe) cur = i;
        }
        $$('#tabbar button').forEach((b, i) => b.classList.toggle('on', i === cur));
      }
      lastY = y;
    });
  }, { passive: true });
}

window.Mobile = { stopSheet, kanbanSheet, openMap };
build(); bind();

/* offline cache for the trip (spotty signal on the road) */
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
