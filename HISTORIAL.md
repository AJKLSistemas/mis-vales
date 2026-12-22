# Historial — Mis Vales

Todo lo que estaba en `AVANCE.md` hasta el 2026-12-22, por orden de fecha y sin cambiar ni una palabra. Lo que diga «pendiente» o «falta» era así en su día: lo que sigue pendiente está en `AVANCE.md`. Lo nuevo que se termine se añade al final.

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

## Hecho (2026-12-14): tercera empresa y recibos en PDF
- Mere Boutique (formato `mere`): lee la «Relación de cobranza» (renglones partidos en 3 líneas). El mismo botón acepta su PDF de recibos y completa dirección, teléfono y saldos del recibo (`o.recibo`, por vale y número de pago).
- Valetodo: de sus recibos (págs. 4+) se toma la nota de venta y el vencimiento de cada vale.
- Un solo botón «Cargar PDF ▾» con menú por empresa.
- Recibos: el iPhone no imprime desde una app de pantalla de inicio, así que ahora se genera un PDF (jsPDF 2.5.2 en `lib/`, código en `recibos.js`) con el formato de cada empresa y se abre el menú de compartir (imprimir/WhatsApp); en computadora se abre en otra pestaña. Lleva la marca PAGADO/ABONÓ y la observación.
- Probado en el navegador con los 5 PDF.
- Línea revolvente: su PDF de recibos se carga con el mismo botón y llena el «Identificador» de cada referencia.

## Pendientes ya resueltos (pasados del AVANCE el 2026-12-22)
- Los recibos (págs. 4+) no se leen; traen la fecha de vencimiento por vale, por si hace falta.
  Resuelto el 2026-12-14: de los recibos de Valetodo se leen la nota de venta y el vencimiento de cada vale.
