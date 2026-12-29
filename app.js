/* مختار الميمز — اختيار ميم لكل كلمة في النص وتصدير الترتيب */
(function () {
  'use strict';

  var D = window.DATA || {};
  var WORDS = D.words || [];
  var MEMES = D.memes || [];
  var SEGMENTS = D.segments || [];
  var LS_KEY = 'kovex-meme-picker:v1';

  var memeById = new Map();
  MEMES.forEach(function (m) { memeById.set(m.id, m); });

  var state = {
    map: {},        // wordIndex -> memeId
    sel: null,      // {anchor:int, focus:int}
    q: '',
    action: null,   // null = all
    expandedChips: false
  };

  // ---------- helpers ----------
  function $(id) { return document.getElementById(id); }

  function pad3(n) { return String(n).padStart(3, '0'); }

  function numOf(id) { return parseInt(String(id).slice(1), 10); }

  // Arabic plural picker: 1 singular, 2 dual, 3-10 plural, 11+ singular
  function ar(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return few;
    return many;
  }

  function hueFor(id) {
    var h = 0;
    for (var i = 0; i < id.length; i++) { h = (h * 31 + id.charCodeAt(i)) % 360; }
    // keep hues away from the accent yellow band a bit
    return h;
  }

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .replace(/\u0624/g, '\u0648')
      .replace(/\u0626/g, '\u064A')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function selRange() {
    if (!state.sel) return null;
    var a = state.sel.anchor, f = state.sel.focus;
    return { lo: Math.min(a, f), hi: Math.max(a, f) };
  }

  // ---------- storage ----------
  function save() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ v: 1, map: state.map }));
    } catch (e) { /* private mode */ }
  }

  function load() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || !o.map) return;
      Object.keys(o.map).forEach(function (k) {
        var i = parseInt(k, 10);
        var id = o.map[k];
        if (Number.isInteger(i) && i >= 0 && i < WORDS.length && memeById.has(id)) {
          state.map[i] = id;
        }
      });
    } catch (e) { /* ignore bad data */ }
  }

  // ---------- transcript ----------
  function buildTranscript() {
    var wrap = $('transcript');
    var frag = document.createDocumentFragment();
    var curSeg = -1, line = null;

    WORDS.forEach(function (w) {
      if (w.seg !== curSeg) {
        curSeg = w.seg;
        line = document.createElement('div');
        line.className = 'line';
        var seg = SEGMENTS[w.seg];
        if (seg) {
          var t = document.createElement('span');
          t.className = 'segtime';
          t.textContent = seg.s.toFixed(1) + 's – ' + seg.e.toFixed(1) + 's';
          line.appendChild(t);
        }
        frag.appendChild(line);
      }
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'word';
      b.dataset.i = String(w.i);
      b.setAttribute('aria-label', 'كلمة ' + w.i + ': ' + w.w);

      var txt = document.createElement('span');
      txt.className = 'w';
      txt.textContent = w.w;

      var idx = document.createElement('span');
      idx.className = 'idx';
      idx.textContent = String(w.i);

      var badge = document.createElement('span');
      badge.className = 'badge';

      b.appendChild(txt);
      b.appendChild(idx);
      b.appendChild(badge);
      line.appendChild(b);
    });

    wrap.textContent = '';
    wrap.appendChild(frag);

    var meta = $('scriptMeta');
    if (meta) {
      var secs = D.duration ? Math.round(D.duration) + ' ثانية' : '';
      meta.textContent = '· ' + WORDS.length + ' كلمة' + (secs ? ' · ' + secs : '');
    }
  }

  function paint() {
    var r = selRange();
    var nodes = document.querySelectorAll('.word');
    for (var k = 0; k < nodes.length; k++) {
      var el = nodes[k];
      var i = parseInt(el.dataset.i, 10);
      var id = state.map[i];
      if (id) {
        el.classList.add('has');
        el.style.setProperty('--h', String(hueFor(id)));
        el.querySelector('.badge').textContent = pad3(numOf(id));
        el.setAttribute('title', id + ' — ' + ((memeById.get(id) || {}).action || ''));
      } else {
        el.classList.remove('has');
        el.style.removeProperty('--h');
        el.querySelector('.badge').textContent = '';
        el.removeAttribute('title');
      }
      var inSel = !!(r && i >= r.lo && i <= r.hi);
      el.classList.toggle('sel', inSel);
      el.classList.toggle('anchor', !!(state.sel && state.sel.anchor === i));
    }
    updateStats();
    updateSelbar();
  }

  function updateStats() {
    var words = 0, ids = {};
    Object.keys(state.map).forEach(function (k) {
      words++;
      ids[state.map[k]] = 1;
    });
    $('statMemes').textContent = String(Object.keys(ids).length);
    $('statWords').textContent = String(words);
    markUsed(ids);
  }

  // ---------- picker ----------
  var tiles = [];

  function buildGrid() {
    var grid = $('grid');
    var frag = document.createDocumentFragment();
    tiles = [];

    MEMES.forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'tile';
      b.dataset.id = m.id;
      b.dataset.num = String(numOf(m.id));
      b.dataset.padded = pad3(numOf(m.id));
      b.dataset.action = norm(m.action);
      b.setAttribute('aria-label', m.id + ' — ' + m.action);

      var img = document.createElement('img');
      img.src = m.image;
      img.alt = m.id + ' ' + m.action;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.width = 240;
      img.height = 240;

      var num = document.createElement('span');
      num.className = 'num';
      num.textContent = pad3(numOf(m.id));

      var act = document.createElement('span');
      act.className = 'act';
      act.textContent = m.action;

      b.appendChild(img);
      b.appendChild(num);
      b.appendChild(act);
      frag.appendChild(b);
      tiles.push(b);
    });

    grid.textContent = '';
    grid.appendChild(frag);
  }

  function buildChips() {
    var counts = {};
    MEMES.forEach(function (m) { counts[m.action] = (counts[m.action] || 0) + 1; });
    var list = Object.keys(counts).sort(function (a, b) {
      return counts[b] - counts[a] || a.localeCompare(b, 'ar');
    });

    var box = $('chips');
    box.textContent = '';

    var all = document.createElement('button');
    all.type = 'button';
    all.className = 'chip on';
    all.dataset.action = '';
    all.innerHTML = '';
    all.appendChild(document.createTextNode('الكل'));
    var allN = document.createElement('b');
    allN.textContent = String(MEMES.length);
    all.appendChild(allN);
    box.appendChild(all);

    list.forEach(function (a, idx) {
      var c = document.createElement('button');
      c.type = 'button';
      c.className = 'chip';
      c.dataset.action = a;
      c.dataset.norm = norm(a);
      c.appendChild(document.createTextNode(a));
      var n = document.createElement('b');
      n.textContent = String(counts[a]);
      c.appendChild(n);
      box.appendChild(c);
    });

  }

  function applyFilter() {
    var q = norm(state.q);
    var qNum = q.replace(/^m/, '');
    var isNum = /^\d+$/.test(qNum);
    var shown = 0;

    for (var k = 0; k < tiles.length; k++) {
      var t = tiles[k];
      var ok = true;
      if (state.action && t.dataset.action !== norm(state.action)) ok = false;
      if (ok && q) {
        if (isNum) {
          ok = t.dataset.num.startsWith(qNum) || t.dataset.padded.startsWith(qNum);
        } else {
          ok = t.dataset.action.indexOf(q) !== -1 || t.dataset.id.indexOf(qNum) !== -1;
        }
      }
      t.hidden = !ok;
      if (ok) shown++;
    }
    $('gridEmpty').hidden = shown > 0;
    $('memesCount').textContent = '· ' + shown + ' من ' + MEMES.length;
  }

  function markUsed(ids) {
    ids = ids || {};
    for (var k = 0; k < tiles.length; k++) {
      tiles[k].classList.toggle('used', !!ids[tiles[k].dataset.id]);
    }
  }

  // ---------- selection ----------
  function updateSelbar() {
    var bar = $('selbar');
    var r = selRange();
    if (!r) { bar.hidden = true; return; }
    bar.hidden = false;

    var label = r.lo === r.hi ? ('كلمة ' + r.lo) : ('كلمات ' + r.lo + '–' + r.hi);
    var existing = {};
    for (var i = r.lo; i <= r.hi; i++) { if (state.map[i]) existing[state.map[i]] = 1; }
    var keys = Object.keys(existing);
    var what = '';
    if (keys.length === 1) {
      var m = memeById.get(keys[0]);
      what = 'عليها ' + keys[0] + (m ? ' — ' + m.action : '');
    } else if (keys.length > 1) {
      what = 'عليها ' + keys.length + ' ميمز مختلفة';
    } else {
      what = 'لسه من غير ميم — اختار من تحت';
    }

    $('selinfo').innerHTML = '';
    var a = document.createElement('span');
    a.className = 'range';
    a.textContent = label;
    var b = document.createElement('span');
    b.className = 'what';
    b.textContent = what;
    $('selinfo').appendChild(a);
    $('selinfo').appendChild(b);
  }

  function openPicker() {
    var card = $('pickerCard');
    var rect = card.getBoundingClientRect();
    if (rect.top > window.innerHeight * 0.45 || rect.bottom < 80) {
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function onWordTap(i) {
    if (state.sel && state.sel.anchor === i && state.sel.focus === i) {
      state.sel = null; paint(); return;
    }
    if (!state.sel) {
      state.sel = { anchor: i, focus: i };
      paint();
      openPicker();
      return;
    }
    if (state.sel.focus === i && state.sel.anchor !== i) {
      state.sel = { anchor: i, focus: i };
    } else {
      state.sel.focus = i;
    }
    paint();
  }

  function applyMeme(id) {
    var r = selRange();
    if (!r) { toast('اختار كلمة من النص الأول'); return; }
    var count = r.hi - r.lo + 1;
    for (var i = r.lo; i <= r.hi; i++) { state.map[i] = id; }
    save();
    state.sel = null;
    paint();
    toast('اتحط ' + id + ' على ' + (count === 1 ? 'كلمة واحدة' : count + ' ' + ar(count, '', 'كلمتين', 'كلمات', 'كلمة')));
    flashWord(r.lo);
  }

  function removeSel() {
    var r = selRange();
    if (!r) return;
    var n = 0;
    for (var i = r.lo; i <= r.hi; i++) {
      if (state.map[i]) { delete state.map[i]; n++; }
    }
    save();
    state.sel = null;
    paint();
    toast(n ? 'اتشال ' + n + ' ' + ar(n, 'ميم', 'ميمين', 'ميمز', 'ميم') : 'مفيش ميم في المدى ده');
  }

  function flashWord(i) {
    var el = document.querySelector('.word[data-i="' + i + '"]');
    if (!el) return;
    var rect = el.getBoundingClientRect();
    if (rect.top < 60 || rect.bottom > window.innerHeight - 100) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    setTimeout(function () { el.classList.remove('flash'); }, 1000);
  }

  // ---------- export ----------
  function ranges() {
    var out = [];
    var cur = null;
    for (var i = 0; i < WORDS.length; i++) {
      var id = state.map[i];
      if (!id) { cur = null; continue; }
      if (cur && cur.meme === id && cur.end === i - 1) {
        cur.end = i;
      } else {
        cur = { meme: id, start: i, end: i };
        out.push(cur);
      }
    }
    return out;
  }

  function exportLine() {
    return ranges().map(function (r) {
      return r.meme + '@' + r.start + '-' + r.end;
    }).join(', ');
  }

  function exportJson() {
    var rs = ranges();
    return {
      line: exportLine(),
      script_duration_s: D.duration || null,
      words_total: WORDS.length,
      memes_used: Object.keys(rs.reduce(function (o, r) { o[r.meme] = 1; return o; }, {})).length,
      words_with_meme: Object.keys(state.map).length,
      generated_at: new Date().toISOString(),
      assignments: rs.map(function (r) {
        var m = memeById.get(r.meme) || {};
        return {
          meme: r.meme,
          action: m.action || '',
          clip_duration_s: m.duration || null,
          start: r.start,
          end: r.end,
          start_s: WORDS[r.start].s,
          end_s: WORDS[r.end].e,
          words: WORDS.slice(r.start, r.end + 1).map(function (w) { return w.w; })
        };
      })
    };
  }

  function openSheet() {
    var rs = ranges();
    if (!rs.length) { toast('لسه مفيش ميمز — اختار كلمة وحدد ميم'); return; }

    var line = exportLine();
    $('exportLine').textContent = line;
    var wc = Object.keys(state.map).length;
    $('sheetHint').textContent = rs.length + ' ' + ar(rs.length, 'مقطع', 'مقطعين', 'مقاطع', 'مقطع')
      + ' · ' + wc + ' ' + ar(wc, 'كلمة', 'كلمتين', 'كلمات', 'كلمة') + ' عليها ميم من ' + WORDS.length;

    var list = $('sheetList');
    list.textContent = '';
    rs.forEach(function (r) {
      var m = memeById.get(r.meme) || {};
      var row = document.createElement('div');
      row.className = 'row';
      var left = document.createElement('span');
      left.textContent = r.meme + ' · ' + (m.action || '');
      var mid = document.createElement('span');
      mid.className = 'mid';
      mid.textContent = r.start + '-' + r.end;
      var right = document.createElement('span');
      right.textContent = WORDS[r.start].s.toFixed(1) + 's → ' + WORDS[r.end].e.toFixed(1) + 's';
      row.appendChild(left);
      row.appendChild(mid);
      row.appendChild(right);
      list.appendChild(row);
    });

    $('exportSheet').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeSheet() {
    $('exportSheet').hidden = true;
    document.body.style.overflow = '';
  }

  function copyLine() {
    var text = exportLine();
    if (!text) return;
    var done = function () { toast('اتنسخ'); };
    var fail = function () { toast('منسخش — حدد السطر بإيدك'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        legacyCopy(text) ? done() : fail();
      });
    } else {
      legacyCopy(text) ? done() : fail();
    }
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function downloadJson() {
    var data = exportJson();
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'meme-order.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    toast('نزل meme-order.json');
  }

  // ---------- toast ----------
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2400);
  }

  // ---------- wiring ----------
  function setScrollMargins() {
    var bar = document.querySelector('.topbar');
    var h = (bar ? bar.offsetHeight : 120) + 10;
    ['pickerCard', 'scriptCard'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.scrollMarginTop = h + 'px';
    });
  }

  function init() {
    buildTranscript();
    buildGrid();
    buildChips();
    load();
    paint();
    applyFilter();

    $('transcript').addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('.word') : null;
      if (!el) return;
      onWordTap(parseInt(el.dataset.i, 10));
    });

    $('grid').addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('.tile') : null;
      if (!el) return;
      applyMeme(el.dataset.id);
    });

    $('chips').addEventListener('click', function (e) {
      var chip = e.target.closest ? e.target.closest('.chip') : null;
      if (!chip) return;
      if (chip.id === 'chipMore') {
        var open = !state.expandedChips;
        state.expandedChips = open;
        // toggle every action chip except the first 14 and the "more" button
        var all = document.querySelectorAll('.chip');
        for (var i = 0; i < all.length; i++) {
          var c = all[i];
          if (c.id === 'chipMore' || c.dataset.action === '') continue;
          if (open) c.hidden = false;
        }
        if (!open) {
          var n = 0;
          for (var j = 0; j < all.length; j++) {
            var c2 = all[j];
            if (c2.id === 'chipMore' || c2.dataset.action === '') continue;
            n++;
            if (n > 14) c2.hidden = true;
          }
        }
        chip.textContent = open ? 'أقل' : ('كل الأفعال (' + (all.length - 2) + ')');
        $('chips').classList.toggle('expanded', open);
        return;
      }
      var act = chip.dataset.action || '';
      state.action = act || null;
      var chips = document.querySelectorAll('.chip');
      for (var k = 0; k < chips.length; k++) {
        if (chips[k].id === 'chipMore') continue;
        chips[k].classList.toggle('on', (chips[k].dataset.action || '') === act);
      }
      applyFilter();
    });

    var searchTimer = null;
    $('search').addEventListener('input', function (e) {
      var v = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        state.q = v;
        applyFilter();
      }, 120);
    });

    $('btnClearSearch').addEventListener('click', function () {
      $('search').value = '';
      state.q = '';
      applyFilter();
    });

    $('btnClearSel').addEventListener('click', function () {
      state.sel = null;
      paint();
    });

    $('btnRemove').addEventListener('click', removeSel);
    $('btnCancelSel').addEventListener('click', function () {
      state.sel = null;
      paint();
    });
    $('btnGoScript').addEventListener('click', function () {
      $('scriptCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    $('numToggle').addEventListener('change', function (e) {
      document.body.classList.toggle('show-nums', e.target.checked);
    });

    $('btnExport').addEventListener('click', openSheet);
    $('btnCopy').addEventListener('click', copyLine);
    $('btnDownload').addEventListener('click', downloadJson);
    $('exportSheet').addEventListener('click', function (e) {
      if (e.target.dataset && e.target.dataset.close) closeSheet();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('exportSheet').hidden) closeSheet();
    });

    setScrollMargins();
    window.addEventListener('resize', setScrollMargins);

    $('btnReset').addEventListener('click', function () {
      if (!Object.keys(state.map).length) { toast('كله فاضي أصلاً'); return; }
      if (window.confirm('تمسح كل الميمز المختارة؟')) {
        state.map = {};
        state.sel = null;
        save();
        paint();
        toast('اتمسح كله');
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
