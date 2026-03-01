// ==UserScript==
// @name         YMS Safe Auto-Click "Refresh data" (No page reload)
// @version      1.0.1-drag
// @match        https://trans-logistics.amazon.com/yms/shipclerk/*
// @match        https://trans-logistics-eu.amazon.com/yms/shipclerk/*
// @grant        GM_addStyle
// @run-at       document-end
// ==/UserScript==

(function () {
  'use strict';

  const ONLY_ON_YARD = true;
  const REFRESH_EVERY_MS = 60 * 1000;
  const BUTTON_TEXT = 'Refresh data';

  // Drag storage key (per domain)
  const POS_KEY = 'YMS_SAFE_REFRESH_PILL_POS_V1';

  // Prevent multiple timers if the SPA re-runs the userscript context
  if (window.__YMS_SAFE_REFRESH_INSTALLED) return;
  window.__YMS_SAFE_REFRESH_INSTALLED = true;

  GM_addStyle(`
    #ymsSafeRefreshPill {
      position: fixed;
      top: 10px;
      right: 10px;
      z-index: 999999;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 7px 10px;
      border-radius: 999px;
      font: 700 12px/1.2 Arial, sans-serif;
      background: rgba(0,0,0,0.72);
      color: #fff;
      border: 1px solid rgba(255,255,255,0.18);
      user-select: none;
      white-space: nowrap;

      /* draggable feel */
      cursor: grab;
    }
    #ymsSafeRefreshPill.dragging { cursor: grabbing; }

    #ymsSafeRefreshDot {
      width: 9px; height: 9px; border-radius: 50%;
      background: #ffe7a3;
      box-shadow: 0 0 0 3px rgba(255,231,163,0.12);
    }
    #ymsSafeRefreshPill.ok  #ymsSafeRefreshDot { background:#b9ffcf; box-shadow: 0 0 0 3px rgba(185,255,207,0.12); }
    #ymsSafeRefreshPill.err #ymsSafeRefreshDot { background:#ffb3b3; box-shadow: 0 0 0 3px rgba(255,179,179,0.12); }

    #ymsSafeRefreshSmall { opacity: 0.85; font-weight: 600; }

    #ymsSafeRefreshToggle {
      margin-left: 8px;
      padding: 3px 8px;
      border-radius: 999px;
      border: 1px solid rgba(255,255,255,0.25);
      background: rgba(255,255,255,0.08);
      color: #fff;
      cursor: pointer;
      font-weight: 800;
      font-size: 11px;
    }
    #ymsSafeRefreshToggle:hover { background: rgba(255,255,255,0.14); }
  `);

  function isYardRoute() {
    return window.location.href.includes('shipclerk/#/yard');
  }

  function safeParse(json) {
    try { return JSON.parse(json); } catch { return null; }
  }

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  // ==========================
  // DRAG + PERSIST POSITION
  // ==========================
  function applySavedPosition(pill) {
    const raw = localStorage.getItem(POS_KEY);
    const pos = safeParse(raw);
    if (!pos || typeof pos.left !== 'number' || typeof pos.top !== 'number') return false;

    // Mark as user-placed so we don't auto-dock
    window.__YMS_PILL_USER_PLACED = true;

    pill.style.position = 'fixed';
    pill.style.left = pos.left + 'px';
    pill.style.top = pos.top + 'px';
    pill.style.right = 'auto';
    pill.style.bottom = 'auto';
    pill.style.marginLeft = '0';
    pill.style.marginRight = '0';
    return true;
  }

  function savePosition(pill) {
    const r = pill.getBoundingClientRect();
    const left = Math.round(r.left);
    const top = Math.round(r.top);
    try {
      localStorage.setItem(POS_KEY, JSON.stringify({ left, top }));
    } catch (_) {}
  }

  function makeDraggable(pill) {
    let dragging = false;
    let startX = 0, startY = 0;
    let startLeft = 0, startTop = 0;

    function pointerDown(e) {
      // Don't start drag when clicking the ON/OFF button
      const target = e.target;
      if (target && (target.id === 'ymsSafeRefreshToggle' || target.closest('#ymsSafeRefreshToggle'))) return;

      // Left mouse only (or touch)
      if (e.type === 'mousedown' && e.button !== 0) return;

      const rect = pill.getBoundingClientRect();
      dragging = true;
      pill.classList.add('dragging');

      // As soon as user drags once, stop docking forever (until they clear localStorage)
      window.__YMS_PILL_USER_PLACED = true;

      // Switch to fixed coords in px
      pill.style.position = 'fixed';
      pill.style.left = rect.left + 'px';
      pill.style.top = rect.top + 'px';
      pill.style.right = 'auto';
      pill.style.bottom = 'auto';
      pill.style.marginLeft = '0';
      pill.style.marginRight = '0';

      startX = (e.touches ? e.touches[0].clientX : e.clientX);
      startY = (e.touches ? e.touches[0].clientY : e.clientY);
      startLeft = rect.left;
      startTop = rect.top;

      e.preventDefault();
    }

    function pointerMove(e) {
      if (!dragging) return;

      const x = (e.touches ? e.touches[0].clientX : e.clientX);
      const y = (e.touches ? e.touches[0].clientY : e.clientY);

      const dx = x - startX;
      const dy = y - startY;

      const newLeft = startLeft + dx;
      const newTop = startTop + dy;

      // Keep it on screen
      const maxLeft = window.innerWidth - pill.offsetWidth - 4;
      const maxTop = window.innerHeight - pill.offsetHeight - 4;

      pill.style.left = clamp(newLeft, 4, maxLeft) + 'px';
      pill.style.top = clamp(newTop, 4, maxTop) + 'px';
      e.preventDefault();
    }

    function pointerUp() {
      if (!dragging) return;
      dragging = false;
      pill.classList.remove('dragging');
      savePosition(pill);
    }

    pill.addEventListener('mousedown', pointerDown, true);
    pill.addEventListener('touchstart', pointerDown, { passive: false });

    window.addEventListener('mousemove', pointerMove, true);
    window.addEventListener('touchmove', pointerMove, { passive: false });

    window.addEventListener('mouseup', pointerUp, true);
    window.addEventListener('touchend', pointerUp, true);
    window.addEventListener('touchcancel', pointerUp, true);
  }

  // -------------------------
  // SAFE DOCKING (LEFT of "Yard Actions")
  // Only if user has NOT placed it manually.
  // -------------------------
  function tryDockPillNextToYardActionsLeft() {
    if (window.__YMS_PILL_USER_PLACED) return false;

    const pill = document.getElementById('ymsSafeRefreshPill');
    if (!pill) return false;

    try {
      const root = document.querySelector('#headerNav') || document;
      const controls = Array.from(root.querySelectorAll('button, a, [role="button"], select'));

      const yardActions =
        controls.find(el => (el.textContent || '').trim() === 'Yard Actions') ||
        controls.find(el => (el.textContent || '').includes('Yard Actions'));

      if (!yardActions) return false;

      yardActions.insertAdjacentElement('beforebegin', pill);

      // Docked look (inline-ish), but still draggable (cursor stays grab)
      pill.style.position = 'relative';
      pill.style.top = '0';
      pill.style.right = '0';
      pill.style.left = 'auto';
      pill.style.bottom = 'auto';
      pill.style.marginRight = '10px';
      pill.style.marginLeft = '0';
      pill.style.zIndex = '999999';

      return true;
    } catch (e) {
      console.warn('Pill docking failed (safe fallback to top-right):', e);
      return false;
    }
  }

  function dockWithRetries() {
    if (window.__YMS_PILL_USER_PLACED) return;
    if (!isYardRoute()) return;

    let attempts = 0;
    const maxAttempts = 12;

    const runner = () => {
      attempts++;
      const ok = tryDockPillNextToYardActionsLeft();
      if (ok || attempts >= maxAttempts) return;
      setTimeout(runner, 700);
    };

    runner();
  }

  function ensurePill() {
    let el = document.getElementById('ymsSafeRefreshPill');
    if (el) return el;

    el = document.createElement('div');
    el.id = 'ymsSafeRefreshPill';
    el.className = 'ok';
    el.innerHTML = `
      <span id="ymsSafeRefreshDot"></span>
      <div>
        <div id="ymsSafeRefreshMain">Auto refresh: armed</div>
        <div id="ymsSafeRefreshSmall">Every 60s • No page reload</div>
      </div>
      <button id="ymsSafeRefreshToggle" type="button" title="Toggle auto refresh">ON</button>
    `;
    document.body.appendChild(el);

    // Enable dragging
    makeDraggable(el);

    // Restore saved position (if any). If present, don't dock.
    applySavedPosition(el);

    const toggle = el.querySelector('#ymsSafeRefreshToggle');
    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      window.__YMS_SAFE_REFRESH_ENABLED = !window.__YMS_SAFE_REFRESH_ENABLED;
      toggle.textContent = window.__YMS_SAFE_REFRESH_ENABLED ? 'ON' : 'OFF';
      setPill(window.__YMS_SAFE_REFRESH_ENABLED ? 'ok' : 'err',
              `Auto refresh: ${window.__YMS_SAFE_REFRESH_ENABLED ? 'enabled' : 'disabled'}`,
              'Every 60s • No page reload');
    });

    // Attempt docking only if user hasn't placed it
    dockWithRetries();

    return el;
  }

  function setPill(state, main, small) {
    const pill = ensurePill();
    pill.classList.remove('ok', 'err');
    pill.classList.add(state);
    const mainEl = document.getElementById('ymsSafeRefreshMain');
    const smallEl = document.getElementById('ymsSafeRefreshSmall');
    if (mainEl) mainEl.textContent = main || '';
    if (smallEl) smallEl.textContent = small || '';
  }

  function norm(s) {
    return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function isVisible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  // IMPORTANT: Only scan buttons/links (NOT div/span)
  function findRefreshButton() {
    const wanted = norm(BUTTON_TEXT);
    const clickables = Array.from(document.querySelectorAll('button, a, [role="button"]'));
    let el = clickables.find(x => isVisible(x) && norm(x.textContent) === wanted);
    if (el) return el;
    el = clickables.find(x => isVisible(x) && norm(x.textContent).includes(wanted));
    return el || null;
  }

  function clickElement(el) {
    if (!el) return false;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    try { el.click(); return true; } catch (_) { return false; }
  }

  function tick() {
    try {
      if (ONLY_ON_YARD && !isYardRoute()) {
        setPill('ok', 'Auto refresh: waiting (not on yard)', 'Go to shipclerk/#/yard');
        return;
      }

      if (window.__YMS_SAFE_REFRESH_ENABLED === false) return;

      const btn = findRefreshButton();
      if (!btn) {
        setPill('err', 'Auto refresh: "Refresh data" not found', 'Button missing / not rendered yet');
        return;
      }

      const ok = clickElement(btn);
      if (!ok) {
        setPill('err', 'Auto refresh: click blocked', 'Button found but could not click');
        return;
      }

      setPill('ok', 'Auto refresh: clicked', 'Last: ' + new Date().toLocaleTimeString());
    } catch (e) {
      console.error('YMS safe refresh error:', e);
      setPill('err', 'Auto refresh: error', 'See console');
    }
  }

  // default enabled
  window.__YMS_SAFE_REFRESH_ENABLED = true;

  // Start
  ensurePill();
  setTimeout(() => {
    tick();
    window.__YMS_SAFE_REFRESH_TIMER = setInterval(tick, REFRESH_EVERY_MS);
  }, 8000);

  // If route changes, run a check (lightweight)
  window.addEventListener('hashchange', () => {
    setTimeout(() => {
      // Only dock if user hasn't placed it
      dockWithRetries();
      tick();
    }, 1200);
  });

})();
// Creator ROBINLJA
