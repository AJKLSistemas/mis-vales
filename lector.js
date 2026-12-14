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
  if (/RELACI[ÓO]N DE COBRO DE L[ÍI]NEA REVOLVENTE/i.test(texto)) return leerRevolvente(lineas, texto, archivo.name);
  if (/MERE BOUTIQUE/i.test(texto) && /Relaci[óo]n de cobranza/i.test(texto)) return leerMere(lineas, texto, archivo.name);
  if (/MERE BOUTIQUE/i.test(texto) && /RECIBO DE ABONO/i.test(texto)) return leerRecibosMere(lineas, archivo.name);

  const cuenta = busca(/No\. DV:\s*(\d+)/);
  if (!cuenta && /Detalle de pago/.test(texto) && /Comisionist/.test(texto)) return leerRecibosRevolvente(texto, archivo.name);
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
    venceClientes: (texto.match(/Vence:\s*(\d\d\/\d\d\/\d{4})/) || [])[1] ? dmaISO(texto.match(/Vence:\s*(\d\d\/\d\d\/\d{4})/)[1]) : '',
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
  // Recibos que trae el mismo PDF (págs. 4+): nota de venta y vencimiento de cada vale, en el mismo orden.
  const notas = [...texto.matchAll(/Nota de Venta:\s*([^|\n]+)/g)].map((m) => m[1].trim());
  const numVale = [...texto.matchAll(/Num\. de Vale:\s*(\d+)/g)].map((m) => m[1]);
  const vences = [...texto.matchAll(/Vencido \(\$([\d,.]+)\) Vence:\s*(\d\d\/\d\d\/\d{4})/g)];
  const soloDig = (v) => String(v).replace(/\D/g, '').replace(/^0+/, '');
  numVale.forEach((v, i) => {
    const o = operaciones.find((x) => soloDig(x.vale) === soloDig(v));
    if (o) { o.notaVenta = notas[i] || ''; if (vences[i]) o.fechaLimite = dmaISO(vences[i][2]); }
  });

  // Comprobación: cada sección debe traer tantas operaciones como dice su renglón de TOTALES.
  const avisos = [];
  for (const [sec, tot] of Object.entries(totales)) {
    const n = operaciones.filter((o) => o.tipo === sec).length;
    if (n !== tot.operaciones) avisos.push(`${sec}: el PDF dice ${tot.operaciones} operaciones y leí ${n}. Revisa este estado.`);
  }

  return { id: `${cuenta}_${fechaCorte}`, formato: 'vales', empresa: 'Valetodo', cuenta, titular, fechaCorte, fechaCorteTxt, archivo: archivo.name,
    importado: new Date().toISOString(), resumen, programacion, operaciones, avisos };
}

