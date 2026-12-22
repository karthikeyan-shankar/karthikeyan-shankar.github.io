/* Job details on the home page: tap a card (or its Details pill) and the card
 * grows into a panel, Dynamic Island style. The shape itself springs (its real
 * size and corner radius, never a stretched picture) and the details come into
 * focus inside it. Phones get the same spring without the costly blurs. */
(function () {
  var host = document.getElementById('nsj'), data = document.getElementById('nsj-data');
  if (!host || !data) return;
  var JOBS = JSON.parse(data.textContent);
  var theme = host.firstElementChild;                  // carries the colour variables
  var phoneQ = matchMedia('(max-width: 640px)'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  var scrim = document.createElement('div'); scrim.className = 'dz-scrim';
  var dz = document.createElement('div'); dz.className = 'dz'; dz.setAttribute('role', 'dialog'); dz.setAttribute('aria-modal', 'true'); dz.setAttribute('aria-label', 'Job details');
  dz.innerHTML = '<div class="bx-c dz-from" aria-hidden="true"></div><div class="dz-in"></div>';
  theme.appendChild(scrim); theme.appendChild(dz);
  var zin = dz.querySelector('.dz-in'), zf = dz.querySelector('.dz-from');

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ARROW = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';
  var PLAY = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
  var SHARE = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v13M7 8l5-5 5 5M5 14v5h14v-5"/></svg>';
  var CHECK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';
  var X = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  var site = function (j) { var h = (j.host || '').replace(/^www\./, ''); return h && h.length <= 18 ? h : j.co + ' careers'; };
  var city = function (j) { return (j.city && j.city !== 'Outside TN' ? j.city : (j.place || '').split(/[,(]/)[0].trim()) || ''; };
  function html(j) {
    var kc = j.kind === 'Tech' ? '' : 'non';
    var ref = j.jobId || j.ref || '';
    var logo = j.logo ? '<img src="' + esc(j.logo) + '" alt="">' : esc(j.co.length <= 3 ? j.co : j.co.charAt(0));
    var apply = j.link
      ? '<a class="dz-apply" href="' + esc(j.link) + '" target="_blank" rel="noopener">Apply on ' + esc(site(j)) + ' ' + ARROW + '</a>'
      : '<span class="dz-apply find">Search ' + esc(ref || j.role) + ' on the ' + esc(j.co) + ' careers site</span>';
    return '<button type="button" class="dz-x" data-dz-close aria-label="Close">' + X + '</button>' +
      '<div class="dz-head"><span class="dz-logo">' + logo + '</span><div><span class="bx-mono">' + esc(j.co) + (city(j) ? ' · ' + esc(city(j)) : '') + '</span><h3 class="dz-role">' + esc(j.role) + '</h3></div></div>' +
      '<div class="dz-chips"><span class="dz-chip ' + kc + '"><i></i>' + esc(j.kind) + '</span>' + (j.batch ? '<span class="dz-chip" style="background:rgba(249,185,6,.16);color:#9A6B00">' + esc(j.batch) + ' batch</span>' : '') + '<span class="dz-chip g">Posted ' + esc(j.date) + '</span></div>' +
      '<div class="dz-facts">' +
        (j.about ? '<div class="dz-fact"><small>About</small><b>' + esc(j.about) + '</b></div>' : '') +
        '<div class="dz-fact"><small>Location</small><b>' + esc(j.place || 'Not listed') + '</b></div>' +
        '<div class="dz-fact"><small>' + (ref ? 'Job ID' : 'Posted') + '</small><b>' + esc(ref || j.date) + '</b></div>' +
      '</div>' +
      (j.who ? '<div class="dz-who"><small>Who can apply</small><p>' + esc(j.who) + '</p>' + (j.note ? '<p>' + esc(j.note) + '</p>' : '') + '</div>' : '') +
      '<div class="dz-acts">' + apply + '<div class="dz-sub">' +
        (j.video ? '<a href="' + esc(j.video) + '" target="_blank" rel="noopener">' + PLAY + ' Our video</a>' : '') +
        (j.reel ? '<a href="' + esc(j.reel) + '" target="_blank" rel="noopener">' + PLAY + ' Our Reel</a>' : '') +
        '<button type="button" data-dz-share>' + SHARE + ' Share</button></div></div>' +
      '<p class="dz-trust">' + CHECK + '<span>' + (/naukri\.com/.test(j.link || '') ? 'Listed on Naukri. You apply on Naukri' : 'Checked by hand on ' + esc(j.link ? site(j) : 'the company careers site') + '. You apply on the company\'s own page') + '. Never pay anyone to apply.</span></p>';
  }

  /* A spring as a CSS easing curve (response = seconds per swing, damping < 1 bounces). */
  function spring(response, damping) {
    var w = 2 * Math.PI / response, z = damping, wd = w * Math.sqrt(1 - z * z);
    var x = function (t) { return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t)); };
    var T = 0; for (var t = 0; t < 3; t += 1 / 240) if (Math.abs(1 - x(t)) > 0.002) T = t;
    T += 1 / 60; var n = Math.max(48, Math.round(T * 90)), pts = [];
    for (var k = 0; k <= n; k++) pts.push(+x(T * k / n).toFixed(4));
    pts[n] = 1; return { dur: Math.round(T * 1000), ease: 'linear(' + pts.join(',') + ')' };
  }
  var LIN = window.CSS && CSS.supports && CSS.supports('transition-timing-function', 'linear(0, 1)');
  var OPEN = spring(0.5, 0.72), SHUT = spring(0.42, 0.9);
  var ez = function (sp) { return LIN ? sp.ease : 'cubic-bezier(.32,.72,0,1)'; };
  var box = function (r, rad) { return { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: rad + 'px' }; };
  var cancel = function () { [dz, zin, zf].forEach(function (el) { el.getAnimations().forEach(function (a) { a.cancel(); }); }); };
  var cur = null, tok = 0, lastFocus = null;

  function open(card) {
    var j = JOBS[+card.getAttribute('data-k')]; if (!j) return;
    if (cur) reset(cur);
    var t = ++tok, phone = phoneQ.matches, pad = phone ? 10 : 24;
    lastFocus = document.activeElement;
    zin.innerHTML = html(j);
    var W = Math.min(640, innerWidth - pad * 2);
    dz.style.display = 'block'; zin.style.width = W + 'px'; zin.style.height = '';
    var H = Math.min(Math.ceil(zin.getBoundingClientRect().height) + 1, innerHeight - pad * 2);
    zin.style.height = H + 'px'; zin.scrollTop = 0;
    var to = { left: (innerWidth - W) / 2, top: phone ? innerHeight - H - pad : (innerHeight - H) / 2, width: W, height: H };
    var s = card.getBoundingClientRect(), rCard = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 34, rTo = phone ? 32 : 36;
    zf.innerHTML = card.innerHTML;
    zf.style.width = s.width + 'px'; zf.style.height = s.height + 'px';
    zf.style.marginLeft = -s.width / 2 + 'px'; zf.style.marginTop = -s.height / 2 + 'px';
    card.style.visibility = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    scrim.classList.add('on');
    cancel();
    cur = { card: card, rCard: rCard, tok: t };
    if (still) { Object.assign(dz.style, box(to, rTo)); zf.style.opacity = 0; }
    else {
      dz.animate([box(s, rCard), box(to, rTo)], { duration: OPEN.dur, easing: ez(OPEN), fill: 'forwards' });
      zf.animate(phone ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(8px)' }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
      zin.animate(phone
        ? [{ opacity: 0, transform: 'translate3d(0,14px,0) scale(.97)' }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 0, filter: 'blur(12px)', transform: 'scale(.94)' }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }],
        { duration: phone ? 380 : 440, delay: 60, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'both' });
    }
    setTimeout(function () { if (t === tok) { var x = zin.querySelector('.dz-x'); if (x) x.focus({ preventScroll: true }); } }, 120);
  }
  function close() {
    if (!cur) return;
    var c = cur, t = ++tok, phone = phoneQ.matches;
    cur = null;
    var now = dz.getBoundingClientRect(), rNow = parseFloat(getComputedStyle(dz).borderTopLeftRadius) || 34;
    var op = getComputedStyle(zin).opacity, s = c.card.getBoundingClientRect();
    cancel();
    scrim.classList.remove('on');
    if (still) { reset(c); return; }
    var a = dz.animate([box(now, rNow), box(s, c.rCard)], { duration: SHUT.dur, easing: ez(SHUT), fill: 'forwards' });
    zin.animate(phone
      ? [{ opacity: op, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }]
      : [{ opacity: op, filter: 'blur(0px)', transform: 'none' }, { opacity: 0, filter: 'blur(10px)', transform: 'scale(.96)' }],
      { duration: 170, easing: 'ease-in', fill: 'forwards' });
    zf.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 80, easing: 'ease-out', fill: 'both' });
    a.finished.then(function () { if (t === tok) reset(c); }, function () {});
  }
  function reset(c) {
    cancel();
    dz.style.display = 'none'; c.card.style.visibility = ''; document.documentElement.style.overflow = '';
    if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (e) {}
  }

  host.addEventListener('click', function (e) {
    var t = e.target;
    if (t.closest('.dz')) {
      if (t.closest('[data-dz-close]')) { close(); return; }
      var sh = t.closest('[data-dz-share]');
      if (sh) {
        var url = location.origin + '/#today', j = cur && JOBS[+cur.card.getAttribute('data-k')];
        var text = j ? j.role + ' at ' + j.co + (j.link ? ' — ' + j.link : '') : '';
        if (navigator.share) navigator.share({ title: 'Nextstep4u Jobs', text: text, url: url }).catch(function () {});
        else if (navigator.clipboard) navigator.clipboard.writeText(text + '\n' + url).then(function () {
          sh.innerHTML = CHECK + ' Copied'; setTimeout(function () { sh.innerHTML = SHARE + ' Share'; }, 1600);
        }, function () {});
      }
      return;
    }
    if (t.closest('.dz-scrim')) { close(); return; }
    var card = t.closest('.bx-c[data-k]');
    if (!card || t.closest('a[href]') || t.closest('.bx-go')) return;
    e.preventDefault();
    open(card);
  });
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && cur) close(); });
  var lastW = innerWidth;
  addEventListener('resize', function () {
    if (innerWidth === lastW) return;           // phones fire resize when the address bar slides
    lastW = innerWidth;
    if (cur) { var c = cur; cur = null; scrim.classList.remove('on'); reset(c); }
  }, { passive: true });
})();
