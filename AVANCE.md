# Mis Vales — avance

Página web (PWA) para leer los PDF de estado de cuenta de vales (distribuidora) y verlos en el celular.
Dirección: https://ajklsistemas.github.io/mis-vales/ · Repositorio: AJKLSistemas/mis-vales (público, solo código).

Aquí solo: estado actual, pendientes y reglas vigentes. Lo terminado está en `HISTORIAL.md` (por fecha).

## Estado actual (2026-12-14)
- Publicada y probada en el navegador con los 5 PDF. Lee tres empresas: Valetodo, Línea revolvente y Mere Boutique.
- Hace: clientes unidos entre empresas, cobranza (pagos y abonos), recibos en PDF para compartir, CSV y respaldo.
- Los datos viven solo en el teléfono.

## Pendiente
- Safari (iPhone, al abrir desde WhatsApp) muestra «Alerta de sitio engañoso». Ya se pidió la revisión a Google el 2026-12-14; mientras, se entra con «Mostrar detalles → visitar» (funciona). Si sigue después de ~2026-12-21: registrar en Google Search Console y pedir revisión.
- Probar en el iPhone: agregar a pantalla de inicio, importar desde Archivos/WhatsApp, imprimir, respaldo.
- Modo sin internet (service worker) sin comprobar: el navegador de pruebas no lo registra.

## Reglas vigentes
- Página local en lugar de Velneo (Velneo no lee PDF). El lector sirve solo para este formato de PDF.
- Nunca subir PDF, respaldos ni CSV al repositorio, que es público. El `.gitignore` excluye `*.pdf`, `mis-vales-respaldo-*.json` y `*.csv`; un respaldo con otro nombre no queda excluido.
