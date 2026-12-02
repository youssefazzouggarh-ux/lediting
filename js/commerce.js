/* Commerce layer. Two carts with one interface:
 *  - ShopifyCart: Shopify Storefront API (cart*, checkoutUrl) when window.LE_CONFIG.shopify is set.
 *  - LocalCart: same behaviour stored in localStorage, used when the store is not connected yet.
 * Cart shape returned to the UI: { id, lines:[{id, handle, title, image, qty, price, compareAt}], count,
 *   subtotal, total, compareTotal, codes:[{code, applicable}], checkoutUrl, mode }
 */
(function () {
  const CFG = window.LE_CONFIG || {};
  const CATALOG = window.LE_CATALOG || {};
  const KEY = 'le_cart_v1';
  let liveCurrency = null; // currency Shopify actually charges in, once the API has answered
  const money = (n) => {
    const v = Number(n || 0);
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: liveCurrency || CFG.currency || 'USD', minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(v);
  };

  /* ---------------- Shopify Storefront API ---------------- */
  const sf = CFG.shopify && CFG.shopify.domain && CFG.shopify.token ? CFG.shopify : null;
  async function gql(query, variables) {
    const res = await fetch(`${sf.endpoint || `https://${sf.domain}`}/api/${sf.version}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': sf.token, Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new Error(`Storefront API ${res.status}`);
    const json = await res.json();
    if (json.errors && json.errors.length) throw new Error(json.errors.map((e) => e.message).join('; '));
    return json.data;
  }
  const CART_FIELDS = `id checkoutUrl totalQuantity
    discountCodes { code applicable }
    cost { subtotalAmount { amount currencyCode } totalAmount { amount currencyCode } }
    lines(first: 50) { nodes { id quantity
      cost { totalAmount { amount } compareAtAmountPerQuantity { amount } amountPerQuantity { amount } }
      merchandise { ... on ProductVariant { id product { handle title } image { url } } } } }`;
  const USER_ERR = 'userErrors { field message code }';
  const PRODUCT_Q = `query P($q:String!){ products(first: 50, query: $q) { nodes { handle title availableForSale
    variants(first: 1) { nodes { id availableForSale price { amount currencyCode } compareAtPrice { amount } } } } } }`;

  let variantMap = null; // handle -> {variantId, price, compareAt, available}
  async function loadVariants() {
    if (variantMap) return variantMap;
    const handles = Object.values(CATALOG).map((p) => p.shopifyHandle || p.handle);
    const d = await gql(PRODUCT_Q, { q: handles.map((h) => `handle:${h}`).join(' OR ') });
    variantMap = {};
    for (const p of d.products.nodes) {
      const v = p.variants.nodes[0];
      if (!v) continue;
      liveCurrency = v.price.currencyCode || liveCurrency;
      const local = Object.values(CATALOG).find((x) => (x.shopifyHandle || x.handle) === p.handle);
      variantMap[local ? local.handle : p.handle] = { variantId: v.id, price: Number(v.price.amount), compareAt: v.compareAtPrice ? Number(v.compareAtPrice.amount) : null, available: v.availableForSale && p.availableForSale };
    }
    return variantMap;
  }
  function fromShopify(c) {
    if (!c) return empty('shopify');
    liveCurrency = c.cost.totalAmount.currencyCode || liveCurrency;
    const byVariant = {};
    if (variantMap) for (const [h, v] of Object.entries(variantMap)) byVariant[v.variantId] = h;
    const lines = c.lines.nodes.map((l) => {
      const handle = byVariant[l.merchandise.id] || l.merchandise.product.handle;
      const local = CATALOG[handle] || {};
      return { id: l.id, handle, title: l.merchandise.product.title, image: local.imageSm || (l.merchandise.image && l.merchandise.image.url) || '', qty: l.quantity,
        price: Number(l.cost.amountPerQuantity.amount), compareAt: l.cost.compareAtAmountPerQuantity ? Number(l.cost.compareAtAmountPerQuantity.amount) : null };
    });
    const compareTotal = lines.reduce((s, l) => s + (l.compareAt || l.price) * l.qty, 0);
    return { id: c.id, lines, count: c.totalQuantity, subtotal: Number(c.cost.subtotalAmount.amount), total: Number(c.cost.totalAmount.amount), compareTotal,
      codes: c.discountCodes || [], checkoutUrl: c.checkoutUrl, mode: 'shopify' };
  }
  function errCheck(payload) {
    const e = payload && payload.userErrors && payload.userErrors[0];
    if (e) throw new Error(e.message);
    return payload.cart;
  }
  const ShopifyCart = {
    mode: 'shopify',
    id: () => localStorage.getItem(KEY + '_sf'),
    async get() {
      await loadVariants().catch(() => {});
      const id = this.id();
      if (!id) return empty('shopify');
      const d = await gql(`query C($id:ID!){ cart(id:$id){ ${CART_FIELDS} } }`, { id });
      if (!d.cart) { localStorage.removeItem(KEY + '_sf'); return empty('shopify'); }
      return fromShopify(d.cart);
    },
    async add(handle, qty = 1) {
      const map = await loadVariants();
      const v = map[handle];
      if (!v) throw new Error('This product is not in the Shopify store yet.');
      if (!v.available) throw new Error('This product is not available right now.');
      const lines = [{ merchandiseId: v.variantId, quantity: qty }];
      let cart;
      if (this.id()) {
        try {
          const d = await gql(`mutation A($id:ID!,$lines:[CartLineInput!]!){ cartLinesAdd(cartId:$id, lines:$lines){ cart{ ${CART_FIELDS} } ${USER_ERR} } }`, { id: this.id(), lines });
          cart = errCheck(d.cartLinesAdd);
        } catch (e) { localStorage.removeItem(KEY + '_sf'); cart = null; } // expired or completed cart: start a new one
      }
      if (!cart) {
        const d = await gql(`mutation N($input:CartInput!){ cartCreate(input:$input){ cart{ ${CART_FIELDS} } ${USER_ERR} } }`, { input: { lines } });
        cart = errCheck(d.cartCreate);
        localStorage.setItem(KEY + '_sf', cart.id);
      }
      return fromShopify(cart);
    },
    async update(lineId, qty) {
      if (qty <= 0) return this.remove(lineId);
      const d = await gql(`mutation U($id:ID!,$lines:[CartLineUpdateInput!]!){ cartLinesUpdate(cartId:$id, lines:$lines){ cart{ ${CART_FIELDS} } ${USER_ERR} } }`, { id: this.id(), lines: [{ id: lineId, quantity: qty }] });
      return fromShopify(errCheck(d.cartLinesUpdate));
    },
    async remove(lineId) {
      const d = await gql(`mutation R($id:ID!,$ids:[ID!]!){ cartLinesRemove(cartId:$id, lineIds:$ids){ cart{ ${CART_FIELDS} } ${USER_ERR} } }`, { id: this.id(), ids: [lineId] });
      return fromShopify(errCheck(d.cartLinesRemove));
    },
    async setCodes(codes) {
      const d = await gql(`mutation D($id:ID!,$codes:[String!]!){ cartDiscountCodesUpdate(cartId:$id, discountCodes:$codes){ cart{ ${CART_FIELDS} } ${USER_ERR} } }`, { id: this.id(), codes });
      return fromShopify(errCheck(d.cartDiscountCodesUpdate));
    },
    async applyCode(code) {
      const cur = await this.get();
      const keep = cur.codes.map((c) => c.code).filter((c) => c.toUpperCase() !== code.toUpperCase());
      const cart = await this.setCodes([...keep, code]);
      const hit = cart.codes.find((c) => c.code.toUpperCase() === code.toUpperCase());
      if (!hit || !hit.applicable) {
        const cleaned = await this.setCodes(keep);
        const err = new Error(`${code} is not valid for this cart.`); err.cart = cleaned; throw err;
      }
      return cart;
    },
    async removeCode(code) {
      const cur = await this.get();
      return this.setCodes(cur.codes.map((c) => c.code).filter((c) => c !== code));
    },
    async checkout() {
      const cart = await this.get();
      if (!cart.checkoutUrl) throw new Error('Your cart is empty.');
      return cart.checkoutUrl;
    },
  };

  /* ---------------- Local cart (store not connected) ---------------- */
  function empty(mode) { return { id: null, lines: [], count: 0, subtotal: 0, total: 0, compareTotal: 0, codes: [], checkoutUrl: null, mode }; }
  function readLocal() { try { return JSON.parse(localStorage.getItem(KEY)) || { lines: [], codes: [] }; } catch { return { lines: [], codes: [] }; } }
  function writeLocal(s) { localStorage.setItem(KEY, JSON.stringify(s)); return shapeLocal(s); }
  function shapeLocal(s, mode = 'local') {
    const lines = s.lines.filter((l) => CATALOG[l.handle]).map((l) => {
      const p = CATALOG[l.handle];
      return { id: l.id, handle: l.handle, title: p.title, image: p.imageSm, qty: l.qty, price: p.price, compareAt: p.compareAt || null };
    });
    const subtotal = lines.reduce((s2, l) => s2 + l.price * l.qty, 0);
    const compareTotal = lines.reduce((s2, l) => s2 + (l.compareAt || l.price) * l.qty, 0);
    return { id: 'local', lines, count: lines.reduce((n, l) => n + l.qty, 0), subtotal, total: subtotal, compareTotal, codes: [], checkoutUrl: null, mode };
  }
  const LocalCart = {
    mode: 'local',
    async get() { return shapeLocal(readLocal()); },
    async add(handle, qty = 1) {
      if (!CATALOG[handle]) throw new Error('Unknown product.');
      const s = readLocal();
      const line = s.lines.find((l) => l.handle === handle);
      if (line) line.qty += qty; else s.lines.push({ id: 'l_' + handle, handle, qty });
      return writeLocal(s);
    },
    async update(id, qty) {
      const s = readLocal();
      s.lines = s.lines.map((l) => (l.id === id ? { ...l, qty } : l)).filter((l) => l.qty > 0);
      return writeLocal(s);
    },
    async remove(id) { return this.update(id, 0); },
    async applyCode(code) {
      const err = new Error(`Codes are checked by Shopify. Connect the store to use ${code}.`); err.cart = await this.get(); throw err;
    },
    async removeCode() { return this.get(); },
    async checkout() { throw new Error('Checkout opens once the Shopify store is connected.'); },
  };


  /* ---------------- Gumroad checkout (cart kept here, payment on Gumroad) ----------------
   * Gumroad is merchant of record: cards + PayPal, no company needed. One URL opens its checkout
   * with every product: https://gumroad.com/checkout?product=ID&product=ID (tested 2 Dec 2026).
   * Digital licences: one of each product per order, codes are typed on Gumroad's page. */
  const gum = CFG.gumroad && CFG.gumroad.products ? CFG.gumroad : null;
  const GKEY = KEY + '_gr';
  function readG() { try { return JSON.parse(localStorage.getItem(GKEY)) || { lines: [] }; } catch { return { lines: [] }; } }
  function writeG(s) { localStorage.setItem(GKEY, JSON.stringify(s)); return shapeLocal(s, 'gumroad'); }
  const GumroadCart = {
    mode: 'gumroad',
    async get() { return shapeLocal(readG(), 'gumroad'); },
    async add(handle) {
      if (!CATALOG[handle] || !gum.products[handle]) throw new Error('This product cannot be bought online yet.');
      const s = readG();
      if (!s.lines.find((l) => l.handle === handle)) s.lines.push({ id: 'g_' + handle, handle, qty: 1 });
      return writeG(s);
    },
    async update(id, qty) {
      const s = readG();
      s.lines = s.lines.map((l) => (l.id === id ? { ...l, qty: Math.min(1, qty) } : l)).filter((l) => l.qty > 0);
      return writeG(s);
    },
    async remove(id) { return this.update(id, 0); },
    async applyCode(code) { const err = new Error(`Type ${code} on the payment page, in the discount field.`); err.cart = await this.get(); throw err; },
    async removeCode() { return this.get(); },
    async checkout() {
      const lines = (await this.get()).lines;
      if (!lines.length) throw new Error('Your cart is empty.');
      const q = lines.map((l) => 'product=' + encodeURIComponent(gum.products[l.handle])).join('&');
      return `${gum.url}?${q}`;
    },
    clear() { localStorage.removeItem(GKEY); },
  };

  /* ---------------- live prices ---------------- */
  async function hydratePrices() {
    if (!sf) return;
    try {
      const map = await loadVariants();
      document.querySelectorAll('[data-price]').forEach((el) => {
        const v = map[el.dataset.price];
        if (v) el.textContent = money(v.price);
      });
      document.querySelectorAll('[data-compare]').forEach((el) => {
        const v = map[el.dataset.compare];
        if (v) { el.textContent = v.compareAt && v.compareAt > v.price ? money(v.compareAt) : ''; el.hidden = !(v.compareAt > v.price); }
      });
      document.querySelectorAll('[data-add]').forEach((el) => {
        const v = map[el.dataset.add];
        if (v && !v.available) { el.disabled = true; el.textContent = 'Sold out'; }
      });
    } catch (e) { console.warn('[LE] price sync failed:', e.message); }
  }

  async function shopPolicy(field) {
    if (!sf) return null;
    const d = await gql(`{ shop { ${field} { title body } } }`);
    return d.shop[field];
  }

  const MODE = gum ? 'gumroad' : sf ? 'shopify' : 'local';
  window.LE = { cart: gum ? GumroadCart : sf ? ShopifyCart : LocalCart, money, mode: MODE, hydratePrices, shopPolicy, gql: sf ? gql : null };
  document.documentElement.classList.add(MODE);
})();
