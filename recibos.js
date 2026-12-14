// Arma los recibos en PDF con el formato de cada empresa (jsPDF, tamaño carta).
const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const $$ = (n) => pesos.format(n || 0);
const dma = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const larga = (iso) => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString('es-MX', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }) : '');
const soloDig = (v) => String(v).replace(/\D/g, '').replace(/^0+/, '');

const W = 215.9, H = 279.4, M = 10;
const ORDEN = { vales: 1, revolvente: 2, mere: 3 };

// Marca de pago que pone la app (no viene en los recibos de las empresas).
function marcaPago(doc, o, x, y) {
  if (!(o.cobrado > 0)) return;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
  doc.setTextColor(o.pagado ? 30 : 180, o.pagado ? 125 : 90, o.pagado ? 79 : 0);
  doc.text(o.pagado ? `PAGADO ${$$(o.cobrado)}` : `ABONÓ ${$$(o.cobrado)} - FALTA ${$$(o.falta)}`, x, y);
  if (o.nota) { doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.text(`Obs.: ${o.nota}`.slice(0, 90), x, y + 3); }
  doc.setTextColor(0, 0, 0);
}

function valetodo(doc, o, x, y) {
  const w = 96;
  doc.setFillColor(20, 20, 20); doc.rect(x, y, w, 8, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
  doc.text('valetodo', x + w - 4, y + 5.5, { align: 'right' });
  doc.setTextColor(0, 0, 0); doc.setFontSize(6.5);
  doc.rect(x + 4, y + 10, 36, 8); doc.line(x + 4, y + 13.5, x + 40, y + 13.5);
  doc.text('NO. DE CUENTA', x + 22, y + 12.6, { align: 'center' });
  doc.rect(x + 44, y + 10, 49, 8); doc.line(x + 44, y + 13.5, x + 93, y + 13.5);
  doc.text('USTED DEBE PAGAR', x + 68.5, y + 12.6, { align: 'center' });
  doc.setFontSize(7.5); doc.text(String(o.cuenta), x + 6, y + 16.8); doc.text($$(o.pagoProgramado), x + 46, y + 16.8);
  doc.setFontSize(6.5); doc.text('NOMBRE DE LA CUENTA', x + 2, y + 21.5);
  doc.setFontSize(7);
  const lin = [o.titular, `Nota de Venta: ${o.notaVenta || ''}`, `Num. de Vale: ${soloDig(o.vale)}`, `Cliente: ${o.cliente}`];
  lin.forEach((t, i) => doc.text(t, x + 6, y + 25 + i * 3.2));
  doc.setFontSize(6.8); doc.text('PAGO RECIBIDO', x + 2, y + 40.5);
  const desp = Math.round(o.saldo - o.pagoProgramado);
  [['', 'Total'], ['Saldo Anterior:', $$(o.saldo)], ['Pago Programado:', $$(o.pagoProgramado)], ['Saldo Desp. de Pago:', $$(desp)]].forEach(([a, b], i) => {
    doc.text(a, x + 72, y + 37 + i * 3, { align: 'right' }); doc.text(b, x + 92, y + 37 + i * 3, { align: 'right' });
  });
  doc.text(`Pago ${o.quincena} / ${o.de}, Vencido (${$$(o.vencido)}) Vence: ${dma(o.fechaLimite || o.venceEmpresa)}`, x + w / 2, y + 49.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  marcaPago(doc, o, x + 4, y + 54);
  doc.setLineDashPattern([1, 1], 0); doc.rect(x, y, w, 60); doc.setLineDashPattern([], 0);
}

function revolvente(doc, o, x, y) {
  const w = 96;
  doc.setFillColor(222, 120, 50); doc.rect(x, y, w, 7, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  doc.text('Detalle de pago', x + w / 2, y + 5, { align: 'center' });
  doc.setTextColor(0, 0, 0);
  const filas = [['Identificador:', o.identificador || ''], ['Comisionist', o.titular], ['Cliente:', o.cliente], ['Referencia:', o.vale],
    ['No de pago:', `${o.quincena}/${o.de}`], ['Fecha de pago:', o.diaPagoEmp || ''], ['Monto a pagar:', `$ ${$$(o.pagoProgramado).replace('$', '')}`]];
  filas.forEach(([a, b], i) => {
    doc.setFontSize(8.5); doc.text(a, x + 34, y + 13 + i * 6.3, { align: 'right' });
    doc.setFontSize(7.5); doc.text(String(b), x + 36, y + 13 + i * 6.3);
  });
  marcaPago(doc, o, x + 4, y + 57);
  doc.rect(x, y, w, 62);
}

function mere(doc, o, x, y) {
  const w = 196, d = 136, r = o.recibo || {};
  const anterior = r.saldoAnterior ?? o.saldo, minimo = r.pagoMinimo ?? o.pagoProgramado, nuevo = r.nuevoSaldo ?? o.saldoDespues;
  const folio = `${o.vale} - ${o.quincena}/${o.de}`;
  const filas = [11, 10, 15, 12, 14, 8];
  const ys = filas.reduce((a, h) => [...a, a[a.length - 1] + h], [y]);
  doc.setFillColor(222, 222, 222); doc.rect(x, y, w, filas[0], 'F');
  doc.rect(x, y, w, ys[6] - y);
  ys.slice(1, 6).forEach((yy) => doc.line(x, yy, x + w, yy));
  doc.line(x + d, ys[1], x + d, ys[5]);
  doc.line(x + 34, ys[3], x + 34, ys[5]); doc.line(x + 66, ys[3], x + 66, ys[5]); doc.line(x + 86, ys[3], x + 86, ys[4]);
  const c = (t, xx, yy, tam, neg) => { doc.setFont('helvetica', neg ? 'bold' : 'normal'); doc.setFontSize(tam); doc.text(String(t), xx, yy, { align: 'center' }); };
  const l = (t, xx, yy, tam, neg) => { doc.setFont('helvetica', neg ? 'bold' : 'normal'); doc.setFontSize(tam); doc.text(String(t), xx, yy); };
  c('RECIBO DE ABONO', x + w / 2, y + 4.8, 9, true); c('MERE BOUTIQUE S. DE R.L.', x + w / 2, y + 8.6, 7, true);
  l('Nombre del promotor', x + 1.5, ys[1] + 6, 6); l(o.titular, x + 24, ys[1] + 6, 7.5, true);
  c('Vale', x + d + 30, ys[1] + 3.8, 6); c(folio, x + d + 30, ys[1] + 7.5, 8, true);
  l(`Nombre del cliente ${r.cliente || o.cliente}`, x + 1.5, ys[2] + 3.6, 7.5);
  doc.setFontSize(7.5);
  const dir = doc.splitTextToSize(`Dirección ${r.direccion || ''}${r.telefono != null ? `  Teléfono ${r.telefono}` : ''}`, d - 3);
  dir.slice(0, 2).forEach((t, i) => doc.text(t, x + 1.5, ys[2] + 7.2 + i * 3.4));
  c('Número de cuenta', x + d + 30, ys[2] + 6, 8, true); c(o.cuenta, x + d + 30, ys[2] + 9.5, 7.5);
  c('Saldo Anterior', x + 17, ys[3] + 5, 7.5, true); c('Pago Mínimo', x + 17, ys[3] + 8.6, 7.5, true);
  c($$(anterior), x + 50, ys[3] + 5, 7.5); c($$(minimo), x + 50, ys[3] + 8.6, 7.5);
  c('Fecha:', x + 76, ys[3] + 5, 7.5, true); c('Vence:', x + 76, ys[3] + 8.6, 7.5, true);
  c(larga(o.fechaLimite), x + 111, ys[3] + 5, 6.2); c(larga(o.fechaLimite), x + 111, ys[3] + 8.6, 6.2);
  c('Fecha Compra', x + d + 30, ys[3] + 5, 8, true); c(r.fechaCompra || larga(o.fecha), x + d + 30, ys[3] + 8.6, 7);
  c('Nuevo Saldo', x + 17, ys[4] + 7.5, 7.5, true); c($$(nuevo), x + 50, ys[4] + 5, 7.5);
  c('FIRMA DEL PROMOTOR QUE RECIBE EL PAGO', x + 101, ys[4] + 12.6, 6);
  c('Folio', x + d + 30, ys[4] + 5.5, 8, true); c(folio, x + d + 30, ys[4] + 9.2, 7.5);
  c('REALICE SUS PAGOS PUNTUALMENTE PARA EVITAR INTERESES Y QUE SU NOMBRE APAREZCA EN EL BURO DE CRÉDITO', x + w / 2, ys[5] + 5.2, 7, true);
  doc.setFont('helvetica', 'normal');
  marcaPago(doc, o, x + 69, ys[4] + 4);
  doc.setLineDashPattern([1, 1], 0); doc.line(x, ys[6] + 2.5, x + w, ys[6] + 2.5); doc.setLineDashPattern([], 0);
}

const FORMATOS = {
  vales: { w: 96, h: 60, gap: 2, dibuja: valetodo },
  revolvente: { w: 96, h: 62, gap: 2, dibuja: revolvente },
  mere: { w: 196, h: 75, gap: 5, dibuja: mere },
};

// ops: operaciones con empresa, formato, titular, cuenta, etc. Devuelve un Blob PDF.
export function recibosPDF(ops) {
  if (!window.jspdf) throw new Error('No se cargó el generador de PDF. Abre la app con internet una vez y vuelve a intentarlo.');
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'letter' });
  doc.setLineWidth(0.25);
  const lista = ops.slice().sort((a, b) => (ORDEN[a.formato] || 9) - (ORDEN[b.formato] || 9) || a.cliente.localeCompare(b.cliente, 'es'));
  let x = M, y = M, col = 0, actual = null, primera = true;
  for (const o of lista) {
    const f = FORMATOS[o.formato];
    if (!f) continue;
    const cols = Math.floor((W - 2 * M + f.gap) / (f.w + f.gap));
    if (actual !== o.formato) {
      // Otra empresa: sigue en la misma hoja, en el siguiente renglón libre.
      if (!primera && col > 0) y += FORMATOS[actual].h + FORMATOS[actual].gap;
      col = 0; actual = o.formato;
    }
    if (y + f.h > H - M) { doc.addPage(); y = M; col = 0; }
    x = M + col * (f.w + f.gap);
    f.dibuja(doc, o, x, y);
    primera = false;
    col++;
    if (col >= cols) { col = 0; y += f.h + f.gap; }
  }
  return doc.output('blob');
}

// Comparte (celular: imprimir, WhatsApp…) o abre el PDF (computadora).
export async function entregarPDF(blob, nombre) {
  const archivo = new File([blob], nombre, { type: 'application/pdf' });
  const tactil = matchMedia('(pointer: coarse)').matches;
  if (tactil && navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], title: nombre }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.target = '_blank'; a.rel = 'noopener';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
