// ==UserScript==
// @name         Teesom Copy Buttons (Design Number + Email) V9.23
// @namespace    https://app.teesom.com/
// @version      1.7.1
// @description  Copy icons for design numbers and emails, plus order-page helpers: customer balance next to the customer name, $0 garment cost alert, due date check before Convert to Invoice, Duplicate switches the new order to your name, traveler Ordered checkmarks + catalog tags + vendor/Vendor Ref line, the G&G box label that prints turned on 4x6, automatic stock check on quotes (green check / red X by each quantity), drag-to-reorder lines with a 6-dot handle that saves instantly, and art window Upload Zoomed / Upload Placement boxes (first two uploads auto-pinned Zoomed then Placement, one-click swap button), and a quick-delete ✕ left of each line item's checkbox.
// @author       Ross
// @match        https://app.teesom.com/*
// @match        https://v.teesom.com/PrintSimpleBoxLabel/*
// @grant        GM_setClipboard
// @grant        unsafeWindow
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/ggsilkscreen/gg-tampermonkey/main/scripts/teesom-copy-buttons.user.js
// @downloadURL  https://raw.githubusercontent.com/ggsilkscreen/gg-tampermonkey/main/scripts/teesom-copy-buttons.user.js
// ==/UserScript==

(function () {
    'use strict';
    if (location.hostname !== 'app.teesom.com') return;

    // Each target: a CSS selector for the element to copy, a label for the
    // button tooltip, and (optionally) how to pull the text to copy out of
    // the matched element — defaults to its trimmed textContent.
    const TARGETS = [
        {
            // Design-number links on the order page, e.g.:
            // <a class="btndupadmineditart btneditartact cp" title="Design Number - Click to Edit Art">SCR-BLA0003-16351</a>
            selector: 'a.btndupadmineditart',
            label: 'Copy design number'
        },
        {
            // Email addresses shown via the "mail me" span, e.g.:
            // <span class="jcwmailme">Jenny@lobstertrap.net</span>
            selector: 'span.jcwmailme',
            label: 'Copy email address'
        }
    ];

    const PROCESSED_ATTR = 'data-copybtn-added';

    const COPY_ICON = `
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
        </svg>`;

    const CHECK_ICON = `
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5"
             stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
        </svg>`;

    function fallbackCopy(text, done) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) { /* ignore */ }
        document.body.removeChild(ta);
        done();
    }

    function copyText(text, btn) {
        const done = () => {
            btn.innerHTML = CHECK_ICON;
            btn.style.color = '#2ecc71';
            setTimeout(() => {
                btn.innerHTML = COPY_ICON;
                btn.style.color = '';
            }, 1000);
        };

        if (typeof GM_setClipboard === 'function') {
            GM_setClipboard(text, 'text');
            done();
            return;
        }

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
        } else {
            fallbackCopy(text, done);
        }
    }

    function makeCopyButton(getText, label) {
        const btn = document.createElement('span');
        btn.innerHTML = COPY_ICON;
        btn.title = label;
        btn.style.cssText = [
            'display:inline-flex',
            'align-items:center',
            'justify-content:center',
            'cursor:pointer',
            'color:#888',
            'margin-right:4px',
            'vertical-align:middle',
            'transition:color .15s'
        ].join(';');

        btn.addEventListener('mouseenter', () => { btn.style.color = '#3498db'; });
        btn.addEventListener('mouseleave', () => { btn.style.color = ''; });

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            copyText(getText(), btn);
        });

        return btn;
    }

    function addCopyButtons() {
        TARGETS.forEach(({ selector, label }) => {
            document.querySelectorAll(selector).forEach((el) => {
                if (el.hasAttribute(PROCESSED_ATTR)) return;
                el.setAttribute(PROCESSED_ATTR, '1');

                const btn = makeCopyButton(() => el.textContent.trim(), label);
                el.parentNode.insertBefore(btn, el);
            });
        });
    }

    // Run once for whatever is already on the page...
    addCopyButtons();

    // ...and keep watching, since content on Teesom pages is often loaded
    // or reloaded via AJAX after the initial page load.
    const observer = new MutationObserver(() => addCopyButtons());
    observer.observe(document.body, { childList: true, subtree: true });
})();

/* =====================================================================
 * ORDER PAGE HELPERS (orderentry.asp only)
 *  1. Customer account balance next to the customer name (same badge as the payment script)
 *  2. $0 garment COST alert (catalog pricing not synced)
 *  3. Due date check before "Convert to Invoice"
 *  4. "Duplicate" switches the new order's Sales Rep to you
 * ===================================================================== */
