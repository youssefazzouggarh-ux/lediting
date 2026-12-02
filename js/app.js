/* L'EDITING store UI. Needs commerce.js first. */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const CFG = window.LE_CONFIG || {};
  const CAT = window.LE_CATALOG || {};
  const { cart, money } = window.LE;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PLAY = '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1l7 4-7 4z" fill="currentColor"/></svg>';
  const PAUSE = '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1h2v8H2zM6 1h2v8H6z" fill="currentColor"/></svg>';

  /* ---------------- toast ---------------- */
  let toastEl, toastT;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2200);
  }

  /* ---------------- cart rendering ---------------- */
  const drawer = $('#cart'), ov = $('#ov');
  let lastFocus = null, state = null;
  function lineHTML(l) {
    const p = CAT[l.handle] || {};
    return `<div class="line" data-line="${esc(l.id)}">
      <a href="/products/${esc(l.handle)}"><img src="${esc(l.image || p.imageSm || '')}" alt="" width="56" height="56" loading="lazy"></a>
      <div><b><a href="/products/${esc(l.handle)}">${esc(l.title)}</a></b>
        <div class="lp">${money(l.price)}${l.compareAt && l.compareAt > l.price ? `<s>${money(l.compareAt)}</s>` : ''}</div>
        ${p.kind === 'bundle' ? `<div class="lnote">${l.qty > 1 ? `${l.qty} licences, one per editor` : 'One licence, one editor'}</div>` : ''}
        <div class="step" role="group" aria-label="Quantity">
          <button type="button" data-q="-1" aria-label="Decrease quantity" ${l.qty <= 1 ? 'disabled' : ''}>−</button>
          <span aria-live="polite">${l.qty}</span>
          <button type="button" data-q="1" aria-label="Increase quantity">+</button>
        </div></div>
      <button type="button" class="rm" data-rm aria-label="Remove ${esc(l.title)}">×</button></div>`;
  }
  function summaryHTML(c) {
    const saved = c.compareTotal - c.total;
    return `<form class="promo" data-promo novalidate><label class="sr" for="promo-${c.mode}">Promo code</label>
        <input id="promo-${c.mode}" name="code" placeholder="Promo code" autocomplete="off" autocapitalize="characters"><button type="submit">Apply</button></form>
      <div class="pmsg" data-pmsg hidden></div>
      ${c.codes.length ? `<div class="codes">${c.codes.map((d) => `<span>${esc(d.code)}<button type="button" data-rmcode="${esc(d.code)}" aria-label="Remove code ${esc(d.code)}">×</button></span>`).join('')}</div>` : ''}
      <div class="rows"><div><span>Subtotal</span><span>${money(c.subtotal)}</span></div>
        ${c.subtotal > c.total ? `<div><span>Discount</span><span>−${money(c.subtotal - c.total)}</span></div>` : ''}
        <div class="tot"><span>Total</span><span>${saved > 0.009 ? `<s>${money(c.compareTotal)}</s>` : ''}${money(c.total)}${saved > 0.009 ? `<em class="sv">Save ${money(saved)}</em>` : ''}</span></div></div>
      <div class="dinfo"><i>↓</i><span>Your files are ready right after payment: download link on the confirmation page and by email.</span></div>
      <button type="button" class="cobtn" data-checkout ${c.mode === 'local' ? 'aria-describedby="conote"' : ''}><svg width="13" height="14" viewBox="0 0 13 14" aria-hidden="true"><path d="M3 6V4a3.5 3.5 0 017 0v2h1a1 1 0 011 1v6a1 1 0 01-1 1H2a1 1 0 01-1-1V7a1 1 0 011-1zm1.6 0h3.8V4a1.9 1.9 0 00-3.8 0z" fill="currentColor"/></svg>Checkout →</button>
      ${c.mode === 'local' ? '<p class="conote" id="conote">Preview mode: checkout opens once the Shopify store is connected.</p>' : ''}
      ${payIcons()}`;
  }
  function payIcons() { return document.getElementById('tpl-pay') ? document.getElementById('tpl-pay').innerHTML : ''; }
  function render(c) {
    state = c;
    $$('[data-count]').forEach((el) => { el.textContent = c.count; el.toggleAttribute('data-zero', !c.count); });
    $$('[data-cart-view]').forEach((root) => {
      const body = $('[data-body]', root), foot = $('[data-foot]', root);
      root.classList.toggle('is-empty', !c.lines.length);
      if (!c.lines.length) {
        body.innerHTML = `<div class="empty"><p>Your cart is empty.</p><a class="pill" href="/collections/all">Continue shopping</a></div>`;
        foot.innerHTML = ''; foot.hidden = true;
      } else {
        body.innerHTML = c.lines.map(lineHTML).join('');
        foot.innerHTML = summaryHTML(c); foot.hidden = false;
      }
    });
  }
  async function run(fn, root) {
    const views = root ? [root] : $$('[data-cart-view]');
    views.forEach((v) => v.classList.add('busy'));
    try { const c = await fn(); render(c); return c; }
    catch (e) { if (e.cart) render(e.cart); throw e; }
    finally { views.forEach((v) => v.classList.remove('busy')); }
  }
  function openCart() {
    if (!drawer) { location.href = '/cart'; return; }
    lastFocus = document.activeElement;
    drawer.classList.add('on'); ov.classList.add('on'); drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    setTimeout(() => $('.x', drawer).focus(), 50);
  }
  function closeCart() {
    if (!drawer) return;
    drawer.classList.remove('on'); ov.classList.remove('on'); drawer.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (lastFocus) lastFocus.focus();
  }
  window.LE.openCart = openCart;

  document.addEventListener('click', async (e) => {
    const t = e.target;
    const opener = t.closest('[data-open-cart]');
    if (opener) { e.preventDefault(); openCart(); return; }
    if (t.closest('[data-close-cart]') || t === ov) { closeCart(); return; }
    const add = t.closest('[data-add]');
    if (add) {
      e.preventDefault();
      if (add.disabled) return;
      const qtyEl = add.dataset.qtyFrom ? $(add.dataset.qtyFrom) : null;
      const qty = Math.max(1, Math.min(99, parseInt(qtyEl ? qtyEl.value : '1', 10) || 1));
      const label = add.innerHTML; add.disabled = true; add.setAttribute('aria-busy', 'true');
      try {
        await run(() => cart.add(add.dataset.add, qty));
        toast('✓ Added to cart'); openCart();
      } catch (err) { toast(err.message); }
      finally { add.disabled = false; add.removeAttribute('aria-busy'); add.innerHTML = label; }
      return;
    }
    const view = t.closest('[data-cart-view]');
    if (!view) return;
    const line = t.closest('[data-line]');
    if (line && t.closest('[data-q]')) {
      const l = state.lines.find((x) => x.id === line.dataset.line);
      if (l) run(() => cart.update(l.id, l.qty + Number(t.closest('[data-q]').dataset.q))).catch((err) => toast(err.message));
    } else if (line && t.closest('[data-rm]')) {
      run(() => cart.remove(line.dataset.line)).then(() => toast('Removed from cart')).catch((err) => toast(err.message));
    } else if (t.closest('[data-rmcode]')) {
      run(() => cart.removeCode(t.closest('[data-rmcode]').dataset.rmcode)).catch((err) => toast(err.message));
    } else if (t.closest('[data-checkout]')) {
      const b = t.closest('[data-checkout]');
      b.disabled = true;
      try { const url = await cart.checkout(); location.href = url; }
      catch (err) { toast(err.message); b.disabled = false; }
    }
  });
  document.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-promo]');
    if (!f) return;
    e.preventDefault();
    const code = (f.code.value || '').trim().toUpperCase();
    const view = f.closest('[data-cart-view]');
    const msg = () => $('[data-pmsg]', view);
    if (!code) { msg().textContent = 'Enter a promo code first.'; msg().hidden = false; return; }
    try { await run(() => cart.applyCode(code)); toast(`Code ${code} applied`); const m = msg(); m.className = 'pmsg ok'; m.textContent = `Code ${code} applied.`; m.hidden = false; }
    catch (err) { const m = msg(); m.className = 'pmsg'; m.textContent = err.message; m.hidden = false; }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeCart(); closePop(); }
    if (e.key === 'Tab' && drawer && drawer.classList.contains('on')) { // focus trap
      const f = $$('a[href],button:not([disabled]),input', drawer).filter((x) => x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  cart.get().then(render).catch((e) => { console.warn('[LE] cart:', e.message); render({ lines: [], count: 0, codes: [], mode: window.LE.mode }); });

  /* ---------------- reveal on scroll ---------------- */
  const rv = $$('[data-rv]');
  rv.forEach((el) => {
    el.classList.add('rv');
    const sib = [...el.parentNode.children].filter((c) => c.hasAttribute('data-rv'));
    const i = sib.indexOf(el);
    if (i > 0) el.style.setProperty('--d', Math.min(i, 6) * 0.07 + 's');
  });
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((en) => en.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { threshold: 0.08 });
    rv.forEach((el) => io.observe(el));
  } else rv.forEach((el) => el.classList.add('in'));

  /* ---------------- audio players (one at a time) ---------------- */
  let cur = null;
  const fmt = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '–:––');
  function stopAll() {
    if (cur) { cur.audio.pause(); cur.audio.currentTime = 0; setUI(cur.el, false, 0); cur = null; }
  }
  function setUI(el, on, p) {
    el.classList.toggle('is', on);
    el.style.setProperty('--p', p + '%');
    const b = $('[data-play]', el) || el;
    b.innerHTML = on ? PAUSE : PLAY;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-label', (on ? 'Pause ' : 'Play ') + (el.dataset.name || 'preview'));
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-play]');
    if (!b) return;
    e.preventDefault();
    const el = b.closest('[data-audio]');
    if (cur && cur.el === el) { stopAll(); return; }
    stopAll();
    const audio = new Audio(el.dataset.audio);
    audio.preload = 'auto';
    cur = { el, audio };
    audio.addEventListener('timeupdate', () => { if (audio.duration) el.style.setProperty('--p', ((audio.currentTime / audio.duration) * 100).toFixed(1) + '%'); });
    audio.addEventListener('ended', stopAll);
    audio.play().then(() => setUI(el, true, 0)).catch(() => { toast('Could not play the preview.'); cur = null; });
  });
  $$('[data-audio] .dur').forEach((d) => { const s = Number(d.dataset.s); if (s) d.textContent = fmt(s); });

  /* ---------------- mobile menu ---------------- */
  {
    const bt = $('.burger'), mn = $('#mnav');
    if (bt && mn) {
      const esc1 = (e) => { if (e.key === 'Escape') { set(false); bt.focus(); } };
      const set = (open) => {
        bt.setAttribute('aria-expanded', String(open)); bt.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        if (open) { mn.hidden = false; requestAnimationFrame(() => mn.classList.add('on')); document.addEventListener('keydown', esc1); }
        else { mn.classList.remove('on'); setTimeout(() => { if (bt.getAttribute('aria-expanded') === 'false') mn.hidden = true; }, 250); document.removeEventListener('keydown', esc1); }
      };
      bt.addEventListener('click', () => set(bt.getAttribute('aria-expanded') !== 'true'));
      mn.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
      matchMedia('(min-width:861px)').addEventListener('change', (e) => { if (e.matches) set(false); });
    }
  }

  /* ---------------- gallery ---------------- */
  $$('[data-gallery]').forEach((g) => {
    const slides = $$('.main > [data-i]', g), thumbs = $$('.thumbs button', g), vbtn = $('.vbtn', g);
    const show = (i) => {
      slides.forEach((s) => { s.classList.toggle('on', +s.dataset.i === i); if (s.tagName === 'VIDEO' && +s.dataset.i !== i) s.pause(); });
      thumbs.forEach((t) => t.classList.toggle('on', +t.dataset.i === i));
      if (vbtn) vbtn.hidden = slides[i].tagName !== 'VIDEO';
    };
    thumbs.forEach((t) => t.addEventListener('click', () => show(+t.dataset.i)));
    if (vbtn) vbtn.addEventListener('click', () => {
      const v = slides.find((s) => s.tagName === 'VIDEO' && s.classList.contains('on'));
      if (!v) return;
      if (v.paused) { v.muted = false; v.controls = true; v.play(); vbtn.hidden = true; } else v.pause();
    });
  });

  /* ---------------- accordions: one open per group ---------------- */
  $$('[data-acc-group]').forEach((grp) => {
    const items = $$('details', grp);
    items.forEach((d) => d.addEventListener('toggle', () => { if (d.open) items.forEach((o) => { if (o !== d) o.open = false; }); }));
  });

  /* ---------------- sticky buy bars ---------------- */
  $$('[data-sbar]').forEach((bar) => {
    const anchor = $(bar.dataset.sbar);
    if (!anchor || !('IntersectionObserver' in window)) return;
    new IntersectionObserver(([en]) => {
      const past = !en.isIntersecting && en.boundingClientRect.top < 0;
      bar.classList.toggle('on', past);
      bar.setAttribute('aria-hidden', past ? 'false' : 'true');
    }).observe(anchor);
  });

  /* ---------------- countdown ---------------- */
  $$('[data-countdown]').forEach((el) => {
    const end = Date.parse(el.dataset.countdown);
    if (!end) { el.hidden = true; return; }
    const tick = () => {
      const s = Math.max(0, Math.floor((end - Date.now()) / 1000));
      const p = [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0'));
      $$('span', el).forEach((sp, i) => (sp.textContent = p[i]));
      if (!s) { clearInterval(t); el.closest('.annb') && (el.closest('.annb').hidden = true); }
    };
    const t = setInterval(tick, 1000); tick();
  });

  /* ---------------- email popup ---------------- */
  const pop = $('#pop');
  function closePop() { if (pop && pop.classList.contains('on')) { pop.classList.remove('on'); localStorage.setItem('le_pop', Date.now()); } }
  if (pop) {
    const last = +localStorage.getItem('le_pop') || 0;
    if (Date.now() - last > 7 * 864e5) setTimeout(() => pop.classList.add('on'), 9000);
    pop.addEventListener('click', (e) => { if (e.target === pop || e.target.closest('.x')) closePop(); });
  }

  /* ---------------- newsletter + contact ---------------- */
  async function sendForm(kind, data) {
    const nl = CFG.newsletter || {};
    if (kind === 'newsletter' && nl.provider === 'klaviyo') {
      const r = await fetch(`https://a.klaviyo.com/client/subscriptions/?company_id=${encodeURIComponent(nl.klaviyoPublicKey)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', revision: '2024-10-15' },
        body: JSON.stringify({ data: { type: 'subscription', attributes: { profile: { data: { type: 'profile', attributes: { email: data.email } } } }, relationships: { list: { data: { type: 'list', id: nl.klaviyoListId } } } } }),
      });
      if (!r.ok && r.status !== 202) throw new Error('Could not subscribe right now.');
      return;
    }
    const key = kind === 'newsletter' ? nl.web3formsAccessKey : CFG.contactKey;
    if (!key) throw new Error('nokey');
    const r = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ access_key: key, subject: kind === 'newsletter' ? 'New subscriber' : `Contact: ${data.subject || 'message'}`, ...data }) });
    const j = await r.json().catch(() => ({}));
    if (!j.success) throw new Error(j.message || 'Could not send right now.');
  }
  $$('form[data-form]').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const kind = f.dataset.form, msg = $('.msg', f), btn = $('button[type=submit]', f);
    if (!f.checkValidity()) { f.reportValidity(); return; }
    const data = Object.fromEntries(new FormData(f));
    if (data.botcheck) return;
    btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Sending…';
    try {
      await sendForm(kind, data);
      msg.className = 'msg ok'; msg.textContent = kind === 'newsletter' ? 'You are on the list.' : 'Thanks. Your message is on its way, you will get an answer by email.';
      f.reset();
    } catch (err) {
      if (err.message === 'nokey' && kind === 'contact') {
        const mail = `mailto:${CFG.email}?subject=${encodeURIComponent(data.subject || 'Question')}&body=${encodeURIComponent(`${data.message}\n\n${data.order ? `Order: ${data.order}\n` : ''}${data.name} <${data.email}>`)}`;
        msg.className = 'msg'; msg.innerHTML = `Opening your email app… If nothing happens, write to <a href="mailto:${esc(CFG.email)}">${esc(CFG.email)}</a>.`;
        location.href = mail;
      } else { msg.className = 'msg err'; msg.textContent = err.message === 'nokey' ? 'Sign-up is not connected yet.' : err.message; }
    } finally { btn.disabled = false; }
  }));

  /* ---------------- search ---------------- */
  const sr = $('[data-search-results]');
  if (sr) {
    const q = new URLSearchParams(location.search).get('q') || '';
    const input = $('input[name=q]'); if (input) input.value = q;
    const idx = window.LE_SEARCH || [];
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = terms.length ? idx.map((d) => ({ d, s: terms.reduce((n, t) => n + (d.title.toLowerCase().includes(t) ? 3 : 0) + (d.text.toLowerCase().includes(t) ? 1 : 0), 0) })).filter((x) => x.s > 0 && terms.every((t) => (x.d.title + ' ' + x.d.text).toLowerCase().includes(t))).sort((a, b) => b.s - a.s) : [];
    $('[data-search-count]').textContent = terms.length ? `${hits.length} result${hits.length === 1 ? '' : 's'} for “${q}”` : 'Search sounds, footage and tools.';
    sr.innerHTML = hits.map(({ d }) => `<a class="card" href="${esc(d.url)}"><div class="art">${d.img ? `<img src="${esc(d.img)}" alt="" loading="lazy">` : d.svg}</div><h3>${esc(d.title)}</h3><p class="pr"><small>${esc(d.kind)}</small></p></a>`).join('');
  }

  /* ---------------- policies (from Shopify when connected) ---------------- */
  const pol = $('[data-policy]');
  if (pol && window.LE.mode === 'shopify') {
    window.LE.shopPolicy(pol.dataset.policy).then((p) => { if (p && p.body) { pol.innerHTML = p.body; const h = $('[data-policy-title]'); if (h && p.title) h.textContent = p.title; } }).catch(() => {});
  }

  /* ---------------- account ---------------- */
  const acc = $('[data-account]');
  if (acc && CFG.accountUrl) { acc.href = CFG.accountUrl; acc.hidden = false; }

  window.LE.hydratePrices();
})();
