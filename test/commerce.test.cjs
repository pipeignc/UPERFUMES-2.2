const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {once} = require('node:events');
const {JSDOM,VirtualConsole,requestInterceptor} = require('jsdom');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'uperfumes-commerce-'));
const config=JSON.parse(fs.readFileSync(path.join(__dirname,'../src/data/commerce.json'),'utf8'));
process.env.DATABASE_PATH=path.join(temp,'orders.sqlite');
process.env.COMMERCE_CONFIG_PATH=path.join(temp,'commerce.json');
process.env.PUBLIC_BASE_URL='http://localhost';
fs.writeFileSync(process.env.COMMERCE_CONFIG_PATH,JSON.stringify(config));
let server,base;
before(async()=>{server=require('../src/app').listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;});
after(async()=>{await new Promise(r=>server.close(r));require('../src/db').close();fs.rmSync(temp,{recursive:true,force:true});});
async function post(route,body) {const response=await fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:response.status,body:await response.json(),cookie:response.headers.get("set-cookie")?.split(";")[0]};}
const items=[{perfumeId:'pack-frescos',ml:3,qty:1}];
const order={items,region:'Metropolitana',quotedTotal:21776,customerName:'Cliente Test',customerEmail:'test@example.com',deliveryAddress:'Calle prueba 123',paymentMethod:'webpay'};
test('packs y despacho se calculan en servidor; Webpay recibe el total y se guarda el desglose',async()=>{
  const catalog=await (await fetch(base+'/api/catalog')).json();
  assert.deepEqual(catalog.packs.map(p=>p.price),[16776,14376,36776,36776]);
  for(const [region,shipping] of [['Metropolitana',5000],['Maule',10000],['Aysén',15000]]) {
    const result=await post('/api/quote',{items,region});assert.equal(result.status,200);assert.equal(result.body.total,16776+shipping);
  }
  let charged;
  require('../src/services/webpay').createTransaction=async args=>{charged=args.amount;return {token:'TEST_PACK',url:'https://webpay3gint.transbank.cl/webpayserver/initTransaction'};};
  const forged=await post('/api/orders',{...order,quotedTotal:1,amount:1,shipping:0});assert.equal(forged.status,409);assert.equal(charged,undefined);
  const created=await post('/api/orders',order);assert.equal(created.status,201);assert.equal(charged,21776);
  const receipt = base + '/api/orders/' + created.body.buyOrder;
  assert.equal((await fetch(receipt)).status, 404);
  const saved = await (await fetch(receipt, {headers:{cookie:created.cookie}})).json();
  assert.equal(saved.order.customerEmail, undefined);
  assert.equal(saved.order.deliveryAddress, undefined);
  assert.equal(saved.order.shippingAmount,5000);assert.equal(saved.order.subtotal,16776);assert.equal(saved.order.amount,21776);
  assert.match(saved.order.items[0].name,/Sauvage/);
  assert.equal((await post('/api/quote',{items,region:'No existe'})).status,400);
  assert.equal((await post('/api/quote',{items:[...items,{perfumeId:'pack-frescos',ml:3,qty:10}],region:'Metropolitana'})).status,400);
  fs.writeFileSync(process.env.COMMERCE_CONFIG_PATH,JSON.stringify({...config,shippingRegions:{...config.shippingRegions,Metropolitana:6000}}));
  try { assert.equal((await post('/api/orders',order)).status,409); }
  finally { fs.writeFileSync(process.env.COMMERCE_CONFIG_PATH,JSON.stringify(config)); }
});
test('las herramientas universitarias ya no tienen páginas ni API en la tienda', async () => {
  for (const route of ['/asesor.html', '/asesor/']) {
    assert.equal((await fetch(base + route)).status, 404, route);
  }
  for (const route of ['/api/advisor/chat', '/api/advisor/compare', '/api/advisor/recommendations', '/asesor/api/recommendations', '/asesor/api/chat', '/asesor/api/compare']) {
    const response = await fetch(base + route, {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'});
    assert.equal(response.status, 404, route);
  }
});
test('agotados se excluyen de los packs y se rechazan al cobrar',async()=>{
  fs.writeFileSync(process.env.COMMERCE_CONFIG_PATH,JSON.stringify({...config,unavailableFormats:{'dior-sauvage-edt':[3,5,10]}}));
  try {
    assert.equal((await post('/api/orders',order)).status,400);
    assert.equal((await post('/api/quote',{items:[{perfumeId:'dior-sauvage-edt',ml:3,qty:1}],region:'Metropolitana'})).status,400);
    const catalog=await (await fetch(base+'/api/catalog')).json();assert.equal(catalog.packs[0].available,false);
  } finally {fs.writeFileSync(process.env.COMMERCE_CONFIG_PATH,JSON.stringify(config));}
});
async function until(fn) {for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,30));}throw Error('UI timeout');}
function storefront() {
  const errors=[];const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
  const openPage = page => JSDOM.fromURL(base+page,{runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,
    resources:{interceptors:[requestInterceptor(r=>{if(!r.url.startsWith(base))return new Response('',{headers:{'Content-Type':'text/css'}});})]},
    beforeParse(w){
      w.matchMedia=()=>({matches:true});
      w.fetch=(url,opts)=>fetch(new URL(url,base),opts);
      w.Element.prototype.scrollIntoView=function(){};
      // jsdom expone HTMLDialogElement pero aún no implementa los diálogos modales.
      w.HTMLDialogElement.prototype.showModal ??= function(){ this.open = true; };
      w.HTMLDialogElement.prototype.close ??= function(){ this.open = false; };
    }});
  return {openPage, errors};
}

