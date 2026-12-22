(function () {
  'use strict';
  const money = n => '$' + n.toLocaleString('es-CL');
  const node = (tag, text, className) => { const n = document.createElement(tag); n.textContent = text; if (className) n.className=className; return n; };
  const { shopText: t, localize, pf } = window.UPerfumes;
  const translated = (tag, render, className) => localize(node(tag, '', className), render);
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\btorino\s*(21|24)\b/g, 'torino $1').replace(/\bjpg\b/g,'jean paul gaultier');
  function similarity(source, other) {
    const familyTerms = p => normalize(p.i18n.es.family).split(/\s+/);
    const shared = (a, b) => a.filter(value => b.includes(value)).length;
    return (source.family === other.family ? 100 : 0)
      + 25 * shared(familyTerms(source), familyTerms(other))
      + 6 * shared(source.profiles, other.profiles)
      + 3 * shared(source.climates, other.climates)
      + shared(source.occasions, other.occasions);
  }

  function renderRelated(product, data) {
    const candidates = Object.values(data.products)
      .filter(other => other.id !== product.id)
      .map(other => ({ product: other, score: similarity(product, other) }))
      .sort((a, b) => Number(b.product.available) - Number(a.product.available)
        || b.score - a.score || a.product.id.localeCompare(b.product.id));
    const selection = candidates.slice(0, 2).map(match => match.product);
    const pack = data.packs.find(item => item.id === product.relatedPack);
    if (pack) selection.push(pack);

    const grid = document.getElementById('relatedGrid');
    for (const item of selection) {
      const isPack = item === pack;
      const card = node('a', '', 'related-card');
      card.href = isPack ? '/packs.html#' + item.id : '/producto.html?id=' + encodeURIComponent(item.id);
      const photo = document.createElement('img');
      photo.alt = '';
      photo.loading = 'lazy';
      photo.src = '/images/' + item.id + (isPack ? '.png' : '.jpg');
      const name = isPack ? translated('h3', () => t(item.id)) : node('h3', item.name);
      card.append(photo, node('small', item.house), name,
        translated('p', () => isPack ? t('relatedPack') : pf(item).family));
      const amount = isPack ? item.price : Math.min(...item.formats.map(f => f.price));
      card.append(node('strong', money(amount)));
      if (!item.available) card.append(translated('small', () => t('sold')));
      grid.append(card);
    }
    document.getElementById('relatedProducts').hidden = !selection.length;
  }

  function addCatalogCards(grid, products) {
    const template = document.getElementById('catalogCard');
    const existing = new Set();
    for (const card of grid.querySelectorAll('.perfume-card[data-perfume]')) {
      if (products[card.dataset.perfume]) existing.add(card.dataset.perfume);
      else card.remove();
    }
    for (const p of Object.values(products)) {
      if (existing.has(p.id)) continue;
      const card = template.content.firstElementChild.cloneNode(true);
      card.dataset.perfume = p.id;
      const href = '/producto.html?id=' + encodeURIComponent(p.id);
      card.querySelector('.perfume-card__imglink').href = href;
      card.querySelector('img').src = '/images/' + p.id + '.jpg';
      card.querySelector('.perfume-card__house').textContent = p.house;
      const name = card.querySelector('.perfume-card__namelink');
      name.href = href;
      name.append(p.name, node('span', p.badge, 'badge'));
      const formats = card.querySelector('.decant-list');
      for (const { ml } of p.formats) {
        const row = document.createElement('li');
        const button = node('button', '', 'decant-buy');
        button.type = 'button';
        button.dataset.perfume = p.id;
        button.dataset.ml = ml;
        button.append(node('span', ml + ' ml', 'decant-ml'), node('span', '', 'decant-price'));
        row.append(button);
        formats.append(row);
      }
      grid.append(card);
    }
    document.querySelector('[data-count="catalog"]').textContent = Object.keys(products).length;
    document.querySelector('[data-count="houses"]').textContent = new Set(Object.values(products).map(p => p.house)).size;
  }

  function initCatalog(grid, products) {
    addCatalogCards(grid, products);
    const controls = document.getElementById('catalogSearch');
    const fields = controls.elements;
    const header = document.getElementById('headerSearch');
    const toggle = document.getElementById('toggleFilters');
    const panel = document.getElementById('catalogFilters');
    const brands = document.getElementById('brands');
    const results = document.getElementById('resultsCount');
    const mobile = window.matchMedia('(max-width: 760px)');
    const cards = Array.from(grid.querySelectorAll('[data-perfume].perfume-card'));
    const product = card => products[card.dataset.perfume];
    const price = p => Math.min(...p.formats.map(f => f.price));
    const available = cards.filter(card => product(card).available);
    const sold = cards.filter(card => !product(card).available);
    const divider = translated('h3', () => t('soldGroup'), 'catalog-sold-heading');
    const showResults = () => {
      if (location.hash !== '#coleccion') location.hash = 'coleccion';
      else document.getElementById('coleccion').scrollIntoView({block:'start'});
    };

    function expand(open) {
      panel.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
    }
    expand(!mobile.matches);
    mobile.addEventListener?.('change', () => expand(!mobile.matches));
    toggle.addEventListener('click', () => expand(panel.hidden));

    const houses = new Set(Object.values(products).map(p => p.house));
    for (const house of [...houses].sort()) {
      const label = node('label', house);
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = 'brand';
      input.value = house;
      label.prepend(input);
      brands.append(label);
    }

    for (const card of cards) {
      const p = product(card);
      const amount = money(price(p));
      const line = translated('p', () => t('from', amount, t(p.available ? 'available' : 'sold')), 'shop-from');
      card.querySelector('.perfume-card__decants').before(line);
      if (!p.available) card.append(translated('span', () => t('sold'), 'sold-badge'));
      card.querySelectorAll('.decant-buy').forEach(button => {
        const format = p.formats.find(f => f.ml === Number(button.dataset.ml));
        button.disabled = !format?.available;
        if (format) button.querySelector('.decant-price').textContent = money(format.price);
      });
    }

    function byHouse(list, columns) {
      const houses = new Map();
      for (const card of list) {
        const { house } = product(card);
        if (!houses.has(house)) houses.set(house, []);
        houses.get(house).push(card);
      }
      const groups = [...houses.values()];
      const ordered = [];
      while (groups.length) {
        // Si una marca no cabe al final de la fila, busca otra que sí quepa.
        const space = columns - ordered.length % columns;
        const next = space === columns ? 0 : groups.findIndex(group => group.length <= space);
        ordered.push(...groups.splice(Math.max(0, next), 1)[0]);
      }
      return ordered;
    }

    function ordered(list, columns) {
      const sort = fields.sort.value;
      const grouped = byHouse(list, columns);
      if (sort === 'name') grouped.sort((a,b) => product(a).name.localeCompare(product(b).name));
      if (sort === 'asc' || sort === 'desc') {
        const direction = sort === 'asc' ? 1 : -1;
        grouped.sort((a,b) => direction * (price(product(a)) - price(product(b))));
      }
      return grouped;
    }

    const columnCount = () => Number(getComputedStyle(grid).getPropertyValue('--catalog-columns')) || 4;
    let columns = columnCount();
    function sortCards() {
      grid.append(...ordered(available, columns), divider, ...ordered(sold, columns));
    }
    if (window.ResizeObserver) {
      new ResizeObserver(() => {
        const next = columnCount();
        if (next === columns) return;
        columns = next;
        sortCards();
      }).observe(grid);
    }

    function filter() {
      const terms = normalize(fields.query.value).split(/\s+/).filter(Boolean);
      const selected = Array.from(brands.querySelectorAll(':checked'), input => input.value);
      const { occasion, profile, family } = fields;
      const stock = fields.stock.checked;
      const budget = Number(fields.budget.value) || Infinity;
      let count = 0;
      for (const card of cards) {
        const p = product(card);
        const keywords = normalize([p.house, p.name, p.badge].join(' '));
        const visible = terms.every(term => keywords.includes(term))
          && (!selected.length || selected.includes(p.house))
          && (!occasion.value || p.occasions.includes(occasion.value))
          && (!profile.value || p.profiles.includes(profile.value))
          && (!family.value || p.family === family.value)
          && (!stock || p.available)
          && p.formats.some(f => f.price <= budget && (!stock || f.available));
        card.hidden = !visible;
        if (visible) count++;
      }
      divider.hidden = !sold.some(card => !card.hidden);
      localize(results, () => t('results', count, cards.length));
      document.getElementById('filtersEmpty').hidden = count > 0;
      header.elements.query.value = fields.query.value;
      document.getElementById('clearFilters').hidden = !(
        terms.length || selected.length || occasion.value || profile.value || family.value || stock || fields.budget.value
      );
    }

    const params = new URLSearchParams(location.search);
    fields.query.value = params.get('query') || '';
    fields.profile.value = params.get('profile') || '';
    controls.addEventListener('input', filter);
    fields.sort.addEventListener('change', sortCards);
    controls.addEventListener('reset', () => setTimeout(() => { sortCards(); filter(); }, 0));
    controls.addEventListener('submit', event => {
      event.preventDefault();
      if (mobile.matches) expand(false);
      showResults();
    });
    header.addEventListener('input', () => {
      fields.query.value = header.elements.query.value;
      filter();
    });
    header.addEventListener('submit', event => {
      event.preventDefault();
      fields.query.value = header.elements.query.value;
      filter();
      showResults();
    });
    document.querySelectorAll('.profiles [data-profile]').forEach(link => {
      link.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        controls.reset();
        fields.profile.value = link.dataset.profile;
        filter();
        showResults();
      });
    });
    sortCards();
    filter();
    window.UPerfumes.setCatalog(products);
  }

  async function init() {
    if (!document.querySelector('#perfumeGrid, #packList, #productInfo')) return;
    let data;
    try { const response=await fetch('/api/catalog'); if(!response.ok) throw Error(); data=await response.json(); }
    catch {
      const status = document.getElementById('packList') || document.getElementById('filtersEmpty');
      if (status) { status.hidden = false; localize(status, () => t('error')); }
      if (document.getElementById('perfumeGrid')) window.UPerfumes.setCatalog({});
      return;
    }
    const grid=document.getElementById('perfumeGrid');
    if (grid) initCatalog(grid, data.products);
    const cards = document.getElementById('packList');
    if (cards) {
      cards.removeAttribute('data-i18n');
      cards.replaceChildren();
      (data.packs||[]).forEach(pack=>{
        const card=node('article','','shop-pack'); card.id = pack.id; card.append(translated('h3', () => t(pack.id) || pack.name));
        const photo = document.createElement('img');
        photo.className = 'pack-photo';
        photo.src = '/images/' + pack.id + '.png';
        photo.alt = pack.items.map(item => item.name).join(' · ');
        photo.loading = 'lazy';
        card.prepend(photo);
        const list=node('ul','');
        pack.items.forEach(item=>{const li=node('li','');const a=node('a',item.name+' · 3 ml'); a.href='/producto.html?id='+item.perfumeId;li.append(a);list.append(li);});card.append(list);
        const price=node('p',''); price.append(node('del',money(pack.originalPrice)),node('strong',' '+money(pack.price)+' CLP'));card.append(price,translated('p', () => t('save', money(pack.originalPrice-pack.price))));
        const button=translated('button', () => t(pack.available ? 'addPack' : 'soldPack'),'cart-btn cart-btn--primary');button.type='button';button.disabled=!pack.available;
        button.addEventListener('click',()=>{ if(window.UPCart.add(pack.id,3,1))window.UPCart.open(); });card.append(button);cards.append(card);
      });
      function focusLinkedPack() {
        cards.querySelector('[aria-current]')?.removeAttribute('aria-current');
        const target = document.getElementById(location.hash.slice(1));
        if (!target || !cards.contains(target)) return;
        target.setAttribute('aria-current', 'location');
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'start' });
      }
      focusLinkedPack();
      window.addEventListener('hashchange', focusLinkedPack);
    }
    const productId=new URLSearchParams(location.search).get('id');
    const p=data.products[productId];
    if(p && document.getElementById('productInfo')) {
      renderRelated(p, data);
      const details=node('section','','shop-details');
      details.append(
        translated('h2', () => t('suit')),
        translated('p', () => t('strength', t(p.intensity.startsWith('Alta') ? 'high' : 'medium'))),
        translated('p', () => t('ideal', p.occasions.map(o => window.UPerfumes.t('finder.matched.occasion.' + o)).join(', ')))
      );
      const media=node('figure','');
      if(p.decantImage) {const image=document.createElement('img');image.src=p.decantImage;image.alt=p.name;media.append(image,translated('figcaption', () => t('photo')));}
      else media.append(translated('figcaption', () => t('reference')));
      details.append(media);
      document.getElementById('productLayout').after(details);
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
