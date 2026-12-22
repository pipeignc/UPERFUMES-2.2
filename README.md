# UPerfumes — servidor

Backend en Node.js + Express para UPerfumes. Guarda los pedidos en una base
de datos SQLite y procesa los pagos con tarjeta mediante **Webpay Plus**
(Transbank), usando su SDK oficial. También sirve el sitio (carpeta
`public/`), así que todo corre desde un solo servidor y un solo puerto —
sin problemas de CORS entre frontend y backend.

La tienda tiene **catálogo, fichas de producto, carrito, "Comprar ahora" y
pago** (Webpay o transferencia).

## Requisitos

- Node.js 18 o superior (para correr el servidor)
- npm
- Para correr las pruebas (`npm test`): Node 22.22 o superior

## Instalación

```bash
cd server
npm install
cp .env.example .env
npm start
```

El servidor queda escuchando en `http://localhost:3000` (o el puerto que
pongas en `PORT`). La base de datos SQLite se crea sola la primera vez que
corre, en `data/uperfumes.sqlite`.

Para desarrollo, `npm run dev` reinicia el servidor solo cada vez que
guardas un archivo (usa `node --watch`).

## Probar todo automáticamente

```bash
npm test
```

Levanta el servidor, abre las páginas reales en un navegador simulado
(jsdom) y recorre el sitio: agregar al carrito, el panel lateral, la ficha
de producto, cambio de idioma y tema, el formulario de pago, el viaje
completo a Webpay (con la respuesta de Transbank simulada), pago aprobado,
rechazado, cancelado y montos que no coinciden. Usa una base de datos
temporal, no toca la tuya. Córrelo cada vez que cambies algo.

Además de recorrer el sitio, revisa dos cosas que suelen romperse en
silencio al editar: que el español escrito en cada página HTML coincida con el
diccionario de textos (`script.js`), y que `styles.css` conserve la regla
global `[hidden]{display:none!important}`. Sin esa regla, cualquier panel que
tenga su propio `display:flex` o `grid` se sigue viendo aunque el código lo
oculte (así se veía el aviso "carrito vacío" junto al contenido).
Si agregas textos nuevos, ponles su `data-i18n` y su traducción en los tres
idiomas.

## Qué trae `.env.example`

Ya viene con las credenciales **públicas de prueba** que Transbank publica
para que cualquiera pueda integrar y probar Webpay Plus sin tener comercio
afiliado todavía (`TRANSBANK_COMMERCE_CODE` / `TRANSBANK_API_KEY` con
`TRANSBANK_ENVIRONMENT=integration`). Con eso el proyecto funciona en modo
prueba apenas lo instalas.

Para cobrar de verdad necesitas:

1. Afiliarte como comercio en Transbank (transbankdevelopers.cl) y que te
   aprueben Webpay Plus.
2. Reemplazar `TRANSBANK_COMMERCE_CODE` y `TRANSBANK_API_KEY` en tu `.env`
   por los de **producción** que te entregue Transbank.
3. Cambiar `TRANSBANK_ENVIRONMENT=production`.
4. Poner `PUBLIC_BASE_URL` con el dominio real donde quede publicado el
   servidor (Transbank necesita poder llamar de vuelta a esa URL).

`.env` nunca debe subirse a un repositorio — ya está en `.gitignore`.

## Estructura

```
server/
  src/
    server.js            # arranca el servidor
    app.js                # arma Express: seguridad, rutas, estáticos
    db/index.js            # SQLite: tablas orders y order_items (+ migración)
    data/catalog.js        # precios reales de cada perfume
    services/
      orders.js             # consultas a la base de datos
      webpay.js              # wrapper del SDK de Transbank
    routes/
      orders.js              # GET /api/catalog, POST /api/orders, GET /api/orders/:buyOrder
      webpay.js               # GET y POST /webpay/retorno (vuelta de Transbank)
    middleware/              # validación y manejo de errores
    utils/ids.js            # genera buyOrder y sessionId
  public/                 # el sitio
    index.html             # portada, recomendador, catálogo, panel "Comprar"
    producto.html / .js     # ficha de cada perfume
    carrito.html / .js      # página del carrito + pago
    pedido.html / .js       # "Comprar ahora" (un solo producto) + pago
    confirmacion.html / .js # resultado después de pagar con Webpay
    cart.js                # el carrito (estado + panel lateral + botón del HUB)
    checkout.js            # formulario de pago compartido (pedido y carrito)
    script.js, styles.css  # lógica y estilos generales
    images/                # TODAS las fotos (ver más abajo)
  test/e2e.js             # pruebas de punta a punta (npm test)
  data/                   # acá vive el archivo .sqlite (se crea solo)
```

