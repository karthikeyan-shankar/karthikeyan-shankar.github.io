/* "Your voice" on the home page: the note form and the wall of approved notes.
 * Talks to /api/voice (Cloudflare Pages Functions + D1). Animations use only
 * transform and opacity so they stay smooth on phones. */
(function () {
  var root = document.getElementById('voice');
  if (!root) return;
  var API = '/api/voice';
  var form = root.querySelector('#vcForm'), list = root.querySelector('#vcList');
  var empty = root.querySelector('#vcEmpty'), more = root.querySelector('#vcMore');
  var err = root.querySelector('#vcErr'), send = form.querySelector('.vc-send');
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var opened = Date.now(), kind = 'job', rating = 0, items = [], filter = 'all', shown = 6, liked = {};
  try { liked = JSON.parse(localStorage.getItem('nsj-voice-liked') || '{}'); } catch (e) {}

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var raf2 = function (fn) { requestAnimationFrame(function () { requestAnimationFrame(fn); }); };

  /* ── sliding highlights ─────────────────────────────────────── */
  function glide(box, pill, on, both) {
    if (!on) return;
    var b = box.getBoundingClientRect(), r = on.getBoundingClientRect();
    pill.style.width = r.width + 'px';
    if (both) pill.style.height = r.height + 'px';
    pill.style.transform = 'translate3d(' + (r.left - b.left + box.scrollLeft) + 'px,' + (both ? r.top - b.top : 0) + 'px,0)';
  }
  var kinds = root.querySelector('.vc-kinds'), kGlide = root.querySelector('.vc-glider');
  var tabs = root.querySelector('.vc-tabs'), tGlide = root.querySelector('.vc-tglide');
  function placeGliders() {
    glide(kinds, kGlide, kinds.querySelector('[aria-checked=true]'), true);
    glide(tabs, tGlide, tabs.querySelector('[aria-selected=true]'));
  }
  kGlide.style.transition = tGlide.style.transition = 'none';
  placeGliders();
  raf2(function () { kGlide.style.transition = tGlide.style.transition = ''; });
  addEventListener('resize', placeGliders, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeGliders);

  /* ── the form ───────────────────────────────────────────────── */
  var co = root.querySelector('#vcCo'), coL = root.querySelector('#vcCoL');
  var body = form.elements.body, PH = {
    job: 'Which job was it, and how did it go?',
    interview: 'Which company called you? How was the interview?',
    feedback: 'What do you like, and what should we do better?',
    issue: 'Which job or link is wrong? What happened?'
  };
  function setKind(k) {
    kind = k;
    kinds.querySelectorAll('[data-kind]').forEach(function (b) { b.setAttribute('aria-checked', b.dataset.kind === k ? 'true' : 'false'); });
    co.classList.toggle('off', !(k === 'job' || k === 'interview'));
    coL.firstChild.nodeValue = k === 'job' ? 'Which company hired you? ' : 'Which company called you? ';
    body.placeholder = PH[k];
    glide(kinds, kGlide, kinds.querySelector('[aria-checked=true]'), true);
  }
  kinds.addEventListener('click', function (e) { var b = e.target.closest('[data-kind]'); if (b) setKind(b.dataset.kind); });

  var ring = root.querySelector('.vc-count'), pr = ring.querySelector('.pr'), left = ring.querySelector('.vc-left');
  function count() {
    var n = body.value.length, c = 50.27;
    pr.style.strokeDashoffset = String(c - c * Math.min(1, n / 600));
    left.textContent = String(600 - n);
    ring.classList.toggle('warn', n > 540);
    ring.classList.toggle('ok', n >= 10 && n <= 540);
  }
  body.addEventListener('input', count, { passive: true });

  var stars = [].slice.call(root.querySelectorAll('.vc-star'));
  function setStars(v, pop) {
    rating = v;
    stars.forEach(function (s, i) {
      var on = i < v;
      s.classList.toggle('on', on);
      s.setAttribute('aria-checked', i === v - 1 ? 'true' : 'false');
      if (pop && on && !still) { s.classList.remove('pop'); s.style.setProperty('--d', i * 55 + 'ms'); void s.offsetWidth; s.classList.add('pop'); }
    });
  }
  root.querySelector('.vc-stars').addEventListener('click', function (e) {
    var s = e.target.closest('.vc-star'); if (!s) return;
    var v = +s.dataset.v; setStars(v === rating ? 0 : v, true);
  });

  function fail(msg) {
    err.textContent = msg; err.classList.remove('shake'); void err.offsetWidth; err.classList.add('shake');
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    err.textContent = '';
    var text = body.value.trim();
    if (text.length < 10) { fail('Please write a little more (at least 10 letters).'); body.focus(); return; }
    send.classList.add('busy'); send.disabled = true;
    var payload = {
      kind: kind, body: text, name: form.elements.name.value, city: form.elements.city.value,
      company: form.elements.company.value, rating: rating, website: form.elements.website.value, ms: Date.now() - opened
    };
    fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) {
        send.classList.remove('busy'); send.disabled = false;
        if (!x.ok) { fail(x.d.error || 'Could not send right now. Please try again in a minute.'); return; }
        done();
      })
      .catch(function () { send.classList.remove('busy'); send.disabled = false; fail('No connection. Please check your internet and try again.'); });
  });
  function done() {
    var won = kind === 'job';
    root.querySelector('#vcDoneH').textContent = won ? 'Congratulations!' : 'Thank you!';
    root.querySelector('#vcDoneP').textContent = won
      ? 'So happy for you. Your story will show here after a quick check, and it will help the next person.'
      : 'We read every note. Yours will show here after a quick check.';
    form.classList.add('sent');
    if (won && !still) confetti();
  }
  root.querySelector('.vc-again').addEventListener('click', function () {
    form.reset(); setStars(0); setKind('job'); count(); opened = Date.now();
    form.classList.remove('sent');
  });
  function confetti() {
    var colors = ['#0265E0', '#00B696', '#F9B906', '#E5484D', '#1C7BFF'];
    var n = innerWidth <= 640 ? 22 : 34;
    for (var i = 0; i < n; i++) {
      var b = document.createElement('i'); b.className = 'vc-bit';
      b.style.background = colors[i % colors.length];
      form.appendChild(b);
      var a = Math.random() * Math.PI * 2, d = 90 + Math.random() * 150;
      var x = Math.cos(a) * d, y = Math.sin(a) * d * 0.8 - 60, r = (Math.random() - 0.5) * 720;
      b.animate([
        { transform: 'translate3d(-50%,0,0) rotate(0) scale(.6)', opacity: 1 },
        { transform: 'translate3d(calc(-50% + ' + x + 'px),' + y + 'px,0) rotate(' + r / 2 + 'deg) scale(1)', opacity: 1, offset: 0.55 },
        { transform: 'translate3d(calc(-50% + ' + x * 1.15 + 'px),' + (y + 170) + 'px,0) rotate(' + r + 'deg) scale(.9)', opacity: 0 }
      ], { duration: 1300 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)', delay: Math.random() * 90, fill: 'forwards' })
        .finished.then(function (x) { return function () { x.remove(); }; }(b), function () {});
    }
  }

  /* ── the wall ───────────────────────────────────────────────── */
  var LABEL = { job: 'Got the job', interview: 'Interview', feedback: 'Feedback', issue: 'Report' };
  var STAR = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/></svg>';
  var HEART = '<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>';
  var TROPHY = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3"/></svg>';
  function ago(iso) {
    var t = Date.parse(iso); if (!t) return '';
    var s = (Date.now() - t) / 1000;
    if (s < 3600) return 'just now';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    if (s < 86400 * 30) { var d = Math.floor(s / 86400); return d === 1 ? 'yesterday' : d + ' days ago'; }
    return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function hue(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
  function note(it, i) {
    var who = it.name || 'Someone', place = [it.city, ago(it.at)].filter(Boolean).join(' · ');
    var st = '';
    for (var k = 0; k < it.rating; k++) st += STAR;
    var on = !!liked[it.id];
    return '<article class="vc-card vc-note vc-in ' + esc(it.kind) + '" style="--d:' + Math.min(i, 8) * 70 + 'ms" data-id="' + it.id + '">' +
      '<header><span class="vc-av" style="--h:' + hue(who + it.id) + '">' + esc(who.charAt(0).toUpperCase()) + '</span>' +
      '<span class="vc-who"><b>' + esc(who) + '</b><small>' + esc(place) + '</small></span>' +
      '<span class="vc-badge ' + esc(it.kind) + '">' + esc(LABEL[it.kind] || 'Note') + '</span></header>' +
      (it.kind === 'job' && it.company ? '<p class="vc-hired">' + TROPHY + 'Hired at ' + esc(it.company) + '</p>' : '') +
      (it.kind === 'interview' && it.company ? '<p class="vc-hired" style="color:var(--accent)">Interview with ' + esc(it.company) + '</p>' : '') +
      (st ? '<span class="vc-st" aria-label="' + it.rating + ' out of 5">' + st + '</span>' : '') +
      '<p class="vc-text">' + esc(it.body) + '</p>' +
      '<button type="button" class="vc-like" aria-pressed="' + on + '" aria-label="This helped me">' + HEART +
      '<span class="vc-n"><i>' + it.likes + '</i></span> Helpful</button></article>';
  }
  function visible() {
    return items.filter(function (it) { return filter === 'all' || it.kind === filter || (filter === 'feedback' && it.kind === 'issue'); });
  }
  function draw() {
    var v = visible();
    list.innerHTML = v.slice(0, shown).map(note).join('');
    empty.hidden = items.length > 0;
    tabs.hidden = !items.length;
    if (items.length && !v.length) list.innerHTML = '<p class="vc-quiet">Nothing here yet. Try All.</p>';
    more.hidden = v.length <= shown;
  }
  function counts() {
    tabs.hidden = !items.length;
    var c = { all: items.length, job: 0, interview: 0, feedback: 0 };
    items.forEach(function (it) { if (it.kind === 'job') c.job++; else if (it.kind === 'interview') c.interview++; else c.feedback++; });
    tabs.querySelectorAll('[data-c]').forEach(function (b) { b.textContent = c[b.dataset.c]; });
    placeGliders();
  }
  tabs.addEventListener('click', function (e) {
    var t = e.target.closest('[data-f]'); if (!t || t.dataset.f === filter) return;
    filter = t.dataset.f; shown = 6;
    tabs.querySelectorAll('[data-f]').forEach(function (b) { b.setAttribute('aria-selected', b === t ? 'true' : 'false'); });
    glide(tabs, tGlide, t);
    if (still) { draw(); return; }
    var old = [].slice.call(list.children);
    var gone = old.map(function (el) { return el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate3d(0,8px,0) scale(.98)' }], { duration: 160, easing: 'ease-in', fill: 'forwards' }).finished; });
    Promise.all(gone).then(draw, draw);
  });
  more.addEventListener('click', function () { shown += 6; draw(); });

  list.addEventListener('click', function (e) {
    var b = e.target.closest('.vc-like'); if (!b) return;
    var card = b.closest('[data-id]'), id = card.dataset.id;
    if (liked[id]) return;
    liked[id] = 1; try { localStorage.setItem('nsj-voice-liked', JSON.stringify(liked)); } catch (x) {}
    b.setAttribute('aria-pressed', 'true');
    var it = items.filter(function (x) { return String(x.id) === id; })[0];
    if (it) it.likes++;
    roll(b, it ? it.likes : '');
    if (!still) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); sparks(b); }
    fetch(API + '/' + encodeURIComponent(id) + '/helpful', { method: 'POST' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && typeof d.likes === 'number' && it && d.likes !== it.likes) { it.likes = d.likes; roll(b, d.likes); } })
      .catch(function () {});
  });
  function roll(b, n) {
    var box = b.querySelector('.vc-n'), old = box.querySelector('i');
    if (still) { old.textContent = n; return; }
    var nu = document.createElement('i'); nu.textContent = n; box.appendChild(nu);
    old.style.transform = nu.style.transform = 'translate3d(0,-100%,0)';
    setTimeout(function () { old.remove(); nu.style.transition = 'none'; nu.style.transform = 'none'; }, 460);
  }
  function sparks(b) {
    for (var i = 0; i < 7; i++) {
      var s = document.createElement('i'); s.className = 'vc-spark'; b.appendChild(s);
      var a = (i / 7) * Math.PI * 2, d = 16 + Math.random() * 10;
      s.animate([{ transform: 'translate3d(0,0,0) scale(1)', opacity: 1 }, { transform: 'translate3d(' + Math.cos(a) * d + 'px,' + Math.sin(a) * d + 'px,0) scale(0)', opacity: 0 }],
        { duration: 520, easing: 'cubic-bezier(.2,.8,.3,1)' }).finished.then(function (x) { return function () { x.remove(); }; }(s), function () {});
    }
  }

  function load() {
    fetch(API, { headers: { accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : { items: [] }; })
      .then(function (d) { items = (d && d.items) || []; counts(); draw(); })
      .catch(function () { items = []; counts(); draw(); });
  }
  // Load when the section comes near, not on page open.
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); load(); } }, { rootMargin: '600px 0px' });
    io.observe(root);
  } else load();
})();
