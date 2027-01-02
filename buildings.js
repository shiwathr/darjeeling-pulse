(function (root) {
  'use strict';

  const STALE_DAYS = 30;
  // Phones are shown only for advertised business numbers or owners who agreed to be listed here
  const PHONE_OK = ['business', 'owner-consent'];
  const TYPES = ['house', 'flat', 'hotel', 'commercial'];

  function safeUrl(value) {
    try {
      const u = new URL(value);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
    } catch {
      return null;
    }
  }

  function normalizePhone(value) {
    const digits = String(value || '').replace(/\D/g, '').replace(/^0+/, '');
    if (digits.length === 10) return `+91${digits}`;
    if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
    return null;
  }

  function publicPhone(item) {
    return PHONE_OK.includes(item.phoneBasis) ? normalizePhone(item.phone) : null;
  }

  function formatPrice(inr) {
    if (!Number.isFinite(inr) || inr <= 0) return 'Price on request';
    const short = (n) => String(Number(n.toFixed(2)));
    if (inr >= 1e7) return `₹${short(inr / 1e7)} crore`;
    if (inr >= 1e5) return `₹${short(inr / 1e5)} lakh`;
    return `₹${inr.toLocaleString('en-IN')}`;
  }

  function isStale(checkedOn, now = Date.now()) {
    const t = Date.parse(checkedOn);
    return Number.isNaN(t) || now - t > STALE_DAYS * 86400000;
  }

  function filterListings(listings, f) {
    const q = (f.query || '').trim().toLowerCase();
    const out = listings.filter((l) =>
      (!f.area || l.area === f.area) &&
      (!f.type || l.type === f.type) &&
      (!f.maxPrice || (l.priceInr > 0 && l.priceInr <= f.maxPrice)) &&
      (!q || [l.title, l.area, l.details, l.seller].join(' ').toLowerCase().includes(q)));
    if (f.sort === 'price') {
      return out.sort((a, b) => (a.priceInr || Infinity) - (b.priceInr || Infinity) || 0);
    }
    return out.sort((a, b) => String(b.checkedOn).localeCompare(String(a.checkedOn)));
  }

  const api = { safeUrl, normalizePhone, publicPhone, formatPrice, isStale, filterListings, TYPES, PHONE_OK };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
    return;
  }

  const $ = (id) => document.getElementById(id);
  let listings = [];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function link(className, text, href) {
    const a = el('a', className, text);
    a.href = href;
    if (href.startsWith('http')) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer nofollow';
    }
    return a;
  }

  function formatDate(iso) {
    return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN',
      { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }

  // Photos load from the advertiser's own site and are not copied here
  function photo(l) {
    const figure = el('figure', 'photo');
    const missing = () => figure.replaceChildren(el('span', 'no-photo', 'No building photo yet'));
    const url = safeUrl(l.photoUrl);
    if (!url) {
      missing();
      return figure;
    }
    const img = document.createElement('img');
    img.alt = `Advert photo: ${l.title}`;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', missing);
    img.src = url;
    figure.append(img, el('figcaption', '', `Photo: ${l.sourceName}`));
    return figure;
  }

  function card(l) {
    const node = el('article', 'listing');
    node.append(photo(l));
    node.append(el('p', 'place', [l.area, l.type].filter(Boolean).join(' · ')));
    node.append(el('h2', '', l.title));
    node.append(el('p', 'price', formatPrice(l.priceInr)));
    if (l.details) node.append(el('p', 'details', l.details));
    if (l.seller) node.append(el('p', 'seller', `Listed by ${l.seller}`));
    node.append(el('p', '', l.postedOn ? `Advertised ${formatDate(l.postedOn)}` : 'Advert date not shown'));
    const stale = isStale(l.checkedOn);
    node.append(el('p', stale ? 'stale' : '',
      `Advert last seen online ${formatDate(l.checkedOn)}${stale ? ' · may be sold' : ''}`));

    const actions = el('div', 'actions');
    const phone = publicPhone(l);
    if (phone) {
      actions.append(link('btn primary', `Call ${phone}`, `tel:${phone}`));
      if (l.whatsapp) actions.append(link('btn', 'WhatsApp', `https://wa.me/${phone.slice(1)}`));
    }
    const url = safeUrl(l.sourceUrl);
    if (url) actions.append(link('btn', `View on ${l.sourceName || 'original site'}`, url));
    node.append(actions);
    return node;
  }

  function render() {
    const shown = filterListings(listings, {
      query: $('f-query').value,
      area: $('f-area').value,
      type: $('f-type').value,
      maxPrice: Number($('f-price').value),
      sort: $('f-sort').value
    });
    $('results').replaceChildren(...shown.map(card));
    $('filters').hidden = listings.length === 0;
    $('status').textContent = listings.length === 0
      ? 'No buildings listed yet. Selling one? Send it to us below.'
      : shown.length === 0
        ? 'No buildings match these filters.'
        : `${shown.length} building${shown.length === 1 ? '' : 's'} for sale`;
  }

  $('filters').addEventListener('input', render);
  $('filters').addEventListener('submit', (e) => e.preventDefault());

  fetch('./data/buildings.json')
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      listings = data.listings;
      for (const area of [...new Set(listings.map((l) => l.area))].sort()) {
        $('f-area').append(new Option(area, area));
      }
      render();
    })
    .catch(() => {
      $('status').textContent = 'Could not load the listings. Check your connection and reload.';
    });
})(this);
