// Guía de bienvenida. El formulario de la colección define las opciones y su orden.
(function () {
  'use strict';
  const dialog = document.getElementById('finderGuide');
  if (typeof dialog?.showModal !== 'function') return; // Queda disponible el formulario de la página.

  const { t, pf, formatCLP, recommend, PERFUMES } = window.UPerfumes;
  const groups = [...document.querySelectorAll('#finderForm .finder-options')];
  const form = document.getElementById('guideForm');
  const stepLabel = document.getElementById('guideStep');
  const progress = form.querySelector('.guide-bars');
  const question = document.getElementById('guideQuestion');
  const choices = document.getElementById('guideChoices');
  const results = document.getElementById('guideResults');
  const stock = document.getElementById('guideStock');
  const status = document.getElementById('guideStatus');
  const back = document.getElementById('guideBack');
  const next = document.getElementById('guideNext');
  const seenKey = 'up_finder_seen';
  const answers = {};
  let step = 0;
  let onlyAvailable = false;

  const icons = {
    diario: 'M3 19h18M2 15h20M7 15a5 5 0 0 1 10 0M12 4v3M4 7l2 2M20 7l-2 2',
    oficina: 'M4 7h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2ZM8 7V5q0-2 2-2h4q2 0 2 2v2M2 11q10 5 20 0M12 13v3',
    noche: 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12ZM17 3v6M14 6h6',
    cita: 'M12 21 4 13C-2 6 7 0 12 7c5-7 14-1 8 6Z',
    formal: 'M3 9l4-5h10l4 5-9 11ZM3 9h18M12 20 8 9l4-5 4 5-4 11',
    calido: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5',
    frio: 'M12 2v20M9 4l3 3 3-3M9 20l3-3 3 3M3 7l18 10M3 17 21 7M3 11l4-2-1-4M21 13l-4 2 1 4M3 13l4 2-1 4M21 11l-4-2 1-4',
    templado: 'M8 12a5 5 0 1 1 8 2M11 2V1M3 5l2 1M19 5l-2 1M6 20a4 4 0 1 1 2-7 5 5 0 0 1 9 2 2.5 2.5 0 1 1 1 5Z'
  };

  function element(tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function option(button, field) {
    const label = element('label');
    const radio = element('input');
    radio.type = 'radio';
    radio.name = field;
    radio.value = button.dataset.value;
    radio.checked = answers[field] === radio.value;
    const path = icons[radio.value];
    if (path) {
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('aria-hidden', 'true');
      const line = document.createElementNS(icon.namespaceURI, 'path');
      line.setAttribute('d', path);
      icon.append(line);
      label.append(icon);
    }
    label.append(element('span', button.textContent), radio);
    return label;
  }

  function showBudgetPrices() {
    for (const radio of choices.querySelectorAll('input[name="budget"]')) {
      const prices = PERFUMES.filter(p => p.budget === radio.value)
        .map(p => p.formats?.find(f => f.ml === 3)?.price).filter(Number.isFinite);
      if (!prices.length) continue;
      const min = Math.min(...prices);
      const max = Math.max(...prices);
      const range = min === max ? formatCLP(min) : formatCLP(min) + ' – ' + formatCLP(max);
      radio.previousElementSibling.append(element('small', range + ' · 3 ml'));
    }
  }

  function recommendation({ perfume }) {
    const card = element('article');
    const link = element('a', '', 'guide-product');
    link.href = '/producto.html?id=' + encodeURIComponent(perfume.id);
    const image = element('img');
    image.src = '/images/' + encodeURIComponent(perfume.id) + '.jpg';
    image.alt = '';
    const info = element('div');
    info.append(element('small', perfume.house), element('h3', perfume.name), element('p', pf(perfume).family));
    link.append(image, info);
    card.append(link);
    const formats = perfume.formats.filter(f => f.available);
    if (!formats.length) {
      card.append(element('strong', t('shop.sold'), 'guide-sold'));
      return card;
    }

    const size = element('select');
    size.setAttribute('aria-label', t('buy.formatAriaLabel') + ' · ' + perfume.name);
    for (const { ml, price } of formats) {
      size.add(new Option(ml + ' ml · ' + formatCLP(price), ml));
    }
    const add = element('button', t('buy.addToCart'));
    add.type = 'button';
    add.setAttribute('aria-label', add.textContent + ' · ' + perfume.name);
    add.addEventListener('click', () => {
      const cart = window.UPCart;
      const ml = Number(size.value);
      const line = cart.items().find(item => item.id === perfume.id && item.ml === ml);
      if (line?.qty >= cart.MAX_QTY || !cart.add(perfume.id, ml, 1)) {
        status.textContent = t('guide.full');
        status.scrollIntoView({ block: 'nearest' });
        return;
      }
      dialog.close();
      cart.open();
    });
    card.append(size, add);
    return card;
  }

  function render() {
    const group = groups[step];
    dialog.classList.toggle('has-results', !group);
    stepLabel.textContent = group ? t('guide.step').replace('{0}', step + 1) : t('finder.title');
    progress.hidden = !group;
    progress.replaceChildren(...groups.map((_, i) => element('span', '', i <= step ? 'filled' : '')));
    back.textContent = t(step ? 'guide.back' : 'guide.later');
    choices.hidden = !group;
    results.hidden = !!group;
    stock.hidden = true;
    status.textContent = '';
    if (group) {
      onlyAvailable = false;
      const field = group.dataset.field;
      question.textContent = t('guide.' + field);
      choices.replaceChildren(...Array.from(group.querySelectorAll('[data-value]'), b => option(b, field)));
      if (field === 'budget') showBudgetPrices();
      next.textContent = t(step === groups.length - 1 ? 'guide.see' : 'guide.next');
      next.disabled = !answers[field];
    } else {
      question.textContent = t(onlyAvailable ? 'guide.alternatives' : 'guide.results');
      const matches = recommend(answers, onlyAvailable);
      const allSold = matches?.length && matches.every(({ perfume }) => !perfume.available);
      if (onlyAvailable || (allSold && PERFUMES.some(p => p.available))) {
        stock.textContent = t(onlyAvailable ? 'guide.all' : 'guide.stock');
        stock.hidden = false;
      }
      results.replaceChildren(...(matches || []).map(recommendation));
      if (!matches?.length) status.textContent = t(matches ? 'shop.error' : 'finder.loading');
      next.textContent = t('guide.exit');
      next.disabled = false;
    }
    question.parentElement.scrollTop = 0;
    if (dialog.open) question.focus({ preventScroll: true });
  }

  function open() {
    step = 0;
    render();
    dialog.showModal();
    try { sessionStorage.setItem(seenKey, '1'); } catch { /* Almacenamiento deshabilitado. */ }
  }

  choices.addEventListener('change', event => {
    answers[groups[step].dataset.field] = event.target.value;
    next.disabled = false;
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (next.disabled) return;
    if (step === groups.length) return dialog.close();
    step++;
    render();
  });
  back.addEventListener('click', () => {
    if (!step) return dialog.close();
    step--;
    render();
  });
  stock.addEventListener('click', () => {
    onlyAvailable = !onlyAvailable;
    render();
  });
  document.getElementById('guideClose').addEventListener('click', () => dialog.close());
  document.addEventListener('uperfumes:catalog', () => {
    if (!dialog.open) return;
    if (step === groups.length) render();
    else if (groups[step].dataset.field === 'budget') showBudgetPrices();
  });
  document.addEventListener('uperfumes:languagechange', () => {
    if (dialog.open) render();
  });

  for (const link of document.querySelectorAll('a[href="#recomendador"]')) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open();
    });
  }
  // Respeta los enlaces directos al catálogo y las búsquedas desde otras páginas.
  let seen = false;
  try { seen = !!sessionStorage.getItem(seenKey); } catch { /* Modo privado. */ }
  const home = !location.hash || location.hash === '#inicio';
  const params = new URLSearchParams(location.search);
  if (location.hash === '#recomendador' || (home && !seen && !params.has('query') && !params.has('profile'))) open();
})();
