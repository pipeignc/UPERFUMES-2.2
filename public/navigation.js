// Cabecera y accesos rápidos compartidos por las páginas estáticas.
(function () {
  'use strict';
  const header = document.getElementById('siteHeader');
  const home = ['/', '/index.html'].includes(location.pathname) ? '' : '/';
  const links = [
    [home + '#inicio', 'nav.inicio', 'Inicio'],
    [home + '#coleccion', 'shop.catalogLink', 'Catálogo'],
    ['/packs.html', 'shop.packs', 'Packs'],
    [home + '#recomendador', 'finder.title', 'Encuentra tu fragancia'],
    ['/asesor.html#recommend', 'advisor.recommend', 'Recomendador IA'],
    ['/asesor.html#chat', 'advisor.chat', 'Chat'],
    ['/asesor.html#compare', 'advisor.compare', 'Comparador'],
    [home + '#contacto', 'nav.contacto', 'Contacto'],
    [home + '#comprar', 'nav.comprar', 'Comprar'],
    [home + '#informacion', 'nav.informacion', 'Información'],
    ['/cuenta.html', 'account.title', 'Mi cuenta']
  ];
  const icon = path => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" aria-hidden="true">${path}</svg>`;
  const search = icon('<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>');
  const account = icon('<circle cx="12" cy="7" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>');
  const bag = icon('<path d="M5 8h14l1 13H4zM9 10V6a3 3 0 0 1 6 0v4"/>');
  const truck = icon('<path d="M3 17V5h12v12H8m7-8h4l3 5v3h-2m-5 0h1"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>');
  const check = icon('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>');
  const card = icon('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>');
  header.innerHTML = `
    <div class="benefits">
      <div>${truck}<span data-i18n="shop.shipping">Envíos a todo Chile</span></div>
      <div>${check}<span data-i18n="shop.originals">Perfumes originales</span></div>
      <div>${card}<span data-i18n="shop.secure">Pagos seguros</span></div>
    </div>
    <div class="masthead">
      <button class="nav-toggle" id="navToggle" aria-label="Abrir menú" data-i18n-aria="navToggleOpen" aria-expanded="false" aria-controls="siteNav">
        <span></span><span></span><span></span>
      </button>
      <form id="headerSearch" role="search" action="/#coleccion">
        <input type="search" name="query" placeholder="Buscar perfume o marca" data-i18n-placeholder="shop.searchAria" aria-label="Buscar perfume o marca" data-i18n-aria="shop.searchAria">
        <button aria-label="Buscar" data-i18n-aria="shop.search">${search}</button>
      </form>
      <a class="brand" href="${home}#inicio" aria-label="UPerfumes">UPerfumes</a>
      <div class="mast-actions">
        <a class="account-link" href="/cuenta.html" aria-label="Mi cuenta" data-i18n-aria="account.title">
          ${account}<span data-i18n="account.title">Mi cuenta</span>
        </a>
        <button data-cart-action="toggle" aria-haspopup="dialog" aria-controls="cartDrawer" aria-expanded="false">
          ${bag}<span data-i18n="shop.bag">Carrito</span><b id="headerBadge" class="hub-cart__badge" hidden></b>
        </button>
      </div>
    </div>
    <nav id="siteNav">
      ${links.slice(0, 8).map(([href, key, label]) =>
        `<a href="${href}" data-i18n="${key}">${label}</a>`).join('')}
    </nav>`;

  function markActive() {
    const current = location.hash || (home ? '' : '#inicio');
    header.querySelectorAll('a:not(.brand)').forEach(link => {
      const active = link.pathname === location.pathname && link.hash === current;
      if (active) link.setAttribute('aria-current', link.hash ? 'location' : 'page');
      else link.removeAttribute('aria-current');
    });
  }
  markActive();
  window.addEventListener('hashchange', markActive);

  const hub = document.createElement('aside');
  hub.id = 'pageHub';
  hub.className = 'page-hub';
  hub.setAttribute('aria-label', 'UPerfumes HUB');
  hub.innerHTML = `
    <button class="hub-menu-toggle" aria-expanded="false" aria-controls="hubMenu">
      ${icon('<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>')} HUB
    </button>
    <div id="hubMenu">
      <div class="hub-tools">
        <div id="langSwitch" role="group" aria-label="Idioma / Language / Idioma">
          <button class="hub-lang__btn is-active" data-lang="es" aria-pressed="true" aria-label="Español">ES</button>
          <button class="hub-lang__btn" data-lang="en" aria-pressed="false" aria-label="English">EN</button>
          <button class="hub-lang__btn" data-lang="pt" aria-pressed="false" aria-label="Português">PT</button>
        </div>
  <button type="button" class="theme-toggle" id="themeToggle" role="switch" aria-checked="false" aria-label="Cambiar a modo claro">
    <svg class="theme-toggle__icon theme-toggle__icon--sun" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="3.6" stroke="currentColor" stroke-width="1.3"/>
      <path d="M10 1.5V3.5M10 16.5V18.5M18.5 10H16.5M3.5 10H1.5M15.6 4.4L14.2 5.8M5.8 14.2L4.4 15.6M15.6 15.6L14.2 14.2M5.8 5.8L4.4 4.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
    </svg>
    <span class="theme-toggle__track"><span class="theme-toggle__thumb"></span></span>
    <svg class="theme-toggle__icon theme-toggle__icon--moon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M17 11.5A7 7 0 018.5 3a7 7 0 108.5 8.5Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
    </svg>
  </button>
      </div>
      <nav aria-label="Ir a sección" data-i18n-aria="hub.navAriaLabel">
        ${links.map(([href, key, label]) =>
          `<a class="hub-link" href="${href}" data-section="${href.split('#')[1] || ''}" data-i18n="${key}">${label}</a>`).join('')}
      </nav>
    </div>`;
  header.after(hub);
})();
