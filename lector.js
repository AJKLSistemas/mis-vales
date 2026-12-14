// Lee el PDF del estado de cuenta de vales y devuelve los datos en un objeto.
import * as pdfjs from './lib/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = './lib/pdf.worker.min.mjs';

const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };

export const num = (s) => (s == null ? 0 : Number(String(s).replace(/[$,\s]/g, '')) || 0);
const dmaISO = (s) => { const [d, m, a] = s.split('/'); return `${a}-${m}-${d}`; };
const largaISO = (s) => {
  const m = s.match(/(\d{1,2}) de (\w+) de (\d{4})/i);
  if (!m) return '';
  const mes = MESES[m[2].toLowerCase()];
  return mes ? `${m[3]}-${String(mes).padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
};

// Agrupa el texto de cada página en renglones (por altura) y de izquierda a derecha.
async function renglones(archivo) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) }).promise;
  const salida = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const c = await (await doc.getPage(p)).getTextContent();
    const filas = [];
    for (const it of c.items) {
      if (!it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      let f = filas.find((r) => Math.abs(r.y - y) < 2.5);
      if (!f) { f = { y, items: [] }; filas.push(f); }
      f.items.push({ x, s: it.str.trim() });
    }
    filas.sort((a, b) => b.y - a.y);
    for (const f of filas) {
      f.items.sort((a, b) => a.x - b.x);
      const crudo = f.items.map((i) => i.s).join(' | ');
      const plano = f.items.map((i) => i.s).join(' ').replace(/\$\s+/g, '$').replace(/\s+/g, ' ').trim();
      salida.push({ pagina: p, crudo, plano });
    }
  }
  return salida;
}

const M = '\\$([\\d,]+\\.\\d\\d)'; // un importe
const RE_EFECTIVO = new RegExp(`^(\\d+) (\\d\\d/\\d\\d/\\d{4}) (\\S+) (.+?) ${M} ${M} ${M} ${M} (\\d+) de (\\d+) ${M} ${M} ${M}$`);
const RE_COMERCIO = new RegExp(`^(\\d+) (\\d\\d/\\d\\d/\\d{4}) (\\S+) (\\S+) (.+?) ${M} ${M} ${M} (\\d+) de (\\d+) ${M} ${M} ${M}$`);
const RE_PROGRAMA = new RegExp(`^(\\d{1,2} de \\w+) ${M} ${M} ${M} ${M}$`);
const RE_TOTALES = new RegExp(`^TOTALES: (\\d+) `);

export async function leerEstado(archivo) {
  const lineas = await renglones(archivo);
  const texto = lineas.map((l) => l.crudo).join('\n');
  const busca = (re) => { const m = texto.match(re); return m ? m[1].trim() : ''; };

  const cuenta = busca(/No\. DV:\s*(\d+)/);
  if (!cuenta) throw new Error(`«${archivo.name}» no parece un estado de cuenta de vales: no encontré el «No. DV».`);
  const iDV = lineas.findIndex((l) => /No\. DV:/.test(l.crudo));
  const titular = lineas[iDV + 1]?.crudo.split(' | ')[0] || '';
  const fechaCorteTxt = busca(/FECHA DE CORTE:\s*([^|\n]+)/);
  const fechaCorte = largaISO(fechaCorteTxt);
  if (!fechaCorte) throw new Error(`«${archivo.name}»: no pude leer la fecha de corte.`);

  const disp = texto.match(/Disponible al [^:]+:\s*\$([\d,.]+)\s*\|\s*Disponible al [^:]+:\s*\$([\d,.]+)/);
  const liberan = texto.match(/LIBERARAN\s*\$([\d,.]+)\s*\|\s*AL PAGAR SE LIBERARAN\s*\$([\d,.]+)/);

  const resumen = {
    categoria: busca(/CATEGORIA:\s*([^|\n]+)/),
    totalPagar: num(busca(/TOTAL A PAGAR:\s*\|?\s*(\$[\d,.]+)/)),
    diaPago: busca(/DIA DE PAGO:\s*\|?\s*([^|\n]+)/),
    bonificacion: num(busca(/BONIFICACION:\s*\|?\s*(\$[\d,.]+)/)),
    puntosLiberar: num(busca(/PUNTOS A LIBERAR:\s*\|?\s*([\d,]+)/)),
    saldoCorte: num(busca(/Saldo al Corte:\s*(\$[\d,.]+)/)),
    saldoVencido: num(busca(/Saldo Vencido:\s*(\$[\d,.]+)/)),
    puntos: num(busca(/Tienes\s*([\d,]+)\s*Puntos/)),
    lineaEfectivo: num(busca(/Crédito Efectivo:\s*(\$[\d,.]+)/)),
    lineaComercios: num(busca(/Crédito Comercios:\s*(\$[\d,.]+)/)),
    dispEfectivo: disp ? num(disp[1]) : 0,
    dispComercios: disp ? num(disp[2]) : 0,
    liberaEfectivo: liberan ? num(liberan[1]) : 0,
    liberaComercios: liberan ? num(liberan[2]) : 0,
    periodo: busca(/Resumen de cuenta\s+([^|\n]+ al [^|\n]+)/),
  };
  // Resumen de la cuenta: saldo anterior - pagos + ventas = saldo al corte
  const iRes = lineas.findIndex((l) => /^Saldo Anterior \| Pagos/.test(l.crudo));
  if (iRes >= 0) {
    const v = (lineas[iRes + 1].plano.match(/\$[\d,.]+/g) || []).map(num);
    if (v.length === 4) Object.assign(resumen, { saldoAnterior: v[0], pagos: v[1], ventas: v[2], saldoCorteCuenta: v[3] });
  }

  const programacion = [];
  const operaciones = [];
  const totales = {};
  let seccion = '';
  let enProgramacion = true;
  for (const l of lineas) {
    const t = l.plano;
    if (/^Resumen de Bonificación/.test(t)) enProgramacion = false;
    if (/^Préstamo Personal$/.test(t)) seccion = 'Préstamo personal';
    else if (/^Detalle de Operaciones Préstamos en Efectivo/.test(t)) seccion = 'Efectivo';
    else if (/^Detalle de Operaciones Comercios/.test(t)) seccion = 'Comercios';
    else if (/^Detalle de Operaciones Gas/.test(t)) seccion = 'Gas';
    else if (/^Resumen de la Cuenta/.test(t) || /^NO\. DE CUENTA/.test(t)) seccion = '';

    let m;
    if (enProgramacion && (m = t.match(RE_PROGRAMA))) {
      programacion.push({ fecha: m[1], pagoProgramado: num(m[2]), prestamo: num(m[3]), bonificacion: num(m[4]), total: num(m[5]) });
      continue;
    }
    if (!seccion) continue;
    if ((m = t.match(RE_TOTALES))) { totales[seccion] = { operaciones: Number(m[1]), linea: t }; continue; }
    if ((seccion === 'Efectivo' || seccion === 'Préstamo personal') && (m = t.match(RE_EFECTIVO))) {
      operaciones.push({ tipo: seccion, no: +m[1], fecha: dmaISO(m[2]), puntoVenta: '', vale: m[3], cliente: m[4],
        importe: num(m[5]), total: num(m[6]), saldo: num(m[7]), vencido: num(m[8]), quincena: +m[9], de: +m[10],
        pagoQuincenal: num(m[11]), pagoProgramado: num(m[12]), saldoDespues: num(m[13]) });
    } else if ((seccion === 'Comercios' || seccion === 'Gas') && (m = t.match(RE_COMERCIO))) {
      operaciones.push({ tipo: seccion, no: +m[1], fecha: dmaISO(m[2]), puntoVenta: m[3], vale: m[4], cliente: m[5],
        importe: num(m[6]), total: num(m[6]), saldo: num(m[7]), vencido: num(m[8]), quincena: +m[9], de: +m[10],
        pagoQuincenal: num(m[11]), pagoProgramado: num(m[12]), saldoDespues: num(m[13]) });
    }
  }
  if (!operaciones.length) throw new Error(`«${archivo.name}»: encontré la cuenta pero ninguna operación de clientes.`);

  // Comprobación: cada sección debe traer tantas operaciones como dice su renglón de TOTALES.
  const avisos = [];
  for (const [sec, tot] of Object.entries(totales)) {
    const n = operaciones.filter((o) => o.tipo === sec).length;
    if (n !== tot.operaciones) avisos.push(`${sec}: el PDF dice ${tot.operaciones} operaciones y leí ${n}. Revisa este estado.`);
  }

  return { id: `${cuenta}_${fechaCorte}`, cuenta, titular, fechaCorte, fechaCorteTxt, archivo: archivo.name,
    importado: new Date().toISOString(), resumen, programacion, operaciones, avisos };
}
