import { leerEstado } from './lector.js';
import { recibosPDF, entregarPDF } from './recibos.js';

// ---------- Guardado en el teléfono (IndexedDB) ----------
const bd = new Promise((ok, mal) => {
  const r = indexedDB.open('mis-vales', 3);
  r.onupgradeneeded = () => {
    const db = r.result;
    if (!db.objectStoreNames.contains('estados')) db.createObjectStore('estados', { keyPath: 'id' });
    if (!db.objectStoreNames.contains('ajustes')) db.createObjectStore('ajustes', { keyPath: 'id' });
    if (!db.objectStoreNames.contains('pagos')) db.createObjectStore('pagos', { keyPath: 'id' });
  };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); location.reload(); }; ok(r.result); };
  r.onblocked = () => aviso('Hay otra ventana de Mis Vales abierta con la versión anterior. Ciérrala para continuar.');
  r.onerror = () => mal(r.error);
});
async function tx(almacen, modo, fn) {
  const db = await bd;
  return new Promise((ok, mal) => {
    const t = db.transaction(almacen, modo);
    const res = fn(t.objectStore(almacen));
    t.oncomplete = () => ok(res?.result);
    t.onerror = () => mal(t.error);
  });
}
const todos = () => tx('estados', 'readonly', (s) => s.getAll());
const guardar = (e) => tx('estados', 'readwrite', (s) => s.put(e));
const borrar = (id) => tx('estados', 'readwrite', (s) => s.delete(id));
const leerUniones = async () => (await tx('ajustes', 'readonly', (s) => s.get('uniones')))?.mapa || {};
const guardarUniones = (mapa) => tx('ajustes', 'readwrite', (s) => s.put({ id: 'uniones', mapa }));
const todosPagos = () => tx('pagos', 'readonly', (s) => s.getAll());
const guardarPago = (p) => tx('pagos', 'readwrite', (s) => s.put(p));
const borrarPago = (id) => tx('pagos', 'readwrite', (s) => s.delete(id));
navigator.storage?.persist?.();

const EMPRESAS = { vales: 'Valetodo', revolvente: 'Línea revolvente', mere: 'Mere Boutique' };

// ---------- Utilidades ----------
const $ = (s) => document.querySelector(s);
const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const $$ = (n) => (n == null ? '—' : pesos.format(n));
const fecha = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const quitaAcentos = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
const sinAcentos = (s) => quitaAcentos(s).toLowerCase();
const normal = (s) => quitaAcentos(s).toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
const conAcento = (s) => /[ÁÉÍÓÚÑáéíóúñ]/.test(s);
const suma = (filas, k) => filas.reduce((s, f) => s + (f[k] || 0), 0);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

const estado = { pagos: new Map(), lista: [], sel: 'global', vista: 'resumen', busca: '', tipo: '', filtro: '', orden: { campo: 'saldo', desc: true }, uniones: {} };

function aviso(texto, tipo = 'error') {
  const d = document.createElement('div');
  d.className = `aviso ${tipo}`;
  d.innerHTML = `<span>${esc(texto)}</span><button aria-label="Cerrar">✕</button>`;
  d.querySelector('button').onclick = () => d.remove();
  $('#avisos').append(d);
  if (tipo === 'ok') setTimeout(() => d.remove(), 5000);
}

// ---------- Mismo cliente en varias empresas ----------
// Dos nombres son del mismo cliente si son iguales sin acentos, o si uno es el otro cortado (la 1.ª empresa corta a 30 letras).
const parecido = (a, b) => a === b || (Math.min(a.length, b.length) >= 25 && (a.startsWith(b) || b.startsWith(a)));
const mejorNombre = (a, b) => (!a ? b : b.length > a.length || (b.length === a.length && conAcento(b) && !conAcento(a)) ? b : a);

function armarClientes() {
  const nombres = new Map(); // nombre normalizado → nombre original más completo
  for (const e of estado.lista) for (const o of e.operaciones) {
    const n = normal(o.cliente);
    nombres.set(n, mejorNombre(nombres.get(n), o.cliente));
  }
  const un = estado.uniones;
  const grupos = [], auto = new Map();
  for (const n of [...nombres.keys()].filter((n) => !un[n]).sort((a, b) => b.length - a.length)) {
    const g = grupos.find((g) => g.some((m) => parecido(m, n)));
    if (g) { g.push(n); auto.set(n, g[0]); } else { grupos.push([n]); auto.set(n, n); }
  }
  const clave = (n, d = 0) => { const t = un[n]; if (!t || d > 5) return auto.get(n) ?? n; return t === n ? n : clave(t, d + 1); };
  estado.claveDe = new Map();
  estado.nombreDe = new Map();
  for (const [n, orig] of nombres) {
    const k = clave(n);
    estado.claveDe.set(n, k);
    estado.nombreDe.set(k, mejorNombre(estado.nombreDe.get(k), orig));
  }
}
const claveCliente = (nombre) => estado.claveDe.get(normal(nombre)) || normal(nombre);
const nombreCliente = (k) => estado.nombreDe.get(k) || k;

// ---------- Carga ----------
const empresaDe = (e) => `${e.formato}_${e.cuenta}`;
function ultimosPorEmpresa() {
  const m = new Map();
  for (const e of estado.lista) if (!m.has(empresaDe(e)) || m.get(empresaDe(e)).fechaCorte < e.fechaCorte) m.set(empresaDe(e), e);
  return [...m.values()];
}
const estadosVista = () => (estado.sel === 'global' ? ultimosPorEmpresa() : estado.lista.filter((e) => e.id === estado.sel));
const idPago = (e, o) => `${e.id}|${o.tipo}|${o.vale}`;
const operacionesVista = () => estadosVista().flatMap((e) => e.operaciones.map((o) => {
  const pid = idPago(e, o), p = estado.pagos.get(pid);
  const cobrado = p ? p.monto : 0;
  return { ...o, empresa: e.empresa, formato: e.formato, cuenta: e.cuenta, titular: e.titular, diaPagoEmp: e.resumen.diaPago, corte: e.fechaCorte, venceEmpresa: e.resumen.venceClientes, clave: claveCliente(o.cliente),
    pid, cobrado, nota: p?.nota || '', pagado: cobrado >= o.pagoProgramado - 0.5, falta: Math.max(0, o.pagoProgramado - cobrado) };
}));
const estadoPago = (cobrado, total) => (cobrado >= total - 0.5 && total > 0 ? 'pagado' : cobrado > 0 ? 'parcial' : '');
const chipPago = (cobrado, total) => { const e = estadoPago(cobrado, total); return e === 'pagado' ? ' <span class="chip verde-f">pagado</span>' : e === 'parcial' ? ` <span class="chip ambar">abonó ${$$(cobrado)}</span>` : ''; };
async function marcarPagado(ops, si) {
  for (const o of ops) {
    if (si) await guardarPago({ id: o.pid, monto: o.pagoProgramado, nota: o.nota, fecha: new Date().toISOString() });
    else await borrarPago(o.pid);
  }
  await recargar();
}

