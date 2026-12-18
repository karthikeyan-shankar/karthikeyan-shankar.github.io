/* WhatsApp channel: the bar at the top (closable) and a small card that slides
 * up once, a few seconds in or after some scrolling. "Not now" hides the card
 * for a week; joining hides the card and the bar for good. Never a full-screen
 * pop-up (search engines rank pages lower on phones for those). */
(function () {
  var bar = document.querySelector('.nsj-wa'), link = document.querySelector('[data-wa]');
  if (!link) return;
  var URL_ = link.href, DAY = 864e5, now = Date.now();
  var get = function (k) { try { return +localStorage.getItem(k) || 0; } catch (e) { return 0; } };
  var set = function (k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} };
  var FOREVER = now + 3650 * DAY;
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var phone = matchMedia('(max-width: 640px)').matches;

  function joined() { set('nsj-wa-off', FOREVER); set('nsj-wa-card', FOREVER); hideCard(); }
  document.addEventListener('click', function (e) { if (e.target.closest('a[href="' + URL_ + '"]')) joined(); });

  /* the bar */
  if (bar) {
    bar.querySelector('.nsj-wa-x').addEventListener('click', function () {
      set('nsj-wa-off', now + 14 * DAY);
      if (still) { bar.remove(); return; }
      bar.style.height = bar.offsetHeight + 'px';
      requestAnimationFrame(function () { bar.classList.add('bye'); bar.style.height = '0px'; });
      setTimeout(function () { bar.remove(); }, 520);
    });
  }

  /* the card */
  if (get('nsj-wa-card') > now) return;
  var theme = document.getElementById('nsj').firstElementChild;
  var card = document.createElement('div');
  card.className = 'wa-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Join our WhatsApp channel');
  card.innerHTML = '<button type="button" class="wa-close" aria-label="Close"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
    '<div class="wa-top"><span class="wa-badge">' + link.querySelector('svg').outerHTML.replace(/width="16" height="16"/, 'width="28" height="28"') + '</span>' +
    '<div><h3>Never miss a job</h3><p>Get each day\'s new tech and non-tech jobs on our WhatsApp channel. It\'s free, and your number stays hidden.</p></div></div>' +
    '<div class="wa-acts"><a class="wa-join" href="' + URL_ + '" target="_blank" rel="noopener">Join channel</a><button type="button" class="wa-later">Not now</button></div>';

  var shown = false, anim = null;
  var spring = (function (response, damping) {
    var w = 2 * Math.PI / response, z = damping, wd = w * Math.sqrt(1 - z * z);
    var x = function (t) { return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t)); };
    var T = 0; for (var t = 0; t < 3; t += 1 / 240) if (Math.abs(1 - x(t)) > 0.002) T = t;
    T += 1 / 60; var n = Math.max(48, Math.round(T * 90)), pts = [];
    for (var k = 0; k <= n; k++) pts.push(+x(T * k / n).toFixed(4));
    pts[n] = 1; return { dur: Math.round(T * 1000), ease: 'linear(' + pts.join(',') + ')' };
  })(0.55, 0.74);
  var LIN = window.CSS && CSS.supports && CSS.supports('transition-timing-function', 'linear(0, 1)');

  function busy() {
    var dz = document.querySelector('.dz');
    var a = document.activeElement;
    return (dz && getComputedStyle(dz).display !== 'none') || (a && /INPUT|TEXTAREA/.test(a.tagName));
  }
  function show() {
    if (shown) return;
    if (busy()) { setTimeout(show, 4000); return; }
    shown = true;
    off();
    theme.appendChild(card);
    card.classList.add('on');
    if (still) { card.style.opacity = 1; card.style.transform = 'none'; return; }
    anim = card.animate([
      { opacity: 0, transform: 'translate3d(0,' + (phone ? 60 : 40) + 'px,0) scale(.96)' },
      { opacity: 1, transform: 'none' }
    ], { duration: spring.dur, easing: LIN ? spring.ease : 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' });
  }
  function hideCard() {
    if (!shown || !card.isConnected) return;
    card.classList.remove('on');
    if (anim) anim.cancel();
    if (still) { card.remove(); return; }
    card.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate3d(0,30px,0) scale(.97)' }],
      { duration: 260, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).finished.then(function () { card.remove(); }, function () { card.remove(); });
  }
  function later() { set('nsj-wa-card', now + 7 * DAY); hideCard(); }
  card.addEventListener('click', function (e) {
    if (e.target.closest('.wa-close') || e.target.closest('.wa-later')) later();
  });
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && shown && card.isConnected && !busy()) later(); });

  // A few seconds in, or once they have scrolled a third of the page.
  var timer = setTimeout(show, 7000);
  function onScroll() {
    var h = document.documentElement.scrollHeight - innerHeight;
    if (h > 0 && scrollY / h > 0.33) show();
  }
  function off() { clearTimeout(timer); removeEventListener('scroll', onScroll); }
  addEventListener('scroll', onScroll, { passive: true });
})();