(function () {
    'use strict';
    if (!/\/saiw\/orderentry\.asp/i.test(location.pathname)) return;

    const W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
    const $ = () => W.jQuery;
    const orderId = () => W._orderid || document.body.getAttribute('doidbid') || '';
    const money = (n) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const num = (t) => parseFloat(String(t || '').replace(/[^0-9.\-]/g, '')) || 0;

    // ---------- shared styles + toast ----------
    const css = document.createElement('style');
    css.textContent = `
      .ggpay-custbal{display:inline-block;margin-left:10px;padding:2px 9px;border-radius:10px;font:bold 12px/18px Arial;vertical-align:middle;text-decoration:none!important;white-space:nowrap;cursor:pointer}
      .ggpay-custbal.loading{background:#e4e8ee;color:#555}.ggpay-custbal.zero{background:#e4e8ee;color:#333}
      .ggpay-custbal.owes{background:#fff1d6;color:#8a5300;border:1px solid #f0c36d}
      .ggpay-custbal.pastdue{background:#d9232e;color:#fff}.ggpay-custbal.credit{background:#1f7a3a;color:#fff}
      .ggpay-custbal.err{background:#e4e8ee;color:#999}
      .gg-zero-cost{display:inline-block;margin-left:5px;padding:1px 6px;border-radius:3px;background:#FBEAE8;border:1px solid #E8A39C;color:#C0392B;font:700 11px Arial,sans-serif;vertical-align:middle;cursor:help;white-space:nowrap}
      .gg-zero-cost-box{background:#FBEAE8 !important;border-color:#E8A39C !important;color:#C0392B !important}
      #gg-toast{position:fixed;right:16px;bottom:16px;z-index:99999;max-width:340px;padding:10px 14px;border-radius:8px;background:#163C5C;color:#fff;font:13px/1.4 Arial,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25)}
      #gg-toast a{color:#9fd3ff;cursor:pointer;text-decoration:underline;margin-left:6px}
      #gg-modal-bg{position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center}
      #gg-modal{background:#fff;border-radius:10px;padding:20px 22px;width:340px;max-width:92vw;font:14px Arial,sans-serif;color:#1B2733;box-shadow:0 10px 30px rgba(0,0,0,.3)}
      #gg-modal h3{margin:0 0 6px;font-size:17px;color:#163C5C}#gg-modal p{margin:0 0 12px;color:#55636F}
      #gg-modal input[type=date],#gg-modal select{width:100%;box-sizing:border-box;padding:8px;font-size:14px;border:1px solid #D7DCE1;border-radius:6px;margin-bottom:10px}
      #gg-modal .row{display:flex;gap:8px;justify-content:flex-end;margin-top:6px}
      #gg-modal button{padding:8px 14px;border-radius:6px;border:0;font:700 13px Arial,sans-serif;cursor:pointer}
      #gg-modal .ok{background:#2FA84F;color:#fff}#gg-modal .skip{background:#E4EEF8;color:#163C5C}#gg-modal .cancel{background:transparent;color:#55636F}`;
    document.head.appendChild(css);

    function toast(html, ms) {
        let t = document.getElementById('gg-toast');
        if (!t) { t = document.createElement('div'); t.id = 'gg-toast'; document.body.appendChild(t); }
        t.innerHTML = html;
        clearTimeout(t._h);
        t._h = setTimeout(() => t.remove(), ms || 6000);
        return t;
    }

    function modal(innerHtml) {
        const bg = document.createElement('div');
        bg.id = 'gg-modal-bg';
        bg.innerHTML = '<div id="gg-modal">' + innerHtml + '</div>';
        document.body.appendChild(bg);
        return bg;
    }

    // ---------- 1. Customer account balance (next to the customer name) ----------
    // Same badge and same lookups as the payment script (Teesom's Customer Account page).
    const r2 = (n) => Math.round(Number(n) * 100) / 100;
    const money2 = (n) => (n < 0 ? '-$' : '$') + Math.abs(Number(n)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const postGet = (data) => new Promise((resolve, reject) => {
        if (!$()) return reject(new Error('jQuery not ready'));
        $().post('adm_getdata.asp', data).done((d) => resolve(String(d))).fail(() => reject(new Error('request failed')));
    });
    function customerId() {
        const a = document.getElementById('orderentrycompanyname');
        try { return a ? new URL(a.getAttribute('href'), location.href).searchParams.get('cid') : null; } catch (e) { return null; }
    }
    async function fetchCustomerBalance(cid) {
        const [info, open] = await Promise.all([
            postGet({ ajxaction: 'getcompanyinfocustomerviewlist', dbid: cid }),
            postGet({ ajxaction: 'getcustomerpostlistviewcustomer', dbid: cid, dtfrm: '', dtto: '', fltr: 'open', srt: '', exportlist: '' }),
        ]);
        const doc = new DOMParser().parseFromString(info, 'text/html');
        const lab = (title) => { const e = [...doc.querySelectorAll('.label-balance')].find((x) => x.title === title); return e ? num(e.textContent) : null; };
        const res = { open: lab('Open Balance'), wip: lab('Work In Progress'), pastDue: lab('Past Due'), owed: 0, credit: 0, invoices: [], credits: [] };
        const odoc = new DOMParser().parseFromString(open, 'text/html');
        for (const row of odoc.querySelectorAll('.jcwtblrow')) {
            const cellEls = [...row.querySelectorAll(':scope > .jcwcol')];
            const cells = cellEls.map((c) => c.textContent.replace(/\s+/g, ' ').trim());
            const unappliedCell = cells.find((c) => /^Unapplied Amount/i.test(c));
            if (!unappliedCell) continue;
            const amt = num(unappliedCell.replace(/^Unapplied Amount/i, ''));
            if (!(Math.abs(amt) >= 0.01)) continue;
            const refIdx = cells.findIndex((c) => /^(Invoice|Payment|Credit|Refund|Journal)\b/i.test(c));
            if (refIdx < 0) continue;
            const type = (cells[refIdx].match(/^\w+/) || [''])[0].toLowerCase();
            const label = ((cellEls[refIdx].querySelector('span') || {}).textContent || cells[refIdx]).replace(/\s+/g, ' ').trim();
            if (type === 'invoice') { res.owed += amt; res.invoices.push(label + ': ' + money2(amt)); }
            else if (type === 'payment' || type === 'credit') { res.credit += Math.abs(amt); res.credits.push(label + ': ' + money2(Math.abs(amt))); }
        }
        res.owed = r2(res.owed); res.credit = r2(res.credit);
        return res;
    }
    let balCid = null, balBusy = false;
    async function renderCustomerBalance(force) {
        const a = document.getElementById('orderentrycompanyname');
        const cid = customerId();
        if (!a || !cid || balBusy || !$()) return;
        let badge = document.getElementById('ggpay-custbal');
        if (badge && !badge.dataset.ggcopy) return;            // the payment script already shows it
        if (!force && cid === balCid && badge) return;
        balBusy = true; balCid = cid;
        if (!badge) { badge = document.createElement('a'); badge.id = 'ggpay-custbal'; badge.dataset.ggcopy = '1'; badge.target = '_blank'; a.insertAdjacentElement('afterend', badge); }
        badge.href = a.getAttribute('href');
        badge.className = 'ggpay-custbal loading';
        badge.textContent = 'Balance…';
        try {
            const b = await fetchCustomerBalance(cid);
            let open = b.open != null ? b.open : b.owed;
            if (open <= -0.01) { b.credit = Math.max(b.credit, r2(-open)); open = 0; }   // negative open balance = credit on account
            const net = r2(open - b.credit);
            let cls, text;
            if (b.credit >= 0.01 && net <= 0.005) { cls = 'credit'; text = 'Credit ' + money2(b.credit) + (open >= 0.01 ? ' · owes ' + money2(open) : '') + ' · we owe them'; }
            else if (open >= 0.01) {
                cls = b.pastDue >= 0.01 ? 'pastdue' : 'owes';
                text = 'Owes ' + money2(open) + (b.pastDue >= 0.01 ? ' · ' + money2(b.pastDue) + ' past due' : '') + (b.credit >= 0.01 ? ' · credit ' + money2(b.credit) : '');
            } else { cls = 'zero'; text = 'Balance $0.00'; }
            badge.className = 'ggpay-custbal ' + cls;
            badge.textContent = text;
            badge.title = ['Customer account (click to open)',
                'Open balance: ' + (b.open != null ? money2(b.open) : '?'),
                'Past due: ' + (b.pastDue != null ? money2(b.pastDue) : '?'),
                'Work in progress: ' + (b.wip != null ? money2(b.wip) : '?'),
                'Unapplied credits (we owe them): ' + money2(b.credit),
                ...(b.invoices.length ? ['', 'Open invoices:', ...b.invoices.slice(0, 12)] : []),
                ...(b.credits.length ? ['', 'Unapplied payments/credits:', ...b.credits.slice(0, 12)] : []),
                '', 'Includes this invoice if it has a balance.'].join('\n');
        } catch (e) {
            badge.className = 'ggpay-custbal err';
            badge.textContent = 'Balance unavailable';
            badge.title = 'Could not load the customer balance: ' + e.message;
        } finally { balBusy = false; }
    }

    // ---------- 2. $0 garment COST alert ----------
    // Garment lines have a selling price (green) and a cost box under it. A $0.00 cost usually
    // means the catalog's pricing isn't synced, so flag it with a small light-red square.
    function updateZero() {
        document.querySelectorAll('.order-detail-row').forEach(row => {
            if (!row.querySelector('.ord-detail-row-label')) return;          // garment lines only
            const cost = row.querySelector('.btnoeinputprice');            // the grey cost box under the price
            if (!cost) return;
            const isZero = /\d/.test(cost.textContent) && num(cost.textContent) === 0;
            cost.classList.toggle('gg-zero-cost-box', isZero);
            let mark = row.querySelector('.gg-zero-cost');
            if (isZero && !mark) {
                mark = document.createElement('span');
                mark.className = 'gg-zero-cost';
                mark.textContent = 'ATTENTION!';
                mark.title = 'Cost is $0.00. The catalog pricing may not be synced, so check this garment\'s cost.';
                cost.after(mark);
            } else if (!isZero && mark) mark.remove();
        });
    }

    // On Teesom's Confirm Order screen, hide "Place the order now to get it by <date>"
    // (it shows the default turnaround, not the due date chosen for the order).
    function updateConfirmDate() {
        const m = document.getElementById('modal-transaction-process');
        if (!m) return;
        m.querySelectorAll('div.w-100').forEach(d => {
            if (/^\s*Place the order now to get it by/i.test(d.textContent) && d.style.display !== 'none') d.style.display = 'none';
        });
    }

    let pending = null;
    const refresh = () => { clearTimeout(pending); pending = setTimeout(() => { updateZero(); updateConfirmDate(); if (customerId() && (!document.getElementById('ggpay-custbal') || customerId() !== balCid)) renderCustomerBalance(); }, 300); };
    new MutationObserver(refresh).observe(document.body, { childList: true, subtree: true });
    refresh();

    // ---------- 3. Due date check before Convert to Invoice ----------
    const EMPTY_DATE = (v) => !v || /^1899-|^1900-/.test(v);
    let convertBypass = false;

    function waitFor(test, ms) {
        return new Promise(res => {
            const t0 = Date.now();
            (function poll() { const v = test(); if (v || Date.now() - t0 > ms) return res(v); setTimeout(poll, 150); })();
        });
    }

    // Standard turnaround date from the totals box ("Order today and get it by 11/26/2026").
    function standardDueDate() {
        const tier = document.querySelector('#oetotalscontainer a.btn-order-load-tax-data[href="standard"]');
        const box = (tier && tier.closest('.optionselected, .optiondisabled')) || document.querySelector('#oetotalscontainer .optionselected');
        const m = box && box.textContent.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        return m ? m[3] + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0') : '';
    }

    async function readDueDate() {
        const inp = document.getElementById('oeduedate');
        if (!inp) return { ok: false };
        if (inp.value === '') {                       // Dates tab not loaded yet - load it
            const tab = document.querySelector('#oe-tab-nav a[showcontainer="tabcontainerorderdates"]');
            if (tab) tab.click();
            await waitFor(() => inp.value !== '', 6000);
        }
        const firm = document.getElementById('order-due-date-firm');
        return { ok: true, value: inp.value, firm: !!(firm && firm.checked) };
    }

    document.addEventListener('click', async (e) => {
        const link = e.target.closest('a.btnstarttransaction[transtype="convertorder"]');
        if (!link || convertBypass) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const go = () => { convertBypass = true; link.click(); setTimeout(() => { convertBypass = false; }, 500); };

        const due = await readDueDate();
        if (!due.ok || !EMPTY_DATE(due.value)) return go();   // already has a due date

        const std = standardDueDate();
        const stdTxt = std ? new Date(std + 'T12:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : '';
        const bg = modal(`
            <h3>Due date</h3>
            <p>${std ? 'Standard turnaround is <b>' + stdTxt + '</b>.' : 'Pick the due date.'} Does the customer need it earlier? Change the date if so.</p>
            <input type="date" id="gg-due-input" value="${std}">
            <label style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><input type="checkbox" id="gg-due-firm"> Firm date (they must have it by this day)</label>
            <div class="row"><button class="cancel">Cancel</button><button class="ok">Save &amp; convert</button></div>`);
        const close = () => bg.remove();
        bg.querySelector('.cancel').onclick = close;
        bg.querySelector('.ok').onclick = () => {
            const d = bg.querySelector('#gg-due-input').value;
            if (!d) { bg.querySelector('#gg-due-input').style.borderColor = '#DC4C3E'; return; }
            const firm = bg.querySelector('#gg-due-firm').checked;
            const jq = $();
            jq('#oeduedate').val(d).trigger('change');                      // Teesom saves on change
            const fb = document.getElementById('order-due-date-firm');
            if (fb && fb.checked !== firm) jq(fb).prop('checked', firm).trigger('change');
            savePending({ oid: orderId(), date: d, firm: firm, t: Date.now() });
            close();
            setTimeout(go, 900);                                            // let the save finish
        };
    }, true);

    // Teesom's "Confirm Order" step sends the due date of the turnaround option picked there
    // (standard / rush), which would overwrite the date chosen above. So:
    //  a) when Confirm Order is submitted, swap in the chosen date, and
    //  b) after the conversion, re-check the due date and fix it if Teesom changed it anyway.
    const DUE_KEY = 'gg-due-pending';
    const savePending = (v) => { try { localStorage.setItem(DUE_KEY, JSON.stringify(v)); } catch (e) { /* ignore */ } };
    const loadPending = () => {
        try {
            const v = JSON.parse(localStorage.getItem(DUE_KEY) || 'null');
            return v && v.oid === orderId() && Date.now() - v.t < 30 * 60 * 1000 ? v : null;
        } catch (e) { return null; }
    };
    const clearPending = () => { try { localStorage.removeItem(DUE_KEY); } catch (e) { /* ignore */ } };
    const sameFormatAs = (sample, iso) => {                                // match Teesom's date format
        const [y, m, d] = iso.split('-');
        return /\//.test(sample || '') ? m + '/' + d + '/' + y : iso;
    };

    document.addEventListener('click', (e) => {
        if (!e.target.closest('#btn-transaction-process-next')) return;
        const p = loadPending();
        const modalEl = document.getElementById('modal-transaction-process');
        if (!p || !modalEl) return;
        modalEl.setAttribute('duedate', sameFormatAs(modalEl.getAttribute('duedate'), p.date));
        watchConversion();
    }, true);

    let watching = false;
    async function watchConversion() {
        if (watching) return;
        watching = true;
        const converted = () => !document.querySelector('a.btnstarttransaction[transtype="convertorder"]');
        await waitFor(converted, 60000);
        watching = false;
        if (converted()) setTimeout(fixDueAfterConvert, 1500);
    }

    async function fixDueAfterConvert() {
        const p = loadPending();
        if (!p || document.querySelector('a.btnstarttransaction[transtype="convertorder"]')) return;   // not converted yet
        const due = await readDueDate();
        if (!due.ok) return;
        const jq = $();
        if (due.value !== p.date) jq('#oeduedate').val(p.date).trigger('change');
        const fb = document.getElementById('order-due-date-firm');
        if (fb && fb.checked !== p.firm) jq(fb).prop('checked', p.firm).trigger('change');
        clearPending();
        if (due.value !== p.date) toast('Due date set to <b>' + new Date(p.date + 'T12:00').toLocaleDateString('en-US') + '</b>' + (p.firm ? ' (firm)' : '') + '.', 6000);
    }

    // After a page reload (Teesom may reload once the order is converted)
    if (loadPending()) waitFor(() => $() && document.getElementById('oeduedate'), 10000).then(() => setTimeout(fixDueAfterConvert, 1500));

    // ---------- 4. Duplicate -> switch Sales Rep to you ----------
    const DUP_KEY = 'gg-dup-pending';
    const ME_KEY = 'gg-my-sales-rep';

    document.addEventListener('click', (e) => {
        if (e.target.closest('.btnduporder')) {
            try { localStorage.setItem(DUP_KEY, JSON.stringify({ from: orderId(), t: Date.now() })); } catch (err) { /* ignore */ }
        }
    }, true);

    function repOptions() {
        const sel = document.getElementById('salesrepchange');
        return sel ? [...sel.options].filter(o => o.value && !/^-+$/.test(o.text) && !/add new/i.test(o.text)) : [];
    }

    function pickMe(then) {
        const opts = repOptions().map(o => `<option value="${o.value}">${o.text}</option>`).join('');
        const bg = modal(`
            <h3>Who uses this computer?</h3>
            <p>Duplicated orders will be switched to this sales rep. You only need to pick once.</p>
            <select id="gg-me">${opts}</select>
            <div class="row"><button class="cancel">Not now</button><button class="ok">Save</button></div>`);
        bg.querySelector('.cancel').onclick = () => bg.remove();
        bg.querySelector('.ok').onclick = () => {
            const v = bg.querySelector('#gg-me').value;
            try { localStorage.setItem(ME_KEY, v); } catch (err) { /* ignore */ }
            bg.remove();
            then && then(v);
        };
    }

    function setRep(meId) {
        const sel = document.getElementById('salesrepchange');
        if (!sel || !meId) return;
        const opt = [...sel.options].find(o => o.value === meId);
        if (!opt) return;
        if (sel.value === meId) { toast('Duplicated order is already yours (' + opt.text + ').', 4000); return; }
        $()('#salesrepchange').val(meId).trigger('change');                // Teesom saves on change
        const t = toast('Sales rep switched to <b>' + opt.text + '</b>.<a>Not you?</a>', 9000);
        t.querySelector('a').onclick = () => { t.remove(); pickMe(setRep); };
    }

    (async function checkDuplicate() {
        let info = null;
        try { info = JSON.parse(localStorage.getItem(DUP_KEY) || 'null'); } catch (err) { /* ignore */ }
        if (!info || Date.now() - info.t > 2 * 60 * 1000) return;
        const ready = await waitFor(() => orderId() && document.getElementById('salesrepchange') && $(), 8000);
        if (!ready || orderId() === info.from) return;                   // still on the original order
        try { localStorage.removeItem(DUP_KEY); } catch (err) { /* ignore */ }
        let me = null;
        try { me = localStorage.getItem(ME_KEY); } catch (err) { /* ignore */ }
        if (me) setRep(me); else pickMe(setRep);
    })();
})();


/* =====================================================================
 * PRINT TRAVELER: Ordered checkmarks, catalog tags, vendor + Vendor Ref line
 * ===================================================================== */
(function () {
    'use strict';
    if (location.hostname !== 'app.teesom.com' || !/\/saiw\/print\/printordertraveler\.aspx/i.test(location.pathname)) return;

    // ---- Settings ----------------------------------------------------------
    const INK = '#c62828';          // "marker" color for the handwriting (red). Dark blue was '#1a3fa8'
    const PO_PAGE = 'first';        // which page gets the PO line: 'first', 'last' or 'all'
    const PO_BOTTOM_IN = 0.3;       // inches up from the bottom edge of the page
    // -----------------------------------------------------------------------

    const LOG = (...a) => console.log('[Traveler Ordered]', ...a);

    // Marker font (Bebas Neue, condensed caps). Falls back to a condensed system font if it can't load.
    const font = document.createElement('link');
    font.rel = 'stylesheet';
    font.href = 'https://fonts.googleapis.com/css2?family=Bebas+Neue&display=swap';
    document.head.appendChild(font);

    const css = document.createElement('style');
    css.textContent = `
      .gg-hand{font-family:'Bebas Neue','Arial Narrow',Impact,sans-serif;color:${INK};font-weight:400;letter-spacing:0.5px;line-height:1}
      .gg-check{font-size:20px;display:flex;align-items:center;justify-content:center;height:100%;overflow:hidden;white-space:nowrap}
      .gg-part{font-size:11px;letter-spacing:0}
      .gg-cat{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:3px;background:#163C5C;color:#fff;font:bold 10px Arial,sans-serif;vertical-align:middle;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .gg-po-line{position:absolute;left:0.5in;right:1.6in;bottom:${PO_BOTTOM_IN}in;font-size:16px;z-index:40;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:#fff;padding:0 4px}
      @media print{.gg-hand{color:${INK} !important;-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;
    document.head.appendChild(css);

    // Teesom's own AJAX calls send a random "SystSKey" header; requests without it get a 404.
    function sysKey() {
        const b = new Uint8Array(60);
        crypto.getRandomValues(b);
        const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        return Array.from(b, (x) => c[x % 62]).join('');
    }
    async function post(url, data) {
        const r = await fetch(url, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', 'SystSKey': sysKey() },
            body: new URLSearchParams(data),
        });
        if (!r.ok) throw new Error(url + ' -> ' + r.status);
        return r.text();
    }
    const postJSON = async (url, data) => JSON.parse(await post(url, data));

    const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').replace(/\s*\/\s*/g, '/').trim();
    const keyOf = (code, color, size) => norm(code) + '|' + norm(color) + '|' + norm(size);

    // The traveler URL uses a view id, so find the real order id from the order number in the title.
    async function findOrderId(num) {
        const fd = new FormData();
        fd.append('search_value', num);
        const r = await fetch('https://capi.teesom.com/GlobalSearch', { method: 'POST', body: fd, credentials: 'include' });
        const j = await r.json();
        const hit = (j.response || []).find((x) => x.type === 'Order' && String(x.title) === String(num));
        return hit ? hit.id : null;
    }

    async function loadData(orderId) {
        // 1. How many of each garment are on a PO
        const tr = await postJSON('/saiw/apc/salesorder/order_detail_core_load.ashx', { ajxaction: 'load-order-qty-item-transactions', ord: orderId });
        const qty = {};
        (tr.items || []).forEach((i) => {
            const k = keyOf(i.code, i.color, i.size);
            const q = qty[k] || (qty[k] = { needed: 0, purchased: 0 });
            q.needed += Number(i.qty_to_order || 0);
            q.purchased += Number(i.qty_purchased || 0);
        });

        // 2. Which POs this order's goods are on (from Teesom's Goods view)
        const goods = await postJSON('/saiw/adm_getdata.asp', { ajxaction: 'loadiwogoodsperjob', dbid: '', ord: orderId, t: '' });
        const poIds = new Set();
        ['goodsordered', 'goodsreceived', 'goodscsg'].forEach((f) => {
            const doc = new DOMParser().parseFromString(goods[f] || '', 'text/html');
            doc.querySelectorAll('a[href*="poentry.asp"]').forEach((a) => {
                const id = new URL(a.getAttribute('href'), location.origin + '/saiw/').searchParams.get('oid');
                if (id) poIds.add(id);
            });
        });

        // 3. Each PO's number, Vendor Ref, and which of its lines belong to this order
        const poByItem = {};
        for (const poid of poIds) {
            try {
                const [items, det] = await Promise.all([
                    postJSON('/saiw/apc/purchasing/po_entry_load.ashx', { ajxaction: 'load-po-items', poid }),
                    postJSON('/saiw/apc/purchasing/po_entry_load.ashx', { ajxaction: 'load-po-detail', poid }),
                ]);
                const pd = det.podetail || det;
                const label = { po: pd.ponumber, ref: (pd.VendorRef || '').trim(), vendor: (pd.suppliername || '').trim(), voided: !!pd.voided };
                if (label.voided || !label.po) continue;
                ((items.itemdetail || {}).items || []).forEach((it) => {
                    const mine = (it.subItems || []).some((s) => s.orderid === orderId);
                    if (!mine) return;
                    const k = keyOf(it.code, it.color, it.size);
                    const list = poByItem[k] || (poByItem[k] = []);
                    if (!list.some((x) => x.po === label.po)) list.push(label);
                });
            } catch (e) { LOG('PO load failed', poid, e); }
        }
        // 4. Catalog name per style code, from the order's detail rows ("Catalog Used" tag)
        const catalog = {};
        try {
            const html = await post('/saiw/adm_getdata.asp?q=oe_d_l_1', { ajxaction: 'getorderdetail', orderlink: orderId, screen_width: 1600, screen_height: 900 });
            new DOMParser().parseFromString(html, 'text/html').querySelectorAll('p.lbllinestyle').forEach((p) => {
                const tag = p.querySelector('[title="Catalog Used"]');
                const code = (p.firstChild && p.firstChild.nodeType === 3 ? p.firstChild.nodeValue : '').trim();
                if (tag && code && !catalog[norm(code)]) catalog[norm(code)] = tag.textContent.trim();
            });
        } catch (e) { LOG('catalog load failed', e); }
        return { qty, poByItem, catalog };
    }

    function mark({ qty, poByItem, catalog }) {
        // Which option column is "Ordered"?
        const headers = Array.from(document.querySelectorAll('.page-header .page-header-option-wrap'));
        let col = headers.findIndex((h) => /^\s*ordered\s*$/i.test(h.textContent));
        if (col < 0) col = 0;

        let code = '', color = '', ticked = 0;
        const allPOs = new Map();
        document.querySelectorAll('.page .page-row').forEach((row) => {
            if (!row.classList.contains('page-job-item-row-type-products')) return;   // garments only
            const codeEl = row.querySelector('.page-row-code-style');
            const colorTxt = (row.querySelector('.page-row-color') || {}).textContent || '';
            if (codeEl && codeEl.textContent.trim()) {                                    // a new item starts
                code = codeEl.textContent.trim();
                const cat = catalog[norm(code)];
                if (cat && !row.querySelector('.gg-cat')) {
                    const t = document.createElement('span');
                    t.className = 'gg-cat';
                    t.textContent = cat;
                    codeEl.after(t);
                }
            }
            if (colorTxt.trim()) color = colorTxt.trim();
            const size = ((row.querySelector('.page-row-size') || {}).textContent || '').trim();
            const rowQty = Number(((row.querySelector('.page-row-qty') || {}).textContent || '').trim()) || 0;
            const k = keyOf(code, color, size);
            (poByItem[k] || []).forEach((p) => allPOs.set(p.po, p));

            const q = qty[k];
            const box = row.querySelectorAll('.page-row-option')[col];
            if (!box || !q || q.purchased <= 0 || box.querySelector('.gg-hand')) return;
            // Use the traveler's own quantity; Teesom's transaction list can repeat a line and double "needed"
            const need = rowQty || q.needed;
            const full = q.purchased >= need;
            const m = document.createElement('span');
            m.className = 'gg-hand ' + (full ? 'gg-check' : 'gg-check gg-part');
            m.textContent = full ? '✓' : '✓ ' + q.purchased + '/' + need;
            m.title = q.purchased + ' of ' + need + ' on a PO';
            box.appendChild(m);
            ticked++;
        });

        // One line in the blank space at the bottom of the page: "Ordered: SanMar #14541  ·  S&S Activewear #14651"
        if (allPOs.size) {
            const parts = Array.from(allPOs.values()).map((p) => (p.vendor ? p.vendor + ' ' : '') + (p.ref ? '#' + p.ref : 'PO #' + p.po));
            const text = Array.from(new Set(parts)).join('   ·   ');   // Vendor Ref (or PO #), each shown once
            const pages = Array.from(document.querySelectorAll('.page'));
            const targets = PO_PAGE === 'all' ? pages : PO_PAGE === 'last' ? pages.slice(-1) : pages.slice(0, 1);
            targets.forEach((page) => {
                if (page.querySelector('.gg-po-line')) return;
                if (getComputedStyle(page).position === 'static') page.style.position = 'relative';
                const line = document.createElement('div');
                line.className = 'gg-hand gg-po-line';
                line.textContent = text;
                page.appendChild(line);
            });
        }
        LOG('ticked', ticked, 'rows;', allPOs.size, 'PO(s)');
    }

    (async function run() {
        try {
            const m = document.title.match(/#\s*(\d+)/);
            if (!m) return LOG('no order number in title');
            const orderId = await findOrderId(m[1]);
            if (!orderId) return LOG('order not found for #' + m[1]);
            mark(await loadData(orderId));
        } catch (e) {
            LOG('failed', e);
        }
    })();
})();


/* =====================================================================
 * BOX LABEL (v.teesom.com): G&G layout, prints turned to fill a 4x6 sheet
 * ===================================================================== */
(function () {
    'use strict';
    if (location.hostname !== 'v.teesom.com' || !/^\/PrintSimpleBoxLabel\//i.test(location.pathname)) return;

    // ---- Settings ----------------------------------------------------------
    const SHEET_W_IN = 4;     // label sheet in the printer, portrait
    const SHEET_H_IN = 6;
    const CLOCKWISE = true;   // false = turn it the other way when printing
    // -----------------------------------------------------------------------

    function build() {
        const src = document.getElementById('page');
        if (!src || document.getElementById('gg-label')) return;
        const txt = (sel) => ((src.querySelector(sel) || {}).textContent || '').trim();

        // ---- Order info from Teesom's label ----
        const orderNum = txt('#basic_info_1');
        const orderDesc = txt('#basic_info_2');
        const customer = txt('.body_info_content.body_info_larger');
        const lines = Array.from(src.querySelectorAll('.basic_body_options_info_group_type_text .basic_body_options_info_title'))
            .map((e) => e.textContent.trim()).filter(Boolean);
        const logoSrc = (src.querySelector('#basic_img img') || {}).src || '';

        // QR code: Teesom draws it as an <svg id="containercontent"> (or a canvas/img in older versions).
        function qrCopy() {
            const el = src.querySelector('#containercontent') || src.querySelector('#container svg, #container canvas, #container img');
            if (!el) return null;
            let node;
            if (el.tagName.toLowerCase() === 'canvas') {
                node = new Image();
                try { node.src = el.toDataURL('image/png'); } catch (e) { return null; }
            } else {
                node = el.cloneNode(true);
                if (node.tagName.toLowerCase() === 'svg' && !node.getAttribute('viewBox')) {
                    const w = parseFloat(el.getAttribute('width')) || el.getBBox().width || 181;
                    const h = parseFloat(el.getAttribute('height')) || el.getBBox().height || 181;
                    node.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
                }
                node.removeAttribute('id');
                node.removeAttribute('style');
                node.removeAttribute('width');
                node.removeAttribute('height');
            }
            node.setAttribute('class', 'ggl-qr-img');
            return node;
        }

        // ---- Styles (all under #gg-label, and !important where Stylebot could reach) ----
        const W = SHEET_H_IN, H = SHEET_W_IN;   // drawn landscape: 6 wide x 4 tall
        const css = document.createElement('style');
        css.id = 'gg-box-label-style';
        css.textContent = `
          #page { display: none !important; }
          #gg-label { box-sizing: border-box; width: ${W}in; height: ${H}in; margin: 0.6in auto; padding: 0.14in 0.16in;
                      border: 1px solid #d3d3d3; background: #fff; color: #000; overflow: hidden;
                      font-family: Arial, Helvetica, sans-serif; display: grid;
                      grid-template-rows: 1.02in 0.74in 1fr; row-gap: 0.1in; }
          #gg-label * { box-sizing: border-box; margin: 0; padding: 0; }

          /* Row 1: logo | QR | order # */
          #gg-label .ggl-top { display: grid; grid-template-columns: 2.25in 0.98in 1fr; align-items: center; column-gap: 0.12in;
                               border-bottom: 1.5px solid #000; padding-bottom: 0.06in; }
          #gg-label img.ggl-logo { position: static !important; left: auto !important; top: auto !important; transform: none !important;
                                   display: block; max-width: 100%; max-height: 0.86in; object-fit: contain;
                                   filter: brightness(60%) contrast(600%) grayscale(100%) !important; }
          #gg-label .ggl-qr { width: 0.92in; height: 0.92in; }
          #gg-label .ggl-qr-img { display: block; width: 100% !important; height: 100% !important; position: static !important; transform: none !important; }
          #gg-label .ggl-num { text-align: right; line-height: 1; white-space: nowrap; overflow: hidden; }
          #gg-label .ggl-num b { display: block; font-size: 46px; font-weight: 800; letter-spacing: -0.5px; }
          #gg-label .ggl-num span { display: block; margin-top: 5px; font-size: 15px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; }

          /* Row 2: customer name bar */
          #gg-label .ggl-name { background: #000; color: #fff; display: flex; align-items: center; padding: 0 0.14in;
                                font-family: 'Arial Narrow', 'Helvetica Neue', Arial, sans-serif; font-stretch: condensed;
                                font-weight: 700; white-space: nowrap; overflow: hidden; -webkit-print-color-adjust: exact; print-color-adjust: exact; }

          /* Row 3: BOX __ OF __ | write-on lines */
          #gg-label .ggl-bottom { display: grid; grid-template-columns: 2.05in 1fr; column-gap: 0.3in; }
          #gg-label .ggl-box { align-self: end; border: 2px solid #000; }
          #gg-label .ggl-boxhead { background: #000; color: #fff; text-align: center; font-size: 15px; font-weight: 700; letter-spacing: 3px;
                                   padding: 3px 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          #gg-label .ggl-boxrow { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; column-gap: 0.1in; padding: 0.1in; }
          #gg-label .ggl-boxrow i { height: 0.5in; border: 1.5px solid #000; }
          #gg-label .ggl-boxrow span { font-size: 15px; font-weight: 700; }
          #gg-label .ggl-lines { display: flex; flex-direction: column; justify-content: space-evenly; }
          #gg-label .ggl-line { border-bottom: 1.5px solid #000; height: 0.36in; display: flex; align-items: flex-end;
                                font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; padding-bottom: 2px; }

          @media print {
            @page { size: ${SHEET_W_IN}in ${SHEET_H_IN}in; margin: 0; }
            html, body { margin: 0 !important; padding: 0 !important; width: ${SHEET_W_IN}in !important; height: ${SHEET_H_IN}in !important; overflow: hidden !important; }
            body > *:not(#gg-label) { display: none !important; }
            #gg-label { position: absolute; top: 0; left: 0; margin: 0; border: 0; transform-origin: 0 0;
                        transform: ${CLOCKWISE ? `translateX(${SHEET_W_IN}in) rotate(90deg)` : `translateY(${SHEET_H_IN}in) rotate(-90deg)`}; }
          }`;
        document.head.appendChild(css);

        // ---- Label ----
        const label = document.createElement('div');
        label.id = 'gg-label';
        label.innerHTML = `
          <div class="ggl-top">
            <div class="ggl-logo-wrap">${logoSrc ? '<img class="ggl-logo" alt="G&amp;G">' : ''}</div>
            <div class="ggl-qr"></div>
            <div class="ggl-num"><b></b><span></span></div>
          </div>
          <div class="ggl-name"></div>
          <div class="ggl-bottom">
            <div class="ggl-box">
              <div class="ggl-boxhead">BOX</div>
              <div class="ggl-boxrow"><i></i><span>OF</span><i></i></div>
            </div>
            <div class="ggl-lines"></div>
          </div>`;
        if (logoSrc) label.querySelector('.ggl-logo').src = logoSrc;
        const qr = qrCopy();
        if (qr) label.querySelector('.ggl-qr').appendChild(qr);
        label.querySelector('.ggl-num b').textContent = orderNum;
        label.querySelector('.ggl-num span').textContent = orderDesc;
        label.querySelector('.ggl-name').textContent = customer;
        const linesBox = label.querySelector('.ggl-lines');
        (lines.length ? lines : ['Job', 'Decorations', 'Counted By']).forEach((t) => {
            const d = document.createElement('div');
            d.className = 'ggl-line';
            d.textContent = t;
            linesBox.appendChild(d);
        });
        src.parentNode.insertBefore(label, src);

        // Long text: shrink until it fits (customer name bar and order number).
        const fit = (el, start, min) => {
            let size = start;
            el.style.fontSize = size + 'px';
            while (el.scrollWidth > el.clientWidth && size > min) { size -= 1; el.style.fontSize = size + 'px'; }
        };
        const fitAll = () => { fit(label.querySelector('.ggl-name'), 58, 18); fit(label.querySelector('.ggl-num b'), 46, 24); };
        fitAll();
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitAll);
    }

    // The QR code is drawn by Teesom's page script; wait for it (up to ~3 s) before building.
    let tries = 0;
    (function wait() {
        const ready = document.querySelector('#page #containercontent, #page #container svg, #page #container canvas');
        if (ready || ++tries > 30) build(); else setTimeout(wait, 100);
    })();
})();

// =====================================================================
// AUTO STOCK CHECK (quotes) - turns on Teesom's own "Check Stock" when a
// QUOTE opens, then shows a green check (enough stock) or a red X plus the
// vendor's stock in red (not enough) to the left of each quantity.
// - Teesom asks its own server (which has our vendor logins) for stock and
//   re-checks by itself whenever the lines reload.
// - Never changes quote data. Clicking the menu's "Check Stock" still turns
//   it off for that page. Hover a check / X to see Teesom's note.
// =====================================================================
(function () {
    'use strict';
    if (!/\/saiw\/orderentry\.asp/i.test(location.pathname)) return;
    const LOG = '[GG Stock]';

    // ---------- Styling ----------
    const style = document.createElement('style');
    style.textContent = `
      /* Hide Teesom's green/amber stock number when there IS enough stock */
      #orderdetailcontainer .order-detail-stock:not(.order-detail-stock-issue) { display: none !important; }
      /* Hide Teesom's red "0" on lines with no vendor to check (customer goods, etc.) */
      #orderdetailcontainer .order-detail-stock.gg-stk-nodata { display: none !important; }
      .gg-stk-mark { position: absolute; left: -12px; top: 8px; font: 700 18px/1 Arial, sans-serif; cursor: default; z-index: 2; user-select: none; }
      .gg-stk-ok  { color: #2e9e3f; }
      .gg-stk-bad { color: #e01b1b; }
    `;
    document.head.appendChild(style);

    // ---------- Switch Teesom's Check Stock on ----------
    // Clicks Teesom's own "Check Stock" menu item once per page load - exactly
    // what you'd do by hand - but only on a quote, only once the garment lines
    // have loaded, and only if stock isn't already showing (so a manual "off" sticks).
    const W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
    let activated = false;
    function isQuote() {
        return [...document.querySelectorAll('h4')].some(h => {
            const own = [...h.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('').trim();
            return own === 'Quote' && h.offsetParent !== null && h.getBoundingClientRect().top < 150;
        });
    }
    function tryActivate() {
        if (activated) return;
        if (typeof W.load_order_entry_check_stock !== 'function') return;                    // page not ready
        if (!document.querySelector('#orderdetailcontainer .order-detail-stock-item')) return; // no garment lines yet
        const link = document.querySelector('li.mnuoeviewstock a');
        if (!link) return;                                                                     // menu not built yet
        activated = true;
        if (!isQuote()) return;                                                                // invoices etc.: leave alone
        if (document.querySelector('#orderdetailcontainer .order-detail-stock')) return;       // already on
        try { link.click(); } catch (e) { console.warn(LOG, 'could not start stock check', e); }
    }

    // ---------- Draw the check / X marks ----------
    function drawMarks() {
        document.querySelectorAll('#orderdetailcontainer .order-detail-stock-item').forEach(item => {
            const stk = item.querySelector(':scope > .order-detail-stock');
            let mark = item.querySelector(':scope > .gg-stk-mark');
            let kind = null, title = '';
            if (stk) {
                if (stk.getAttribute('stock_index') === '-1') {
                    if (!stk.classList.contains('gg-stk-nodata')) stk.classList.add('gg-stk-nodata');
                } else if (stk.classList.contains('order-detail-stock-issue')) {
                    kind = 'bad';
                    title = 'Not enough stock. Vendor has ' + stk.textContent.trim() + '.';
                } else {
                    kind = 'ok';
                    title = (stk.getAttribute('title') || 'In stock') + ' (' + stk.textContent.trim() + ' available)';
                }
            }
            if (!kind) { if (mark) mark.remove(); return; }
            const cls = 'gg-stk-mark gg-stk-' + kind;
            const text = kind === 'ok' ? '✔' : '✖'; // check / X
            if (mark && mark.className === cls && mark.title === title) return; // already right; avoids redraw loops
            if (!mark) { mark = document.createElement('span'); item.insertBefore(mark, item.firstChild); }
            mark.className = cls;
            mark.textContent = text;
            mark.title = title;
        });
    }

    // ---------- Watch for Teesom redrawing the lines ----------
    let pending = null;
    function onChange() {
        if (pending) return;
        pending = setTimeout(() => { pending = null; try { tryActivate(); drawMarks(); } catch (e) { console.warn(LOG, e); } }, 60);
    }
    new MutationObserver(onChange).observe(document.body, { childList: true, subtree: true });
    onChange();
})();

// =====================================================================
// DRAG TO REORDER ROWS - a 6-dot handle at the left of every line on an
// order/quote. Grab it, drag the line where you want it, let go: the new
// order saves right away (the same save Teesom's "Edit Row Positions" uses,
// so no Edit / Save steps). Rows only move within their own job.
// =====================================================================
(function () {
    'use strict';
    if (!/\/saiw\/orderentry\.asp/i.test(location.pathname)) return;
    const LOG = '[GG Drag Rows]';
    const W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
    const JOB_PREFIX = 'ordjobrowpa_';

    const css = document.createElement('style');
    css.textContent = `
      .gg-drag { position: absolute; left: 2px; top: 50%; transform: translateY(-50%); width: 14px; height: 24px;
                 display: flex; align-items: center; justify-content: center; cursor: grab; color: #A3ADB8;
                 border-radius: 3px; z-index: 3; user-select: none; }
      .gg-drag:hover { color: #163C5C; background: #E4EEF8; }
      .order-detail-row:hover > .gg-drag { color: #5B6873; }
      .gg-drag-active, .gg-drag-active * { cursor: grabbing !important; user-select: none !important; }
      .gg-drag-src { opacity: .45; }
      .gg-drag-line { position: absolute; left: 0; right: 0; height: 3px; background: #1D5A96; border-radius: 2px;
                      pointer-events: none; z-index: 50; box-shadow: 0 0 0 2px rgba(29,90,150,.18); }
      #gg-drag-toast { position: fixed; right: 16px; bottom: 16px; z-index: 99999; padding: 9px 14px; border-radius: 8px;
                       color: #fff; font: 13px/1.4 Arial, sans-serif; box-shadow: 0 4px 14px rgba(0,0,0,.25); }
    `;
    document.head.appendChild(css);

    const DOTS = '<svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true"><g fill="currentColor">' +
        '<circle cx="2.5" cy="3" r="1.5"/><circle cx="7.5" cy="3" r="1.5"/><circle cx="2.5" cy="8" r="1.5"/>' +
        '<circle cx="7.5" cy="8" r="1.5"/><circle cx="2.5" cy="13" r="1.5"/><circle cx="7.5" cy="13" r="1.5"/></g></svg>';

    function toast(msg, isError) {
        let t = document.getElementById('gg-drag-toast');
        if (!t) { t = document.createElement('div'); t.id = 'gg-drag-toast'; document.body.appendChild(t); }
        t.style.background = isError ? '#C0392B' : '#1F7A3A';
        t.textContent = msg;
        t.style.display = 'block';
        clearTimeout(t._h);
        t._h = setTimeout(() => { t.style.display = 'none'; }, isError ? 6000 : 1800);
    }

    // Teesom keeps the line id on the row or on its first column. (Our handle is added LAST so this stays true.)
    const rowDbid = (row) => row.getAttribute('dbid') || (row.firstElementChild && row.firstElementChild.getAttribute('dbid')) || '';
    const jobRows = (con) => [...con.children].filter(r => r.classList.contains('order-detail-row') && rowDbid(r));
    const inTeesomSortMode = (con) => !!con.querySelector(':scope > .order-detail-row[origin_index]');

    // ---------- Add a handle to every line ----------
    function addHandles() {
        document.querySelectorAll('#orderdetailcontainer [id^="' + JOB_PREFIX + '"]').forEach(con => {
            const sortMode = inTeesomSortMode(con);
            jobRows(con).forEach(row => {
                let h = row.querySelector(':scope > .gg-drag');
                if (sortMode) { if (h) h.remove(); return; }   // Teesom's own Edit Row Positions is open: stay out of its way
                if (h) return;
                h = document.createElement('span');
                h.className = 'gg-drag';
                h.title = 'Drag to move this line';
                h.innerHTML = DOTS;
                h.addEventListener('mousedown', startDrag);
                row.appendChild(h); // last child: Teesom's own code reads the row's FIRST child for its id
            });
        });
    }

    // ---------- Dragging ----------
    let drag = null; // { row, con, line, target, after }

    function startDrag(e) {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        const row = e.currentTarget.parentElement;
        const con = row.parentElement;
        if (!con || !con.id.startsWith(JOB_PREFIX) || jobRows(con).length < 2) return;
        const line = document.createElement('div');
        line.className = 'gg-drag-line';
        line.style.display = 'none';
        if (getComputedStyle(con).position === 'static') con.style.position = 'relative';
        con.appendChild(line);
        drag = { row, con, line, target: null, after: false, order: jobRows(con).map(rowDbid).join(',') };
        row.classList.add('gg-drag-src');
        document.documentElement.classList.add('gg-drag-active');
        document.addEventListener('mousemove', onMove, true);
        document.addEventListener('mouseup', endDrag, true);
    }

    function onMove(e) {
        if (!drag) return;
        e.preventDefault();
        const rows = jobRows(drag.con);
        // Nearest line in this job by vertical position (works even if the pointer drifts sideways).
        let best = null;
        for (const r of rows) {
            const b = r.getBoundingClientRect();
            if (e.clientY < b.top) { best = best || { r, after: false }; break; }
            best = { r, after: e.clientY > b.top + b.height / 2 };
            if (e.clientY <= b.bottom) break;
        }
        if (!best) return;
        drag.target = best.r; drag.after = best.after;
        const cb = drag.con.getBoundingClientRect(), tb = best.r.getBoundingClientRect();
        drag.line.style.top = ((best.after ? tb.bottom : tb.top) - cb.top - 2) + 'px';
        drag.line.style.display = 'block';
        // Scroll the page when dragging near the top or bottom edge.
        if (e.clientY < 60) window.scrollBy(0, -12); else if (e.clientY > window.innerHeight - 60) window.scrollBy(0, 12);
    }

    function endDrag() {
        document.removeEventListener('mousemove', onMove, true);
        document.removeEventListener('mouseup', endDrag, true);
        document.documentElement.classList.remove('gg-drag-active');
        if (!drag) return;
        const { row, con, line, target, after, order } = drag;
        drag = null;
        line.remove();
        row.classList.remove('gg-drag-src');
        if (!target || target === row) return;
        if (after) target.after(row); else target.before(row);
        const ids = jobRows(con).map(rowDbid).join(',');
        if (ids === order) return;                                   // dropped back where it was
        save(con, ids);
    }

    // ---------- Save right away (Teesom's own "order-job-sort-set") ----------
    function save(con, ids) {
        const $ = W.jQuery;
        const jobid = con.id.slice(JOB_PREFIX.length);
        if (!$ || !W._orderid || !jobid) { toast('Could not save the new order - refresh and try again.', true); return; }
        $.post('adm_getdata.asp', { ajxaction: 'order-job-sort-set', orderid: W._orderid, jobid: jobid, item_ids: ids })
            .done((data) => {
                let res = data;
                try { if (typeof data === 'string') res = JSON.parse(data); } catch (e) { /* not JSON */ }
                if (res && res.err) { console.warn(LOG, res); toast('Teesom did not save the new order: ' + res.err, true); reload(); }
                else toast('Line order saved');
            })
            .fail((x) => { console.warn(LOG, x); toast('Save failed - putting the lines back.', true); reload(); });
    }

    function reload() { try { if (typeof W.getrecords === 'function') W.getrecords(); } catch (e) { /* ignore */ } }

    // Teesom redraws the lines after most edits - keep the handles there.
    let pending = null;
    new MutationObserver(() => {
        if (pending || drag) return;
        pending = setTimeout(() => { pending = null; try { addHandles(); } catch (e) { console.warn(LOG, e); } }, 80);
    }).observe(document.body, { childList: true, subtree: true });
    addHandles();
})();

// ---- Art window: Zoomed / Placement upload boxes, auto-label first two images, swap button ----
(function () {
    'use strict';
    if (location.hostname !== 'app.teesom.com') return;
    const PAGE = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;

    const FILE_INPUT = '#art_v2_file_input';
    const DROPZONE_CARD = '#art_v2_panel .art-v2-img-dropzone';   // only exists when you can edit the art
    const CARD_SEL = '.jcw-slideout-image-card[data-file-id]:not(.art-v2-upload-preview)';
    const WRAP_CLASS = 'gg-pin-boxes';

    const SLOTS = {
        image1: { label: 'Zoomed', icon: 'zoom_in', badge: 'pinned-zoomed', color: '#3b82f6', bg: 'rgba(59,130,246,0.06)' },
        image2: { label: 'Placement', icon: 'place', badge: 'pinned-placement', color: '#22c55e', bg: 'rgba(34,197,94,0.06)' },
    };
    const ORDER = ['image1', 'image2'];

    // What each box is doing right now (survives Teesom re-drawing the tab).
    const busy = {};          // slot -> status text while uploading
    const queue = [];         // uploads wait their turn so two drops can't mix up
    let running = false;

    // ---- helpers ------------------------------------------------------------

    function toast(msg, isError) {
        const fn = isError ? PAGE.snack_err : PAGE.snack_info;
        if (typeof fn === 'function') { fn(msg); return; }
        const el = document.createElement('div');
        el.textContent = msg;
        el.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:999999;' +
            'padding:10px 16px;border-radius:6px;color:#fff;font:14px sans-serif;background:' + (isError ? '#c0392b' : '#333');
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 3500);
    }

    const sleep = ms => new Promise(r => setTimeout(r, ms));

    function cardIds() {
        return new Set(Array.from(document.querySelectorAll('#art_v2_image_grid ' + CARD_SEL))
            .map(c => c.getAttribute('data-file-id')));
    }

    function pinnedName(slot) {
        const badge = document.querySelector('#art_v2_image_grid .img-status.' + SLOTS[slot].badge);
        const card = badge && badge.closest('.jcw-slideout-image-card');
        const fn = card && card.querySelector('.filename');
        return fn ? fn.textContent.trim() : '';
    }

    function pinnedId(slot) {
        const badge = document.querySelector('#art_v2_image_grid .img-status.' + SLOTS[slot].badge);
        const card = badge && badge.closest('.jcw-slideout-image-card');
        return card ? card.getAttribute('data-file-id') : null;
    }

    function panelTitle() {
        const p = document.querySelector('#art_v2_panel');
        return p ? (p.innerText || '').split('\n')[0] : '';
    }

    // ---- upload + pin -------------------------------------------------------

    function enqueue(slot, file) {
        if (!file) return;
        if (!/^image\//.test(file.type || '')) {
            toast('Upload ' + SLOTS[slot].label + ': that file is not an image.', true);
            return;
        }
        busy[slot] = 'Waiting...';
        queue.push({ slot, file });
        render();
        runQueue();
    }

    async function runQueue() {
        if (running) return;
        running = true;
        while (queue.length) {
            const job = queue.shift();
            if (job.swap) {
                try { await swapPins(); } catch (err) { toast('Swap: ' + (err && err.message || err), true); }
                swapping = false;
                render();
                continue;
            }
            if (job.auto) {
                try { await autoFill(); } catch (err) { toast('Auto-label: ' + (err && err.message || err), true); }
                continue;
            }
            try {
                await uploadAndPin(job.slot, job.file);
            } catch (err) {
                toast('Upload ' + SLOTS[job.slot].label + ': ' + (err && err.message || err), true);
            }
            delete busy[job.slot];
            render();
        }
        // Box uploads pin themselves - don't let them count as a normal upload.
        known = { title: panelTitle(), ids: cardIds() };
        sawPreview = false;
        running = false;
    }

    // ---- swap Zoomed <-> Placement ------------------------------------------

    let swapping = false;

    function requestSwap() {
        if (swapping) return;
        const z = pinnedId('image1'), p = pinnedId('image2');
        if (!z || !p || z === p) return;
        swapping = true;
        render();
        queue.push({ swap: true });
        runQueue();
    }

    async function swapPins() {
        const z = pinnedId('image1'), p = pinnedId('image2');
        if (!z || !p || z === p) return;
        await pin(p, 'image1');
        await waitFor(() => pinnedId('image1') === p, 8000);
        await sleep(300);
        await pin(z, 'image2');
        await waitFor(() => pinnedId('image2') === z, 8000);
    }

    // ---- auto-label after a normal upload / paste ---------------------------
    // After any regular upload (Upload Images, drop on the card, Paste Image / Ctrl+V),
    // fill an EMPTY Zoomed slot with the first unpinned image, then an EMPTY Placement
    // slot with the next one. Slots that already have an image are never touched, so
    // manual swaps stick. Only runs right after an upload, never just from opening art.

    let known = { title: '', ids: null };   // image ids we've already seen in this art window
    let sawPreview = false;                 // Teesom showed an upload preview (a real upload happened)

    function hasPin(slot) {
        return !!document.querySelector('#art_v2_image_grid .img-status.' + SLOTS[slot].badge);
    }

    function firstUnpinnedId() {
        const cards = document.querySelectorAll('#art_v2_image_grid ' + CARD_SEL);
        for (const c of cards) {
            if (!c.querySelector('.img-status[class*="pinned-"]')) return c.getAttribute('data-file-id');
        }
        return null;
    }

    async function waitFor(fn, ms) {
        const start = Date.now();
        while (Date.now() - start < ms) { if (fn()) return true; await sleep(200); }
        return false;
    }

    async function autoFill() {
        for (const slot of ORDER) {
            if (hasPin(slot)) continue;
            const id = firstUnpinnedId();
            if (!id) return;
            await pin(id, slot);
            // wait for Teesom to save + redraw before doing the next slot
            await waitFor(() => hasPin(slot), 8000);
            await sleep(300);
        }
    }

    function watchForUploads() {
        if (running) return;   // our own box upload is in progress
        const card = document.querySelector(DROPZONE_CARD);
        if (!card) return;
        const title = panelTitle();
        if (document.querySelector('.art-v2-upload-preview')) { sawPreview = true; return; }
        const ids = cardIds();
        if (known.title !== title || !known.ids) {      // new art window opened - just remember what's there
            known = { title, ids };
            sawPreview = false;
            return;
        }
        let added = false;
        for (const id of ids) if (!known.ids.has(id)) { added = true; break; }
        known.ids = ids;
        if (added && sawPreview) {
            sawPreview = false;
            if (!hasPin('image1') || !hasPin('image2')) {
                queue.push({ auto: true });
                runQueue();
            }
        }
    }

    async function uploadAndPin(slot, file) {
        const input = document.querySelector(FILE_INPUT);
        if (!input) throw new Error('could not find the Art Images uploader.');

        const title = panelTitle();
        const before = cardIds();

        busy[slot] = 'Uploading...';
        render();

        // Hand the file to Teesom's own uploader (same as clicking Upload Images).
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));

        // Wait for Teesom to finish and draw the new image card.
        let newId = null;
        const started = Date.now();
        while (Date.now() - started < 90000) {
            await sleep(300);
            if (panelTitle() !== title) throw new Error('the art window changed before the upload finished - pin it from the ⋮ menu.');
            if (document.querySelector('.art-v2-upload-preview')) continue;   // still compressing/uploading
            const now = cardIds();
            for (const id of now) if (!before.has(id)) { newId = id; break; }
            if (newId) break;
        }
        if (!newId) throw new Error('upload did not show up - check the Images tab and pin it from the ⋮ menu.');

        busy[slot] = 'Pinning...';
        render();
        await sleep(300);   // let Teesom finish re-drawing the grid
        await pin(newId, slot);
    }

    // Pin through Teesom's own ⋮ menu so it saves exactly like doing it by hand.
    async function pin(fileId, slot) {
        for (let attempt = 0; attempt < 10; attempt++) {
            const btn = document.querySelector('.art-v2-img-menu[data-file-id="' + CSS.escape(fileId) + '"]');
            if (btn) {
                btn.click();
                const item = document.querySelector('.art-v2-context-menu[data-file-id="' + CSS.escape(fileId) +
                    '"] .art-v2-ctx-item[data-slot="' + slot + '"]');
                if (item) { item.click(); return; }
                document.querySelectorAll('.art-v2-context-menu').forEach(m => m.remove());
            }
            await sleep(300);
        }
        throw new Error('uploaded, but could not pin it - use ⋮ > Pin as ' + SLOTS[slot].label + '.');
    }

    // ---- the two boxes ------------------------------------------------------

    function injectStyles() {
        if (document.getElementById('gg-pin-boxes-css')) return;
        const s = document.createElement('style');
        s.id = 'gg-pin-boxes-css';
        s.textContent = `
            .${WRAP_CLASS}{display:flex;gap:12px;margin:0 0 14px 0}
            .${WRAP_CLASS} .gg-pin-box{flex:1;min-width:0;display:flex;align-items:center;gap:10px;padding:14px 16px;
                border:2px dashed var(--gg-c);background:var(--gg-bg);border-radius:8px;cursor:pointer;
                transition:background .15s, transform .15s;user-select:none}
            .${WRAP_CLASS} .gg-pin-box:hover{background:var(--gg-bg2)}
            .${WRAP_CLASS} .gg-pin-box.gg-over{background:var(--gg-bg2);transform:scale(1.01);border-style:solid}
            .${WRAP_CLASS} .gg-pin-box.gg-busy{cursor:progress;opacity:.75}
            .${WRAP_CLASS} .gg-pin-box .material-icons{font-size:26px;color:var(--gg-c)}
            .${WRAP_CLASS} .gg-pin-txt{display:flex;flex-direction:column;min-width:0;line-height:1.25}
            .${WRAP_CLASS} .gg-pin-title{font-weight:600;font-size:13px;color:#1f2937}
            .${WRAP_CLASS} .gg-pin-sub{font-size:11px;color:#6b7280;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
            .${WRAP_CLASS} input[type=file]{display:none}
            #art_v2_image_grid.gg-has-swap{position:relative}
            #art_v2_image_grid .gg-pin-swap{position:absolute;z-index:5;transform:translate(-50%,-50%)}
            .gg-pin-swap{flex:0 0 auto;align-self:center;width:34px;height:34px;border-radius:50%;
                border:1px solid #d1d5db;background:#fff;color:#374151;cursor:pointer;display:flex;align-items:center;
                justify-content:center;padding:0;box-shadow:0 1px 4px rgba(0,0,0,.18)}
            .gg-pin-swap:hover{background:#f3f4f6;border-color:#9ca3af}
            .gg-pin-swap .material-icons{font-size:20px}
            .gg-pin-swap.gg-hidden{display:none}
            .gg-pin-swap.gg-spin .material-icons{animation:gg-spin 1s linear infinite}
            @keyframes gg-spin{to{transform:rotate(360deg)}}
        `;
        document.head.appendChild(s);
    }

    function makeSwapButton(extraClass) {
        const swap = document.createElement('button');
        swap.type = 'button';
        swap.className = 'gg-pin-swap ' + extraClass;
        swap.title = 'Swap Zoomed and Placement';
        swap.innerHTML = '<span class="material-icons">swap_horiz</span>';
        swap.draggable = false;
        ['mousedown', 'dragstart'].forEach(ev => swap.addEventListener(ev, e => e.stopPropagation()));
        swap.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); requestSwap(); });
        return swap;
    }

    // Sit the swap button in the gap between the Zoomed and Placement cards.
    // Returns false if they aren't side by side on the same row.
    function placeGridSwap(show) {
        const grid = document.getElementById('art_v2_image_grid');
        if (!grid) return false;
        let btn = grid.querySelector('.gg-pin-swap-grid');
        const z = pinnedId('image1'), p = pinnedId('image2');
        const zc = z && grid.querySelector(CARD_SEL + '[data-file-id="' + CSS.escape(z) + '"]');
        const pc = p && grid.querySelector(CARD_SEL + '[data-file-id="' + CSS.escape(p) + '"]');
        if (!show || !zc || !pc || zc === pc) { if (btn) btn.classList.add('gg-hidden'); return false; }
        const zr = zc.getBoundingClientRect(), pr = pc.getBoundingClientRect();
        if (Math.abs(zr.top - pr.top) > 5) { if (btn) btn.classList.add('gg-hidden'); return false; }
        const left = zr.left < pr.left ? zr : pr, right = zr.left < pr.left ? pr : zr;
        if (right.left - left.right > 60) { if (btn) btn.classList.add('gg-hidden'); return false; }   // not neighbors
        if (!btn) {
            btn = makeSwapButton('gg-pin-swap-grid');
            grid.classList.add('gg-has-swap');
            grid.appendChild(btn);
        }
        const g = grid.getBoundingClientRect();
        const thumb = zc.querySelector('.thumb');
        const tr = thumb ? thumb.getBoundingClientRect() : zr;
        const x = Math.round((left.right + right.left) / 2 - g.left + grid.scrollLeft);
        const y = Math.round(tr.top + tr.height / 2 - g.top + grid.scrollTop);
        if (btn.style.left !== x + 'px') btn.style.left = x + 'px';
        if (btn.style.top !== y + 'px') btn.style.top = y + 'px';
        btn.classList.remove('gg-hidden');
        return true;
    }

    function makeBox(slot) {
        const cfg = SLOTS[slot];
        const box = document.createElement('div');
        box.className = 'gg-pin-box';
        box.setAttribute('data-slot', slot);
        box.style.setProperty('--gg-c', cfg.color);
        box.style.setProperty('--gg-bg', cfg.bg);
        box.style.setProperty('--gg-bg2', cfg.bg.replace('0.06', '0.16'));
        box.innerHTML =
            '<span class="material-icons">' + cfg.icon + '</span>' +
            '<div class="gg-pin-txt"><span class="gg-pin-title"></span><span class="gg-pin-sub"></span></div>' +
            '<input type="file" accept="image/*">';

        const input = box.querySelector('input');
        box.addEventListener('click', e => {
            if (e.target === input || busy[slot]) return;
            input.value = '';
            input.click();
        });
        input.addEventListener('change', () => {
            const f = input.files && input.files[0];
            if (input.files.length > 1) toast('One image per box - only "' + f.name + '" was used.', true);
            enqueue(slot, f);
        });

        // Drops on a box are ours - don't let Teesom's big drop zone grab them too.
        ['dragenter', 'dragover'].forEach(ev => box.addEventListener(ev, e => {
            if (!e.dataTransfer || Array.from(e.dataTransfer.types || []).indexOf('Files') === -1) return;
            e.preventDefault(); e.stopPropagation();
            e.dataTransfer.dropEffect = 'copy';
            box.classList.add('gg-over');
        }));
        box.addEventListener('dragleave', e => {
            if (!box.contains(e.relatedTarget)) box.classList.remove('gg-over');
        });
        box.addEventListener('drop', e => {
            if (!e.dataTransfer || !e.dataTransfer.files.length) return;
            e.preventDefault(); e.stopPropagation();
            box.classList.remove('gg-over');
            const card = box.closest('.art-v2-img-dropzone');
            if (card) card.classList.remove('art-v2-img-dropzone--drag-over');
            const files = Array.from(e.dataTransfer.files).filter(f => /^image\//.test(f.type));
            if (files.length > 1) toast('One image per box - only "' + files[0].name + '" was used.', true);
            enqueue(slot, files[0] || e.dataTransfer.files[0]);
        });
        return box;
    }

    function updateBox(box) {
        const slot = box.getAttribute('data-slot');
        const cfg = SLOTS[slot];
        const current = pinnedName(slot);
        const title = busy[slot] ? busy[slot] : (current ? 'Replace ' : 'Upload ') + cfg.label;
        const sub = busy[slot] ? '' : (current ? 'Now: ' + current : 'Click or drop an image - pinned automatically');
        box.classList.toggle('gg-busy', !!busy[slot]);
        const t = box.querySelector('.gg-pin-title'), s = box.querySelector('.gg-pin-sub');
        if (t.textContent !== title) t.textContent = title;
        if (s.textContent !== sub) { s.textContent = sub; s.title = sub; }
    }

    function render() {
        const card = document.querySelector(DROPZONE_CARD);
        if (!card) return;
        const content = card.querySelector('.jcw-slideout-card-content');
        if (!content) return;
        let wrap = content.querySelector('.' + WRAP_CLASS);
        if (!wrap) {
            injectStyles();
            wrap = document.createElement('div');
            wrap.className = WRAP_CLASS;
            wrap.appendChild(makeBox('image1'));
            wrap.appendChild(makeSwapButton('gg-pin-swap-boxes'));   // fallback spot
            wrap.appendChild(makeBox('image2'));
            content.insertBefore(wrap, content.firstChild);
        }
        wrap.querySelectorAll('.gg-pin-box').forEach(updateBox);
        const z = pinnedId('image1'), p = pinnedId('image2');
        const canSwap = !!(swapping || (z && p && z !== p && !busy.image1 && !busy.image2));
        const inGrid = placeGridSwap(canSwap);
        const fallback = wrap.querySelector('.gg-pin-swap-boxes');
        fallback.classList.toggle('gg-hidden', !canSwap || inGrid);
        document.querySelectorAll('.gg-pin-swap').forEach(b => {
            b.classList.toggle('gg-spin', swapping);
            b.disabled = swapping;
        });
    }

    // Teesom re-draws the Images tab often - put the boxes back whenever they go missing.
    let queued = false;
    new MutationObserver(function () {
        if (queued) return;
        queued = true;
        setTimeout(function () { queued = false; render(); watchForUploads(); }, 60);
    }).observe(document.body, { childList: true, subtree: true });

    window.addEventListener('resize', () => render());
    render();
})();

// =====================================================================
// QUICK DELETE ✕ - a light-gray ✕ to the left of each line item's checkbox
// on quotes/orders (turns red on hover). One click runs that row's own
// ⋮ > Delete, so Teesom does the delete the way it normally does.
// =====================================================================
(function () {
    'use strict';
    if (!/\/saiw\/orderentry\.asp/i.test(location.pathname)) return;

    // Set to true if you want a "Delete this item?" confirm before it runs.
    // (Teesom may still show its own confirm after this - that's left alone.)
    const ASK_FIRST = false;

    const css = document.createElement('style');
    css.textContent = `
        .gg-del-x {
            display:inline-flex; align-items:center; justify-content:center;
            width:16px; height:20px; margin-right:4px; padding:0;
            border:none; background:none; outline:none; box-shadow:none;
            color:#bbb; font:14px/1 Arial,sans-serif; cursor:pointer;
            vertical-align:middle; transition:color .15s;
        }
        .gg-del-x:hover { color:#d9534f; }
        .gg-del-x.gg-busy { opacity:.4; pointer-events:none; }
    `;
    document.head.appendChild(css);

    function addButtons() {
        document.querySelectorAll('.order-detail-row').forEach(row => {
            const chk = row.querySelector('.btnoelinechkbox');
            if (!chk || row.querySelector('.gg-del-x')) return;
            // Only rows that actually have a ⋮ menu (i.e. can be deleted)
            if (!row.querySelector('.dropdown-toggle')) return;

            const x = document.createElement('button');
            x.type = 'button';
            x.className = 'gg-del-x';
            x.title = 'Delete this line item';
            x.textContent = '✕';
            x.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                deleteRow(row, x);
            });
            // Teesom (and the drag-rows code) read the row's FIRST child for its id - never take that spot.
            if (chk.parentNode === row && row.firstElementChild === chk) chk.after(x);
            else chk.parentNode.insertBefore(x, chk);
        });
    }

    function findDeleteItem(row) {
        return [...row.querySelectorAll('.dropdown-menu li.bsdropdownli')]
            .find(li => li.textContent.trim().toLowerCase() === 'delete');
    }

    function deleteRow(row, x) {
        if (ASK_FIRST && !confirm('Delete this line item?')) return;

        const toggle = row.querySelector('.dropdown-toggle');
        if (!toggle) return alert('Could not find the ⋮ menu for this row.');

        x.classList.add('gg-busy');
        toggle.click(); // open Teesom's row menu (it builds the items on open)

        let tries = 0;
        const t = setInterval(() => {
            const del = findDeleteItem(row);
            if (del) {
                clearInterval(t);
                (del.querySelector('a') || del).click();
                setTimeout(() => x.classList.remove('gg-busy'), 1500);
            } else if (++tries > 30) { // ~3 seconds
                clearInterval(t);
                x.classList.remove('gg-busy');
                alert('Delete option not found in the row menu.');
            }
        }, 100);
    }

    addButtons();
    // Teesom redraws rows after edits/adds, so keep watching
    let pending = false;
    new MutationObserver(() => {
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => { pending = false; addButtons(); });
    }).observe(document.body, { childList: true, subtree: true });
})();
