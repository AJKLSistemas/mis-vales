# Mis Vales — avance

Página web (PWA) para leer los PDF de estado de cuenta de vales (distribuidora) y verlos en el celular.
Dirección: https://ajklsistemas.github.io/mis-vales/ · Repositorio: AJKLSistemas/mis-vales (público, solo código).

## Hecho (2026-12-13/14)
- Lector (`lector.js`, pdf.js 4.10 legacy en `lib/`): resumen, programación de pagos, préstamo personal, efectivo, comercios, gas. Comprueba que cada sección traiga tantas operaciones como su renglón TOTALES.
- Pantallas: Resumen, Clientes (ficha con historial), Vales, Historial. Buscar, ordenar, filtros, imprimir, CSV, respaldo JSON.
- Datos solo en el teléfono (IndexedDB). Probado con un PDF real en tamaño celular: los saldos cuadran con el «Saldo al corte».
- Publicado en GitHub Pages.

## Pendiente
- Probar en el iPhone: agregar a pantalla de inicio, importar desde Archivos/WhatsApp, imprimir, respaldo.
- Modo sin internet (service worker) sin comprobar: el navegador de pruebas no lo registra.
- Los recibos (págs. 4+) no se leen; traen la fecha de vencimiento por vale, por si hace falta.

## Decisiones
- Página local en lugar de Velneo (Velneo no lee PDF). El lector sirve solo para este formato de PDF.
- Nunca subir PDF ni respaldos al repositorio (`.gitignore` los excluye).