## Las fotos (carpeta `public/images/`)

Cada perfume usa `images/<id>.jpg` en el catálogo, el carrito y su ficha:

`dior-sauvage-edt`, `invictus-victory-elixir`, `dior-homme-intense`,
`valentino-born-in-roma-extradose`, `jpg-le-male-elixir`,
`jpg-le-beau-le-parfum`, `jpg-le-male-le-parfum`, `mancera-cedrat-boise`,
`mykonos-inception`, `azzaro-most-wanted-intense`, `french-avenue-liquid-brun`
(800 × 1000 px). Mientras un archivo no exista se ve un recuadro punteado en
su lugar; en el carrito, la miniatura simplemente queda vacía. Además va
`hero-uperfumes.jpg` (la imagen principal de la portada).

## Cómo funciona la compra

**Agregar al carrito.** En el catálogo, al hacer clic en un formato (3, 5 o
10 ml) aparece el panel "Comprar" con dos botones: **Agregar al carrito** y
**Comprar ahora**. También se llega a cada perfume con un clic en su foto o
nombre: la ficha (`producto.html`) muestra la foto centrada y, a su derecha,
los formatos, la cantidad y esos mismos dos botones.

**El carrito.** Al agregar, se despliega un panel desde la derecha, pegado
al HUB, con lo que hay en el carrito. El botón del carrito vive en el HUB y
muestra cuántas unidades hay. Desde el panel, **Ir a carrito** lleva a
`carrito.html`, donde se ve la lista completa, el total y el pago. El
carrito se guarda en el navegador (`localStorage`), así que sobrevive al
cambiar de página. También se recuerdan el idioma y el modo claro/oscuro.

**Pagar.** Desde el carrito (o desde "Comprar ahora", que paga un solo
producto sin tocar el carrito) la persona completa sus datos y elige:

- **Webpay** (por defecto): el navegador manda el pedido a
  `POST /api/orders`; el servidor lo guarda con todos sus ítems, crea la
  transacción en Transbank y devuelve un `token` y una `url`. Transbank exige
  llegar a esa URL con un **POST** (no con un link normal), por eso las
  páginas traen un formulario oculto que se completa y envía solo.
- **Transferencia**: se guarda el pedido y se muestran los datos bancarios y
  el monto a transferir.

**La vuelta de Transbank** llega a `/webpay/retorno`, que:

- si trae `token_ws`, confirma la transacción (`commit`), verifica que el
  monto cobrado sea exactamente el del pedido, guarda el resultado
  (aprobado/rechazado, código de autorización, últimos 4 dígitos) y
  redirige a `confirmacion.html`. Si la persona recarga esa página, no
  vuelve a confirmar: muestra el resultado ya guardado.
- si llega sin `token_ws` (se arrepintió o se acabó el tiempo), **no**
  confirma nada — Transbank no lo permite en ese estado — y marca el pedido
  como cancelado.

El carrito se **vacía solo cuando el pedido queda cerrado**: al confirmar una
transferencia, o al volver aprobado desde Webpay. Si el pago se rechaza o se
cancela, el carrito se conserva para reintentar.

## Seguridad de la tienda

Consulta los [controles defensivos, pruebas y precauciones de actualización](docs/SEGURIDAD.md).
Las comprobaciones específicas se ejecutan con `npm run test:security`.

- **Nunca se confía en el precio del navegador.** El carrito, la ficha y las
  páginas de pago solo *muestran* precios (los pide a `GET /api/catalog`);
  al crear el pedido, el servidor recalcula cada línea con su propio
  catálogo (`src/data/catalog.js`). Aunque alguien manipule la petición,
  paga el monto real.
- Se valida todo (perfume, formato 3/5/10 ml, cantidad 1–10, máximo 20
  líneas, correo, dirección) y los ítems repetidos se suman.
- Encabezados de seguridad (`helmet`), límite de 30 pedidos cada 10 minutos
  por IP (`express-rate-limit`).
- Se confía de forma predeterminada en el proxy local. Configura `TRUST_PROXY`
  de acuerdo con la infraestructura de tu proveedor si usas otro proxy.
- El servidor nunca ve ni guarda el número de tarjeta: Webpay Plus es un
  formulario alojado por Transbank; acá solo llegan los últimos 4 dígitos.