async function recargar(sel) {
  estado.lista = (await todos()).map((e) => ({ formato: 'vales', empresa: 'Valetodo', ...e })).sort((a, b) => b.fechaCorte.localeCompare(a.fechaCorte));
  estado.uniones = await leerUniones();
  estado.pagos = new Map((await todosPagos()).map((p) => [p.id, p]));
  armarClientes();
  const empresas = ultimosPorEmpresa();
  if (sel) estado.sel = sel;
  if (!estado.lista.some((e) => e.id === estado.sel)) estado.sel = empresas.length > 1 ? 'global' : estado.lista[0]?.id || 'global';
  const grupos = new Map();
  for (const e of estado.lista) grupos.set(e.empresa, [...(grupos.get(e.empresa) || []), e]);
  $('#selCorte').innerHTML = !estado.lista.length ? '<option>Sin estados</option>'
    : (empresas.length > 1 ? `<option value="global" ${estado.sel === 'global' ? 'selected' : ''}>Todas las empresas</option>` : '')
      + [...grupos].map(([emp, l]) => `<optgroup label="${esc(emp)}">${l.map((e) => `<option value="${e.id}" ${e.id === estado.sel ? 'selected' : ''}>${esc(emp)} · ${fecha(e.fechaCorte)}</option>`).join('')}</optgroup>`).join('');
  pintar();
}

async function importar(archivos, formato) {
  let ultimo = null;
  for (const a of archivos) {
    try {
      const e = await leerEstado(a);
      if (formato && e.formato.replace('-recibos', '') !== formato) { aviso(`«${a.name}» es de ${e.empresa}, no de ${EMPRESAS[formato]}. No se cargó: usa el botón «Cargar ${e.empresa}».`); continue; }
      if (e.formato.endsWith('-recibos')) { await unirRecibos(e); continue; }
      const previo = estado.lista.find((x) => x.id === e.id);
      if (previo) for (const o of e.operaciones) { const v = previo.operaciones.find((x) => x.vale === o.vale); if (v?.recibo) o.recibo = v.recibo; if (v?.identificador) o.identificador = v.identificador; }
      if (previo && !confirm(`Ya tienes ${e.empresa} del ${fecha(e.fechaCorte)}. ¿Reemplazarlo con «${a.name}»?`)) continue;
      await guardar(e);
      ultimo = e.id;
      aviso(`Importado: ${e.empresa}, corte del ${fecha(e.fechaCorte)}, ${plural(e.operaciones.length, 'operación', 'operaciones')}.`, 'ok');
      e.avisos.forEach((t) => aviso(`${a.name}: ${t}`));
    } catch (err) {
      aviso(err.message || `No pude leer «${a.name}»: ${err}`);
    }
  }
  if (ultimo) { await recargar(ultimo); if (ultimosPorEmpresa().length > 1) await recargar('global'); }
}

// Los PDF de recibos completan los vales ya cargados: Mere (dirección, teléfono, saldos) y Línea revolvente (Identificador).
async function unirRecibos(r) {
  const mere = r.formato === 'mere-recibos';
  let n = 0;
  for (const x of estado.lista.filter((e) => e.formato === (mere ? 'mere' : 'revolvente'))) {
    let cambio = false;
    for (const o of x.operaciones) {
      if (mere) {
        const rec = r.recibos.find((y) => y.vale === o.vale && y.quincena === o.quincena);
        if (rec) { o.recibo = rec; cambio = true; n++; }
      } else {
        const rec = r.recibos.find((y) => y.referencia === o.vale);
        if (rec) { o.identificador = rec.identificador; cambio = true; n++; }
      }
    }
    if (cambio) await guardar(x);
  }
  if (n) aviso(`Recibos de ${r.empresa}: completé ${plural(n, 'vale', 'vales')} ${mere ? 'con dirección, teléfono y saldos del recibo' : 'con su Identificador'}.`, 'ok');
  else aviso(`«${r.archivo}»: no encontré esos vales. Carga primero la relación de ${r.empresa} de esa quincena.`);
  await recargar();
}

// ---------- Datos derivados ----------
function clientesDe(ops) {
  const m = new Map();
  for (const o of ops) {
    const c = m.get(o.clave) || { clave: o.clave, cliente: nombreCliente(o.clave), empresas: new Set(), vales: 0, saldo: 0, estimado: false, vencido: 0, pagoProgramado: 0, saldoDespues: 0, terminan: 0, cobrado: 0, ops: [] };
    c.empresas.add(o.empresa); c.vales++; c.saldo += o.saldo; c.vencido += o.vencido; c.pagoProgramado += o.pagoProgramado; c.saldoDespues += o.saldoDespues; c.cobrado += o.cobrado; c.ops.push(o);
    if (o.saldoEstimado) c.estimado = true;
    if (o.quincena === o.de) c.terminan++;
    m.set(o.clave, c);
  }
  return [...m.values()].map((c) => ({ ...c, nEmpresas: c.empresas.size, falta: Math.max(0, c.pagoProgramado - c.cobrado), pagado: c.cobrado >= c.pagoProgramado - 0.5 }));
}
function filtrar(filas) {
  const q = sinAcentos(estado.busca.trim());
  return filas.filter((f) => {
    if (q && !sinAcentos(`${f.cliente} ${f.vale || ''}`).includes(q)) return false;
    if (estado.tipo && f.tipo && f.tipo !== estado.tipo) return false;
    if (estado.filtro === 'vencido' && !(f.vencido > 0)) return false;
    if (estado.filtro === 'terminan' && !(f.quincena ? f.quincena === f.de : f.terminan > 0)) return false;
    if (estado.filtro === 'varias' && !(f.nEmpresas > 1)) return false;
    if (estado.filtro === 'pendientes' && f.pagado) return false;
    if (estado.filtro === 'pagados' && !f.pagado) return false;
    return true;
  });
}
function ordenar(filas) {
  const { campo, desc } = estado.orden;
  return filas.sort((a, b) => {
    const x = a[campo] ?? 0, y = b[campo] ?? 0;
    const r = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'es');
    return desc ? -r : r;
  });
}
const saldoTxt = (v, est) => (est ? `≈ ${$$(v)}` : $$(v));