test('el catálogo separa los agotados, agrupa por marca y respeta el orden elegido dentro de cada grupo', async t => {
  const {openPage, errors} = storefront();
  const dom = await openPage('/');
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const {products} = await (await fetch(base + '/api/catalog')).json();
  const list = () => Array.from(doc.querySelectorAll('#perfumeGrid article:not([hidden])'), card => products[card.dataset.perfume]);
  await until(() => doc.querySelector('.catalog-sold-heading'));
  const available = Object.values(products).filter(p => p.available).length;
  const checkStock = () => {
    assert.equal(list().length, Object.keys(products).length);
    list().forEach((p, i) => assert.equal(p.available, i < available, p.id));
  };
  checkStock();
  const initial = list();
  const cedrat = initial.findIndex(p => p.id === 'mancera-cedrat-boise');
  assert.equal(initial[cedrat + 1].id, 'mancera-amore-caffe');
  for (const section of [initial.slice(0, available), initial.slice(available)]) {
    const brands = section.map(p => p.house);
    const groups = brands.filter((brand, i) => brand !== brands[i-1]);
    assert.equal(groups.length, new Set(brands).size);
  }
  const form = doc.querySelector('#catalogSearch');
  for (const sort of ['asc','desc','name','']) {
    form.elements.sort.value = sort;
    form.elements.sort.dispatchEvent(new dom.window.Event('change'));
    checkStock();
    const ordered = list();
    if (!sort) assert.deepEqual(ordered, initial);
    else for (let i=1; i < ordered.length; i++) {
      if (i === available) continue;
      const a = ordered[i-1], b = ordered[i];
      const diff = sort === 'name' ? a.name.localeCompare(b.name) : a.prices[3] - b.prices[3];
      assert.ok(sort === 'desc' ? diff >= 0 : diff <= 0);
    }
  }
  form.elements.stock.click();
  assert.equal(list().length, available);
  assert.equal(doc.querySelector('.catalog-sold-heading').hidden, true);
  assert.deepEqual(errors, []);
});