// ---------- Segunda empresa: «Relación de cobro de línea revolvente» ----------
const MESES3 = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, oct: 10, nov: 11, dic: 12 };
const cortaISO = (s) => {
  const m = String(s).match(/(\d{1,2})-([A-Za-z]{3})-(\d{4})/);
  const mes = m && MESES3[m[2].toLowerCase()];
  return mes ? `${m[3]}-${String(mes).padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
};
const FC = '\\d{1,2}-[A-Za-z]{3}-\\d{4}';
const RE_REV_FILA = new RegExp(`^(.+?) ([A-ZÁÉÍÓÚÑ]+) (\\d{6,}) (?:(${FC}) )?(\\d+)/(\\d+) (${FC}) ${M} ${M} ${M}$`);
const RE_REV_PROG = new RegExp(`^(${FC}) ${M} ([\\d.]+)% ${M}$`);

function leerRevolvente(lineas, texto, nombre) {
  const sig = (re) => { const i = lineas.findIndex((l) => re.test(l.plano)); return i >= 0 ? lineas[i + 1] : null; };
  const primerImporte = (l) => num((l?.plano.match(/\$([\d,.]+)/) || [])[1]);
  const kv = (etq) => num((texto.match(new RegExp(etq + '\\s*\\|\\s*\\$\\s*([\\d,.]+)', 'i')) || [])[1]);
  const busca = (re) => { const m = texto.match(re); return m ? m[1].trim() : ''; };

  const iCab = lineas.findIndex((l) => /^\d{8,} \|/.test(l.crudo));
  if (iCab < 0) throw new Error(`«${nombre}»: es una relación de línea revolvente pero no encontré la referencia global.`);
  const cuenta = lineas[iCab].crudo.split(' | ')[0];
  const titular = lineas[iCab + 1]?.crudo.split(' | ')[0] || '';
  const inicio = busca(new RegExp(`Fecha de inicio corte \\| (${FC})`));
  const fin = busca(new RegExp(`Fecha de fin corte \\| (${FC})`));
  const fechaCorte = cortaISO(inicio);
  if (!fechaCorte) throw new Error(`«${nombre}»: no pude leer la fecha de inicio del corte.`);

  const programacion = [];
  const operaciones = [];
  let fechaSuelta = '', enDetalle = false;
  for (const l of lineas) {
    const t = l.plano;
    let m;
    if ((m = t.match(RE_REV_PROG)) && !programacion.some((p) => p.fecha === m[1]))
      programacion.push({ fecha: m[1], total: num(m[2]), porcentaje: Number(m[3]), bonificacion: num(m[4]) });
    if (/^DETALLE DE PAGOS/.test(t)) { enDetalle = true; continue; }
    if (!enDetalle) continue;
    if (new RegExp(`^${FC}$`).test(t)) { fechaSuelta = t; continue; }
    if ((m = t.match(RE_REV_FILA))) {
      const pago = num(m[8]), n = +m[5], de = +m[6];
      operaciones.push({ tipo: 'Línea revolvente', no: operaciones.length + 1, cliente: m[1], categoria: m[2], vale: m[3],
        fecha: cortaISO(m[4] || fechaSuelta), quincena: n, de, fechaLimite: cortaISO(m[7]),
        importe: null, total: null, pagoQuincenal: pago, pagoProgramado: pago, deposito: num(m[9]), reflejado: num(m[10]),
        saldo: Math.round(pago * (de - n + 1) * 100) / 100, saldoDespues: Math.round(pago * (de - n) * 100) / 100,
        saldoEstimado: true, vencido: 0 });
      fechaSuelta = '';
    }
  }
  if (!operaciones.length) throw new Error(`«${nombre}»: encontré la relación pero ningún pago de clientes.`);

  const avisos = [];
  const esperadas = num(busca(/Operaciones por cobrar\s*\|\s*(\d+)/));
  if (esperadas && esperadas !== operaciones.length) avisos.push(`El PDF dice ${esperadas} operaciones por cobrar y leí ${operaciones.length}. Revisa este estado.`);
  const p0 = programacion[0] || {};
  const resumen = {
    sucursal: sig(/^Sucursal:/)?.plano || '',
    categoria: operaciones[0].categoria,
    totalPagar: p0.total || 0, diaPago: p0.fecha || '', bonificacion: p0.bonificacion || 0,
    totalCobrar: kv('TOTAL A COBRAR'),
    lineaEfectivo: primerImporte(sig(/^Monto autorizado/)),
    saldoCorte: primerImporte(sig(/^Saldo ocupado/)),
    dispEfectivo: primerImporte(sig(/^Saldo disponible$/)),
    saldoVencido: kv('Capital vencido'),
    capitalVigente: kv('Capital vigente'), interesVigente: kv('Interes por cobrar vigente'), interesVencido: kv('Interes por cobrar vencido'),
    gastoCobranza: kv('Gasto de cobranza'), gastoTardio: kv('Gasto por pago tardío'),
    liberan: num(busca(/se liberan \$\s*([\d,.]+)/)),
    periodo: inicio && fin ? `${inicio} al ${fin}` : '',
  };
  return { id: `LR_${cuenta}_${fechaCorte}`, formato: 'revolvente', empresa: 'Línea revolvente', cuenta, titular, fechaCorte,
    fechaCorteTxt: inicio, archivo: nombre, importado: new Date().toISOString(), resumen, programacion, operaciones, avisos };
}

// PDF de recibos de la línea revolvente: solo aporta el «Identificador» de cada referencia.
function leerRecibosRevolvente(texto, nombre) {
  const ids = [...texto.matchAll(/Identificador:\s*\|\s*(\d+)/g)].map((m) => m[1]);
  const refs = [...texto.matchAll(/Referencia:\s*\|\s*(\d+)/g)].map((m) => m[1]);
  if (!ids.length || ids.length !== refs.length) throw new Error(`«${nombre}»: no pude emparejar identificadores (${ids.length}) con referencias (${refs.length}).`);
  return { formato: 'revolvente-recibos', empresa: 'Línea revolvente', archivo: nombre, recibos: refs.map((r, i) => ({ referencia: r, identificador: ids[i] })) };
}

// ---------- Tercera empresa: MERE BOUTIQUE «Relación de cobranza» ----------
function leerMere(lineas, texto, nombre) {
  const kv = (re) => num((texto.match(re) || [])[1]);
  const per = texto.match(/del \w+, (\d{1,2} de \w+ de \d{4}) al \w+, (\d{1,2} de \w+ de \d{4})/i);
  const inicio = per ? largaISO(per[1]) : '', fin = per ? largaISO(per[2]) : '';
  if (!inicio) throw new Error(`«${nombre}»: no pude leer el periodo de la relación de Mere Boutique.`);
  const dist = texto.match(/Distribuidor\/a:\s*\|\s*(\d+)\s*\|\s*([^|\n]+)/);
  if (!dist) throw new Error(`«${nombre}»: no encontré el número de distribuidor.`);
  const rel = texto.match(/REL (\d+) (\d\d\/\d\d\/\d{4})/);

  const operaciones = [];
  let fila = null;
  const cierra = () => { if (fila) operaciones.push(fila); fila = null; };
  for (const l of lineas) {
    const p = l.crudo.split(' | ');
    if (p.length >= 14 && /^\d+$/.test(p[0]) && /^\d{6,}$/.test(p[1]) && /^\d\d\/\d\d\/\d{3}$/.test(p[2])) {
      cierra();
      fila = { tipo: 'Mere Boutique', no: +p[0], vale: p[1], _fecha: p[2], fechaLimite: dmaISO(p[3]), cliente: p[4], tienda: p[5],
        montoAut: num(p[6]), importe: num(p[7]), total: num(p[8]), pagoProgramado: num(p[9]), pagoQuincenal: num(p[9]), blindaje: num(p[10]),
        deposito: num(p[11]), saldo: num(p[12]), saldoDespues: num(p[13]), vencido: 0, quincena: 0, de: 0, _l2: false };
      continue;
    }
    if (!fila) continue;
    if (!fila._l2 && /^\d+$/.test(p[0]) && /^\d$/.test(p[1] || '')) {
      fila.vale += p[0]; fila._fecha += p[1]; if (p[2]) fila.cliente += ' ' + p[2]; fila._l2 = true; continue;
    }
    const q = l.plano.match(/^\[(\d+)\/(\d+)\]$/);
    if (q) { fila.quincena = +q[1]; fila.de = +q[2]; fila.fecha = dmaISO(fila._fecha); delete fila._fecha; delete fila._l2; cierra(); }
  }
  cierra();
  if (!operaciones.length) throw new Error(`«${nombre}»: encontré la relación pero ningún vale.`);
  const avisos = [];
  for (const o of operaciones) if (!o.de) avisos.push(`Vale ${o.vale}: no pude leer en qué pago va.`);
  const tot = lineas.map((l) => l.plano.match(/^\$[\d,.]+ \$[\d,.]+ \$[\d,.]+ \$([\d,.]+) /)).find(Boolean);
  const suma = Math.round(operaciones.reduce((s, o) => s + o.pagoProgramado, 0) * 100) / 100;
  if (tot && Math.abs(num(tot[1]) - suma) > 0.5) avisos.push(`La suma de parcialidades (${suma}) no cuadra con el total del PDF (${num(tot[1])}). Revisa este estado.`);
  const totalPagar = kv(/Referencia:\s*\S+\s*Por\s*\$([\d,.]+)/);
  const resumen = {
    categoria: '', relacion: rel ? rel[1] : '', fechaRelacion: rel ? dmaISO(rel[2]) : '',
    totalPagar, diaPago: fecha2(fin), bonificacion: Math.round((suma - (totalPagar - kv(/C\.C\.D\.E\.C\.F\.\s*\|\s*\$([\d,.]+)/))) * 100) / 100,
    totalCobrar: suma, lineaEfectivo: kv(/Limite Cred\.\s*\$([\d,.]+)/), saldoCorte: kv(/Saldo Real\s*\|\s*\$([\d,.]+)/),
    porVencer: kv(/Saldo por vencer\s*\|\s*\$([\d,.]+)/), saldoRelacion: kv(/Saldo Relacion\s*\|\s*\$([\d,.]+)/),
    dispEfectivo: kv(/Disponible\s*\|\s*\$([\d,.]+)/), promocion: kv(/Saldo Promocion\s*\|\s*\$([\d,.]+)/),
    ccdecf: kv(/C\.C\.D\.E\.C\.F\.\s*\|\s*\$([\d,.]+)/), blindaje: kv(/Blindaje\s*\|\s*\$([\d,.]+)/),
    saldoVencido: 0, venceClientes: fin, periodo: `${per[1]} al ${per[2]}`,
  };
  return { id: `MB_${dist[1]}_${inicio}`, formato: 'mere', empresa: 'Mere Boutique', cuenta: dist[1], titular: dist[2].trim(),
    fechaCorte: inicio, fechaCorteTxt: per[1], archivo: nombre, importado: new Date().toISOString(), resumen, programacion: [], operaciones, avisos };
}
const fecha2 = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

// PDF de recibos de Mere: trae dirección, teléfono y los saldos tal como salen en su recibo.
function leerRecibosMere(lineas, nombre) {
  const bloques = [];
  for (const l of lineas) {
    if (/^RECIBO DE ABONO$/.test(l.plano)) bloques.push([]);
    else if (bloques.length) bloques[bloques.length - 1].push(l);
  }
  const recibos = bloques.map((b) => {
    const vale = b.map((l) => l.plano.match(/^(\d{10,}) - (\d+)\/(\d+)$/)).find(Boolean);
    const linea = (re) => b.find((l) => re.test(l.plano));
    const piezas = (re) => (linea(re)?.crudo || '').split(' | ');
    const iCli = b.findIndex((l) => /^Nombre del cliente/.test(l.plano));
    const iSal = b.findIndex((l) => /^Saldo Anterior/.test(l.plano));
    const txt = b.slice(iCli, iSal).flatMap((l) => l.crudo.split(' | ')).filter((x) => x !== 'Número de cuenta' && !/^\d{1,5}$/.test(x)).join(' ').replace(/\s+/g, ' ');
    const entre = (a, z) => { const m = txt.match(new RegExp(`${a}\\s*(.*?)\\s*(?:${z}|$)`)); return m ? m[1].trim() : ''; };
    const pm = piezas(/^Pago Mínimo/);
    return vale && {
      vale: vale[1], quincena: +vale[2], de: +vale[3],
      cliente: entre('Nombre del cliente', 'Dirección'), direccion: entre('Dirección', 'Teléfono'),
      telefono: entre('Teléfono', '$').replace(/[\s,X]+$/g, '').replace(/,\s*$/, ''),
      saldoAnterior: num(piezas(/^Saldo Anterior/)[1]), pagoMinimo: num(pm[1]), nuevoSaldo: num(piezas(/^Nuevo Saldo/)[1]),
      fechaCompra: pm[4] || '',
    };
  }).filter(Boolean);
  if (!recibos.length) throw new Error(`«${nombre}»: no encontré recibos de abono.`);
  return { formato: 'mere-recibos', empresa: 'Mere Boutique', archivo: nombre, recibos };
}
