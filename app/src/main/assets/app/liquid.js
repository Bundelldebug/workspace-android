/* Stable GPU Liquid Glass Engine (PG)
 * Uses hardware-accelerated Chromium backdrop-filter + multi-layer specular rim lighting
 * instead of unstable SVG url() backdrop displacement that blurs child text on Windows WebView2. */
(function () {
  'use strict';
  if (window.PG && window.PG.__stable) return;

  function isDark() {
    var d = document.documentElement, b = document.body;
    return d.getAttribute('data-theme') === 'dark' || d.classList.contains('dark') ||
      (b && (b.classList.contains('dark-theme') || b.classList.contains('dark')));
  }

  function applyVars() {
    var d = document.documentElement;
    var t = parseFloat(d.getAttribute('data-glass-t'));
    if (isNaN(t)) t = 0.5;
    t = Math.max(0, Math.min(1, t));
    d.style.setProperty('--lg-alpha', String(0.86 - t * 0.24));
    d.style.setProperty('--lg-blur', Math.round(18 + t * 12) + 'px');
  }

  function surface(el, opts) {
    if (!el || el.nodeType !== 1) return { update: function () {}, destroy: function () {} };
    el.classList.add('pg-surface');
    if (opts && opts.keep) el.classList.add('lg-keep');
    else el.classList.add('lg-glass');
    return {
      update: function () { applyVars(); },
      destroy: function () { el.classList.remove('pg-surface', 'lg-glass', 'lg-keep'); }
    };
  }

  function tabs(bar, opts) {
    if (!bar) return { sync: function () {}, destroy: function () {} };
    bar.classList.add('pg-tabs');
    return { sync: function () {}, destroy: function () { bar.classList.remove('pg-tabs'); } };
  }

  function refresh() { applyVars(); }

  applyVars();
  var mo = new MutationObserver(applyVars);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-glass-t', 'class'] });

  window.PG = {
    __stable: true,
    surface: surface,
    tabs: tabs,
    pill: surface,
    refresh: refresh,
    isDark: isDark,
    destroy: function () {}
  };
})();

/* Liquid Glass Adapter (window.LG)
 * Clean, zero-blur-leak glass tagging for controls, pills, menus, and sheets. */
(function () {
  'use strict';
  if (window.LG && window.LG.__stable) return;

  var cfg = window.LIQUID || {};
  var root = document.documentElement;
  root.classList.remove('lg-off');
  root.classList.add('lg-on');

  function matchAll(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length; i++) {
      try {
        var nodes = document.querySelectorAll(list[i]);
        for (var j = 0; j < nodes.length; j++) out.push(nodes[j]);
      } catch (e) {}
    }
    return out;
  }

  function mark(el, keep) {
    if (!el || el.nodeType !== 1) return;
    if (el.classList.contains('sheet-settings')) return;
    el.classList.add('pg-surface');
    if (keep) el.classList.add('lg-keep');
    else el.classList.add('lg-glass');
  }

  function scan() {
    cfg = window.LIQUID || {};
    var glassSel = ['.rail-pill', '.oneui-pill', '.menu'].concat(cfg.glass || []);
    var keepSel = cfg.keep || [];
    matchAll(glassSel).forEach(function (el) {
      if (!el.classList.contains('lg-keep')) mark(el, false);
    });
    matchAll(keepSel).forEach(function (el) { mark(el, true); });
    document.querySelectorAll('.tab-ind, .pill-ind').forEach(function (ind) {
      ind.classList.add('lg-lens');
    });
  }

  function pop(el) {
    if (!el) return;
    el.classList.remove('lg-pop-in');
    void el.offsetWidth;
    el.classList.add('lg-pop-in');
  }

  var scanTimer = 0;
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = requestAnimationFrame(function () {
      scanTimer = 0;
      scan();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scan, { once: true });
  } else {
    scan();
  }

  var obs = new MutationObserver(function (muts) {
    for (var i = 0; i < muts.length; i++) {
      if (muts[i].addedNodes && muts[i].addedNodes.length) {
        scheduleScan();
        return;
      }
    }
  });
  if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  else document.addEventListener('DOMContentLoaded', function () { obs.observe(document.body, { childList: true, subtree: true }); }, { once: true });

  window.LG = {
    __stable: true,
    scan: scan,
    refresh: function () { if (window.PG) window.PG.refresh(); scan(); },
    pop: pop,
    morph: function (src, target) { pop(target); }
  };
})();