test('el recomendador normal puntúa todo el catálogo y solo vende formatos disponibles', async t => {
  const {openPage, errors} = storefront();
  const unavailableFormats = {'dior-homme-intense':[3,5,10], 'mancera-amore-caffe':[5,10]};
  fs.writeFileSync(process.env.COMMERCE_CONFIG_PATH, JSON.stringify({...config, unavailableFormats}));
  t.after(() => fs.writeFileSync(process.env.COMMERCE_CONFIG_PATH, JSON.stringify(config)));
  const dom = await openPage('/');
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  await until(() => doc.querySelector('.catalog-sold-heading'));
  const products = dom.window.UPerfumes.PERFUMES;
  assert.equal(products.length, 28);
  assert.ok(products.every(p => p.ageMin <= p.ageMax && p.budget && p.formats.length));
  doc.querySelector('[name="stock"]').click();
  function recommend(occasion, climate, age, budget) {
    for (const value of [occasion, climate, age, budget]) {
      doc.querySelector('.finder-options [data-value="' + value + '"]').click();
    }
    doc.querySelector('#finderSubmit').click();
    return Array.from(doc.querySelectorAll('.finder-card .perfume-card__namelink'), a => new URL(a.href).searchParams.get('id'));
  }
  const fresh = recommend('oficina', 'calido', '18-25', 'alto');
  assert.equal(fresh.length, 3);
  assert.ok(fresh.includes('xerjoff-torino-21'));
  assert.equal(doc.querySelectorAll('.finder-card .sold-badge').length, 3);
  assert.equal(doc.querySelectorAll('.finder-card button').length, 0);
  assert.match(doc.querySelector('.finder-match').textContent, /oficina, clima cálido, 18–25 años, presupuesto alto/);
  doc.querySelector('[data-lang="en"]').click();
  assert.equal(doc.querySelector('.finder-card .sold-badge').textContent, 'Sold out');
  assert.match(doc.querySelector('.finder-match').textContent, /office wear/);
  assert.equal(recommend('formal', 'frio', '46-99', 'alto')[0], 'dior-homme-intense');
  assert.ok(doc.querySelector('.is-top .sold-badge'));
  assert.equal(doc.querySelector('.is-top .decant-buy'), null);
  assert.ok(recommend('noche', 'frio', '18-25', 'medio').includes('mancera-amore-caffe'));
  const buttons = doc.querySelectorAll('.finder-card button[data-perfume="mancera-amore-caffe"]');
  assert.deepEqual(Array.from(buttons, b => b.dataset.ml), ['3']);
  buttons[0].click();
  assert.equal(doc.querySelectorAll('#buyFormats button:disabled').length, 2);
  assert.deepEqual(errors, []);
});

test('la guía permite posponer, volver con respuestas y agregar el tamaño elegido al carrito', async t => {
  const {openPage, errors} = storefront();
  const dom = await openPage('/');
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const guide = doc.querySelector('#finderGuide');
  const next = doc.querySelector('#guideNext');
  const back = doc.querySelector('#guideBack');
  const answer = value => guide.querySelector('input[value="' + value + '"]').click();
  await until(() => doc.querySelector('.catalog-sold-heading'));
  assert.equal(doc.querySelector('a[href*="asesor"]'), null);
  assert.equal(guide.open, true);
  assert.equal(back.textContent, 'Quizás después');
  assert.equal(next.textContent, 'Siguiente');
  assert.equal(next.disabled, true);
  back.click();
  assert.equal(guide.open, false);
  assert.equal(dom.window.UPCart.count(), 0);
  doc.querySelector('#siteNav a[href="#recomendador"]').click();
  assert.equal(guide.open, true);
  answer('diario');
  assert.equal(next.disabled, false);
  next.click();
  assert.equal(back.textContent, 'Atrás');
  answer('calido');
  back.click();
  assert.equal(guide.querySelector(':checked').value, 'diario');
  answer('noche');
  next.click();
  assert.equal(guide.querySelector(':checked').value, 'calido');
  answer('frio');
  next.click();
  for (const [field, value] of [['age','18-25'], ['budget','medio']]) {
    assert.equal(guide.querySelector('input').name, field);
    assert.equal(next.disabled, true);
    answer(value);
    next.click();
  }
  assert.equal(guide.querySelectorAll('article').length, 3);
  const link = guide.querySelector('a[href*="mancera-amore-caffe"]');
  const card = link.closest('article');
  card.querySelector('select').value = '5';
  card.querySelector('button').click();
  assert.equal(guide.open, false);
  assert.ok(doc.querySelector('#cartDrawer.is-open'));
  const [line] = dom.window.UPCart.items();
  assert.equal(line.id, 'mancera-amore-caffe');
  assert.equal(line.ml, 5);
  assert.equal(line.qty, 1);
  await until(() => doc.querySelector('#cartDrawer img'));
  assert.deepEqual(errors, []);
});

