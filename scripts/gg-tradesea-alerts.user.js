// ==UserScript==
// @name         GG TradeSea Alerts (Keltner + LRC)
// @namespace    ggsilkscreen
// @version      1.1.0
// @description  Pushover alert when an MGC or MES candle closes outside the Keltner or crosses the LRC on 30m / 1hr / 2hr, or when TradeSea disconnects. Reads candles only. Never places, changes or cancels orders.
// @match        https://app.tradesea.ai/*
// @noframes
// @run-at       document-idle
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      api.pushover.net
// @connect      hc-ping.com
// @updateURL    https://raw.githubusercontent.com/ggsilkscreen/gg-tampermonkey/main/scripts/gg-tradesea-alerts.user.js
// @downloadURL  https://raw.githubusercontent.com/ggsilkscreen/gg-tampermonkey/main/scripts/gg-tradesea-alerts.user.js
// ==/UserScript==

(function () {
  'use strict';

  // ===== SETTINGS (match the TradeSea chart) =====
  const SYMBOLS = [
    { name: 'MGC', exchange: 'COMEX' },
    { name: 'MES', exchange: 'CME' },
    // { name: 'MNQ', exchange: 'CME' },
  ];
  const KELTNER_LENGTH = 20;
  const KELTNER_MULT = 1;
  const LRC_LENGTHS = [40, 1000];
  const TIMEFRAMES = [
    { min: 30, label: '30m', phone: false }, // default: watched, shown in the panel and CSV, no phone ping
    { min: 60, label: '1hr', phone: true },
    { min: 120, label: '2hr', phone: true },
  ];
  // =====================================================================

  const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const page = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

  // ---------- time helpers (futures session runs 5 PM to 4 PM Chicago time) ----------
  const ctFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function ct(t) {
    const p = {};
    for (const x of ctFmt.formatToParts(t)) p[x.type] = x.value;
    return { day: p.weekday, h: +p.hour, m: +p.minute };
  }
  function marketOpen(t) {
    const c = ct(t);
    if (c.day === 'Sat') return false;
    if (c.day === 'Sun') return c.h >= 17;
    if (c.day === 'Fri') return c.h < 16;
    return c.h !== 16;
  }
  const etTime = (t) => new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }) + ' ET';
  const px = (v) => (v === null || v === undefined ? 'n/a' : v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

  // ---------- indicator math (checked against the chart's own values) ----------
  function ema(a, n) {
    let e = null;
    return a.map((v, i) => {
      if (i < n - 1) return null;
      e = e === null ? a.slice(0, n).reduce((x, y) => x + y, 0) / n : e + (2 / (n + 1)) * (v - e);
      return e;
    });
  }
  function lrcAt(a, n, i) {
    if (i < n - 1) return null;
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    for (let k = 0; k < n; k++) {
      const y = a[i - n + 1 + k];
      sx += k; sy += y; sxy += k * y; sxx += k * k;
    }
    const m = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    return (sy - m * sx) / n + m * (n - 1);
  }
  // TradeSea's chart builds 2hr candles from the 5 PM CT session open, so do the same from 1hr candles.
  function toTwoHour(hours) {
    const out = [];
    for (const b of hours) {
      const k = (ct(b.time).h - 17 + 24) % 24;
      const start = b.time - (k % 2) * HOUR;
      const last = out[out.length - 1];
      if (last && last.time === start) {
        last.high = Math.max(last.high, b.high);
        last.low = Math.min(last.low, b.low);
        last.close = b.close;
      } else out.push({ time: start, open: b.open, high: b.high, low: b.low, close: b.close });
    }
    return out;
  }
  function barEnd(b, min) {
    if (min === 120 && ct(b.time).h === 15) return b.time + HOUR; // last candle of the day is only an hour long
    return b.time + min * MIN;
  }
  function prepare(bars) {
    const close = bars.map((b) => b.close);
    const tr = bars.map((b, i) => (i ? Math.max(b.high - b.low, Math.abs(b.high - bars[i - 1].close), Math.abs(b.low - bars[i - 1].close)) : b.high - b.low));
    return { bars, close, mid: ema(close, KELTNER_LENGTH), rng: ema(tr, KELTNER_LENGTH) };
  }
  // Fires on the candle that makes the move, not on every candle that stays out there.
  function signalAt(p, i) {
    const r = { hits: [], upper: null, lower: null, lrc: {} };
    if (i < KELTNER_LENGTH) return r;
    const c = p.close[i], pc = p.close[i - 1];
    r.upper = p.mid[i] + KELTNER_MULT * p.rng[i];
    r.lower = p.mid[i] - KELTNER_MULT * p.rng[i];
    const pu = p.mid[i - 1] + KELTNER_MULT * p.rng[i - 1], pl = p.mid[i - 1] - KELTNER_MULT * p.rng[i - 1];
    if (c > r.upper && pc <= pu) r.hits.push('above upper Keltner');
    if (c < r.lower && pc >= pl) r.hits.push('below lower Keltner');
    for (const n of LRC_LENGTHS) {
      const x = lrcAt(p.close, n, i), y = lrcAt(p.close, n, i - 1);
      r.lrc[n] = x;
      if (x === null || y === null) continue;
      if (c > x && pc <= y) r.hits.push('above LRC ' + n);
      if (c < x && pc >= y) r.hits.push('below LRC ' + n);
    }
    return r;
  }

  // ---------- reading candles from TradeSea ----------
  function usingDelayedFeed() {
    for (const f of document.querySelectorAll('iframe')) {
      try {
        const api = f.contentWindow.tradingViewApi;
        if (api) return /-Delayed:/.test(api.chart(0).symbol());
      } catch (e) { /* not the chart frame */ }
    }
    throw new Error('chart not loaded');
  }
  function withTimeout(promise, ms, what) {
    return Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error(what + ' timed out')), ms))]);
  }
  function resolve(sym) {
    const feed = page.__hybridDatafeed;
    if (!feed) throw new Error('TradeSea data not found');
    const full = sym.exchange + (usingDelayedFeed() ? '-Delayed:' : ':') + sym.name;
    return withTimeout(new Promise((ok, no) => feed.resolveSymbol(full, ok, (e) => no(new Error(String(e))), {})), 15000, 'symbol');
  }
  // TradeSea sometimes answers the first request for a symbol with nothing, then works, so ask again.
  async function getBars(info, min, days, count) {
    for (let n = 0; n < 2; n++) {
      const b = await requestBars(info, min, days, count);
      if (b.length) return b;
      await new Promise((r) => setTimeout(r, 3000));
    }
    throw new Error('no candles came back');
  }
  function requestBars(info, min, days, count) {
    const to = Math.floor(Date.now() / 1000) + 60;
    return withTimeout(new Promise((ok, no) => page.__hybridDatafeed.getBars(info, String(min),
      { from: to - days * 86400, to, countBack: count, firstDataRequest: false },
      (b) => ok(b.map((x) => ({ time: x.time, open: x.open, high: x.high, low: x.low, close: x.close }))),
      (e) => no(new Error(String(e))))), 30000, min + 'm candles');
  }
  async function loadAll(sym) {
    const info = await resolve(sym);
    const m30 = await getBars(info, 30, 80, 2200);
    const h1 = await getBars(info, 60, 200, 2600);
    return { delay: (info.delay || 0) * 1000, sets: { 30: m30, 60: h1, 120: toTwoHour(h1) } };
  }

  // ---------- settings and Pushover ----------
  const phoneKey = (sym, tf) => 'phone_' + sym.name + '_' + tf.min;
  // MGC falls back to the switch saved by 1.0.1
  const phoneOn = (sym, tf) => GM_getValue(phoneKey(sym, tf), sym.name === 'MGC' ? GM_getValue('phone_' + tf.min, tf.phone) : tf.phone);
  const haveKeys = () => !!(GM_getValue('po_user', '') && GM_getValue('po_token', ''));
  function push(title, message, tries = 3, okText = '') {
    if (!haveKeys()) { setStatus('Needs Pushover keys', 'warn'); return; }
    const retry = () => (tries > 1 ? setTimeout(() => push(title, message, tries - 1, okText), 20000) : setStatus('Pushover failed', 'warn'));
    GM_xmlhttpRequest({
      method: 'POST',
      url: 'https://api.pushover.net/1/messages.json',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: new URLSearchParams({ token: GM_getValue('po_token', ''), user: GM_getValue('po_user', ''), title, message }).toString(),
      onload: (r) => { if (r.status >= 500) retry(); else if (r.status !== 200) setStatus('Pushover rejected the keys', 'warn'); else if (okText) setStatus(okText, 'ok'); },
      onerror: retry,
      ontimeout: retry,
      timeout: 15000,
    });
  }
  // ---------- connection watch (every minute while futures are open) ----------
  const BAD_MINUTES = 3;       // failed reads in a row before the phone gets told
  const QUIET_MINUTES = 15;    // connected, but no new candle on any symbol for this long
  const watch = { bad: 0, firstBad: 0, busy: false };
  const isDown = () => GM_getValue('down_since', 0) > 0;
  // One waiting notice, retried every minute until Pushover takes it. A newer one replaces it.
  function notify(title, message) {
    GM_setValue('notice', { id: Date.now() + Math.random(), title, message });
    sendNotice();
  }
  function sendNotice() {
    const n = GM_getValue('notice', null);
    if (!n || !haveKeys()) return;
    GM_xmlhttpRequest({
      method: 'POST',
      url: 'https://api.pushover.net/1/messages.json',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: new URLSearchParams({ token: GM_getValue('po_token', ''), user: GM_getValue('po_user', ''), title: n.title, message: n.message }).toString(),
      onload: (r) => {
        if (r.status >= 500) return; // try again next minute
        if (r.status !== 200) setStatus('Pushover rejected the keys', 'warn');
        const now = GM_getValue('notice', null);
        if (now && now.id === n.id) GM_setValue('notice', null);
      },
      timeout: 15000,
    });
  }
  // Tells Healthchecks.io this tab is alive. If these stop, Healthchecks sends its own Pushover.
  function checkIn(onOk) {
    const url = GM_getValue('hc_url', '');
    if (!url) return;
    GM_xmlhttpRequest({ method: 'GET', url, timeout: 15000, onload: (r) => { if (onOk) onOk(r.status === 200 && !/not found/i.test(r.responseText || '')); }, onerror: () => onOk && onOk(false), ontimeout: () => onOk && onOk(false) });
  }
  // Start time of the newest candle, from a small request.
  async function newestCandle(sym) {
    const info = await resolve(sym);
    let b = await requestBars(info, 1, 2 / 24, 5);
    if (!b.length) b = await requestBars(info, 30, 4, 5);
    if (!b.length) throw new Error('no candles came back');
    return { time: b[b.length - 1].time, delay: (info.delay || 0) * 1000 };
  }
  async function watchConnection() {
    checkIn();
    sendNotice();
    if (watch.busy || !marketOpen(Date.now())) return;
    watch.busy = true;
    try {
      if (navigator.onLine === false) throw new Error('no internet');
      let newest = 0, lag = 0;
      for (const sym of SYMBOLS) {
        const c = await newestCandle(sym);
        newest = Math.max(newest, c.time);
        lag = Math.max(lag, c.delay);
      }
      watch.bad = 0;
      const now = Date.now(), since = GM_getValue('down_since', 0);
      if (since) {
        GM_setValue('down_since', 0);
        setStatus('Alerts on', 'ok');
        notify('TradeSea is back', `Reading candles again. It was out from ${etTime(since)} to ${etTime(now)}.`);
      }
      const limit = lag + QUIET_MINUTES * MIN;
      if (now - newest <= limit) GM_setValue('quiet', false);
      else if (marketOpen(now - limit) && !GM_getValue('quiet', false)) {
        GM_setValue('quiet', true);
        notify('TradeSea: no new candles', `Connected, but nothing new since ${etTime(newest)}. Normal on a holiday or early close. If not, refresh TradeSea.`);
      }
    } catch (e) {
      if (!watch.bad++) watch.firstBad = Date.now();
      if (watch.bad >= BAD_MINUTES && !isDown()) {
        GM_setValue('down_since', watch.firstBad);
        notify('TradeSea disconnected', `Can't read candles since ${etTime(watch.firstBad)} (${e.message}). Check that TradeSea is open, signed in and on a chart.`);
      }
      if (isDown()) setStatus('Disconnected: ' + e.message, 'warn');
    } finally { watch.busy = false; }
  }

  // ---------- the check ----------
  let delay = 10 * MIN, lastSlot = 0, misses = 0, warned = false, busy = false;
  const recent = [];

  async function checkSymbol(sym, slot) {
    const data = await loadAll(sym);
    delay = data.delay;
    for (const tf of TIMEFRAMES) {
      const bars = data.sets[tf.min];
      let i = bars.length - 1;
      while (i > 0 && barEnd(bars[i], tf.min) > slot) i--;
      const end = barEnd(bars[i], tf.min);
      if (tf.min === 30 && marketOpen(slot - MIN) && end < slot) throw new Error('newest candle not in yet');
      const key = 'last_' + sym.name + '_' + tf.min;
      const seen = GM_getValue(key, 0);
      if (bars[i].time <= seen) continue;
      GM_setValue(key, bars[i].time);
      if (!seen) continue; // first run: start from the next candle
      const s = signalAt(prepare(bars.slice(0, i + 1)), i);
      if (!s.hits.length) continue;
      const title = `${sym.name} ${tf.label} closed ${s.hits.join(' + ')}`;
      const lines = [`Close ${px(bars[i].close)}`, `Keltner ${px(s.lower)} to ${px(s.upper)}`, ...LRC_LENGTHS.map((n) => `LRC ${n}: ${px(s.lrc[n])}`), `Candle closed ${etTime(end)}`];
      if (delay) lines.push(`Delayed feed: price is ${Math.round(delay / MIN)} min old`);
      recent.unshift(`${etTime(end)}  ${title}`);
      recent.length = Math.min(recent.length, 8);
      if (phoneOn(sym, tf)) push(title, lines.join('\n'));
    }
  }
  async function check(slot) {
    const problems = [];
    for (const sym of SYMBOLS) {
      try { await checkSymbol(sym, slot); } catch (e) { problems.push(sym.name + ': ' + e.message); } // one failing must not block the other
    }
    if (problems.length) throw new Error(problems.join(', '));
  }
  async function tick() {
    if (busy) return;
    const slot = Math.floor((Date.now() - delay - 2 * MIN) / (30 * MIN)) * 30 * MIN;
    if (slot === lastSlot) return;
    busy = true;
    try {
      await check(slot);
      lastSlot = slot;
      misses = 0;
      warned = false;
      setStatus(haveKeys() ? 'Alerts on' : 'Needs Pushover keys', haveKeys() ? 'ok' : 'warn');
    } catch (e) {
      misses++;
      setStatus('Retrying: ' + e.message, 'warn');
      if (misses >= 10) {
        if (!warned && marketOpen(slot - MIN) && !isDown() && !GM_getValue('quiet', false)) { // the connection watch already covers those
          warned = true;
          push('TradeSea alerts are NOT working', `Can't read candles (${e.message}). Check that TradeSea is open and signed in.`);
        }
        lastSlot = slot; // give up on this candle, try again at the next one
        misses = 0;
      }
    } finally { busy = false; render(); }
  }

  // ---------- CSV of every past signal and what price did next ----------
  async function downloadCsv() {
    setStatus('Building CSV...', 'ok');
    try {
      const rows = [['Symbol', 'Timeframe', 'Candle closed (ET)', 'Signal', 'Direction', 'Close', 'Move after 1 candle', 'Move after 3', 'Move after 6', 'Best within 6', 'Worst within 6']];
      for (const sym of SYMBOLS) {
        const data = await loadAll(sym);
        const from = Math.max(data.sets[30][0].time + 41 * 30 * MIN, Date.now() - 60 * DAY);
        for (const tf of TIMEFRAMES) {
          const bars = data.sets[tf.min], p = prepare(bars);
          for (let i = 1; i < bars.length; i++) {
            if (bars[i].time < from || barEnd(bars[i], tf.min) > Date.now() - data.delay) continue;
            for (const hit of signalAt(p, i).hits) {
              const d = hit.startsWith('above') ? 1 : -1, c = bars[i].close;
              const mv = (n) => (bars[i + n] ? (d * (bars[i + n].close - c)).toFixed(1) : '');
              const next = bars.slice(i + 1, i + 7);
              const fav = next.length === 6 ? Math.max(...next.map((b) => (d > 0 ? b.high - c : c - b.low))).toFixed(1) : '';
              const adv = next.length === 6 ? Math.min(...next.map((b) => (d > 0 ? b.low - c : c - b.high))).toFixed(1) : '';
              rows.push([sym.name, tf.label, new Date(barEnd(bars[i], tf.min)).toLocaleString('en-US', { timeZone: 'America/New_York' }).replace(',', ''), hit, d > 0 ? 'Up' : 'Down', c, mv(1), mv(3), mv(6), fav, adv]);
            }
          }
        }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' }));
      a.download = 'tradesea-signals.csv';
      a.click();
      setStatus('Alerts on', 'ok');
      return rows;
    } catch (e) { setStatus('CSV failed: ' + e.message, 'warn'); }
  }

  // ---------- small status button + panel ----------
  const el = (tag, css, text) => { const n = document.createElement(tag); n.style.cssText = css; if (text) n.textContent = text; return n; };
  const box = el('div', 'position:fixed;top:10px;left:61%;z-index:99999;font:12px/1.5 system-ui,sans-serif;color:#e6e6e6');
  const pill = el('button', 'background:#16181b;border:1px solid #444;border-radius:14px;padding:4px 12px;color:inherit;font:inherit;cursor:pointer', 'Alerts starting...');
  const wrap = el('div', 'display:none;margin-top:6px;width:300px;background:#16181b;border:1px solid #444;border-radius:8px;padding:12px');
  const panel = el('div', '');
  // The key boxes live in their own frame so typing or pasting can't reach TradeSea's trading hotkeys.
  const keyFrame = el('iframe', 'display:none;width:100%;height:225px;border:0;margin-top:10px;color-scheme:dark');
  wrap.append(panel, keyFrame);
  box.append(pill, wrap);
  let status = ['Alerts starting...', 'ok'];
  function setStatus(text, kind) {
    status = [text, kind];
    pill.textContent = text;
    pill.style.borderColor = kind === 'ok' ? '#1f9d78' : '#e0a030';
  }
  function button(text, fn) {
    const b = el('button', 'margin:8px 6px 0 0;background:#25282d;border:1px solid #555;border-radius:6px;padding:4px 10px;color:inherit;font:inherit;cursor:pointer', text);
    b.onclick = fn;
    return b;
  }
  const sendTest = () => push('TradeSea Alerts', 'Test: your phone is hooked up.', 3, 'Test sent, check your phone');
  function buildKeyBoxes() {
    const d = keyFrame.contentDocument;
    if (!d || !d.body || d.body.childNodes.length) return;
    const mk = (tag, css, text) => { const n = d.createElement(tag); n.style.cssText = css; if (text) n.textContent = text; return n; };
    d.body.style.cssText = 'margin:0;background:#16181b;color:#e6e6e6;font:12px/1.5 system-ui,sans-serif';
    const field = (label, store, wrongStart, wrongText) => {
      const input = mk('input', 'box-sizing:border-box;width:100%;background:#25282d;border:1px solid #555;border-radius:6px;padding:5px 8px;color:inherit;font:inherit');
      const note = mk('div', 'margin-bottom:6px;color:#aaa', GM_getValue(store, '') ? 'Saved. Paste a new one to change it.' : 'Not set yet');
      input.type = 'password';
      input.autocomplete = 'off';
      input.placeholder = 'Paste here, saves by itself';
      input.setAttribute('aria-label', label);
      input.oninput = () => {
        const v = input.value.trim();
        const say = (t, c) => { note.textContent = t; note.style.color = c; };
        if (!v) return;
        if (!/^[A-Za-z0-9]{30}$/.test(v)) return say('Not saved: keys are 30 letters and numbers, this is ' + v.length, '#e0a030');
        if (v[0].toLowerCase() === wrongStart) return say(wrongText, '#e0a030');
        GM_setValue(store, v);
        input.value = '';
        say('Saved', '#3ccf9f');
        if (haveKeys()) sendTest(); else setStatus('One key saved, one to go', 'warn');
      };
      d.body.append(mk('div', 'font-weight:600', label), input, note);
    };
    const hc = () => {
      const input = mk('input', 'box-sizing:border-box;width:100%;background:#25282d;border:1px solid #555;border-radius:6px;padding:5px 8px;color:inherit;font:inherit');
      const note = mk('div', 'color:#aaa', GM_getValue('hc_url', '') ? 'Saved. Paste a new one to change it.' : 'Optional: warns you if this computer or tab goes off');
      input.autocomplete = 'off';
      input.placeholder = 'https://hc-ping.com/...';
      input.setAttribute('aria-label', 'Healthchecks link');
      input.oninput = () => {
        const v = input.value.trim();
        const say = (t, c) => { note.textContent = t; note.style.color = c; };
        if (!v) return;
        if (!/^https:\/\/hc-ping\.com\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)) return say('Not saved: copy the whole hc-ping.com link', '#e0a030');
        GM_setValue('hc_url', v);
        input.value = '';
        say('Saved, checking...', '#3ccf9f');
        checkIn((ok) => say(ok ? 'Saved and working' : "Saved, but Healthchecks didn't answer. Check the link.", ok ? '#3ccf9f' : '#e0a030'));
      };
      d.body.append(mk('div', 'font-weight:600', 'Healthchecks link'), input, note);
    };
    field('User key (starts with u)', 'po_user', 'a', 'Not saved: that looks like the app token');
    field('App token (starts with a)', 'po_token', 'u', 'Not saved: that looks like the user key');
    hc();
  }
  function toggleKeys(show) {
    keyFrame.style.display = show ? 'block' : 'none';
    if (show) buildKeyBoxes();
  }
  function render() {
    panel.replaceChildren(el('div', 'font-weight:600;margin-bottom:4px', 'Send to my phone'));
    for (const sym of SYMBOLS) {
      const row = el('div', 'display:flex;gap:14px;align-items:center');
      row.append(el('span', 'width:36px', sym.name));
      for (const tf of TIMEFRAMES) {
        const lab = el('label', 'cursor:pointer'), cb = el('input', 'margin-right:5px;vertical-align:middle');
        cb.type = 'checkbox';
        cb.checked = phoneOn(sym, tf);
        cb.onchange = () => { GM_setValue(phoneKey(sym, tf), cb.checked); cb.blur(); };
        lab.append(cb, document.createTextNode(tf.label));
        row.append(lab);
      }
      panel.append(row);
    }
    panel.append(button('Phone setup', () => toggleKeys(keyFrame.style.display === 'none')), button('Send test', sendTest), button('Download CSV', downloadCsv));
    panel.append(el('div', 'font-weight:600;margin:10px 0 2px', 'Latest signals'));
    for (const r of recent.length ? recent : ['None yet since this page was opened']) panel.append(el('div', 'color:#aaa', r));
  }
  const openPanel = (open) => { wrap.style.display = open ? 'block' : 'none'; if (open && !haveKeys()) toggleKeys(true); };
  pill.onclick = () => { openPanel(wrap.style.display === 'none'); pill.blur(); };

  document.body.append(box);
  render();
  GM_registerMenuCommand('Set Pushover keys', () => { openPanel(true); toggleKeys(true); });
  GM_registerMenuCommand('Download signals CSV', downloadCsv);
  setTimeout(tick, 15000 + Math.random() * 5000);
  setInterval(tick, MIN);
  setTimeout(watchConnection, 40000);
  setInterval(watchConnection, MIN);

  if (page.__GG_ALERTS_TEST) page.__GG_ALERTS_TEST({ check, downloadCsv, signalAt, prepare, toTwoHour, loadAll, marketOpen, barEnd, watchConnection, checkIn });
})();
