import { leerEstado } from './lector.js';

// ---------- Guardado en el teléfono (IndexedDB) ----------
const bd = new Promise((ok, mal) => {
  const r = indexedDB.open('mis-vales', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('estados', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => mal(r.error);
});
async function tx(modo, fn) {
  const db = await bd;
  return new Promise((ok, mal) => {
    const t = db.transaction('estados', modo);
    const res = fn(t.objectStore('estados'));
    t.oncomplete = () => ok(res?.result);
    t.onerror = () => mal(t.error);
  });
}
const todos = () => tx('readonly', (s) => s.getAll());
const guardar = (e) => tx('readwrite', (s) => s.put(e));
const borrar = (id) => tx('readwrite', (s) => s.delete(id));
navigator.storage?.persist?.();

// ---------- Utilidades ----------
const $ = (s) => document.querySelector(s);
const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const $$ = (n) => pesos.format(n || 0);
const fecha = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sinAcentos = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const estado = { lista: [], actual: null, vista: 'resumen', busca: '', tipo: '', filtro: '', orden: { campo: 'saldo', desc: true } };

function aviso(texto, tipo = 'error') {
  const d = document.createElement('div');
  d.className = `aviso ${tipo}`;
  d.innerHTML = `<span>${esc(texto)}</span><button aria-label="Cerrar">✕</button>`;
  d.querySelector('button').onclick = () => d.remove();
  $('#avisos').append(d);
  if (tipo === 'ok') setTimeout(() => d.remove(), 5000);
}

// ---------- Carga ----------
async function recargar(idPreferido) {
  estado.lista = (await todos()).sort((a, b) => b.fechaCorte.localeCompare(a.fechaCorte));
  estado.actual = estado.lista.find((e) => e.id === idPreferido) || estado.lista[0] || null;
  $('#selCorte').innerHTML = estado.lista.length
    ? estado.lista.map((e) => `<option value="${e.id}" ${e === estado.actual ? 'selected' : ''}>Corte ${fecha(e.fechaCorte)}</option>`).join('')
    : '<option>Sin estados</option>';
  pintar();
}

async function importar(archivos) {
  let ultimo = null;
  for (const a of archivos) {
    try {
      const e = await leerEstado(a);
      const existe = estado.lista.find((x) => x.id === e.id);
      if (existe && !confirm(`Ya tienes el corte del ${fecha(e.fechaCorte)}. ¿Reemplazarlo con «${a.name}»?`)) continue;
      await guardar(e);
      ultimo = e.id;
      aviso(`Importado: corte del ${fecha(e.fechaCorte)}, ${e.operaciones.length} vales.`, 'ok');
      e.avisos.forEach((t) => aviso(`${a.name}: ${t}`));
    } catch (err) {
      aviso(err.message || `No pude leer «${a.name}»: ${err}`);
    }
  }
  if (ultimo) await recargar(ultimo);
}

// ---------- Datos derivados ----------
function clientesDe(e) {
  const m = new Map();
  for (const o of e.operaciones) {
    const c = m.get(o.cliente) || { cliente: o.cliente, vales: 0, saldo: 0, vencido: 0, pagoProgramado: 0, saldoDespues: 0, terminan: 0 };
    c.vales++; c.saldo += o.saldo; c.vencido += o.vencido; c.pagoProgramado += o.pagoProgramado; c.saldoDespues += o.saldoDespues;
    if (o.quincena === o.de) c.terminan++;
    m.set(o.cliente, c);
  }
  return [...m.values()];
}

function filtrar(filas) {
  const q = sinAcentos(estado.busca.trim());
  return filas.filter((f) => {
    if (q && !sinAcentos(`${f.cliente} ${f.vale || ''}`).includes(q)) return false;
    if (estado.tipo && f.tipo && f.tipo !== estado.tipo) return false;
    if (estado.filtro === 'vencido' && !(f.vencido > 0)) return false;
    if (estado.filtro === 'terminan' && !(f.quincena ? f.quincena === f.de : f.terminan > 0)) return false;
    return true;
  });
}
function ordenar(filas) {
  const { campo, desc } = estado.orden;
  return filas.sort((a, b) => {
    const x = a[campo], y = b[campo];
    const r = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'es');
    return desc ? -r : r;
  });
}

// ---------- Pintado ----------
function pintar() {
  document.querySelectorAll('#pestanas button').forEach((b) => b.classList.toggle('activa', b.dataset.vista === estado.vista));
  const c = $('#contenido');
  if (!estado.actual && estado.vista !== 'historial') {
    c.innerHTML = `<div class="vacio"><h2>Aún no hay estados de cuenta</h2><p>Pulsa <b>Importar PDF</b> y elige el estado de cuenta de la quincena. Se queda guardado en este teléfono.</p></div>`;
    return;
  }
  ({ resumen: vistaResumen, clientes: vistaClientes, vales: vistaVales, historial: vistaHistorial })[estado.vista](c);
}

const tarjeta = (t, v, extra = '') => `<div class="tarjeta ${extra}"><span>${t}</span><b>${v}</b></div>`;

function vistaResumen(c) {
  const e = estado.actual, r = e.resumen;
  const cli = clientesDe(e);
  const terminan = e.operaciones.filter((o) => o.quincena === o.de).length;
  c.innerHTML = `
  <section class="encabezado">
    <h1>${esc(e.titular)}</h1>
    <p>Cuenta ${esc(e.cuenta)} · ${esc(r.categoria)} · Corte ${esc(e.fechaCorteTxt)}${r.periodo ? ` · Periodo ${esc(r.periodo)}` : ''}</p>
  </section>
  <div class="tarjetas">
    ${tarjeta('Total a pagar', $$(r.totalPagar), 'destacada')}
    ${tarjeta('Día de pago', esc(r.diaPago))}
    ${tarjeta('Bonificación', $$(r.bonificacion), 'verde')}
    ${tarjeta('Saldo al corte', $$(r.saldoCorte))}
    ${tarjeta('Saldo vencido', $$(r.saldoVencido), r.saldoVencido > 0 ? 'rojo' : '')}
    ${tarjeta('Clientes / vales', `${cli.length} / ${e.operaciones.length}`)}
    ${tarjeta('Terminan esta quincena', terminan)}
    ${tarjeta('Puntos', r.puntos.toLocaleString('es-MX'))}
  </div>
  <h2>Programación de pagos</h2>
  <table class="tabla"><thead><tr><th>Fecha</th><th class="n">Pago programado</th><th class="n">Préstamo personal</th><th class="n">Bonificación</th><th class="n">Total a pagar</th></tr></thead>
  <tbody>${e.programacion.map((p) => `<tr><td data-t="Fecha">${esc(p.fecha)}</td><td class="n" data-t="Pago programado">${$$(p.pagoProgramado)}</td><td class="n" data-t="Préstamo personal">${$$(p.prestamo)}</td><td class="n" data-t="Bonificación">${$$(p.bonificacion)}</td><td class="n" data-t="Total"><b>${$$(p.total)}</b></td></tr>`).join('')}</tbody></table>
  <h2>Líneas de crédito</h2>
  <table class="tabla"><thead><tr><th></th><th class="n">Línea</th><th class="n">Disponible</th><th class="n">Se liberan al pagar</th></tr></thead><tbody>
    <tr><td data-t="">Efectivo</td><td class="n" data-t="Línea">${$$(r.lineaEfectivo)}</td><td class="n" data-t="Disponible">${$$(r.dispEfectivo)}</td><td class="n" data-t="Se liberan">${$$(r.liberaEfectivo)}</td></tr>
    <tr><td data-t="">Comercios</td><td class="n" data-t="Línea">${$$(r.lineaComercios)}</td><td class="n" data-t="Disponible">${$$(r.dispComercios)}</td><td class="n" data-t="Se liberan">${$$(r.liberaComercios)}</td></tr>
  </tbody></table>
  ${r.saldoAnterior != null ? `<h2>Movimientos de la quincena</h2>
  <div class="tarjetas">${tarjeta('Saldo anterior', $$(r.saldoAnterior))}${tarjeta('Pagos', '− ' + $$(r.pagos), 'verde')}${tarjeta('Ventas', '+ ' + $$(r.ventas))}${tarjeta('Saldo al corte', $$(r.saldoCorteCuenta))}</div>` : ''}
  <p class="nota">Archivo: ${esc(e.archivo)}</p>`;
}

function controles(campos, conTipo) {
  const tipos = [...new Set(estado.actual.operaciones.map((o) => o.tipo))];
  return `<div class="controles">
    <input id="busca" type="search" placeholder="Buscar cliente o vale…" value="${esc(estado.busca)}">
    ${conTipo ? `<select id="tipo"><option value="">Todos los tipos</option>${tipos.map((t) => `<option ${t === estado.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select>` : ''}
    <select id="filtro">
      <option value="">Todos</option>
      <option value="terminan" ${estado.filtro === 'terminan' ? 'selected' : ''}>Terminan esta quincena</option>
      <option value="vencido" ${estado.filtro === 'vencido' ? 'selected' : ''}>Con saldo vencido</option>
    </select>
    <select id="orden">${campos.map(([k, t]) => `<option value="${k}" ${k === estado.orden.campo ? 'selected' : ''}>Ordenar: ${t}</option>`).join('')}</select>
    <button class="boton" id="sentido">${estado.orden.desc ? '↓ Mayor' : '↑ Menor'}</button>
  </div>`;
}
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

const CAMPOS_CLIENTE = [['saldo', 'Saldo'], ['cliente', 'Nombre'], ['pagoProgramado', 'Pago programado'], ['saldoDespues', 'Saldo después'], ['vales', 'Nº de vales'], ['vencido', 'Vencido']];
function vistaClientes(c) {
  if (!CAMPOS_CLIENTE.some(([k]) => k === estado.orden.campo)) estado.orden = { campo: 'saldo', desc: true };
  const filas = ordenar(filtrar(clientesDe(estado.actual)));
  const suma = (k) => filas.reduce((s, f) => s + f[k], 0);
  estado.exportar = { nombre: 'clientes', cab: ['Cliente', 'Vales', 'Saldo', 'Vencido', 'Pago programado', 'Saldo después'], filas: filas.map((f) => [f.cliente, f.vales, f.saldo, f.vencido, f.pagoProgramado, f.saldoDespues]) };
  c.innerHTML = `${controles(CAMPOS_CLIENTE, false)}
  <p class="cuenta">${filas.length} ${filas.length === 1 ? "cliente" : "clientes"} · Saldo ${$$(suma('saldo'))} · A cobrar ${$$(suma('pagoProgramado'))}</p>
  <table class="tabla clic"><thead><tr>${th('cliente', 'Cliente')}${th('vales', 'Vales', 1)}${th('saldo', 'Saldo', 1)}${th('vencido', 'Vencido', 1)}${th('pagoProgramado', 'A cobrar', 1)}${th('saldoDespues', 'Saldo después', 1)}</tr></thead>
  <tbody>${filas.map((f) => `<tr data-cliente="${esc(f.cliente)}"><td data-t="Cliente"><b>${esc(f.cliente)}</b>${f.terminan ? ' <span class="chip">termina</span>' : ''}</td><td class="n" data-t="Vales">${f.vales}</td><td class="n" data-t="Saldo">${$$(f.saldo)}</td><td class="n ${f.vencido > 0 ? 'rojo' : ''}" data-t="Vencido">${$$(f.vencido)}</td><td class="n" data-t="A cobrar"><b>${$$(f.pagoProgramado)}</b></td><td class="n" data-t="Saldo después">${$$(f.saldoDespues)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td>Total</td><td class="n">${suma('vales')}</td><td class="n">${$$(suma('saldo'))}</td><td class="n">${$$(suma('vencido'))}</td><td class="n">${$$(suma('pagoProgramado'))}</td><td class="n">${$$(suma('saldoDespues'))}</td></tr></tfoot></table>`;
  enlazarControles();
  c.querySelectorAll('tr[data-cliente]').forEach((tr) => (tr.onclick = () => abrirFicha(tr.dataset.cliente)));
}

const CAMPOS_VALE = [['saldo', 'Saldo'], ['cliente', 'Nombre'], ['fecha', 'Fecha'], ['importe', 'Importe'], ['pagoProgramado', 'Pago programado'], ['saldoDespues', 'Saldo después'], ['quincena', 'Quincena']];
function vistaVales(c) {
  if (!CAMPOS_VALE.some(([k]) => k === estado.orden.campo)) estado.orden = { campo: 'saldo', desc: true };
  const filas = ordenar(filtrar(estado.actual.operaciones.slice()));
  const suma = (k) => filas.reduce((s, f) => s + f[k], 0);
  estado.exportar = { nombre: 'vales', cab: ['Tipo', 'Fecha', 'Vale', 'Cliente', 'Importe', 'Total', 'Saldo', 'Vencido', 'Quincena', 'De', 'Pago quincenal', 'Pago programado', 'Saldo después'],
    filas: filas.map((o) => [o.tipo, fecha(o.fecha), o.vale, o.cliente, o.importe, o.total, o.saldo, o.vencido, o.quincena, o.de, o.pagoQuincenal, o.pagoProgramado, o.saldoDespues]) };
  c.innerHTML = `${controles(CAMPOS_VALE, true)}
  <p class="cuenta">${filas.length} ${filas.length === 1 ? "vale" : "vales"} · Saldo ${$$(suma('saldo'))} · A cobrar ${$$(suma('pagoProgramado'))}</p>
  <table class="tabla clic"><thead><tr>${th('fecha', 'Fecha')}${th('cliente', 'Cliente')}<th>Vale</th>${th('importe', 'Importe', 1)}${th('saldo', 'Saldo', 1)}${th('quincena', 'Quincena', 1)}${th('pagoProgramado', 'A cobrar', 1)}${th('saldoDespues', 'Saldo después', 1)}</tr></thead>
  <tbody>${filas.map((o) => `<tr data-cliente="${esc(o.cliente)}"><td data-t="Fecha">${fecha(o.fecha)}</td><td data-t="Cliente"><b>${esc(o.cliente)}</b>${o.tipo !== 'Efectivo' ? ` <span class="chip gris">${esc(o.tipo)}</span>` : ''}</td><td data-t="Vale">${esc(o.vale)}</td><td class="n" data-t="Importe">${$$(o.importe)}</td><td class="n" data-t="Saldo">${$$(o.saldo)}</td><td class="n" data-t="Quincena">${o.quincena} de ${o.de}${o.quincena === o.de ? ' <span class="chip">última</span>' : ''}</td><td class="n" data-t="A cobrar"><b>${$$(o.pagoProgramado)}</b></td><td class="n" data-t="Saldo después">${$$(o.saldoDespues)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td colspan="3">Total</td><td class="n">${$$(suma('importe'))}</td><td class="n">${$$(suma('saldo'))}</td><td></td><td class="n">${$$(suma('pagoProgramado'))}</td><td class="n">${$$(suma('saldoDespues'))}</td></tr></tfoot></table>`;
  enlazarControles();
  c.querySelectorAll('tr[data-cliente]').forEach((tr) => (tr.onclick = () => abrirFicha(tr.dataset.cliente)));
}

function vistaHistorial(c) {
  const l = estado.lista;
  estado.exportar = { nombre: 'historial', cab: ['Corte', 'Total a pagar', 'Bonificación', 'Saldo al corte', 'Vencido', 'Clientes', 'Vales'],
    filas: l.map((e) => [fecha(e.fechaCorte), e.resumen.totalPagar, e.resumen.bonificacion, e.resumen.saldoCorte, e.resumen.saldoVencido, clientesDe(e).length, e.operaciones.length]) };
  if (!l.length) { c.innerHTML = '<div class="vacio"><p>Todavía no hay quincenas guardadas.</p></div>'; return; }
  const max = Math.max(...l.map((e) => e.resumen.saldoCorte));
  c.innerHTML = `<p class="cuenta">${l.length} quincenas guardadas en este teléfono. Toca una para verla.</p>
  <table class="tabla clic"><thead><tr><th>Corte</th><th class="n">Saldo al corte</th><th class="n">Total a pagar</th><th class="n">Bonificación</th><th class="n">Vencido</th><th class="n">Clientes / vales</th></tr></thead>
  <tbody>${l.map((e, i) => {
    const ant = l[i + 1];
    const dif = ant ? e.resumen.saldoCorte - ant.resumen.saldoCorte : null;
    return `<tr data-id="${e.id}" class="${e === estado.actual ? 'sel' : ''}"><td data-t="Corte"><b>${fecha(e.fechaCorte)}</b></td>
    <td class="n" data-t="Saldo al corte">${$$(e.resumen.saldoCorte)}${dif != null ? ` <small class="${dif > 0 ? 'rojo' : 'verde'}">${dif > 0 ? '▲' : '▼'} ${$$(Math.abs(dif))}</small>` : ''}<div class="barrita"><i style="width:${(e.resumen.saldoCorte / max) * 100}%"></i></div></td>
    <td class="n" data-t="Total a pagar">${$$(e.resumen.totalPagar)}</td><td class="n" data-t="Bonificación">${$$(e.resumen.bonificacion)}</td>
    <td class="n ${e.resumen.saldoVencido > 0 ? 'rojo' : ''}" data-t="Vencido">${$$(e.resumen.saldoVencido)}</td><td class="n" data-t="Clientes / vales">${clientesDe(e).length} / ${e.operaciones.length}</td></tr>`;
  }).join('')}</tbody></table>`;
  c.querySelectorAll('tr[data-id]').forEach((tr) => (tr.onclick = () => { estado.vista = 'resumen'; recargar(tr.dataset.id); }));
}

// ---------- Ficha del cliente (con su historial) ----------
function abrirFicha(nombre) {
  const e = estado.actual;
  const vales = e.operaciones.filter((o) => o.cliente === nombre);
  const hist = estado.lista.slice().reverse().map((x) => {
    const v = x.operaciones.filter((o) => o.cliente === nombre);
    return v.length ? { corte: x.fechaCorte, saldo: v.reduce((s, o) => s + o.saldo, 0), pago: v.reduce((s, o) => s + o.pagoProgramado, 0), vencido: v.reduce((s, o) => s + o.vencido, 0), vales: v.length } : null;
  }).filter(Boolean);
  const f = $('#ficha');
  f.innerHTML = `<div class="hoja">
    <div class="hoja-cab"><h2>${esc(nombre)}</h2><button class="boton" id="cerrarFicha">Cerrar</button></div>
    <div class="tarjetas">${tarjeta('Saldo', $$(vales.reduce((s, o) => s + o.saldo, 0)))}${tarjeta('A cobrar esta quincena', $$(vales.reduce((s, o) => s + o.pagoProgramado, 0)), 'destacada')}${tarjeta('Saldo después', $$(vales.reduce((s, o) => s + o.saldoDespues, 0)))}${tarjeta('Vencido', $$(vales.reduce((s, o) => s + o.vencido, 0)))}</div>
    <h3>Vales (corte ${fecha(e.fechaCorte)})</h3>
    <table class="tabla"><thead><tr><th>Fecha</th><th>Vale</th><th class="n">Importe</th><th class="n">Saldo</th><th class="n">Quincena</th><th class="n">A cobrar</th></tr></thead>
    <tbody>${vales.map((o) => `<tr><td data-t="Fecha">${fecha(o.fecha)}</td><td data-t="Vale">${esc(o.vale)} ${o.tipo !== 'Efectivo' ? `<span class="chip gris">${esc(o.tipo)}</span>` : ''}</td><td class="n" data-t="Importe">${$$(o.importe)}</td><td class="n" data-t="Saldo">${$$(o.saldo)}</td><td class="n" data-t="Quincena">${o.quincena} de ${o.de}</td><td class="n" data-t="A cobrar"><b>${$$(o.pagoProgramado)}</b></td></tr>`).join('')}</tbody></table>
    <h3>Historial</h3>
    ${hist.length > 1 ? '' : '<p class="nota">Cuando importes más quincenas verás aquí cómo baja su saldo.</p>'}
    <table class="tabla"><thead><tr><th>Corte</th><th class="n">Vales</th><th class="n">Saldo</th><th class="n">Pago programado</th><th class="n">Vencido</th></tr></thead>
    <tbody>${hist.map((h) => `<tr><td data-t="Corte">${fecha(h.corte)}</td><td class="n" data-t="Vales">${h.vales}</td><td class="n" data-t="Saldo">${$$(h.saldo)}</td><td class="n" data-t="Pago">${$$(h.pago)}</td><td class="n ${h.vencido > 0 ? 'rojo' : ''}" data-t="Vencido">${$$(h.vencido)}</td></tr>`).join('')}</tbody></table>
  </div>`;
  f.hidden = false;
  document.body.classList.add('con-ficha');
  $('#cerrarFicha').onclick = cerrarFicha;
}
function cerrarFicha() { $('#ficha').hidden = true; document.body.classList.remove('con-ficha'); }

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
  descargar(`mis-vales-respaldo-${hoy}.json`, JSON.stringify({ app: 'mis-vales', version: 1, estados: await todos() }), 'application/json');
}
async function recuperar(archivo) {
  try {
    const d = JSON.parse(await archivo.text());
    if (d.app !== 'mis-vales' || !Array.isArray(d.estados)) throw new Error('el archivo no es un respaldo de Mis Vales');
    for (const e of d.estados) await guardar(e);
    aviso(`Respaldo recuperado: ${d.estados.length} quincenas.`, 'ok');
    await recargar();
  } catch (err) { aviso(`No pude recuperar «${archivo.name}»: ${err.message}`); }
}
function exportarCSV() {
  const x = estado.exportar;
  if (!x || estado.vista === 'resumen') { aviso('Abre Clientes, Vales o Historial para exportar esa lista.', 'info'); return; }
  const celda = (v) => (typeof v === 'number' ? String(v) : `"${String(v).replace(/"/g, '""')}"`);
  const csv = '﻿' + [x.cab, ...x.filas].map((r) => r.map(celda).join(',')).join('\r\n');
  descargar(`${x.nombre}-${estado.actual?.fechaCorte || ''}.csv`, csv, 'text/csv');
}

// ---------- Eventos ----------
$('#archivo').onchange = (ev) => { importar([...ev.target.files]); ev.target.value = ''; };
$('#archivoRespaldo').onchange = (ev) => { $('#menu').hidden = true; if (ev.target.files[0]) recuperar(ev.target.files[0]); ev.target.value = ''; };
$('#selCorte').onchange = (ev) => recargar(ev.target.value);
$('#btnImprimir').onclick = () => window.print();
$('#btnMenu').onclick = () => { $('#menu').hidden = !$('#menu').hidden; };
$('#menu').onclick = async (ev) => {
  const acc = ev.target.dataset?.accion;
  if (!acc) return;
  $('#menu').hidden = true;
  if (acc === 'respaldo') respaldo();
  if (acc === 'excel') exportarCSV();
  if (acc === 'borrar' && estado.actual && confirm(`¿Borrar del teléfono el corte del ${fecha(estado.actual.fechaCorte)}? Esto no se puede deshacer (salvo que tengas respaldo).`)) {
    await borrar(estado.actual.id); aviso('Quincena borrada.', 'ok'); recargar();
  }
};
$('#pestanas').onclick = (ev) => { const v = ev.target.dataset?.vista; if (v) { estado.vista = v; pintar(); window.scrollTo(0, 0); } };
$('#ficha').onclick = (ev) => { if (ev.target.id === 'ficha') cerrarFicha(); };
// Arrastrar el PDF a la ventana (en computadora)
addEventListener('dragover', (ev) => ev.preventDefault());
addEventListener('drop', (ev) => { ev.preventDefault(); const a = [...ev.dataTransfer.files].filter((f) => /pdf$/i.test(f.name)); if (a.length) importar(a); });

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
window.__misVales = { importar }; // para pruebas
recargar();