test('la guía respeta el enlace al catálogo, el idioma y las recomendaciones sin existencias', async t => {
  const {openPage, errors} = storefront();
  const dom = await openPage('/#coleccion');
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const guide = doc.querySelector('#finderGuide');
  const next = doc.querySelector('#guideNext');
  await until(() => doc.querySelector('.catalog-sold-heading'));
  assert.equal(guide.open, false);
  doc.querySelector('[data-lang="en"]').click();
  doc.querySelector('#hubMenu a[href="#recomendador"]').click();
  assert.equal(guide.open, true);
  assert.equal(doc.querySelector('#guideBack').textContent, 'Maybe later');
  const values = ['oficina', 'calido', '18-25', 'alto'];
  for (const value of values) {
    guide.querySelector('input[value="' + value + '"]').click();
    next.click();
  }
  const names = [...guide.querySelectorAll('article a')].map(a => a.href);
  assert.equal(names.length, 3);
  assert.equal(guide.querySelectorAll('.guide-sold').length, 3);
  assert.equal(guide.querySelector('.guide-sold').textContent, 'Sold out');
  assert.equal(guide.querySelector('article button'), null);
  const stock = guide.querySelector('#guideStock');
  assert.equal(stock.hidden, false);
  stock.click();
  assert.ok(guide.querySelector('article button'));
  assert.equal(guide.querySelector('.guide-sold'), null);
  stock.click();
  assert.deepEqual([...guide.querySelectorAll('article a')].map(a => a.href), names);
  assert.equal(next.textContent, 'Exit');
  next.click();
  assert.equal(guide.open, false);
  assert.equal(dom.window.UPCart.count(), 0);
  for (const value of values) doc.querySelector('.finder-options [data-value="' + value + '"]').click();
  doc.querySelector('#finderSubmit').click();
  assert.deepEqual(names, [...doc.querySelectorAll('.finder-card .perfume-card__namelink')].map(a => a.href));
  assert.deepEqual(errors, []);
});

