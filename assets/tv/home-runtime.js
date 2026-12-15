/* A small runtime for the home page.
 *
 * The page is designed on a canvas whose files use {{holes}}, <sc-for> and
 * <sc-if>, with a Component class whose renderVals() returns every value.
 * This file renders that same template on the build machine (so the jobs are
 * in the HTML that search engines and slow phones get) and, in the browser,
 * keeps it live: clicks call the Component, and only what changed is redrawn.
 *
 * Works in Node and in the browser; it sets globalThis.HomeRuntime. */
(function (root) {
  'use strict';

  const HOLE = /\{\{\s*([\w.$]+)\s*\}\}/g;

  function esc(v) {
    return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function get(scope, path) {
    let v = scope;
    for (const k of path.split('.')) { if (v == null) return undefined; v = v[k]; }
    return v;
  }
  function str(v) {
    if (v == null || typeof v === 'function') return '';
    return String(v);
  }
  function truthy(v) { return !!v && v !== 'false'; }
  function fill(text, scope) { return text.replace(HOLE, (_, p) => esc(str(get(scope, p)))); }

  // Next <sc-for> / <sc-if> at or after `from`, with its matching close tag.
  function nextBlock(tpl, from) {
    const re = /<sc-(for|if)\b([^>]*)>/g;
    re.lastIndex = from;
    const m = re.exec(tpl);
    if (!m) return null;
    const kind = m[1];
    const open = new RegExp('<sc-' + kind + '\\b[^>]*>|</sc-' + kind + '>', 'g');
    open.lastIndex = m.index + m[0].length;
    let depth = 1, t;
    while ((t = open.exec(tpl))) {
      depth += t[0][1] === '/' ? -1 : 1;
      if (!depth) {
        const attrs = {};
        m[2].replace(/([\w-]+)="([^"]*)"/g, (_, k, v) => { attrs[k] = v; });
        const path = (a) => ((attrs[a] || '').match(/\{\{\s*([\w.$]+)\s*\}\}/) || [])[1];
        return { kind, start: m.index, end: t.index + t[0].length, inner: tpl.slice(m.index + m[0].length, t.index),
          list: path('list'), as: attrs.as, value: path('value') };
      }
    }
    throw new Error('Unclosed <sc-' + kind + '> in the home template.');
  }

  const TAG = /<([a-zA-Z][\w-]*)((?:\s+[^\s=>\/]+(?:="[^"]*")?)*)\s*(\/?)>/g;

  // Inside a list item: everything is filled in; clicks get a registry slot.
  function renderInner(tpl, scope, reg, rid) {
    let out = '', at = 0, b;
    while ((b = nextBlock(tpl, at))) {
      out += innerPlain(tpl.slice(at, b.start), scope, reg, rid);
      if (b.kind === 'if') { if (truthy(get(scope, b.value))) out += renderInner(b.inner, scope, reg, rid); }
      else out += renderList(b, scope, reg, rid);
      at = b.end;
    }
    return out + innerPlain(tpl.slice(at), scope, reg, rid);
  }
  function renderList(b, scope, reg, rid) {
    const items = get(scope, b.list) || [];
    let out = '';
    for (const item of items) out += renderInner(b.inner, Object.assign({}, scope, { [b.as]: item }), reg, rid);
    return out;
  }
  function innerPlain(text, scope, reg, rid) {
    const tag = new RegExp(TAG.source, 'g');
    let out = '', last = 0, m;
    while ((m = tag.exec(text))) {
      out += fill(text.slice(last, m.index), scope) + innerTag(m, scope, reg, rid);
      last = m.index + m[0].length;
    }
    return out + fill(text.slice(last), scope);
  }
  function innerTag(m, scope, reg, rid) {
    const [whole, name, attrs, slash] = m;
    {
      if (!attrs) return whole;
      let a = attrs.replace(/\s+hint-[\w-]+="[^"]*"/g, '');
      a = a.replace(/\s+onClick="\{\{\s*([\w.$]+)\s*\}\}"/, (_, p) => {
        const fn = get(scope, p);
        if (!reg || typeof fn !== 'function') return '';
        reg.push(fn);
        return ' data-fn="' + rid + ':' + (reg.length - 1) + '"';
      });
      return '<' + name + fill(a, scope) + (slash ? ' /' : '') + '>';
    }
  }

  // Top level: values that change are marked so the browser can update them in place.
  function renderTop(tpl, vals, regions) {
    let out = '', at = 0, b;
    while ((b = nextBlock(tpl, at))) {
      out += topPlain(tpl.slice(at, b.start), vals);
      const n = regions.length;
      if (b.kind === 'if') {
        regions.push({ kind: 'if', value: b.value });
        out += '<div data-if="' + n + '" style="display:contents"' + (truthy(get(vals, b.value)) ? '' : ' hidden') + '>'
          + renderTop(b.inner, vals, regions) + '</div>';
      } else {
        regions.push({ kind: 'for', list: b.list, as: b.as, inner: b.inner });
        out += '<div data-for="' + n + '" style="display:contents">' + renderList(b, vals, null, n) + '</div>';
      }
      at = b.end;
    }
    return out + topPlain(tpl.slice(at), vals);
  }
  function topPlain(text, vals) {
    let out = '', last = 0, m;
    const tag = new RegExp(TAG.source, 'g');
    while ((m = tag.exec(text))) {
      out += topText(text.slice(last, m.index), vals);
      last = m.index + m[0].length;
      const [, name, attrs = '', slash] = m;
      let a = attrs.replace(/\s+hint-[\w-]+="[^"]*"/g, '');
      a = a.replace(/\s+onClick="\{\{\s*([\w.$]+)\s*\}\}"/, ' data-on="$1"');
      const bind = [];
      a = a.replace(/(\s+)([\w:-]+)="([^"]*\{\{[^"]*)"/g, (_, sp, k, v) => {
        bind.push([k, v]);
        return sp + k + '="' + fill(v, vals) + '"';
      });
      if (bind.length) a += " data-bind='" + JSON.stringify(bind).replace(/&/g, '&amp;').replace(/'/g, '&#39;') + "'";
      out += '<' + name + a + (slash ? ' /' : '') + '>';
    }
    return out + topText(text.slice(last), vals);
  }
  function topText(t, vals) {
    return t.replace(HOLE, (_, p) => '<span data-text="' + p + '">' + esc(str(get(vals, p))) + '</span>');
  }

  /* ── build machine ──────────────────────────────────────────────── */
  function makeBase() {
    return class DCLogic {
      constructor(props) { this.props = props || {}; this.state = {}; }
      setState(p) {
        Object.assign(this.state, typeof p === 'function' ? p(this.state) : p);
        if (this.__apply) this.__apply();
      }
    };
  }
  function serverRender(tpl, Component, props) {
    const comp = new Component(props || {});
    const regions = [];
    const html = renderTop(tpl, comp.renderVals(), regions);
    return { html, regions };
  }

  /* ── browser ────────────────────────────────────────────────────── */
  function mount(el, tpl, Component, props, before) {
    const regions = [];
    renderTop(tpl, {}, regions); // the same walk as the build, to know each region
    const comp = new Component(props || {});
    if (before) before(comp);
    const reg = {}, lastHtml = {};
    let vals = {};
    comp.__apply = function apply() {
      vals = comp.renderVals();
      el.querySelectorAll('[data-bind]').forEach((node) => {
        for (const [k, v] of JSON.parse(node.getAttribute('data-bind'))) {
          const val = v.replace(HOLE, (_, p) => str(get(vals, p)));
          if (node.getAttribute(k) !== val) node.setAttribute(k, val);
        }
      });
      el.querySelectorAll('[data-text]').forEach((node) => {
        const t = str(get(vals, node.getAttribute('data-text')));
        if (node.textContent !== t) node.textContent = t;
      });
      el.querySelectorAll('[data-if]').forEach((node) => {
        node.hidden = !truthy(get(vals, regions[+node.getAttribute('data-if')].value));
      });
      el.querySelectorAll('[data-for]').forEach((node) => {
        const n = +node.getAttribute('data-for');
        const r = regions[n];
        reg[n] = [];
        const html = renderList(r, vals, reg[n], n);
        if (lastHtml[n] !== html) { node.innerHTML = html; lastHtml[n] = html; }
      });
    };
    el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-fn],[data-on]');
      if (!t || !el.contains(t)) return;
      if (t.hasAttribute('data-fn')) {
        const [n, k] = t.getAttribute('data-fn').split(':');
        const fn = reg[n] && reg[n][k];
        if (fn) fn(e);
      } else {
        const fn = get(vals, t.getAttribute('data-on'));
        if (typeof fn === 'function') fn(e);
      }
    });
    comp.__apply();
    if (comp.componentDidMount) comp.componentDidMount();
    return comp;
  }

  root.HomeRuntime = { makeBase, serverRender, mount, esc };
})(typeof window !== 'undefined' ? window : globalThis);