## Endpoints

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/api/catalog` | Catálogo público (casa, nombre, formato y precios). |
| POST | `/api/orders` | Crea un pedido con uno o varios ítems (`items: [{perfumeId, ml, qty}]`). Si es por Webpay, también crea la transacción en Transbank. |
| GET | `/api/orders/:buyOrder` | Comprobante privado con sesión del titular o cookie de invitado vigente. |
| GET / POST | `/webpay/retorno` | URL de retorno registrada ante Transbank. No se llama a mano. |
| GET | `/health` | Monitoreo: responde `{"ok":true}`. |

## Si ya tenías una base de datos de la versión anterior

No tienes que hacer nada: al arrancar, el servidor detecta el esquema viejo
(un perfume por pedido), pasa esos pedidos a la tabla `order_items` y sigue.

## Ver los pedidos guardados

```bash
sqlite3 data/uperfumes.sqlite "SELECT buy_order, status, amount, customer_name, created_at FROM orders ORDER BY id DESC;"
sqlite3 data/uperfumes.sqlite "SELECT o.buy_order, i.house, i.name, i.ml, i.qty, i.unit_price FROM order_items i JOIN orders o ON o.id = i.order_id ORDER BY o.id DESC;"
```

Estados de un pedido: `pending_webpay`, `pending_transfer`, `approved`,
`rejected`, `cancelled`, `failed` (Transbank no respondió al crear el pago) y
`amount_mismatch` (el monto cobrado no coincidía con el del pedido; no se da
por pagado).

## Publicarlo (producción)

Esto no es un sitio estático: necesita un proceso de Node corriendo
(Railway, Render, Fly.io, o un VPS con PM2).

1. Sube esta carpeta `server/` (con `public/` adentro).
2. Configura las variables del `.env` en el panel del hosting (no subas el
   archivo `.env`).
3. Define `PUBLIC_BASE_URL` con la URL real que te den, y
   `DATABASE_PATH` apuntando a un **volumen persistente** (por ejemplo
   `/data/uperfumes.sqlite`); si no, la base se pierde en cada despliegue.
4. Antes de cobrar de verdad, cambia a tus credenciales de producción de
   Transbank y `TRANSBANK_ENVIRONMENT=production`.

## Pendiente si esto se pone en producción real

- Los datos de `TRANSFER_DETAILS` en `src/routes/orders.js` son de ejemplo —
  reemplázalos por los reales.
- No hay panel de administración para marcar un pedido por transferencia
  como pagado: por ahora se hace a mano en la base de datos.
- No se envían correos (confirmación al cliente, aviso a la tienda). Se
  podría agregar con un servicio como Resend o un SMTP propio; no se incluyó
  porque requiere credenciales reales.
- El carrito vive en el navegador de cada persona: si cambia de dispositivo
  no lo lleva consigo, incluso cuando inicia sesión.


## Asesor integrado: recomendador ML, chat y comparador

Desde la raíz de este repositorio (donde está `package.json`):

```bash
npm ci
bash scripts/setup-python.sh
```

El setup requiere Python 3.12, instala las dependencias en `.venv` y entrena el
modelo con el dataset incluido. Inicia ambos procesos en terminales separadas:

```bash
npm run python:dev
# En otra terminal, desde la misma carpeta:
npm run dev
```

La tienda muestra los tres accesos arriba a la derecha y en el HUB. La página
`/asesor.html` comparte colores, modo claro/oscuro, carrito y navegación con
la tienda. Incluye enlaces para volver y entrar al catálogo. El recomendador
original sigue disponible en la portada. Más detalles en
[FUNCIONALIDADES_PYTHON.md](docs/FUNCIONALIDADES_PYTHON.md).

Validación: `npm test`, `npm run test:python` y `npm run test:python-ui`.
Las mejoras de compra se validan con `npm run test:commerce`.
Las pruebas utilizan bases temporales y pagos simulados. Para desarrollo sin
abrir la base de pedidos incluida, configura `DATABASE_PATH` con una ruta local
separada, por ejemplo `./data/cloud-dev/uperfumes.sqlite`.

### Precios, packs, stock y despacho

`src/data/commerce.json` define tarifas por región, descuento de los packs,
formatos agotados y rutas a las fotografías reales de los decants.
Los packs de tres muestras de 3 ml tienen 20% de descuento: Frescos para diario
$16.776 y Dulces para la noche $14.376. Todos los formatos están disponibles
según la última confirmación del negocio. La disponibilidad se mantiene manualmente.
El checkout exige elegir región y revisar el total; el servidor recalcula productos
y envío antes de Webpay o transferencia. Tarifas aprobadas: RM $5.000; Coquimbo
a Los Lagos, salvo RM, $10.000; otras regiones, $15.000.

El chat y el comparador usan los precios y tamaños del catálogo de Express.
El recomendador mantiene el Random Forest y ofrece alternativas disponibles
según perfil cuando sus sugerencias no corresponden al catálogo. Sin Python,
continúa con reglas del catálogo e indica ese modo en los resultados.

En Windows PowerShell, la instalación y el servicio Python se ejecutan así:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m python_service.imperative --csv python_service\data\DATASET_PROTOTIPO.csv
.\.venv\Scripts\python.exe -m uvicorn python_service.app:app --host 127.0.0.1 --port 8000
```

