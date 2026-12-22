# Seguridad de UPerfumes

Esta revisión defensiva cubre la tienda Express, los formularios de compra, las cuentas y el panel local. Las categorías corresponden al [OWASP Top 10 de 2025](https://owasp.org/Top10/2025/). Las comprobaciones usan datos ficticios y pagos simulados. No certifican la seguridad del servidor en producción.

## Riesgos y protecciones

| Área | Riesgo para la tienda | Control aplicado |
| --- | --- | --- |
| Inyección SQL · A05 | Una consulta construida con datos de un formulario podría leer o cambiar registros ajenos. | Los valores se enlazan como parámetros en SQLite. La migración utiliza instrucciones fijas. Cotizaciones y pedidos comparten la validación de identificadores, formatos y cantidades. |
| XSS · A05 | El contenido interpretado como código podría alterar la página y actuar en nombre del cliente. | Los nombres y notas usan nodos de texto o codificación HTML. La política de seguridad de contenido permite scripts del propio origen y restringe formularios, marcos, estilos y conexiones. Los recursos del panel requieren autenticación. |
| CSRF · A01 | El navegador podría enviar una operación sin intención del titular. | La API valida el origen y exige JSON para escritura. Los cambios autenticados en la cuenta y la creación de pedidos con sesión requieren una prueba CSRF que se renueva junto con la sesión. El panel exige su propio origen local. |
| Acceso a pedidos · A01 | Un comprobante compartido podría divulgar datos de otra persona. | SQLite comprueba la titularidad del pedido. Cada compra de invitado recibe una cookie aleatoria de alcance limitado. La respuesta del comprobante omite nombre, correo, dirección y notas. La dirección de entrega se conserva en el historial privado. |
| Configuración y privacidad · A02, A04 | Los navegadores, intermediarios o registros podrían conservar información privada. | Las respuestas privadas indican `no-store`, el navegador omite el referente y CORS queda limitado a lecturas públicas configuradas. El servidor guarda una huella de los nuevos tokens de Webpay y de los comprobantes. |
| Autenticación · A07 | Una contraseña débil o una sesión reutilizada permitiría operar como otro usuario. | Las contraseñas nuevas requieren de 15 a 128 caracteres. Se mantienen scrypt, la sal individual, la rotación de sesión y la revocación al cambiar la contraseña. El panel limita los intentos fallidos y sigue ligado a la interfaz local. |
| Integridad de pagos · A08 | Una confirmación incorrecta podría cambiar el estado del pedido equivocado. | Se validan el destino HTTPS de Transbank, el token, el pedido asociado, la sesión cuando la devuelve el proveedor y el monto de aprobación. La tienda conserva los últimos cuatro dígitos y los datos necesarios para el comprobante. |
| Registros y errores · A09, A10 | Un mensaje de error podría divulgar credenciales o datos de compra. | Las respuestas de error del proveedor y los cuerpos de solicitud quedan fuera de los mensajes de diagnóstico. Los errores internos devuelven un texto genérico. |

## Antes de actualizar la tienda

- Guarda una copia privada de las bases con el servidor detenido. Conserva juntos los archivos de pedidos, usuarios e inventario y sus archivos auxiliares. El primer inicio incorpora la columna `receipt_hash` para los comprobantes nuevos.
- Git sigue incluyendo los tres archivos SQLite de pedidos existentes por decisión del propietario. Las reglas de exclusión protegen las bases nuevas. **Los archivos que ya están en Git y sus versiones anteriores siguen siendo accesibles para quienes tengan acceso al repositorio.** Revisa los archivos preparados antes de publicar. Mantén las bases de producción y sus respaldos en un directorio privado fuera del repositorio, con permisos limitados y cifrado de disco. Para cambiar `DATABASE_PATH`, traslada primero todas las bases con el servicio detenido.
- Configura `PUBLIC_BASE_URL` con el origen HTTPS real. El proxy de confianza predeterminado es local. Ajusta `TRUST_PROXY` únicamente si conoces la cadena de proxies y el servidor está protegido de conexiones directas. Mantén privado el puerto 3001. Deja `ALLOWED_ORIGIN` sin definir salvo que debas compartir las lecturas del catálogo y las tarifas con un origen concreto.
- Los comprobantes de invitado nuevos se consultan durante 24 horas en el mismo navegador. Para los pedidos anteriores sin cookie de invitado, el enlace por sí solo ya no muestra el detalle. El historial de los titulares de cuenta sigue disponible. Los clientes conservan sus contraseñas actuales hasta que decidan cambiarlas.

## Verificación local

Ejecuta `npm run test:security`, `npm run test:commerce` y `npm test`. Con el entorno de Python preparado, ejecuta también `npm run test:python` y `npm run test:python-ui`. Las suites de la tienda usan bases temporales. La integración real con Transbank, la configuración TLS del dominio, los permisos del alojamiento y los controles de acceso a GitHub requieren verificación en sus respectivos entornos.