test('catálogo filtra sin duplicar tarjetas y agrega el pack completo al carrito',async()=>{
  const {openPage, errors} = storefront();
  const dom = await openPage('/');
  try {
    const doc=dom.window.document;
    await until(()=>doc.querySelectorAll('.shop-from').length === 28);
    doc.querySelector('#toggleFilters').click();
    assert.equal(doc.querySelector('#catalogFilters').hidden,false);
    const form=doc.querySelector('#catalogSearch');
    form.elements.family.value='citrico';
    form.elements.occasion.value='diario';
    form.elements.family.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
    assert.equal(doc.querySelectorAll('#perfumeGrid article:not([hidden])').length,4);
    form.reset();
    await until(()=>doc.querySelectorAll('#perfumeGrid article:not([hidden])').length===28);
    const shown = () => [...doc.querySelectorAll('#perfumeGrid article:not([hidden])')].map(card => card.dataset.perfume);
    doc.querySelector('#brands input[value="Dior"]').click();
    assert.deepEqual(shown(), ['dior-sauvage-edt', 'dior-homme-intense']);
    form.elements.sort.value = 'desc';
    form.elements.sort.dispatchEvent(new dom.window.Event('change'));
    assert.deepEqual(shown(), ['dior-homme-intense', 'dior-sauvage-edt']);
    doc.querySelector('#clearFilters').click();
    await until(() => shown().length === 28);
    assert.equal(shown()[0], 'dior-sauvage-edt');
    const query = doc.querySelector('#headerSearch input');
    query.value = 'Sauvage';
    query.dispatchEvent(new dom.window.Event('input', {bubbles: true}));
    assert.deepEqual(shown(), ['dior-sauvage-edt']);
    assert.equal(form.elements.query.value, 'Sauvage');
    const search=doc.querySelector('#shopSearch');search.value='JPG Elixir';search.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
    const visible=[...doc.querySelectorAll('#perfumeGrid .perfume-card[data-perfume]')].filter(e=>!e.hidden);assert.equal(visible.length,1);assert.equal(visible[0].dataset.perfume,'jpg-le-male-elixir');
    assert.ok(doc.querySelector('a[href="/packs.html"]'));
  } finally { dom.window.close(); }
  const packs = await openPage('/packs.html');
  try {
    const doc = packs.window.document;
    await until(()=>doc.querySelectorAll('.shop-pack button').length===4);
    doc.querySelector('[data-lang="en"]').click();
    assert.equal(doc.querySelector('.shop-pack h3').textContent, 'Fresh everyday scents');
    doc.querySelector('[data-lang="pt"]').click();
    assert.equal(doc.querySelector('.shop-pack button').textContent, 'Adicionar pack ao carrinho');
    doc.querySelector('.shop-pack button').click();assert.deepEqual(JSON.parse(JSON.stringify(packs.window.UPCart.items())),[{id:'pack-frescos',ml:3,qty:1}]);
    await until(()=>doc.querySelector('#cartDrawer').textContent.includes('16.776'));const cards = doc.querySelectorAll('.shop-pack');
    assert.deepEqual(Array.from(cards, card => card.querySelector('img').getAttribute('src')),
      ['/images/pack-frescos.png', '/images/pack-dulces.png', '/images/pack-nichos-dia.png', '/images/pack-nichos-noche.png']);
    cards[1].querySelector('button').click();
    assert.deepEqual(Array.from(packs.window.UPCart.items(), line => line.id), ['pack-frescos','pack-dulces']);
    assert.deepEqual(errors,[]);
  }finally{packs.window.close();}
  const product = await openPage('/producto.html?id=dior-sauvage-edt');
  try {
    const doc = product.window.document;
    await until(()=>doc.querySelector('.shop-details h2'));
    doc.querySelector('[data-lang="pt"]').click();
    assert.equal(doc.querySelector('.shop-details h2').textContent, 'É para ti?');
    assert.match(doc.querySelector('.shop-details').textContent, /Intensidade/);
    doc.querySelector('[data-lang="en"]').click();
    assert.match(doc.querySelector('.shop-details').textContent, /Best for: everyday wear/);
  } finally { product.window.close(); }
});

test('inventario en ml: pack y decants comparten saldo, la cancelación lo devuelve una sola vez', async () => {
  const id = 'dior-sauvage-edt';
  const stock = async () => (await (await fetch(base + '/api/catalog')).json()).products[id].stockMl;
  const before = await stock();
  const cart = [...items, {perfumeId:id, ml:5, qty:2}];
  const quote = await post('/api/quote', {items:cart, region:order.region});
  require('../src/services/webpay').createTransaction = async () => ({token:'STOCK_TEST',url:'https://webpay3gint.transbank.cl/webpayserver/initTransaction'});
  const purchase = await post('/api/orders', {...order,items:cart,quotedTotal:quote.body.total});
  assert.equal(purchase.status,201);
  assert.equal(await stock(),before - 13);
  const tooLarge = await post('/api/quote', {items:[{perfumeId:id,ml:10,qty:8},{perfumeId:id,ml:5,qty:4}],region:order.region});
  assert.equal(tooLarge.status,400);
  assert.equal(await stock(),before - 13);
  for (let attempt=0; attempt<2; attempt++) {
    await fetch(base + '/webpay/retorno?TBK_TOKEN=STOCK_TEST&TBK_ORDEN_COMPRA=' + purchase.body.buyOrder,{redirect:'manual'});
    assert.equal(await stock(),before);
  }
});