En otra terminal, dentro del mismo proyecto:

```powershell
$env:DATABASE_PATH = './data/cloud-dev/uperfumes.sqlite'
$env:TRANSBANK_ENVIRONMENT = 'integration'
npm run dev
```

## Inventario en mililitros

Al iniciar la tienda se crea un archivo SQLite junto a la base de pedidos, con el sufijo `.inventory.sqlite` (por defecto, `data/uperfumes.sqlite.inventory.sqlite`). El saldo inicial se aplica una sola vez. Las fragancias nuevas con `initialStockMl: 0` requieren reposición para entrar a la venta. La ficha muestra el saldo y la tienda valida el carrito completo antes de cobrar. Cada pack consume 3 ml de cada fragancia que contiene.

El pedido y su descuento de inventario se guardan en una sola transacción. Las transferencias reservan al crear el pedido. Webpay reserva antes de redirigir y devuelve el stock si falla la creación del pago o llega un retorno de rechazo, cancelación o monto inconsistente. Un pedido pendiente sin retorno mantiene su reserva. Para respaldar o trasladar la tienda, detén el servidor y copia juntas las bases de pedidos e inventario.

## Panel privado de inventario

Define `ADMIN_USERNAME` y `ADMIN_PASSWORD` en el archivo local `.env`, guarda los cambios y reinicia la tienda. Abre http://127.0.0.1:3001/admin-stock en el computador que ejecuta Node. El panel consulta SQLite cada 15 segundos mientras está abierto. Marca como agotado un perfume cuando ya no alcanza para su decant más pequeño. Puedes ajustar el umbral de stock bajo con `LOW_STOCK_THRESHOLD_ML` (20 por defecto).

Tailscale Funnel debe apuntar solo al puerto de la tienda (3000 por defecto). El puerto 3001 es exclusivo del panel local. Sin credenciales, la tienda arranca con el panel desactivado.

Para cargar existencias, selecciona la fragancia y escribe los mililitros que se agregan al saldo disponible. Si un pack aparece agotado, revisa que cada componente tenga al menos 3 ml disponibles.

## Cuentas de clientes

El botón de persona junto a Contacto abre `/cuenta.html`. Para registrarse se
piden correo, contraseña, nombre completo, RUT chileno con dígito verificador,
dirección, comuna y región. El teléfono es opcional. En Perfil se puede añadir
una foto desde el dispositivo. Se guarda una miniatura JPEG de 256 × 256 px.

En Privacidad se puede activar el autocompletado del nombre, correo y dirección
al comprar, cambiar la contraseña y cerrar las demás sesiones. La compra como
invitado sigue disponible. Mis pedidos muestra las compras realizadas con sesión
iniciada desde esta actualización. La vinculación se hace con una clave de cuenta
generada por el servidor. Las compras anteriores y las de invitados permanecen
separadas incluso cuando coinciden los correos.

Al actualizar, los usuarios existentes conservan su contraseña, deben iniciar
sesión nuevamente y pueden completar su perfil y su dirección. Los cambios se
aplican automáticamente al abrir las bases SQLite. Para trasladar la tienda,
con la aplicación detenida respalda en conjunto la base de pedidos y los
archivos con sufijos `.users.sqlite` e `.inventory.sqlite`. Por defecto la base de
usuarios es `data/uperfumes.sqlite.users.sqlite`. Protege los archivos y sus
copias de seguridad porque contienen datos personales. Las contraseñas nuevas requieren de 15 a 128 caracteres y se
guardan con scrypt y una sal individual. Las sesiones duran siete días.
Para la URL de Tailscale, usa el origen HTTPS de la tienda en `PUBLIC_BASE_URL`.
