(function () {
  'use strict';
  const money = n => '$' + n.toLocaleString('es-CL');
  const node = (tag, text, className) => { const n = document.createElement(tag); n.textContent = text; if (className) n.className=className; return n; };
  const { shopText: t, localize, pf } = window.UPerfumes;
  const translated = (tag, render, className) => localize(node(tag, '', className), render);
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\bjpg\b/g,'jean paul gaultier');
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
      if (!item.available) card.append(translated('small', () => t('sold')));
      grid.append(card);
    }
    document.getElementById('relatedProducts').hidden = !selection.length;
  }

  async function init() {
    let data;
    try { const response=await fetch('/api/catalog'); if(!response.ok) throw Error(); data=await response.json(); }
    catch {
      const status = document.getElementById('packList') || document.getElementById('filtersEmpty');
      if (status) { status.hidden = false; localize(status, () => t('error')); }
      return;
    }
    const grid=document.getElementById('perfumeGrid');
    if(grid) {
      const controls = document.getElementById('catalogSearch');
      const fields = controls.elements;
      const toggle = document.getElementById('toggleFilters');
      const panel = document.getElementById('catalogFilters');
      toggle.addEventListener('click', () => {
        panel.hidden = !panel.hidden;
        toggle.setAttribute('aria-expanded', String(!panel.hidden));
      });
      function filter() {
        const terms=normalize(document.getElementById('shopSearch').value).split(/\s+/).filter(Boolean);
        const occasion=fields.occasion.value;
        const profile=fields.profile.value;
        const budget=Number(fields.budget.value) || Infinity;
        const stock=fields.stock.checked;
        const family=fields.family.value;
        let count=0;
        grid.querySelectorAll('.perfume-card[data-perfume]').forEach(card=>{
          const p=data.products[card.dataset.perfume]; if(!p) return;
          const visible=terms.every(t=>normalize(p.house+' '+p.name+' '+p.badge).includes(t)) && (!occasion||p.occasions.includes(occasion)) && (!profile||p.profiles.includes(profile)) && (!stock||p.available) && p.formats.some(f=>f.price<=budget && (!stock||f.available)) && (!family||p.family===family);
          card.hidden=!visible; card.classList.toggle('is-filtered-out',!visible); if(visible) count++;
        });
        document.getElementById('filtersEmpty').hidden = count > 0;
      }
      grid.querySelectorAll('.perfume-card[data-perfume]').forEach(card=>{
        const p=data.products[card.dataset.perfume]; if(!p) return;
        const price=Math.min(...p.formats.map(f=>f.price));
        card.prepend(translated('p', () => t('from', money(price), t(p.available ? 'available' : 'sold')), 'shop-from'));
        card.querySelectorAll('.decant-buy').forEach(button=>{
          const format=p.formats.find(f=>f.ml===Number(button.dataset.ml));
          button.disabled=!format?.available;
          localize(button.querySelector('.decant-price'), () => format?.available ? money(format.price) : t('sold'));
        });
      });
      const showResults = () => document.getElementById('coleccion').scrollIntoView({block:'start'});
      controls.addEventListener('submit', e => { e.preventDefault(); panel.hidden = true; toggle.setAttribute('aria-expanded','false'); showResults(); });
      controls.addEventListener('input', () => { filter(); showResults(); });
      fields.query.value = new URLSearchParams(location.search).get('query') || '';
      controls.addEventListener('reset', () => setTimeout(filter, 0));
      filter();
    }
    const cards = document.getElementById('packList');
    if (cards) {
      cards.removeAttribute('data-i18n');
      cards.replaceChildren();
      (data.packs||[]).forEach(pack=>{
        const card=node('article','','shop-pack'); card.id = pack.id; card.append(translated('h3', () => t(pack.id) || pack.name));
        const photo = document.createElement('img');
        photo.className = 'pack-photo';
        photo.src = '/images/' + pack.id + '.png';
        photo.alt = pack.items.slice(0, 2).map(item => item.name).join(' · ');
        photo.width = 1536;
        photo.height = 1024;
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
        translated('p', () => pf(p).desc),
        translated('p', () => t('strength', t(p.intensity.startsWith('Alta') ? 'high' : 'medium'))),
        translated('p', () => t('ideal', p.occasions.map(o => window.UPerfumes.t('finder.matched.occasion.' + o)).join(', ')))
      );
      const media=node('figure','');
      if(p.decantImage) {const image=document.createElement('img');image.src=p.decantImage;image.alt=p.name;media.append(image,translated('figcaption', () => t('photo')));}
      else media.append(translated('figcaption', () => t('reference')));
      details.append(media);document.getElementById('productInfo').append(details);
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
