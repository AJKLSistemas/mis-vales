# Mis Vales — avance

Página web (PWA) para leer los PDF de estado de cuenta de vales (distribuidora) y verlos en el celular.
Dirección: https://ajklsistemas.github.io/mis-vales/ · Repositorio: AJKLSistemas/mis-vales (público, solo código).

## Hecho (2026-12-13/14)
- Lector (`lector.js`, pdf.js 4.10 legacy en `lib/`): resumen, programación de pagos, préstamo personal, efectivo, comercios, gas. Comprueba que cada sección traiga tantas operaciones como su renglón TOTALES.
- Pantallas: Resumen, Clientes (ficha con historial), Vales, Historial. Buscar, ordenar, filtros, imprimir, CSV, respaldo JSON.
- Datos solo en el teléfono (IndexedDB). Probado con un PDF real en tamaño celular: los saldos cuadran con el «Saldo al corte».
- Publicado en GitHub Pages.

## Hecho (2026-12-14): segunda empresa y recibos
- Lector de «Relación de cobro de línea revolvente» (empresa «Línea revolvente»). El PDF de recibos no se importa: avisa y la app los genera.
- Mismo cliente en varias empresas: unión automática (sin acentos y aceptando el nombre cortado a 30 letras) y botones Unir/Separar en la ficha (se guardan en IndexedDB, almacén `ajustes`).
- Vista «Todas las empresas» (último corte de cada una), con totales globales. Cada empresa tiene su historial.
- Saldo de la línea revolvente ESTIMADO (pago × pagos que faltan), marcado con ≈.
- Recibos: Clientes → «Imprimir recibos» (los filtrados, 2 columnas) y «Imprimir recibo» en la ficha.
- Probado en el navegador con los dos PDF: totales globales, unión de 5 clientes, separar/unir y vista de recibos.

## Hecho (2026-12-14): carga por empresa y cobranza
- Botones «Cargar Valetodo» y «Cargar Línea revolvente»: si el PDF es de la otra empresa, avisa y no lo carga.
- Pagos (almacén `pagos`, clave `corte|tipo|vale`): check «pagado» por línea (Vales, ficha) y por cliente/recibo (Clientes, «Pagó todo el recibo» en la ficha); abono parcial con monto y observación. Filtros «Falta cobrar» / «Ya pagados». Cobrado y falta en resumen, listas, CSV y recibos (ABONADO/RESTA, observación).
- La base pasa a versión 3; si otra ventana tiene la versión vieja abierta, se cierra sola o avisa.
- Probado en el navegador en tamaño celular.

## Pendiente
- Safari (iPhone, al abrir desde WhatsApp) muestra «Alerta de sitio engañoso». La usuaria ya pidió la revisión a Google el 2026-12-14; mientras, se entra con «Mostrar detalles → visitar» (funciona). Si sigue después de ~2026-12-21: registrar en Google Search Console y pedir revisión.
- Probar en el iPhone: agregar a pantalla de inicio, importar desde Archivos/WhatsApp, imprimir, respaldo.
- Modo sin internet (service worker) sin comprobar: el navegador de pruebas no lo registra.
- Los recibos (págs. 4+) no se leen; traen la fecha de vencimiento por vale, por si hace falta.

## Decisiones
- Página local en lugar de Velneo (Velneo no lee PDF). El lector sirve solo para este formato de PDF.
- Nunca subir PDF ni respaldos al repositorio (`.gitignore` los excluye).