// ---------- Pintado ----------
function pintar() {
  document.querySelectorAll('#pestanas button').forEach((b) => b.classList.toggle('activa', b.dataset.vista === estado.vista));
  const c = $('#contenido');
  if (!estado.lista.length && estado.vista !== 'historial') {
    c.innerHTML = '<div class="vacio"><h2>Aún no hay estados de cuenta</h2><p>Pulsa <b>Cargar PDF</b> y elige la empresa del estado de cuenta o relación. Se queda guardado en este teléfono.</p></div>';
    return;
  }
  ({ resumen: vistaResumen, clientes: vistaClientes, vales: vistaVales, historial: vistaHistorial })[estado.vista](c);
}
const tarjeta = (t, v, extra = '') => `<div class="tarjeta ${extra}"><span>${t}</span><b>${v}</b></div>`;
const filasTabla = (cab, filas) => `<table class="tabla"><thead><tr>${cab.map(([t, n]) => `<th class="${n ? 'n' : ''}">${t}</th>`).join('')}</tr></thead>
  <tbody>${filas.map((f) => `<tr>${f.map((v, i) => `<td class="${cab[i][1] ? 'n' : ''}" data-t="${cab[i][0]}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

function vistaResumen(c) {
  const lista = estadosVista();
  if (lista.length === 1) { c.innerHTML = resumenEmpresa(lista[0]); return; }
  const ops = operacionesVista();
  const deClientes = ops.filter((o) => o.tipo !== 'Préstamo personal');
  const cli = clientesDe(deClientes);
  c.innerHTML = `
  <section class="encabezado"><h1>${esc(lista[0].titular)}</h1><p>Todas las empresas · último corte de cada una</p></section>
  <div class="tarjetas">
    ${tarjeta('Tú pagas en total', $$(suma(lista.map((e) => e.resumen), 'totalPagar')), 'destacada')}
    ${tarjeta('Cobras a clientes', $$(suma(deClientes, 'pagoProgramado')))}
    ${tarjeta('Ya cobrado', $$(suma(deClientes, 'cobrado')), 'verde')}
    ${tarjeta('Falta cobrar', $$(suma(deClientes, 'falta')), suma(deClientes, 'falta') > 0 ? 'rojo' : '')}
    ${tarjeta('Bonificación total', $$(suma(lista.map((e) => e.resumen), 'bonificacion')), 'verde')}
    ${tarjeta('Saldo de clientes', '≈ ' + $$(suma(deClientes, 'saldo')))}
    ${tarjeta('Clientes', cli.length)}
    ${tarjeta('En varias empresas', cli.filter((x) => x.nEmpresas > 1).length)}
  </div>
  <p class="nota">≈ incluye saldos estimados de la línea revolvente (pago × pagos que faltan).</p>
  ${lista.map((e) => {
    const de = e.operaciones.filter((o) => o.tipo !== 'Préstamo personal');
    return `<h2>${esc(e.empresa)} <small>corte ${fecha(e.fechaCorte)}</small></h2>
    <div class="tarjetas">
      ${tarjeta('Tú pagas', $$(e.resumen.totalPagar), 'destacada')}${tarjeta('Día de pago', esc(e.resumen.diaPago))}
      ${tarjeta('Bonificación', $$(e.resumen.bonificacion), 'verde')}${tarjeta('Cobras a clientes', $$(suma(de, 'pagoProgramado')))}
    </div><p class="nota">Cobrado ${$$(e.operaciones.reduce((s, o) => s + (o.tipo === 'Préstamo personal' ? 0 : estado.pagos.get(idPago(e, o))?.monto || 0), 0))} de ${$$(suma(de, 'pagoProgramado'))}</p><button class="boton enlace" data-ver="${e.id}">Ver detalle de ${esc(e.empresa)} →</button>`;
  }).join('')}`;
  c.querySelectorAll('[data-ver]').forEach((b) => (b.onclick = () => recargar(b.dataset.ver)));
}

function resumenEmpresa(e) {
  const r = e.resumen;
  const deCli = operacionesVista().filter((o) => o.tipo !== 'Préstamo personal');
  const cobranza = `<h2>Cobranza a clientes</h2><div class="tarjetas">${tarjeta('A cobrar', $$(suma(deCli, 'pagoProgramado')))}${tarjeta('Ya cobrado', $$(suma(deCli, 'cobrado')), 'verde')}${tarjeta('Falta cobrar', $$(suma(deCli, 'falta')), suma(deCli, 'falta') > 0 ? 'rojo' : '')}${tarjeta('Clientes que ya pagaron', `${clientesDe(deCli).filter((x) => x.pagado).length} de ${clientesDe(deCli).length}`)}</div>`;
  const cli = clientesDe(operacionesVista());
  const terminan = e.operaciones.filter((o) => o.quincena === o.de).length;
  const cab = `<section class="encabezado"><h1>${esc(e.titular)}</h1>
    <p>${esc(e.empresa)}${r.sucursal ? ` (${esc(r.sucursal)})` : ''} · Cuenta ${esc(e.cuenta)}${r.categoria ? ` · ${esc(r.categoria)}` : ''} · ${r.periodo ? `Periodo ${esc(r.periodo)}` : `Corte ${esc(e.fechaCorteTxt)}`}</p></section>`;
  if (e.formato === 'mere') {
    const conRecibo = e.operaciones.filter((o) => o.recibo).length;
    return `${cab}
  <div class="tarjetas">
    ${tarjeta('Total a pagar', $$(r.totalPagar), 'destacada')}${tarjeta('Vence', esc(r.diaPago))}
    ${tarjeta('Tu ganancia', $$(r.bonificacion), 'verde')}${tarjeta('Cobras a clientes', $$(r.totalCobrar))}
    ${tarjeta('Saldo real', $$(r.saldoCorte))}${tarjeta('Saldo por vencer', $$(r.porVencer))}
    ${tarjeta('Disponible', $$(r.dispEfectivo))}${tarjeta('Límite de crédito', $$(r.lineaEfectivo))}
    ${tarjeta('Clientes / vales', `${cli.length} / ${e.operaciones.length}`)}${tarjeta('Terminan esta quincena', terminan)}
  </div>
  ${cobranza}
  <h2>Cargos de la relación</h2>
  ${filasTabla([['Concepto'], ['Importe', 1]], [['Parcialidades de clientes', r.totalCobrar], ['Saldo de la relación (lo que pagas por los vales)', r.totalPagar - r.ccdecf], ['C.C.D.E.C.F.', r.ccdecf], ['Blindaje', r.blindaje], ['Saldo promoción', r.promocion], ['Total a pagar', r.totalPagar]].map(([t, v]) => [t, $$(v)]))}
  <p class="nota">Relación ${esc(r.relacion)} del ${fecha(r.fechaRelacion)}. «Tu ganancia» = parcialidades − (total − C.C.D.E.C.F.).
  ${conRecibo ? `Recibos cargados: ${conRecibo} de ${e.operaciones.length}.` : 'Si cargas también el PDF de recibos de Mere, sus recibos salen con dirección, teléfono y los saldos exactos.'}</p>
  <p class="nota">Archivo: ${esc(e.archivo)}</p>`;
  }
  if (e.formato === 'revolvente') return `${cab}
  <div class="tarjetas">
    ${tarjeta('Total a depositar', $$(r.totalPagar), 'destacada')}${tarjeta('Día de pago', esc(r.diaPago))}
    ${tarjeta('Bonificación', $$(r.bonificacion), 'verde')}${tarjeta('Cobras a clientes', $$(r.totalCobrar))}
    ${tarjeta('Saldo ocupado', $$(r.saldoCorte))}${tarjeta('Disponible', $$(r.dispEfectivo))}
    ${tarjeta('Monto autorizado', $$(r.lineaEfectivo))}${tarjeta('Capital vencido', $$(r.saldoVencido), r.saldoVencido > 0 ? 'rojo' : '')}
    ${tarjeta('Clientes / pagos', `${cli.length} / ${e.operaciones.length}`)}${tarjeta('Terminan esta quincena', terminan)}
  </div>
  ${cobranza}
  <h2>Programación de pagos</h2>
  ${filasTabla([['Día'], ['Total a depositar', 1], ['% bonificación', 1], ['Bonificación', 1]], e.programacion.map((p) => [esc(p.fecha), `<b>${$$(p.total)}</b>`, `${p.porcentaje}%`, $$(p.bonificacion)]))}
  <h2>Resumen de pagos</h2>
  ${filasTabla([['Concepto'], ['Importe', 1]], [['Capital vigente', r.capitalVigente], ['Capital vencido', r.saldoVencido], ['Interés por cobrar vigente', r.interesVigente], ['Interés por cobrar vencido', r.interesVencido], ['Gasto de cobranza', r.gastoCobranza], ['Gasto por pago tardío', r.gastoTardio], ['Total a cobrar', r.totalCobrar]].map(([t, v]) => [t, $$(v)]))}
  ${r.liberan ? `<p class="nota">Si pagas a tiempo se liberan ${$$(r.liberan)} de tu línea.</p>` : ''}
  <p class="nota">Archivo: ${esc(e.archivo)}</p>`;
  return `${cab}
  <div class="tarjetas">
    ${tarjeta('Total a pagar', $$(r.totalPagar), 'destacada')}${tarjeta('Día de pago', esc(r.diaPago))}
    ${tarjeta('Bonificación', $$(r.bonificacion), 'verde')}${tarjeta('Saldo al corte', $$(r.saldoCorte))}
    ${tarjeta('Saldo vencido', $$(r.saldoVencido), r.saldoVencido > 0 ? 'rojo' : '')}${tarjeta('Clientes / vales', `${cli.length} / ${e.operaciones.length}`)}
    ${tarjeta('Terminan esta quincena', terminan)}${tarjeta('Puntos', (r.puntos || 0).toLocaleString('es-MX'))}
  </div>
  ${cobranza}
  <h2>Programación de pagos</h2>
  ${filasTabla([['Fecha'], ['Pago programado', 1], ['Préstamo personal', 1], ['Bonificación', 1], ['Total a pagar', 1]], e.programacion.map((p) => [esc(p.fecha), $$(p.pagoProgramado), $$(p.prestamo), $$(p.bonificacion), `<b>${$$(p.total)}</b>`]))}
  <h2>Líneas de crédito</h2>
  ${filasTabla([[''], ['Línea', 1], ['Disponible', 1], ['Se liberan al pagar', 1]], [['Efectivo', $$(r.lineaEfectivo), $$(r.dispEfectivo), $$(r.liberaEfectivo)], ['Comercios', $$(r.lineaComercios), $$(r.dispComercios), $$(r.liberaComercios)]])}
  ${r.saldoAnterior != null ? `<h2>Movimientos de la quincena</h2>
  <div class="tarjetas">${tarjeta('Saldo anterior', $$(r.saldoAnterior))}${tarjeta('Pagos', '− ' + $$(r.pagos), 'verde')}${tarjeta('Ventas', '+ ' + $$(r.ventas))}${tarjeta('Saldo al corte', $$(r.saldoCorteCuenta))}</div>` : ''}
  <p class="nota">Archivo: ${esc(e.archivo)}</p>`;
}

function controles(campos, conTipo, extra = '') {
  const tipos = [...new Set(operacionesVista().map((o) => o.tipo))];
  const varias = estadosVista().length > 1;
  return `<div class="controles">
    <input id="busca" type="search" placeholder="Buscar cliente o vale…" value="${esc(estado.busca)}">
    ${conTipo ? `<select id="tipo"><option value="">Todos los tipos</option>${tipos.map((t) => `<option ${t === estado.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select>` : ''}
    <select id="filtro">
      <option value="">Todos</option>
      <option value="terminan" ${estado.filtro === 'terminan' ? 'selected' : ''}>Terminan esta quincena</option>
      <option value="pendientes" ${estado.filtro === 'pendientes' ? 'selected' : ''}>Falta cobrar</option>
      <option value="pagados" ${estado.filtro === 'pagados' ? 'selected' : ''}>Ya pagados</option>
      <option value="vencido" ${estado.filtro === 'vencido' ? 'selected' : ''}>Con saldo vencido</option>
      ${!conTipo && varias ? `<option value="varias" ${estado.filtro === 'varias' ? 'selected' : ''}>En varias empresas</option>` : ''}
    </select>
    <select id="orden">${campos.map(([k, t]) => `<option value="${k}" ${k === estado.orden.campo ? 'selected' : ''}>Ordenar: ${t}</option>`).join('')}</select>
    <button class="boton" id="sentido">${estado.orden.desc ? '↓ Mayor' : '↑ Menor'}</button>${extra}
  </div>`;
}
function enlazarChecks(c, filas) {
  c.querySelectorAll('.celda-pago').forEach((td) => (td.onclick = (ev) => ev.stopPropagation()));
  c.querySelectorAll('input.pag').forEach((ch) => {
    const f = filas.find((x) => (x.pid || x.clave) === ch.dataset.k);
    ch.indeterminate = !f.pagado && f.cobrado > 0;
    ch.onchange = () => marcarPagado(f.ops || [f], ch.checked);
  });
}
const celdaPago = (f) => `<td class="celda-pago" data-t="Pagado"><label class="chk"><input type="checkbox" class="pag" data-k="${esc(f.pid || f.clave)}" ${f.pagado ? 'checked' : ''}><span>${f.pagado ? 'Pagado' : f.cobrado > 0 ? `Abonó ${$$(f.cobrado)}` : 'Pagado'}</span></label></td>`;
function enlazarControles() {
  const repinta = () => { const p = $('#busca')?.selectionStart; pintar(); const b = $('#busca'); if (b && p != null) { b.focus(); b.setSelectionRange(p, p); } };
  $('#busca').oninput = (ev) => { estado.busca = ev.target.value; repinta(); };
  if ($('#tipo')) $('#tipo').onchange = (ev) => { estado.tipo = ev.target.value; pintar(); };
  $('#filtro').onchange = (ev) => { estado.filtro = ev.target.value; pintar(); };
  $('#orden').onchange = (ev) => { estado.orden.campo = ev.target.value; pintar(); };
  $('#sentido').onclick = () => { estado.orden.desc = !estado.orden.desc; pintar(); };
  document.querySelectorAll('th[data-campo]').forEach((th) => (th.onclick = () => {
    const k = th.dataset.campo;
    estado.orden = { campo: k, desc: estado.orden.campo === k ? !estado.orden.desc : true };
    pintar();
  }));
}
const th = (k, t, n) => `<th data-campo="${k}" class="${n ? 'n' : ''} ${estado.orden.campo === k ? 'ord' : ''}">${t}${estado.orden.campo === k ? (estado.orden.desc ? ' ↓' : ' ↑') : ''}</th>`;
const chipsEmpresa = (set) => (estadosVista().length > 1 ? [...set].map((x) => ` <span class="chip azul">${esc(x)}</span>`).join('') : '');

const CAMPOS_CLIENTE = [['saldo', 'Saldo'], ['cliente', 'Nombre'], ['pagoProgramado', 'A cobrar'], ['saldoDespues', 'Saldo después'], ['vales', 'Nº de operaciones'], ['vencido', 'Vencido']];
function vistaClientes(c) {
  if (!CAMPOS_CLIENTE.some(([k]) => k === estado.orden.campo)) estado.orden = { campo: 'saldo', desc: true };
  const filas = ordenar(filtrar(clientesDe(operacionesVista())));
  const est = filas.some((f) => f.estimado);
  estado.exportar = { nombre: 'clientes', cab: ['Cliente', 'Empresas', 'Operaciones', 'Saldo', 'Saldo estimado', 'Vencido', 'A cobrar', 'Cobrado', 'Falta', 'Saldo después'], filas: filas.map((f) => [f.cliente, [...f.empresas].join(' + '), f.vales, f.saldo, f.estimado ? 'sí' : 'no', f.vencido, f.pagoProgramado, f.cobrado, f.falta, f.saldoDespues]) };
  estado.recibosVista = filas.map((f) => f.clave);
  c.innerHTML = `${controles(CAMPOS_CLIENTE, false, `<button class="boton primario" id="btnRecibos">Recibos PDF (${filas.length})</button>`)}
  <p class="cuenta">${plural(filas.length, 'cliente', 'clientes')} · Saldo ${est ? '≈ ' : ''}${$$(suma(filas, 'saldo'))} · A cobrar ${$$(suma(filas, 'pagoProgramado'))} · Cobrado ${$$(suma(filas, 'cobrado'))} · Falta ${$$(suma(filas, 'falta'))}</p>
  <table class="tabla clic"><thead><tr><th>Pagado</th>${th('cliente', 'Cliente')}${th('vales', 'Operaciones', 1)}${th('saldo', 'Saldo', 1)}${th('vencido', 'Vencido', 1)}${th('pagoProgramado', 'A cobrar', 1)}${th('saldoDespues', 'Saldo después', 1)}</tr></thead>
  <tbody>${filas.map((f) => `<tr data-clave="${esc(f.clave)}" class="${f.pagado ? 'hecho' : ''}">${celdaPago(f)}<td data-t="Cliente"><b>${esc(f.cliente)}</b>${chipsEmpresa(f.empresas)}${f.terminan ? ' <span class="chip">termina</span>' : ''}</td><td class="n" data-t="Operaciones">${f.vales}</td><td class="n" data-t="Saldo">${saldoTxt(f.saldo, f.estimado)}</td><td class="n ${f.vencido > 0 ? 'rojo' : ''}" data-t="Vencido">${$$(f.vencido)}</td><td class="n" data-t="A cobrar"><b>${$$(f.pagoProgramado)}</b></td><td class="n" data-t="Saldo después">${saldoTxt(f.saldoDespues, f.estimado)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td></td><td>Total</td><td class="n">${suma(filas, 'vales')}</td><td class="n">${saldoTxt(suma(filas, 'saldo'), est)}</td><td class="n">${$$(suma(filas, 'vencido'))}</td><td class="n">${$$(suma(filas, 'pagoProgramado'))}</td><td class="n">${saldoTxt(suma(filas, 'saldoDespues'), est)}</td></tr></tfoot></table>
  ${est ? '<p class="nota">≈ saldo estimado: en la línea revolvente el PDF no trae el saldo; se calcula pago × pagos que faltan.</p>' : ''}`;
  enlazarControles();
  $('#btnRecibos').onclick = () => imprimirRecibos(estado.recibosVista);
  enlazarChecks(c, filas);
  c.querySelectorAll('tr[data-clave]').forEach((tr) => (tr.onclick = () => abrirFicha(tr.dataset.clave)));
}

const CAMPOS_VALE = [['saldo', 'Saldo'], ['cliente', 'Nombre'], ['fecha', 'Fecha'], ['importe', 'Importe'], ['pagoProgramado', 'A cobrar'], ['saldoDespues', 'Saldo después'], ['quincena', 'Quincena']];
function vistaVales(c) {
  if (!CAMPOS_VALE.some(([k]) => k === estado.orden.campo)) estado.orden = { campo: 'saldo', desc: true };
  const filas = ordenar(filtrar(operacionesVista().map((o) => ({ ...o, cliente: nombreCliente(o.clave) }))));
  const est = filas.some((f) => f.saldoEstimado);
  estado.exportar = { nombre: 'operaciones', cab: ['Empresa', 'Tipo', 'Fecha', 'Vale/Referencia', 'Cliente', 'Importe', 'Saldo', 'Saldo estimado', 'Vencido', 'Pago', 'De', 'A cobrar', 'Cobrado', 'Observación', 'Saldo después'],
    filas: filas.map((o) => [o.empresa, o.tipo, fecha(o.fecha), o.vale, o.cliente, o.importe ?? '', o.saldo, o.saldoEstimado ? 'sí' : 'no', o.vencido, o.quincena, o.de, o.pagoProgramado, o.cobrado, o.nota, o.saldoDespues]) };
  c.innerHTML = `${controles(CAMPOS_VALE, true)}
  <p class="cuenta">${plural(filas.length, 'operación', 'operaciones')} · Saldo ${est ? '≈ ' : ''}${$$(suma(filas, 'saldo'))} · A cobrar ${$$(suma(filas, 'pagoProgramado'))} · Cobrado ${$$(suma(filas, 'cobrado'))}</p>
  <table class="tabla clic"><thead><tr><th>Pagado</th>${th('fecha', 'Fecha')}${th('cliente', 'Cliente')}<th>Vale / ref.</th>${th('importe', 'Importe', 1)}${th('saldo', 'Saldo', 1)}${th('quincena', 'Pago', 1)}${th('pagoProgramado', 'A cobrar', 1)}${th('saldoDespues', 'Saldo después', 1)}</tr></thead>
  <tbody>${filas.map((o) => `<tr data-clave="${esc(o.clave)}" class="${o.pagado ? 'hecho' : ''}">${celdaPago(o)}<td data-t="Fecha">${fecha(o.fecha)}</td><td data-t="Cliente"><b>${esc(o.cliente)}</b>${o.tipo !== 'Efectivo' ? ` <span class="chip gris">${esc(o.tipo)}</span>` : ''}</td><td data-t="Vale / ref.">${esc(o.vale)}</td><td class="n" data-t="Importe">${$$(o.importe)}</td><td class="n" data-t="Saldo">${saldoTxt(o.saldo, o.saldoEstimado)}</td><td class="n" data-t="Pago">${o.quincena} de ${o.de}${o.quincena === o.de ? ' <span class="chip">última</span>' : ''}</td><td class="n" data-t="A cobrar"><b>${$$(o.pagoProgramado)}</b></td><td class="n" data-t="Saldo después">${saldoTxt(o.saldoDespues, o.saldoEstimado)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td colspan="4">Total</td><td class="n">${$$(suma(filas, 'importe'))}</td><td class="n">${saldoTxt(suma(filas, 'saldo'), est)}</td><td></td><td class="n">${$$(suma(filas, 'pagoProgramado'))}</td><td class="n">${saldoTxt(suma(filas, 'saldoDespues'), est)}</td></tr></tfoot></table>`;
  enlazarControles();
  enlazarChecks(c, filas);
  c.querySelectorAll('tr[data-clave]').forEach((tr) => (tr.onclick = () => abrirFicha(tr.dataset.clave)));
}

function vistaHistorial(c) {
  const l = estado.lista;
  estado.exportar = { nombre: 'historial', cab: ['Empresa', 'Corte', 'Tú pagas', 'Bonificación', 'Saldo', 'Vencido', 'Clientes', 'Operaciones'],
    filas: l.map((e) => [e.empresa, fecha(e.fechaCorte), e.resumen.totalPagar, e.resumen.bonificacion, e.resumen.saldoCorte, e.resumen.saldoVencido, new Set(e.operaciones.map((o) => claveCliente(o.cliente))).size, e.operaciones.length]) };
  if (!l.length) { c.innerHTML = '<div class="vacio"><p>Todavía no hay quincenas guardadas.</p></div>'; return; }
  const grupos = new Map();
  for (const e of l) grupos.set(e.empresa, [...(grupos.get(e.empresa) || []), e]);
  c.innerHTML = `<p class="cuenta">${plural(l.length, 'corte guardado', 'cortes guardados')} en este teléfono. Toca uno para verlo.</p>
  ${[...grupos].map(([emp, le]) => {
    const max = Math.max(...le.map((e) => e.resumen.saldoCorte));
    return `<h2>${esc(emp)}</h2><table class="tabla clic"><thead><tr><th>Corte</th><th class="n">Saldo</th><th class="n">Tú pagas</th><th class="n">Bonificación</th><th class="n">Vencido</th><th class="n">Clientes / operaciones</th></tr></thead>
    <tbody>${le.map((e, i) => {
      const ant = le[i + 1];
      const dif = ant ? e.resumen.saldoCorte - ant.resumen.saldoCorte : null;
      return `<tr data-id="${e.id}" class="${e.id === estado.sel ? 'sel' : ''}"><td data-t="Corte"><b>${fecha(e.fechaCorte)}</b></td>
      <td class="n" data-t="Saldo">${$$(e.resumen.saldoCorte)}${dif != null ? ` <small class="${dif > 0 ? 'rojo' : 'verde'}">${dif > 0 ? '▲' : '▼'} ${$$(Math.abs(dif))}</small>` : ''}<div class="barrita"><i style="width:${max ? (e.resumen.saldoCorte / max) * 100 : 0}%"></i></div></td>
      <td class="n" data-t="Tú pagas">${$$(e.resumen.totalPagar)}</td><td class="n" data-t="Bonificación">${$$(e.resumen.bonificacion)}</td>
      <td class="n ${e.resumen.saldoVencido > 0 ? 'rojo' : ''}" data-t="Vencido">${$$(e.resumen.saldoVencido)}</td><td class="n" data-t="Clientes / operaciones">${new Set(e.operaciones.map((o) => claveCliente(o.cliente))).size} / ${e.operaciones.length}</td></tr>`;
    }).join('')}</tbody></table>`;
  }).join('')}`;
  c.querySelectorAll('tr[data-id]').forEach((tr) => (tr.onclick = () => { estado.vista = 'resumen'; recargar(tr.dataset.id); }));
}

// ---------- Ficha del cliente ----------
function abrirFicha(clave) {
  const ops = operacionesVista().filter((o) => o.clave === clave);
  const nombre = nombreCliente(clave);
  const est = ops.some((o) => o.saldoEstimado);
  const porEmpresa = new Map();
  for (const o of ops) porEmpresa.set(o.empresa, [...(porEmpresa.get(o.empresa) || []), o]);
  // Nombres con que aparece en las relaciones (para unir / separar)
  const nombres = new Map();
  for (const e of estado.lista) for (const o of e.operaciones) if (claveCliente(o.cliente) === clave) {
    const n = normal(o.cliente);
    const x = nombres.get(n) || { texto: o.cliente, empresas: new Set() };
    x.empresas.add(e.empresa); nombres.set(n, x);
  }
  const otros = clientesDe(operacionesVista()).filter((x) => x.clave !== clave).sort((a, b) => a.cliente.localeCompare(b.cliente, 'es'));
  const hist = estado.lista.slice().reverse().map((x) => {
    const v = x.operaciones.filter((o) => claveCliente(o.cliente) === clave);
    return v.length ? { corte: x.fechaCorte, empresa: x.empresa, saldo: suma(v, 'saldo'), est: v.some((o) => o.saldoEstimado), pago: suma(v, 'pagoProgramado'), vencido: suma(v, 'vencido'), n: v.length } : null;
  }).filter(Boolean);
  const f = $('#ficha');
  f.innerHTML = `<div class="hoja">
    <div class="hoja-cab"><h2>${esc(nombre)}</h2><div><button class="boton primario" id="reciboFicha">Recibos PDF</button> <button class="boton" id="cerrarFicha">Cerrar</button></div></div>
    ${(() => { const r = ops.find((o) => o.recibo)?.recibo; return r ? `<p class="nota">📍 ${esc(r.direccion)}${r.telefono ? ` · ☎ <a href="tel:${esc(r.telefono.replace(/[^\d+]/g, ''))}">${esc(r.telefono)}</a>` : ''}</p>` : ''; })()}
    <div class="tarjetas">${tarjeta('A cobrar esta quincena', $$(suma(ops, 'pagoProgramado')), 'destacada')}${tarjeta('Ya pagó', $$(suma(ops, 'cobrado')), 'verde')}${tarjeta('Falta', $$(suma(ops, 'falta')), suma(ops, 'falta') > 0 ? 'rojo' : '')}${tarjeta('Saldo total', saldoTxt(suma(ops, 'saldo'), est))}${tarjeta('Saldo después', saldoTxt(suma(ops, 'saldoDespues'), est))}${tarjeta('Vencido', $$(suma(ops, 'vencido')))}</div>
    <button class="boton ${ops.every((o) => o.pagado) ? '' : 'primario'} ancho" id="todoPagado">${ops.every((o) => o.pagado) ? 'Quitar «pagado» de todo el recibo' : `✓ Pagó todo el recibo (${$$(suma(ops, 'pagoProgramado'))})`}</button>
    ${[...porEmpresa].map(([emp, l]) => `<h3>${esc(emp)} · a cobrar ${$$(suma(l, 'pagoProgramado'))} · saldo ${saldoTxt(suma(l, 'saldo'), l.some((o) => o.saldoEstimado))}</h3>
    <table class="tabla"><thead><tr><th>Pagado</th><th>Vale / ref.</th><th class="n">Saldo</th><th class="n">Pago</th><th class="n">A cobrar</th><th>Abono</th></tr></thead><tbody>
    ${l.map((o) => `<tr class="${o.pagado ? 'hecho' : ''}">${celdaPago(o)}<td data-t="Vale / ref.">${esc(o.vale)}${o.tipo !== 'Efectivo' ? ` <span class="chip gris">${esc(o.tipo)}</span>` : ''}</td><td class="n" data-t="Saldo">${saldoTxt(o.saldo, o.saldoEstimado)}</td><td class="n" data-t="Pago">${o.quincena} de ${o.de}</td><td class="n" data-t="A cobrar"><b>${$$(o.pagoProgramado)}</b>${o.cobrado > 0 && !o.pagado ? `<br><small class="rojo">falta ${$$(o.falta)}</small>` : ''}</td>
      <td data-t="Abono"><button class="boton chico" data-abono="${esc(o.pid)}">${o.cobrado > 0 && !o.pagado ? 'Cambiar abono' : 'Abono parcial'}</button>${o.nota ? `<div class="nota-pago">📝 ${esc(o.nota)}</div>` : ''}</td></tr>
      <tr class="form-abono" data-form="${esc(o.pid)}" hidden><td colspan="6"><div class="abono">
        <label>Monto que pagó<input type="number" inputmode="decimal" step="0.01" min="0" value="${o.cobrado || ''}" placeholder="${o.pagoProgramado}"></label>
        <label>Observación<input type="text" value="${esc(o.nota)}" placeholder="Ej. paga el resto el viernes"></label>
        <div><button class="boton primario" data-guardar="${esc(o.pid)}">Guardar</button> <button class="boton" data-cancelar="${esc(o.pid)}">Cancelar</button></div>
      </div></td></tr>`).join('')}</tbody></table>`).join('')}
    <h3>Historial</h3>
    ${hist.length > porEmpresa.size ? '' : '<p class="nota">Cuando importes más quincenas verás aquí cómo baja su saldo.</p>'}
    ${filasTabla([['Corte'], ['Empresa'], ['Operaciones', 1], ['Saldo', 1], ['A cobrar', 1], ['Vencido', 1]], hist.map((h) => [fecha(h.corte), esc(h.empresa), h.n, saldoTxt(h.saldo, h.est), $$(h.pago), $$(h.vencido)]))}
    <h3>Nombres en las relaciones</h3>
    <div class="nombres">${[...nombres].map(([n, x]) => `<div><span>${esc(x.texto)} <small>(${[...x.empresas].map(esc).join(', ')})</small></span>${nombres.size > 1 ? `<button class="boton" data-separar="${esc(n)}">Separar</button>` : ''}</div>`).join('')}</div>
    <div class="unir"><select id="unirCon"><option value="">Es el mismo cliente que…</option>${otros.map((o) => `<option value="${esc(o.clave)}">${esc(o.cliente)}</option>`).join('')}</select><button class="boton" id="btnUnir">Unir</button></div>
  </div>`;
  f.hidden = false;
  document.body.classList.add('con-ficha');
  $('#cerrarFicha').onclick = cerrarFicha;
  $('#reciboFicha').onclick = () => imprimirRecibos([clave]);
  const reabrir = async () => { const y = f.querySelector('.hoja').scrollTop; await recargar(); abrirFicha(clave); f.querySelector('.hoja').scrollTop = y; };
  $('#todoPagado').onclick = async () => { await marcarPagado(ops, !ops.every((o) => o.pagado)); reabrir(); };
  enlazarChecks(f, ops);
  f.querySelectorAll('input.pag').forEach((ch) => { const o = ops.find((x) => x.pid === ch.dataset.k); ch.onchange = async () => { await marcarPagado([o], ch.checked); reabrir(); }; });
  const formDe = (pid) => [...f.querySelectorAll('tr[data-form]')].find((t) => t.dataset.form === pid);
  f.querySelectorAll('[data-abono]').forEach((b) => (b.onclick = () => { const fr = formDe(b.dataset.abono); fr.hidden = !fr.hidden; if (!fr.hidden) fr.querySelector('input').focus(); }));
  f.querySelectorAll('[data-cancelar]').forEach((b) => (b.onclick = () => { formDe(b.dataset.cancelar).hidden = true; }));
  f.querySelectorAll('[data-guardar]').forEach((b) => (b.onclick = async () => {
    const o = ops.find((x) => x.pid === b.dataset.guardar);
    const [iMonto, iNota] = formDe(o.pid).querySelectorAll('input');
    const monto = Number(String(iMonto.value).replace(/[$,\s]/g, ''));
    const nota = iNota.value.trim();
    if (iMonto.value.trim() === '' || !(monto >= 0)) { aviso('Escribe el monto que pagó (0 si solo quieres guardar la observación).'); return; }
    if (monto > o.pagoProgramado + 0.5 && !confirm(`El monto ${$$(monto)} es mayor que lo que tocaba pagar (${$$(o.pagoProgramado)}). ¿Guardarlo así?`)) return;
    if (monto === 0 && !nota) await borrarPago(o.pid);
    else await guardarPago({ id: o.pid, monto, nota, fecha: new Date().toISOString() });
    aviso(monto >= o.pagoProgramado - 0.5 ? 'Guardado como pagado.' : `Abono guardado: ${$$(monto)}, falta ${$$(o.pagoProgramado - monto)}.`, 'ok');
    reabrir();
  }));
  f.querySelectorAll('[data-separar]').forEach((b) => (b.onclick = async () => {
    estado.uniones[b.dataset.separar] = b.dataset.separar;
    await guardarUniones(estado.uniones); cerrarFicha(); await recargar(); aviso('Nombre separado: ahora es otro cliente.', 'ok');
  }));
  $('#btnUnir').onclick = async () => {
    const destino = $('#unirCon').value;
    if (!destino) return;
    for (const n of nombres.keys()) estado.uniones[n] = destino;
    await guardarUniones(estado.uniones); cerrarFicha(); await recargar();
    aviso(`Unido con ${nombreCliente(claveCliente(destino))}.`, 'ok');
  };
}
function cerrarFicha() { $('#ficha').hidden = true; document.body.classList.remove('con-ficha'); }

// ---------- Recibos para imprimir ----------
function recibosHTML(claves) {
  const ops = operacionesVista().filter((o) => o.tipo !== 'Préstamo personal');
  const hoy = new Date().toLocaleDateString('es-MX');
  const titular = estadosVista()[0]?.titular || '';
  return claves.map((k) => {
    const l = ops.filter((o) => o.clave === k);
    if (!l.length) return '';
    const limites = l.map((o) => o.fechaLimite || o.venceEmpresa).filter(Boolean).sort();
    return `<div class="recibo">
      <div class="r-cab"><b>RECIBO DE PAGO</b><span>${hoy}</span></div>
      <div class="r-cli">${esc(nombreCliente(k))}</div>
      <div class="r-cobra">Cobra: ${esc(titular)}</div>
      <table><thead><tr><th>Empresa</th><th>Vale / ref.</th><th>Pago</th><th class="n">Monto</th><th class="n">Pagado</th><th class="n">Saldo desp.</th></tr></thead>
      <tbody>${l.map((o) => `<tr><td>${esc(o.empresa)}</td><td>${esc(o.vale)}</td><td>${o.quincena}/${o.de}</td><td class="n">${$$(o.pagoProgramado)}</td><td class="n">${o.pagado ? '✓' : o.cobrado > 0 ? $$(o.cobrado) : ''}</td><td class="n">${o.saldoEstimado ? '≈' : ''}${$$(o.saldoDespues)}</td></tr>${o.nota ? `<tr><td colspan="6" class="r-nota">Obs.: ${esc(o.nota)}</td></tr>` : ''}`).join('')}</tbody></table>
      <div class="r-total">TOTAL A PAGAR <b>${$$(suma(l, 'pagoProgramado'))}</b></div>
      ${suma(l, 'cobrado') > 0 ? `<div class="r-total r-pagado">${l.every((o) => o.pagado) ? 'PAGADO' : 'ABONADO'} <b>${$$(suma(l, 'cobrado'))}</b></div>${l.every((o) => o.pagado) ? '' : `<div class="r-total">RESTA <b>${$$(suma(l, 'falta'))}</b></div>`}` : ''}
      ${limites.length ? `<div class="r-limite">Pagar a más tardar el ${fecha(limites[0])}</div>` : ''}
      <div class="r-firma"><span>Recibí</span><span>Firma</span></div>
    </div>`;
  }).join('');
}
function imprimirRecibos(claves) {
  const ops = operacionesVista().filter((o) => o.tipo !== 'Préstamo personal' && claves.includes(o.clave)).map((o) => ({ ...o, cliente: nombreCliente(o.clave) }));
  if (!ops.length) { aviso('No hay recibos que generar con este filtro.', 'info'); return; }
  try {
    const nombre = claves.length === 1 ? `Recibos ${nombreCliente(claves[0])}.pdf` : `Recibos ${new Date().toISOString().slice(0, 10)}.pdf`;
    entregarPDF(recibosPDF(ops), nombre).catch((err) => aviso(`No pude abrir el PDF de recibos: ${err.message}`));
  } catch (err) { aviso(`No pude generar los recibos: ${err.message}`); }
}
addEventListener('afterprint', () => { document.body.classList.remove('imprime-recibos'); $('#impresion').innerHTML = ''; });

// ---------- Respaldo y exportar ----------
function descargar(nombre, contenido, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function respaldo() {
  const hoy = new Date().toISOString().slice(0, 10);
  descargar(`mis-vales-respaldo-${hoy}.json`, JSON.stringify({ app: 'mis-vales', version: 2, estados: await todos(), uniones: estado.uniones, pagos: await todosPagos() }), 'application/json');
}
async function recuperar(archivo) {
  try {
    const d = JSON.parse(await archivo.text());
    if (d.app !== 'mis-vales' || !Array.isArray(d.estados)) throw new Error('el archivo no es un respaldo de Mis Vales');
    for (const e of d.estados) await guardar(e);
    if (d.uniones) await guardarUniones({ ...estado.uniones, ...d.uniones });
    for (const p of d.pagos || []) await guardarPago(p);
    aviso(`Respaldo recuperado: ${plural(d.estados.length, 'corte', 'cortes')}.`, 'ok');
    await recargar();
  } catch (err) { aviso(`No pude recuperar «${archivo.name}»: ${err.message}`); }
}
function exportarCSV() {
  const x = estado.exportar;
  if (!x || estado.vista === 'resumen') { aviso('Abre Clientes, Vales o Historial para exportar esa lista.', 'info'); return; }
  const celda = (v) => (typeof v === 'number' ? String(v) : `"${String(v).replace(/"/g, '""')}"`);
  const csv = '﻿' + [x.cab, ...x.filas].map((r) => r.map(celda).join(',')).join('\r\n');
  descargar(`${x.nombre}-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv');
}

// ---------- Eventos ----------
document.querySelectorAll('input.archivo').forEach((i) => (i.onchange = (ev) => { $('#menuCargar').hidden = true; importar([...ev.target.files], i.dataset.formato); ev.target.value = ''; }));
$('#archivoRespaldo').onchange = (ev) => { $('#menu').hidden = true; if (ev.target.files[0]) recuperar(ev.target.files[0]); ev.target.value = ''; };
$('#selCorte').onchange = (ev) => recargar(ev.target.value);
$('#btnImprimir').onclick = () => window.print();
$('#btnMenu').onclick = () => { $('#menuCargar').hidden = true; $('#menu').hidden = !$('#menu').hidden; };
$('#btnCargar').onclick = () => { $('#menu').hidden = true; $('#menuCargar').hidden = !$('#menuCargar').hidden; };
document.addEventListener('click', (ev) => { if (!ev.target.closest('.menu, #btnMenu, #btnCargar')) { $('#menu').hidden = true; $('#menuCargar').hidden = true; } });
$('#menu').onclick = async (ev) => {
  const acc = ev.target.dataset?.accion;
  if (!acc) return;
  $('#menu').hidden = true;
  if (acc === 'respaldo') respaldo();
  if (acc === 'excel') exportarCSV();
  if (acc === 'borrar') {
    const e = estado.lista.find((x) => x.id === estado.sel);
    if (!e) { aviso('Elige arriba el corte de una empresa para borrarlo (no «Todas las empresas»).', 'info'); return; }
    if (confirm(`¿Borrar del teléfono ${e.empresa} del ${fecha(e.fechaCorte)}? Esto no se puede deshacer (salvo que tengas respaldo).`)) {
      await borrar(e.id);
      for (const id of estado.pagos.keys()) if (id.startsWith(e.id + '|')) await borrarPago(id);
      aviso('Corte borrado.', 'ok'); recargar('global');
    }
  }
};
$('#pestanas').onclick = (ev) => { const v = ev.target.dataset?.vista; if (v) { estado.vista = v; pintar(); window.scrollTo(0, 0); } };
$('#ficha').onclick = (ev) => { if (ev.target.id === 'ficha') cerrarFicha(); };
addEventListener('dragover', (ev) => ev.preventDefault());
addEventListener('drop', (ev) => { ev.preventDefault(); const a = [...ev.dataTransfer.files].filter((f) => /pdf$/i.test(f.name)); if (a.length) importar(a); });

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
window.__misVales = { importar }; // para pruebas
recargar();