test('el panel privado protege la página y entrega el inventario con credenciales', async(t)=>{
  process.env.ADMIN_USERNAME='seller';
  process.env.ADMIN_PASSWORD='long-test-password';
  for(const route of ['/admin-stock','/api/admin-stock']) assert.equal((await fetch(base+route)).status,404);
  const privateServer=require('express')().use(require('../src/routes/adminStock')).listen(0,'127.0.0.1');
  await once(privateServer,'listening');
  t.after(()=>new Promise(resolve=>privateServer.close(resolve)));
  const local='http://127.0.0.1:'+privateServer.address().port;
  assert.equal((await fetch(local+'/api/admin-stock')).status,401);
  const denied=await fetch(local+'/admin-stock');
  assert.equal(denied.status,401);
  const headers={Authorization:'Basic '+Buffer.from('seller:long-test-password').toString('base64')};
  const page=await fetch(local+'/admin-stock',{headers});
  assert.equal(page.status,200);
  assert.match(await page.text(),/Inventario de perfumes/);
  const api=await fetch(local+'/api/admin-stock',{headers});
  assert.equal(api.status,200);
  const data=await api.json();
  assert.equal(data.products.length,28);
  assert.ok(data.products.every(item=>Number.isInteger(item.stockMl)));

  const day = ['xerjoff-torino-21', 'parfums-de-marly-sedley', 'mancera-french-riviera'];
  const night = ['parfums-de-marly-althair', 'xerjoff-naxos', 'mancera-amore-caffe'];
  const loadCatalog = async () => (await fetch(base + '/api/catalog')).json();
  const catalog = await loadCatalog();
  const newHouses = ['Parfums de Marly', 'Xerjoff', 'Giorgio Armani'];
  const additions = Object.values(catalog.products).filter(p =>
    newHouses.includes(p.house) || (p.house === 'Mancera' && p.id !== 'mancera-cedrat-boise'));
  assert.equal(additions.length, 16);
  for (const product of additions) {
    const isAmoreCaffe = product.id === 'mancera-amore-caffe';
    assert.equal(product.stockMl, isAmoreCaffe ? 120 : 0);
    assert.equal(product.available, isAmoreCaffe);
    const prices = ['Parfums de Marly', 'Xerjoff'].includes(product.house)
      ? {3: 19490, 5: 25490, 10: 46490}
      : {3: 6990, 5: 11490, 10: 19990};
    assert.deepEqual(product.prices, prices);
    assert.equal((await fetch(base + '/images/' + product.id + '.jpg')).status, 200);
  }
  for (const [id, contents] of [
    ['pack-nichos-dia', day], ['pack-nichos-noche', night]
  ]) {
    const pack = catalog.packs.find(p => p.id === id);
    assert.equal(pack.available, false);
    assert.deepEqual(pack.items.map(p => [p.perfumeId, p.ml, p.qty]), contents.map(id => [id, 3, 1]));
    assert.equal((await fetch(base + '/images/' + id + '.png')).status, 200);
  }

  const restock = (id, ml, origin = local, credentials = headers) => fetch(local + '/api/admin-stock', {
    method: 'POST',
    headers: { ...credentials, Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, ml })
  });
  assert.equal((await restock(day[0], 3, local, {})).status, 401);
  assert.equal((await restock(day[0], 3, 'https://example.com')).status, 403);
  assert.equal((await restock(day[0], -1)).status, 400);
  assert.equal((await restock('no-existe', 3)).status, 400);
  const dayOrder = [{perfumeId: 'pack-nichos-dia', ml: 3, qty: 1}];
  assert.equal((await post('/api/quote', { items: dayOrder, region: 'Metropolitana' })).status, 400);
  for (const id of day) {
    const response = await restock(id, 3);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).stockMl, 3);
  }
  assert.equal((await loadCatalog()).packs.find(p => p.id === 'pack-nichos-dia').available, true);
  const quote = await post('/api/quote', { items: dayOrder, region: 'Metropolitana' });
  assert.equal(quote.status, 200);
  assert.equal(quote.body.total, 41776);
  assert.equal((await post('/api/quote', {
    items: [...dayOrder, {perfumeId: day[0], ml: 3, qty: 1}], region: 'Metropolitana'
  })).status, 400);
});
