// ==UserScript==
// @name         Teesom Print Menu + Trimmed Hamburger
// @namespace    https://github.com/ggsilkscreen/gg-tampermonkey
// @version      1.3.1
// @description  Adds a print icon next to the order hamburger menu (Box Label, Traveler, Production Sheet, Invoice, Quote), trims and tidies the hamburger, and shows Teesom's "Are you sure?" questions as a small popup next to where you clicked.
// @author       GG Silkscreen
// @match        https://app.teesom.com/saiw/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/ggsilkscreen/gg-tampermonkey/main/scripts/teesom-print-menu.user.js
// @downloadURL  https://raw.githubusercontent.com/ggsilkscreen/gg-tampermonkey/main/scripts/teesom-print-menu.user.js
// ==/UserScript==

(function () {
    'use strict';

    // Prints that move into the new print menu, in this order.
    // Only the ones Teesom shows on this page appear (Invoice on orders, Quote on quotes).
    const PRINTS = [
        { label: 'Box Label',        match: 'Print Box Label',     icon: 'fa-tag' },
        { label: 'Traveler',         match: 'Print Shop Traveler', icon: 'fa-paper-plane-o' },
        { label: 'Production Sheet', match: 'Print Work Order',    icon: 'fa-tint' },
        { label: 'Invoice',          match: 'Print Invoice',       icon: 'fa-file-text-o' },
        { label: 'Quote',            match: 'Print Quote',         icon: 'fa-file-o' },
    ];

    // Hamburger items renamed (Teesom's own click still runs).
    const RENAME = [
        { match: ['Create PO', 'Create Purchase Order'], label: 'Order Goods' },
    ];

    // Icons (Font Awesome 4.7, already loaded by Teesom) for the hamburger items, matched by their wording.
    // First match wins; an item with no match keeps no icon.
    const ICONS = [
        ['Order Goods', 'fa-shopping-cart'], ['Create PO', 'fa-shopping-cart'],
        ['Take Payment', 'fa-usd'],
        ['Unlock', 'fa-unlock'], ['Lock', 'fa-lock'],
        ['Re-Order', 'fa-repeat'], ['Reorder', 'fa-repeat'],
        ['Self Approve', 'fa-check-square-o'], ['Approve', 'fa-check-square-o'],
        ['Edit Order', 'fa-pencil'],
        ['Duplicate', 'fa-clone'], ['Copy', 'fa-clone'],
        ['Mark as Lost', 'fa-thumbs-o-down'], ['Lost', 'fa-thumbs-o-down'],
        ['Convert', 'fa-exchange'],
        ['Email', 'fa-envelope-o'], ['Send', 'fa-paper-plane-o'],
        ['Delete', 'fa-trash-o'], ['Void', 'fa-ban'], ['Cancel', 'fa-ban'],
        ['Note', 'fa-sticky-note-o'], ['History', 'fa-history'],
        // Matched anywhere in the wording (Teesom words these a few ways: "Followup on Quote", "Follow Up", "Get Latest Cost").
        ['~follow', 'fa-comments-o'], ['~latest cost', 'fa-refresh'], ['~cost', 'fa-refresh'],
    ];

    // Hamburger items moved to the bottom of the menu.
    const TO_BOTTOM = ['Edit Order'];

    // Items hidden from the hamburger entirely.
    const REMOVE = [
        'Print Packing Slip',
        'Edit Art',
        'Customer View',
        'Send Customer Message',
        'View Names and Numbers',
        'Goods Overview',
        'Check Stock',
    ];

    const HIDE_CLASS = 'gg-pm-hidden';

    const style = document.createElement('style');
    style.textContent = `
        .${HIDE_CLASS} { display: none !important; }
        .gg-print-menu-wrap { display: inline-block; margin-right: 4px; margin-top: 4px; vertical-align: top; }
        .gg-print-menu-wrap .dropdown-menu > li > a { cursor: pointer; }
        .gg-print-menu-wrap .dropdown-menu > li > a .fa { width: 16px; margin-right: 6px; color: #555; }
        .order-action-drop-menu > li > a .gg-pm-icon { width: 16px; margin-right: 6px; color: #555; text-align: center; }
    `;
    document.head.appendChild(style);

    const textOf = (li) => {
        const a = li.querySelector('a');
        return a ? a.textContent.replace(/\*/g, '').trim() : '';
    };
    const startsWithAny = (txt, list) => list.some((m) => txt.startsWith(m));

    function findItem(menu, match) {
        return [...menu.children].find((li) => textOf(li).startsWith(match));
    }

    // Swap the visible words, keeping any icon in the link.
    function renameItem(li, label) {
        const a = li.querySelector('a');
        if (!a || a.dataset.ggRenamed === label) return;
        const node = [...a.childNodes].reverse().find((n) => n.nodeType === 3 && n.textContent.trim());
        if (node) node.textContent = ' ' + label;
        else a.appendChild(document.createTextNode(' ' + label));
        a.dataset.ggRenamed = label;
    }

    function addIcon(li) {
        const a = li.querySelector('a');
        if (!a || a.querySelector('.gg-pm-icon')) return;
        const t = a.textContent.replace(/\*/g, '').trim();
        const low = t.toLowerCase();
        const hit = t && ICONS.find(([m]) => (m[0] === '~' ? low.includes(m.slice(1)) : low.startsWith(m.toLowerCase())));
        if (!hit) return;
        const i = document.createElement('span');
        i.className = 'fa ' + hit[1] + ' gg-pm-icon';
        i.setAttribute('aria-hidden', 'true');
        a.insertBefore(i, a.firstChild);
    }

    function tidyHamburger(menu) {
        [...menu.children].forEach((li) => {
            const a = li.querySelector('a');
            const t = a && a.dataset.ggRenamed ? '' : textOf(li);
            const r = t && RENAME.find((x) => startsWithAny(t, x.match));
            if (r) renameItem(li, r.label);
            addIcon(li);
        });
        // Move "Edit Order" to the very end, only when it isn't there already (avoids redraw loops).
        TO_BOTTOM.forEach((m) => {
            const li = findItem(menu, m);
            if (li && menu.lastElementChild !== li) menu.appendChild(li);
        });
    }

    function trimHamburger(menu) {
        [...menu.children].forEach((li) => {
            const t = textOf(li);
            if (li.classList.contains('divider')) {
                li.classList.add(HIDE_CLASS); // no separator lines at all
                return;
            }
            if (!t) return;
            if (startsWithAny(t, REMOVE) || PRINTS.some((p) => t.startsWith(p.match))) {
                li.classList.add(HIDE_CLASS);
            }
        });
    }

    function buildPrintMenu(hamburgerDropdown, menu) {
        if (hamburgerDropdown.parentElement.querySelector('.gg-print-menu-wrap')) return;

        const wrap = document.createElement('div');
        wrap.className = 'dropdown gg-print-menu-wrap';
        wrap.innerHTML = `
            <button type="button" class="btn btn-default dropdown-toggle btn-sm" data-toggle="dropdown" title="Print">
                <span class="fa fa-print"></span>
            </button>
            <ul class="dropdown-menu dropdown-menu-right"></ul>`;
        const ul = wrap.querySelector('ul');

        PRINTS.forEach((p) => {
            const li = document.createElement('li');
            li.dataset.ggMatch = p.match;
            li.innerHTML = `<a href="#"><span class="fa ${p.icon}"></span>${p.label}</a>`;
            li.querySelector('a').addEventListener('click', (e) => {
                e.preventDefault();
                // Re-find each time in case Teesom rebuilt the menu.
                const currentMenu = document.querySelector('.order-action-drop-menu') || menu;
                const orig = findItem(currentMenu, p.match);
                const origA = orig && orig.querySelector('a');
                if (!origA) {
                    console.warn('[GG Print Menu] Could not find Teesom item:', p.match);
                    return;
                }
                // Clicking the original (hidden) item runs Teesom's own print handler.
                origA.click();
            });
            ul.appendChild(li);
        });

        // Each time the print menu opens, show only the prints Teesom offers on this page.
        wrap.querySelector('button').addEventListener('click', () => {
            const currentMenu = document.querySelector('.order-action-drop-menu') || menu;
            ul.querySelectorAll('li').forEach((li) => { li.style.display = findItem(currentMenu, li.dataset.ggMatch) ? '' : 'none'; });
        });
        ul.querySelectorAll('li').forEach((li) => { li.style.display = findItem(menu, li.dataset.ggMatch) ? '' : 'none'; });

        hamburgerDropdown.parentElement.insertBefore(wrap, hamburgerDropdown);
    }

    function apply() {
        const menu = document.querySelector('.order-action-drop-menu');
        if (!menu) return false;
        const hamburgerDropdown = menu.closest('.dropdown');
        if (!hamburgerDropdown) return false;
        trimHamburger(menu);
        tidyHamburger(menu);
        buildPrintMenu(hamburgerDropdown, menu);
        return true;
    }

    // Run now, then keep re-applying if Teesom redraws the header.
    let pending = false;
    const observer = new MutationObserver(() => {
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => {
            pending = false;
            observer.disconnect();
            apply();
            observer.observe(document.body, { childList: true, subtree: true });
        });
    });

    apply();
    observer.observe(document.body, { childList: true, subtree: true });

    // ------------------------------------------------------------------ small "Are you sure?" popups (v1.3.0)
    // Teesom asks two ways:
    //  1. Its Bootstrap confirm windows (CONFIRM DELETE and friends, listed in SMALL_MODALS): the same window, with Teesom's own
    //     buttons, is shrunk and moved next to the click, and the dark screen behind it is hidden (v1.3.1).
    //  2. jcwConfirm(title, message, onAccept, onReject, options): swapped for a small popup next to the click; Teesom's own
    //     accept/cancel actions still run. A three-button question keeps Teesom's own window.
    let lastClick = null;
    let closeCurrent = null;
    document.addEventListener('pointerdown', (e) => { lastClick = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);

    const popStyle = document.createElement('style');
    popStyle.textContent = `
        .gg-pop { position: fixed; z-index: 100000; width: 260px; background: #fff; border: 1px solid #c8d0da; border-radius: 8px;
            box-shadow: 0 6px 22px rgba(0,0,0,.18); padding: 10px 12px; font: 13px/1.35 Arial, sans-serif; color: #222; }
        .gg-pop b { display: block; font-size: 13px; margin-bottom: 4px; color: #073763; }
        .gg-pop .gg-pop-msg { margin-bottom: 10px; max-height: 160px; overflow: auto; }
        .gg-pop .gg-pop-btns { display: flex; justify-content: flex-end; gap: 6px; }
        .gg-pop button { border: 1px solid #c8d0da; background: #fff; border-radius: 5px; padding: 4px 12px; cursor: pointer; font-size: 13px; }
        .gg-pop button.gg-yes { background: #2b6cb0; border-color: #2b6cb0; color: #fff; }
        .gg-pop button.gg-yes.danger { background: #c0262d; border-color: #c0262d; }
        .gg-pop button:focus-visible { outline: 2px solid #073763; outline-offset: 2px; }
    `;
    document.head.appendChild(popStyle);

    function smallConfirm({ title, message, html, yesText, noText, danger, focusNo, onYes, onNo }) {
        if (closeCurrent) closeCurrent(false); // a new question cancels one still open
        const pop = document.createElement('div');
        pop.className = 'gg-pop';
        pop.setAttribute('role', 'alertdialog');
        pop.innerHTML = '<b></b><div class="gg-pop-msg"></div><div class="gg-pop-btns"><button type="button" class="gg-no"></button><button type="button" class="gg-yes"></button></div>';
        pop.querySelector('b').textContent = title || 'Are you sure?';
        const msg = pop.querySelector('.gg-pop-msg');
        if (html) msg.innerHTML = message || ''; else msg.textContent = message || '';
        if (!msg.textContent.trim()) msg.remove();
        const yes = pop.querySelector('.gg-yes'), no = pop.querySelector('.gg-no');
        yes.textContent = yesText || 'Yes';
        no.textContent = noText || 'Cancel';
        if (danger) yes.classList.add('danger');
        document.body.appendChild(pop);

        // Next to the click (just below and to the right), kept on screen; centered near the top if there was no recent click.
        const r = pop.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
        let x = vw / 2 - r.width / 2, y = 80;
        if (lastClick && Date.now() - lastClick.t < 4000) {
            x = lastClick.x + 8; y = lastClick.y + 12;
            if (x + r.width > vw - 8) x = lastClick.x - r.width - 8;
            if (y + r.height > vh - 8) y = lastClick.y - r.height - 12;
        }
        pop.style.left = Math.max(8, Math.min(x, vw - r.width - 8)) + 'px';
        pop.style.top = Math.max(8, Math.min(y, vh - r.height - 8)) + 'px';

        let done = false;
        const close = (ok) => {
            if (done) return;
            done = true;
            closeCurrent = null;
            pop.remove();
            document.removeEventListener('pointerdown', outside, true);
            document.removeEventListener('keydown', keys, true);
            try { ok ? onYes && onYes() : onNo && onNo(); } catch (err) { console.error('[GG popup]', err); }
        };
        const outside = (e) => { if (!pop.contains(e.target)) close(false); };
        const keys = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(false); } };
        closeCurrent = close;
        yes.addEventListener('click', () => close(true));
        no.addEventListener('click', () => close(false));
        setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', keys, true); }, 0);
        (focusNo ? no : yes).focus();
    }

    function wrapConfirms() {
        const w = window;
        if (typeof w.jcwConfirm === 'function' && !w.jcwConfirm.ggSmall) {
            const orig = w.jcwConfirm;
            const small = function (title, message, onAccept, onReject, options) {
                const o = options || {};
                if (o.thirdBtn) return orig.apply(this, arguments); // three choices: keep Teesom's own window
                smallConfirm({ title, message, yesText: o.acceptText || (o.danger ? 'Delete' : 'Confirm'), noText: o.cancelText, danger: !!o.danger, focusNo: !!o.focusCancel, onYes: onAccept, onNo: onReject });
            };
            small.ggSmall = true; small.ggOrig = orig;
            w.jcwConfirm = small;
        }
    }
    const SMALL_MODALS = ['modalconfirmdelete', 'modalconfirmgeneric', 'modal-confirm', 'modal-generic-confirm', 'modalconfirmunapply'];
    const modalStyle = document.createElement('style');
    modalStyle.textContent = `
        .modal.gg-small-modal { background: transparent; overflow: visible; }
        .modal.gg-small-modal .modal-dialog { position: fixed; margin: 0; width: 320px; max-width: calc(100vw - 16px); transform: none !important; transition: none !important; }
        .modal.gg-small-modal .modal-content { border-radius: 8px; box-shadow: 0 6px 22px rgba(0,0,0,.22); }
        .modal.gg-small-modal .modal-header { padding: 8px 12px; }
        .modal.gg-small-modal .modal-title { font-size: 14px; }
        .modal.gg-small-modal .modal-body { padding: 8px 12px; font-size: 13px; }
        .modal.gg-small-modal .modal-body p { margin: 0 0 4px; }
        .modal.gg-small-modal .modal-footer { padding: 8px 12px; }
        .modal.gg-small-modal .modal-footer .btn { padding: 4px 12px; font-size: 13px; }
        body.gg-small-modal-open .modal-backdrop { opacity: 0 !important; }
    `;
    document.head.appendChild(modalStyle);

    function placeNextToClick(dialog) {
        const r = dialog.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
        let x = vw / 2 - r.width / 2, y = 80;
        if (lastClick && Date.now() - lastClick.t < 4000) {
            x = lastClick.x + 8; y = lastClick.y + 12;
            if (x + r.width > vw - 8) x = lastClick.x - r.width - 8;
            if (y + r.height > vh - 8) y = lastClick.y - r.height - 12;
        }
        dialog.style.left = Math.max(8, Math.min(x, vw - r.width - 8)) + 'px';
        dialog.style.top = Math.max(8, Math.min(y, vh - r.height - 8)) + 'px';
        dialog.style.visibility = '';
    }
    function hookModals() {
        const $ = window.jQuery;
        if (!$ || hookModals.done) return;
        hookModals.done = true;
        const sel = SMALL_MODALS.map((id) => '#' + id).join(',');
        $(document).on('show.bs.modal', sel, function (e) {
            if (e.target !== this) return;
            this.classList.add('gg-small-modal');
            document.body.classList.add('gg-small-modal-open');
            const d = this.querySelector('.modal-dialog');
            if (d) d.style.visibility = 'hidden';
        });
        $(document).on('shown.bs.modal', sel, function (e) {
            if (e.target !== this) return;
            const d = this.querySelector('.modal-dialog');
            if (d) placeNextToClick(d);
            const no = this.querySelector('[data-dismiss="modal"], .btn-default');
            if (no) no.focus();
        });
        $(document).on('hidden.bs.modal', sel, function (e) {
            if (e.target !== this) return;
            if (!document.querySelector('.modal.gg-small-modal.in')) document.body.classList.remove('gg-small-modal-open');
        });
    }

    // Some Teesom pages load these a little later, so check again for a few seconds.
    hookModals();
    wrapConfirms();
    let tries = 0;
    const wrapTimer = setInterval(() => { wrapConfirms(); hookModals(); if (++tries >= 20) clearInterval(wrapTimer); }, 500);
})();
