// =============================================
// script.js - Mi Biblioteca
// Los datos viven en el móvil (localStorage). Si hay una hoja de Google
// conectada, cada cambio se envía también allí.
// La detección de sagas está en sagas.js.
// =============================================

// URL de la Web App: en el código, así cualquier
// dispositivo la tiene sin configurar nada. Cada persona entra en su perfil
// con su PIN (los PIN están en el servidor, no aquí). Vacía = se pega en Ajustes.
// ⚠️ Cada implementación nueva de Apps Script da otra URL: cambiarla aquí.
const URL_SCRIPT = 'https://script.google.com/macros/s/AKfycbzwiLAA4lvXpMd-aORL6wPwr4WnYC5neVTVzjlw5bfaWxeKxQQeujo3L342NvGkV1ah/exec';

const LS = { config: 'mb_config', filtro: 'mb_filtro', tema: 'mb_tema', nombres: 'mb_nombres', idioma: 'mb_idioma' };
// Libros, sagas y cola van por perfil: mb_ana_libros. Sin perfil: mb_libros.
const lsDatos = (k, perfil = config.perfil) => 'mb_' + (perfil ? perfil + '_' : '') + k;

// Etiquetas de estado según idioma (las claves internas no cambian)
const ESTADOS = new Proxy({}, { get: (_, k) => ({ pendiente: t('porLeer'), leyendo: t('leyendo'), leido: t('leido'), abandonado: t('pausado') })[k] });

const FILTROS = {
  todos:     () => true,
  leyendo:   l => l.lectura === 'leyendo',
  pendiente: l => l.tengo && l.lectura === 'pendiente',
  leido:     l => l.lectura === 'leido',
  deseado:   l => !l.tengo,
  prestado:  l => !!l.prestado_a,
  valorados: l => l.valoracion > 0
};

const LIBRO_VACIO = {
  id: '', isbn: '', titulo: '', autor: '', portada: '', paginas: '', editorial: '', anio: '',
  tipo: 'libro', tengo: true, lectura: 'pendiente', saga_id: '', saga_num: '', prestado_a: '',
  valoracion: 0, notas: '', alta: '', fin: '', saga_buscada: false, actualizado: '',
  ubicacion: '', pagina: '', edicion: ''
};

// ── ESTADO GLOBAL ───────────────────────────
let libros = [];
let sagas  = [];
let cola   = [];          // cambios pendientes de enviar a la hoja
let reto   = {};          // meta del reto por año: { "2026": 20 }
let config = {};          // { url, perfil, clave } de la Web App de Apps Script
let filtro = 'todos';
let filtroEstrellas = 0;  // dentro de "Valorados": 0 = todos los puntuados, 1-5 = solo esos
let enviando = false;
let cambiosVersion = 0;   // sube con cada cambio local: si cambia durante una descarga, la descarga está vieja
let modalAbierto = false;
let escaner = null;       // { stream, timer }

// ── UTILIDADES ──────────────────────────────

const $ = sel => document.querySelector(sel);

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function uid()   { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function ahora() { return new Date().toISOString(); }
function tono(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
const siNo = v => v === true || v === 'true' || v === 'TRUE';

function leerLS(k, def) {
  try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch (e) { return def; }
}
function guardarLS(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.error('localStorage:', e); }
}

let toastTimer;
function toast(html, opciones = {}) {
  const t = $('#toast');
  t.innerHTML = html;
  t.classList.add('show');
  t.classList.toggle('pulsable', !!opciones.accion);
  t.onclick = () => { t.classList.remove('show'); if (opciones.accion) opciones.accion(); };
  clearTimeout(toastTimer);
  if (opciones.ms !== 0) toastTimer = setTimeout(() => t.classList.remove('show'), opciones.ms || 3000);
}
function ocultarToast() { $('#toast').classList.remove('show'); }

// ── DATOS ───────────────────────────────────

function normalizarLibro(o) {
  const l = { ...LIBRO_VACIO, ...o };
  l.tengo = o.tengo === undefined || o.tengo === '' ? true : siNo(o.tengo);
  l.saga_buscada = siNo(l.saga_buscada);
  l.valoracion = Number(l.valoracion) || 0;
  for (const k of ['saga_num', 'pagina', 'paginas']) l[k] = l[k] === '' || l[k] == null ? '' : Number(l[k]) || '';
  return l;
}

function normalizarSaga(o) {
  let lista = o.libros;
  if (typeof lista === 'string') { try { lista = JSON.parse(lista); } catch (e) { lista = []; } }
  return {
    id: o.id, nombre: o.nombre || '', autor: o.autor || '', fuente: o.fuente || 'manual',
    wikidata: o.wikidata || '', actualizado: o.actualizado || '',
    libros: (lista || []).map(e => ({ titulo: e.titulo || '', num: e.num === '' || e.num == null ? '' : Number(e.num) }))
  };
}

function cargarLocal() {
  config = configGuardada();
  filtro = leerLS(LS.filtro, 'todos');
  if (!FILTROS[filtro]) filtro = 'todos';
  cargarDatos();
}

// Los datos del perfil activo (o los de "sin perfil")
function cargarDatos() {
  libros = leerLS(lsDatos('libros'), []).map(normalizarLibro);
  sagas  = leerLS(lsDatos('sagas'), []).map(normalizarSaga);
  cola   = leerLS(lsDatos('cola'), []);
  reto   = leerLS(lsDatos('reto'), {});
  repararNumerosSaga();
}

// La URL del código manda sobre la guardada. Las conexiones de antes de los
// perfiles ({ url, token }) se quedan solo con la URL.
function configGuardada() {
  const c = leerLS(LS.config, {});
  return { url: URL_SCRIPT || c.url || '', perfil: c.perfil || '', clave: c.clave || '' };
}

function guardarConfig() {
  guardarLS(LS.config, { url: config.url, perfil: config.perfil, clave: config.clave });
}

function guardarLocal() {
  cambiosVersion++;
  guardarLS(lsDatos('libros'), libros);
  guardarLS(lsDatos('sagas'), sagas);
}

function guardarLibro(l) {
  l.actualizado = ahora();
  const i = libros.findIndex(x => x.id === l.id);
  if (i >= 0) libros[i] = l; else libros.push(l);
  guardarLocal();
  encolar({ accion: 'guardarLibro', libro: l });
  renderTodo();
}

// Envía solo los campos que cambiaron: así un móvil con datos viejos no pisa el resto del libro.
// Lleva también la fila entera por si el Code.gs aún es el anterior (ver vaciarCola).
function guardarCampos(l, campos) {
  l.actualizado = ahora();
  const i = libros.findIndex(x => x.id === l.id);
  if (i >= 0) libros[i] = l; else libros.push(l);
  guardarLocal();
  const parche = { actualizado: l.actualizado };
  for (const c of campos) parche[c] = l[c];
  encolar({ accion: 'actualizarCampos', id: l.id, campos: parche, libro: { ...l } });
  renderTodo();
}

function borrarLibro(id) {
  libros = libros.filter(l => l.id !== id);
  guardarLocal();
  encolar({ accion: 'borrarLibro', id });
  renderTodo();
}

// Si era el último libro vinculado a su saga, pregunta si borrarla también.
// Se puede querer conservar (como lista de lo que falta) o no (libro añadido por error).
function borrarLibroYSaga(id) {
  const l = libroPorId(id);
  const s = sagaDe(l);
  const ultimo = s && !libros.some(x => x.id !== id && x.saga_id === s.id);
  borrarLibro(id);
  if (ultimo && confirm('«' + l.titulo + '» era tu único libro de la saga «' + s.nombre + '».\n\n' +
                        '¿Borrar también la saga? (Cancelar = mantenerla)')) {
    borrarSaga(s.id);
    toast('Libro y saga borrados');
  }
}

function guardarSaga(s) {
  s.actualizado = ahora();
  const i = sagas.findIndex(x => x.id === s.id);
  if (i >= 0) sagas[i] = s; else sagas.push(s);
  guardarLocal();
  encolar({ accion: 'guardarSaga', saga: s });
  renderTodo();
}

function borrarSaga(id) {
  sagas = sagas.filter(s => s.id !== id);
  libros.filter(l => l.saga_id === id).forEach(l => { l.saga_id = ''; l.saga_num = ''; guardarCampos(l, ['saga_id', 'saga_num']); });
  guardarLocal();
  encolar({ accion: 'borrarSaga', id });
  renderTodo();
}

const libroPorId = id => libros.find(l => l.id === id);
const sagaPorId  = id => sagas.find(s => s.id === id);
const sagaDe     = l => l && l.saga_id ? sagaPorId(l.saga_id) : null;

function guardarMeta(anio, meta) {
  reto[anio] = meta;
  guardarLS(lsDatos('reto'), reto);
  encolar({ accion: 'guardarReto', anio: String(anio), meta });
  renderTodo();
}

// ── SINCRONIZACIÓN CON GOOGLE SHEETS ────────

const conectado = () => !!(config.url && config.perfil && config.clave);
// Nombre para mostrar: el de la propiedad NOMBRE_ del Apps Script si lo hay
// (se guarda en mb_nombres); si no, el id con mayúscula
let nombres = leerLS(LS.nombres, {});
const nombrePerfil = id => !id ? '' : nombres[id] || id[0].toUpperCase() + id.slice(1);
function guardarNombres(nuevos) {
  nombres = nuevos;
  guardarLS(LS.nombres, nombres);
}

// ── RETOS DE TODOS ──────────────────────────
// Cuántos libros han leído los demás perfiles este año y su meta (solo eso).
// null = aún no se sabe; { ok:false } = Code.gs antiguo sin «retos».
let retosTodos = null, retosCargados = 0;

async function cargarRetosTodos(forzar) {
  if (!conectado() || !navigator.onLine) return;
  if (!forzar && Date.now() - retosCargados < 60000) return;
  retosCargados = Date.now();
  try {
    const r = await apiGet({ accion: 'retos', anio: String(new Date().getFullYear()) });
    retosTodos = r && r.ok ? r : { ok: false };
  } catch (e) {
    console.warn('Retos:', e.message);
    return;
  }
  pintarRetosTodos();
  renderAjustes();
}

const retoVisible = () => leerLS(lsDatos('visible'), true) !== false;

function cambiarVisible(visible) {
  guardarLS(lsDatos('visible'), visible);
  encolar({ accion: 'guardarVisible', visible });
  toast(visible ? 'Los demás verán cuántos libros llevas este año' : 'Tu reto ya no sale a los demás');
  retosCargados = 0;
}

function pintarRetosTodos() {
  const caja = $('#retosTodos');
  if (!caja) return;
  const anio = new Date().getFullYear();
  if (!conectado() || !retosTodos || !retosTodos.ok || String(retosTodos.anio) !== String(anio)) { caja.hidden = true; return; }
  // Lo mío, con lo que hay en el móvil (puede ir por delante de la hoja)
  const filas = retosTodos.retos.map(x => x.perfil === config.perfil
    ? { ...x, leidos: leidosDelAnio(libros, anio).length, meta: Number(reto[anio]) || 0, yo: true }
    : x);
  if (filas.length < 2) { caja.hidden = true; return; }
  filas.sort((a, b) => b.leidos - a.leidos || (a.nombre || a.perfil).localeCompare(b.nombre || b.perfil, 'es'));
  const yo = filas.find(x => x.yo);
  caja.hidden = false;
  caja.innerHTML = `
    <div class="titulo-seccion"><h2>Retos de ${anio}</h2><span>${filas.length} personas</span></div>
    <div class="reparto">
      ${filas.map(x => {
        const nombre = esc(x.nombre || nombrePerfil(x.perfil)) + (x.yo ? ' <small>' + t('tu') + '</small>' : '');
        if (!x.meta) return `<div class="fila-reparto"><span>${nombre}</span><b>${x.leidos === 1 ? '1 leído' : x.leidos + ' leídos'} · sin reto</b></div>`;
        const pct = Math.min(100, Math.round(x.leidos / x.meta * 100));
        return `<div class="fila-reparto"><span>${nombre}</span><b>${x.leidos} / ${x.meta}</b>
          <div class="barra${x.leidos >= x.meta ? ' completa' : ''}"><div style="width:${pct}%"></div></div></div>`;
      }).join('')}
    </div>
    <p class="sub">${yo && yo.oculto ? 'Tu reto está oculto: solo lo ves tú.' : 'Solo se comparte cuántos libros lleváis y la meta.'} Se cambia en Perfil y ajustes.</p>`;
}

async function apiGet(params, ms = 20000) {
  const q = new URLSearchParams({ ...params, perfil: config.perfil, clave: config.clave });
  const r = await (await fetchT(config.url + '?' + q, {}, ms)).json();
  if (r && r.error === 'clave') sesionCaducada();
  return r;
}

// Content-Type text/plain (el de por defecto): evita la petición CORS previa,
// que Apps Script no sabe contestar.
async function apiPost(payload) {
  const r = await (await fetchT(config.url, {
    method: 'POST', body: JSON.stringify({ ...payload, perfil: config.perfil, clave: config.clave })
  }, 30000)).json();
  if (r && r.error === 'clave') sesionCaducada();
  return r;
}

function encolar(payload) {
  if (!conectado()) return;
  cola.push(payload);
  guardarLS(lsDatos('cola'), cola);
  vaciarCola();
}

// Una subida completa va en trozos de 100 libros: cada envío cabe en el tiempo de espera.
// Las sagas van en el primero.
function trozosSubida(libros, sagas) {
  const out = [];
  for (let i = 0; i < libros.length; i += 100) out.push({ accion: 'subirTodo', libros: libros.slice(i, i + 100), sagas: [] });
  if (!out.length) out.push({ accion: 'subirTodo', libros: [], sagas: [] });
  out[0].sagas = sagas;
  return out;
}

// Tras un fallo no se reintenta en bucle: se espera un minuto (o se pulsa Sincronizar).
// Así una petición lenta no se multiplica con cada cambio o cada vez que vuelves a la app.
let reintentoEn = 0;
let temporizadorCola = null;

async function vaciarCola(forzar = false) {
  if (enviando || !conectado() || !navigator.onLine) { pintarSync(); return; }
  if (!forzar && Date.now() < reintentoEn) { pintarSync(); return; }
  enviando = true;
  pintarSync();
  try {
    while (cola.length) {
      const r = await apiPost(cola[0]);
      // Un Code.gs anterior al reto (o al interruptor de retos) responde "accion desconocida", y una meta rechazada
      // no se arregla reintentando: se descarta ese envío para no atascar la cola
      if (['guardarReto', 'guardarVisible'].includes(cola[0].accion) && r && !r.ok && r.error !== 'clave') {
        cola.shift();
        guardarLS(lsDatos('cola'), cola);
        continue;
      }
      // Code.gs anterior a actualizarCampos: se manda la fila entera, como antes
      if (cola[0].accion === 'actualizarCampos' && r && r.error === 'accion desconocida' && cola[0].libro) {
        cola[0] = { accion: 'guardarLibro', libro: cola[0].libro };
        guardarLS(lsDatos('cola'), cola);
        continue;
      }
      if (!r || !r.ok) throw new Error((r && r.error) || 'sin respuesta');
      cola.shift();
      guardarLS(lsDatos('cola'), cola);
    }
    config.error = '';
    reintentoEn = 0;
  } catch (e) {
    console.warn('Sincronización:', e.message);
    config.error = e.message;
    reintentoEn = Date.now() + 60000;
    clearTimeout(temporizadorCola);
    temporizadorCola = setTimeout(() => vaciarCola(), 60000);
  } finally {
    enviando = false;
    pintarSync();
  }
}

// Trae la hoja y reemplaza lo local. Solo si no quedan cambios sin enviar.
async function descargar(forzar = false) {
  if (!conectado() || !navigator.onLine) return;
  await vaciarCola(forzar);
  if (cola.length) return;
  const version = cambiosVersion;
  try {
    const r = await apiGet({ accion: 'todo' });
    if (!r.ok) throw new Error(r.error);
    // Si se tocó algo mientras se bajaba la hoja, esta copia ya está vieja: no se aplica
    if (version !== cambiosVersion || cola.length) { pintarSync(); return; }
    libros = r.libros.map(normalizarLibro);
    sagas  = r.sagas.map(normalizarSaga);
    repararNumerosSaga();
    if (typeof r.visible === 'boolean') guardarLS(lsDatos('visible'), r.visible);
    // Un Code.gs anterior a los nombres no manda "nombre": se deja el que hubiera
    if ('nombre' in r) {
      const n = { ...nombres };
      if (r.nombre) n[config.perfil] = r.nombre; else delete n[config.perfil];
      guardarNombres(n);
    }
    if (r.reto) { reto = r.reto; guardarLS(lsDatos('reto'), reto); }
    guardarLocal();
    config.error = '';
    renderTodo();
    cargarRetosTodos(true);
  } catch (e) {
    console.warn('Descarga:', e.message);
    config.error = e.message;
  }
  pintarSync();
}

// Une dos listas por id quedándose con la versión más reciente
function combinar(a, b) {
  const m = new Map();
  for (const x of [...a, ...b]) {
    const y = m.get(x.id);
    if (!y || String(x.actualizado) > String(y.actualizado)) m.set(x.id, x);
  }
  return [...m.values()];
}

// ── PERFILES ────────────────────────────────

async function cargarPerfiles() {
  const sel = $('#cfgPerfil');
  const url = config.url || $('#cfgUrl').value.trim();
  if (!url || conectado()) return;
  sel.innerHTML = '<option value="">Cargando…</option>';
  try {
    const r = await (await fetchT(url + '?accion=perfiles', {}, 20000)).json();
    if (!r.ok) throw new Error(r.error);
    if (r.nombres) guardarNombres(r.nombres);
    sel.innerHTML = r.perfiles.length
      ? `<option value="">${t('eligePerfil')}</option>` +
        r.perfiles.map(p => `<option value="${esc(p)}">${esc(nombrePerfil(p))}</option>`).join('')
      : `<option value="">${t('sinPerfiles')}</option>`;
  } catch (e) {
    sel.innerHTML = `<option value="">${t('noCargarPerfiles')}</option>`;
  }
}

const ERRORES_ENTRAR = new Proxy({}, { get: (_, k) => ({
  pin: t('pinIncorrecto'), perfil: t('perfilNoExiste'),
  bloqueado: idiomaActual() === 'en' ? 'too many attempts, wait 15 minutes' : 'demasiados intentos, espera 15 minutos'
})[k] });

async function entrarPerfil(perfil, pin) {
  const url = config.url || $('#cfgUrl').value.trim();
  if (!url || !perfil || !pin) { toast(t('eligePerfilPin')); return; }
  toast(t('entrando'), { ms: 0 });
  try {
    const q = new URLSearchParams({ accion: 'entrar', perfil, pin });
    const r = await (await fetchT(url + '?' + q, {}, 20000)).json();
    if (!r.ok) throw new Error(ERRORES_ENTRAR[r.error] || r.error);

    const sinPerfil = { libros, sagas };
    config = { url, perfil, clave: r.clave };
    cargarDatos();
    // Libros de antes de los perfiles (o de usar la app sin conectar):
    // se ofrecen al perfil que entra, y solo se pasan si se acepta
    const heredar = sinPerfil.libros.length > 0 &&
      confirm('Este móvil tiene ' + sinPerfil.libros.length + ' libros sin perfil. ¿Pasarlos a ' + nombrePerfil(perfil) + '?');
    if (heredar) {
      libros = combinar(libros, sinPerfil.libros);
      sagas  = combinar(sagas, sinPerfil.sagas);
    }

    // Lo que quedó pendiente de la última vez (un libro borrado, por ejemplo)
    // se envía antes: si no, al combinar volvería desde la hoja
    await vaciarCola();
    const t = await apiGet({ accion: 'todo' });
    if (!t.ok) throw new Error(t.error);
    // Al entrar se combina: no se pierde nada ni del móvil ni de la hoja
    libros = combinar(t.libros.map(normalizarLibro), libros);
    sagas  = combinar(t.sagas.map(normalizarSaga), sagas);
    if (t.reto) { reto = { ...reto, ...t.reto }; guardarLS(lsDatos('reto'), reto); }
    guardarLocal();
    guardarConfig();
    // Ya están guardados en el perfil: ahora sí se pueden quitar de "sin perfil"
    if (heredar) ['libros', 'sagas', 'cola'].forEach(k => localStorage.removeItem(lsDatos(k, '')));
    cola = trozosSubida(libros, sagas);
    guardarLS(lsDatos('cola'), cola);
    $('#cfgPin').value = '';
    await vaciarCola(true);
    toast(t('hola', { nombre: esc(nombrePerfil(perfil)), n: libros.length }));
  } catch (e) {
    config = configGuardada();
    cargarDatos();
    toast('❌ No se pudo entrar: ' + esc(e.message), { ms: 6000 });
  }
  renderTodo();
  renderAjustes();
}

// Los libros del perfil se quedan en el móvil (y en la hoja): al volver a
// entrar con el PIN se siguen viendo sin conexión.
function salirPerfil() {
  config = { url: URL_SCRIPT || config.url, perfil: '', clave: '' };
  retosTodos = null; retosCargados = 0;
  guardarConfig();
  cargarDatos();
  renderTodo();
  renderAjustes();
}

// El PIN ha cambiado en el servidor: la clave guardada ya no vale
function sesionCaducada() {
  if (!conectado()) return;
  salirPerfil();
  toast(t('sesionCaducada'), { ms: 6000 });
}

function pintarSync() {
  const el = $('#syncEstado');
  if (!el) return;
  let icono, txt = '', titulo;
  if (!conectado())          { icono = 'smartphone'; titulo = t('soloMovil'); }
  else if (enviando)         { icono = 'sync'; titulo = 'Enviando…'; }
  else if (cola.length)      { icono = 'cloud_off'; txt = cola.length; titulo = cola.length + ' cambios pendientes de enviar'; }
  else if (config.error)     { icono = 'warning'; titulo = 'Error: ' + config.error; }
  else                       { icono = 'cloud_done'; titulo = t('sincronizado', { nombre: nombrePerfil(config.perfil) }); }
  el.innerHTML = `<span class="ic">${icono}</span>${txt}`;
  el.title = titulo;
  el.classList.toggle('error', !!(conectado() && config.error));
  const info = $('#infoSync');
  if (info) info.innerHTML = `<span class="ic">${icono}</span>${esc(titulo)}`;
}

// ── BÚSQUEDA DE LIBROS ──────────────────────

const OL = 'https://openlibrary.org';

function limpiarIsbn(s) { return String(s || '').replace(/[^0-9Xx]/g, '').toUpperCase(); }

// Comprueba la cifra de control: pilla casi cualquier error al teclearlo a mano
function isbnValido(isbn) {
  if (/^\d{13}$/.test(isbn)) {
    const suma = [...isbn].reduce((t, c, i) => t + Number(c) * (i % 2 ? 3 : 1), 0);
    return suma % 10 === 0;
  }
  if (/^\d{9}[\dX]$/.test(isbn)) {
    const suma = [...isbn].reduce((t, c, i) => t + (c === 'X' ? 10 : Number(c)) * (10 - i), 0);
    return suma % 11 === 0;
  }
  return false;
}

// "Asesino de brujas" + "la bruja blanca" → "Asesino de brujas. La bruja blanca".
// Sin el subtítulo, los libros de algunas sagas se llaman todos igual.
function conSubtitulo(titulo, sub) {
  titulo = String(titulo || '').trim();
  sub = String(sub || '').trim();
  if (!sub || norm(titulo).includes(norm(sub))) return titulo;
  return titulo + '. ' + sub.charAt(0).toUpperCase() + sub.slice(1);
}

// Preferir ediciones del idioma elegido si una obra tiene varias
// (es: 978-84/979-13; en: 978-0/978-1). La lógica pura está en idioma.js.
function elegirIsbn(lista) {
  return elegirIsbnPorIdioma(lista, idiomaActual());
}

async function buscarPorIsbn(isbn) {
  isbn = limpiarIsbn(isbn);
  if (isbn.length !== 10 && isbn.length !== 13) { toast(t('isbnNoValido')); return; }
  $('#resultados').innerHTML = `<p class="cargando">${t('buscando')}</p>`;

  const [ed, bus] = await Promise.all([
    fetchT(`${OL}/isbn/${isbn}.json`).then(r => r.ok ? r.json() : null).catch(() => null),
    fetchT(`${OL}/search.json?isbn=${isbn}&fields=title,subtitle,author_name,cover_i,number_of_pages_median,first_publish_year&limit=1`)
      .then(r => r.json()).then(d => (d.docs || [])[0]).catch(() => null)
  ]);

  if (ed || bus) {
    const cover = ed && ed.covers && ed.covers[0] > 0 ? ed.covers[0] : bus && bus.cover_i;
    abrirPreview({
      isbn,
      titulo:    ed && ed.title ? conSubtitulo(ed.title, ed.subtitle) : bus && bus.title ? conSubtitulo(bus.title, bus.subtitle) : '',
      autor:     ((bus && bus.author_name) || []).join(', '),
      editorial: ((ed && ed.publishers) || [])[0] || '',
      paginas:   (ed && ed.number_of_pages) || (bus && bus.number_of_pages_median) || '',
      anio:      ((ed && ed.publish_date) || '').match(/\d{4}/)?.[0] || (bus && bus.first_publish_year) || '',
      portada:   cover ? `https://covers.openlibrary.org/b/id/${cover}-M.jpg` : ''
    });
    $('#resultados').innerHTML = '';
    return;
  }

  const gb = await googleBooks('isbn:' + isbn);
  $('#resultados').innerHTML = '';
  if (gb.length) { abrirPreview({ ...gb[0], isbn }); return; }
  const bn = await bne(isbn);
  if (bn) { abrirPreview({ ...bn, isbn }); return; }
  abrirPreview({ isbn }, t('noEncuentro'));
}

async function buscarPorTexto(q) {
  q = q.trim();
  if (!q) return;
  const cont = $('#resultados');
  cont.innerHTML = `<p class="cargando">${t('buscando')}</p>`;
  let lista = [];
  try {
    const d = await (await fetchT(`${OL}/search.json?` + new URLSearchParams({
      q, fields: 'title,subtitle,author_name,first_publish_year,cover_i,isbn,number_of_pages_median', limit: '20'
    }))).json();
    lista = (d.docs || []).map(x => ({
      titulo: conSubtitulo(x.title, x.subtitle), autor: (x.author_name || []).join(', '), anio: x.first_publish_year || '',
      paginas: x.number_of_pages_median || '', isbn: elegirIsbn(x.isbn),
      portada: x.cover_i ? `https://covers.openlibrary.org/b/id/${x.cover_i}-M.jpg` : ''
    }));
  } catch (e) { console.warn('Open Library:', e.message); }
  if (!lista.length) lista = await googleBooks(q);

  if (!lista.length) {
    cont.innerHTML = '<p class="vacio">Sin resultados. Prueba con otras palabras o <a href="#" data-manual>añádelo a mano</a>.</p>';
    return;
  }
  cont._datos = lista;
  cont.innerHTML = lista.map((x, i) => `
    <article class="libro" data-resultado="${i}">
      ${portadaHTML(x)}
      <div class="info">
        <h3>${esc(x.titulo)}</h3>
        <p>${esc(x.autor)}${x.anio ? ' · ' + esc(x.anio) : ''}</p>
      </div>
    </article>`).join('');
}

// Biblioteca Nacional de España, por la hoja: tiene casi todo lo editado en
// España, también los ISBN nuevos 979-13 que Open Library y Google Books no
// conocen. No trae portada. Un Code.gs antiguo contesta "accion desconocida".
async function bne(isbn) {
  if (!conectado()) return null;
  try {
    $('#resultados').innerHTML = `<p class="cargando">${t('buscandoBN')}</p>`;
    const r = await apiGet({ accion: 'bne', isbn }, 30000);
    return r && r.ok && r.libro && r.libro.titulo ? r.libro : null;
  } catch (e) {
    console.warn('BNE:', e.message);
    return null;
  } finally { $('#resultados').innerHTML = ''; }
}

// Google Books: por la hoja (con clave propia) si está conectada; si no, directo
// (sin clave la cuota compartida suele estar agotada, pero no cuesta intentarlo).
async function googleBooks(q) {
  try {
    let datos;
    if (conectado()) {
      const r = await apiGet({ accion: 'googleBooks', q });
      if (!r.ok) return [];
      datos = r.datos;
    } else {
      const r = await fetchT('https://www.googleapis.com/books/v1/volumes?maxResults=15&q=' + encodeURIComponent(q));
      if (!r.ok) return [];
      datos = await r.json();
    }
    return (datos.items || []).map(it => {
      const v = it.volumeInfo || {};
      const ids = (v.industryIdentifiers || []).map(x => x.identifier);
      return {
        titulo: conSubtitulo(v.title, v.subtitle), autor: (v.authors || []).join(', '),
        editorial: v.publisher || '', anio: (v.publishedDate || '').slice(0, 4), paginas: v.pageCount || '',
        isbn: elegirIsbn(ids),
        portada: ((v.imageLinks || {}).thumbnail || '').replace('http://', 'https://')
      };
    });
  } catch (e) {
    console.warn('Google Books:', e.message);
    return [];
  }
}

// ── ESCÁNER ─────────────────────────────────
// Chrome en Android trae BarcodeDetector. Safari (iPhone) no: ahí se carga, la
// primera vez que se escanea, una copia que lee los códigos con ZXing
// (barcode-detector, ~60 KB + 1 MB de WebAssembly; luego queda en caché).

const LECTOR_ZXING = 'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.2/dist/es/ponyfill.js';
let claseDetector = null;

async function obtenerDetector() {
  if (!claseDetector) {
    if ('BarcodeDetector' in window) {
      const formatos = await BarcodeDetector.getSupportedFormats().catch(() => []);
      if (formatos.includes('ean_13')) claseDetector = BarcodeDetector;
    }
    if (!claseDetector) claseDetector = (await import(LECTOR_ZXING)).BarcodeDetector;
  }
  return new claseDetector({ formats: ['ean_13'] });
}

async function iniciarEscaner() {
  if (escaner) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast('Este navegador no deja usar la cámara. Escribe el ISBN (los números bajo el código de barras).', { ms: 6000 });
    $('#inputIsbn').focus();
    return;
  }
  let detector;
  try {
    detector = await obtenerDetector();
  } catch (e) {
    console.warn('Lector de códigos:', e);
    toast('No se pudo cargar el lector de códigos. Comprueba la conexión o escribe el ISBN.', { ms: 6000 });
    $('#inputIsbn').focus();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const video = $('#video');
    video.srcObject = stream;
    await video.play();
    $('#escaner').hidden = false;
    const yo = escaner = { stream, timer: 0 };
    // Un fotograma cada vez: con ZXing leer uno puede tardar más de 250 ms
    const mirar = async () => {
      if (escaner !== yo) return;
      try {
        const codigos = await detector.detect(video);
        const isbn = codigos.map(c => c.rawValue).find(v => /^97[89]\d{10}$/.test(v));
        if (isbn && escaner === yo) {
          pararEscaner();
          if (navigator.vibrate) navigator.vibrate(80);
          $('#inputIsbn').value = isbn;
          buscarPorIsbn(isbn);
          return;
        }
      } catch (e) { /* fotograma sin código */ }
      if (escaner === yo) yo.timer = setTimeout(mirar, 250);
    };
    mirar();
  } catch (e) {
    toast('No se pudo abrir la cámara: ' + esc(e.message), { ms: 5000 });
  }
}

function pararEscaner() {
  if (!escaner) return;
  clearTimeout(escaner.timer);
  escaner.stream.getTracks().forEach(t => t.stop());
  escaner = null;
  $('#escaner').hidden = true;
}

// ── NAVEGACIÓN Y MODAL ──────────────────────

const NOMBRES_SECCION = {
  screenBiblioteca: 'biblioteca', screenAnadir: 'anadir', screenSagas: 'sagas',
  screenActividad: 'actividad', screenAjustes: 'perfilAjustes'
};

function irA(id) {
  if (id !== 'screenAnadir') pararEscaner();
  if (id === 'screenActividad') cargarRetosTodos();
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  document.querySelectorAll('nav.bottom button').forEach(b => b.classList.toggle('active', b.dataset.screen === id));
  $('#nombreSeccion').textContent = NOMBRES_SECCION[id] ? t(NOMBRES_SECCION[id]) : '';
  window.scrollTo(0, 0);
}

// El modal ocupa una entrada del historial: el botón "atrás" de Android lo cierra
function abrirModal(html) {
  $('#modalHoja').innerHTML = html;
  $('#modal').hidden = false;
  pausarCielo(true);
  $('#modalHoja').scrollTop = 0;
  if (!modalAbierto) { history.pushState({ modal: true }, ''); modalAbierto = true; }
}
function cerrarModal() { if (modalAbierto) history.back(); }
window.addEventListener('popstate', () => {
  if (modalAbierto) { modalAbierto = false; $('#modal').hidden = true; $('#modalHoja').innerHTML = ''; pausarCielo(false); }
});

const ic = (nombre, relleno) => `<span class="ic${relleno ? ' relleno' : ''}">${nombre}</span>`;

// ── RENDER: BIBLIOTECA ──────────────────────

function portadaHTML(l, clase) {
  const iniciales = esc(String(l.titulo || '?').replace(/^(el|la|los|las|the) /i, '').slice(0, 2).toUpperCase());
  return `<div class="portada ${clase || ''}" style="--h:${tono(l.titulo)}">
    <span>${iniciales}</span>
    ${l.portada ? `<img src="${esc(l.portada)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
  </div>`;
}

// 3 → "III". Los números con decimales (2.5) o grandes se dejan como están.
function romano(n) {
  n = Number(n);
  if (!Number.isInteger(n) || n < 1 || n > 39) return String(n);
  return 'X'.repeat(Math.floor(n / 10)) + ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][n % 10];
}

const estrellasTexto = v => '★'.repeat(v) + '☆'.repeat(5 - v);

function estadoLibro(l) {
  if (!l.tengo)     return { clase: 'deseo', texto: 'Lo quiero' };
  if (l.prestado_a) return { clase: 'prestado', texto: 'Prestado' };
  return { clase: l.lectura, texto: ESTADOS[l.lectura] };
}

function tarjetaLibro(l) {
  const s = sagaDe(l);
  const e = estadoLibro(l);
  const saga = s ? esc(s.nombre) + (l.saga_num !== '' ? ' · ' + esc(romano(l.saga_num)) : '') : '';
  const izq = l.prestado_a ? `${ic('local_library')}A ${esc(l.prestado_a)}`
            : !l.tengo      ? 'Aún no está en casa'
            : l.ubicacion   ? `${ic('shelves')}${esc(l.ubicacion)}` : '';
  const der = l.valoracion ? `<span class="estrellitas" aria-label="${l.valoracion} de 5 estrellas">${estrellasTexto(l.valoracion)}</span>`
            : l.lectura === 'leyendo' && l.pagina ? `Pág. ${esc(l.pagina)}`
            : l.paginas ? `${esc(l.paginas)} págs.` : esc(l.anio);
  return `<article class="libro" data-libro="${esc(l.id)}">
    ${portadaHTML(l)}
    <div class="info">
      <div class="arriba"><span class="saga-tag">${saga}</span><span class="estado e-${e.clase}">${e.texto}</span></div>
      <h3>${esc(l.titulo)}</h3>
      <p>${esc(l.autor)}</p>
      ${izq || der ? `<div class="pie"><span>${izq}</span><span>${der}</span></div>` : ''}
    </div>
  </article>`;
}

function porcentaje(l) {
  const p = Number(l.paginas), a = Number(l.pagina);
  return p && a ? Math.min(100, Math.round(a / p * 100)) : 0;
}

function tarjetaLeyendo(l) {
  const pct = porcentaje(l);
  const s = sagaDe(l);
  const ceja = s ? esc(s.nombre) + (l.saga_num !== '' ? ' · libro ' + esc(romano(l.saga_num)) : '') : 'Leyendo';
  return `<div class="leyendo-card">
    <div data-libro="${esc(l.id)}">${portadaHTML(l)}</div>
    <div class="cuerpo">
      <div data-libro="${esc(l.id)}">
        <div class="ceja">${ceja}</div>
        <h3>${esc(l.titulo)}</h3>
        <div class="autor">${esc(l.autor)}</div>
      </div>
      ${l.paginas ? `<div class="pags"><span>Pág. ${esc(l.pagina || 0)} de ${esc(l.paginas)}</span><span>${pct}%</span></div>
      <div class="barra"><div style="width:${pct}%"></div></div>` : ''}
      <div class="fila">
        <button class="btn secundario" data-sumar-paginas="${esc(l.id)}" data-n="10">+10 págs.</button>
        <button class="btn secundario" data-sumar-paginas="${esc(l.id)}" data-n="25">+25</button>
        <button class="btn" data-terminar="${esc(l.id)}">${ic('done_all')}Terminado</button>
      </div>
    </div>
  </div>`;
}

// Un libro en pausa: apagado, con lo que llevabas y un botón para volver a él
function tarjetaPausada(l) {
  const pct = porcentaje(l);
  return `<div class="pausada">
    <div class="apagado" data-libro="${esc(l.id)}">${portadaHTML(l)}</div>
    <div class="cuerpo">
      <div class="apagado" data-libro="${esc(l.id)}">
        <h3>${esc(l.titulo)}</h3>
        <div class="autor">${esc(l.autor)}</div>
        ${l.paginas ? `<div class="pags"><span>Pág. ${esc(l.pagina || 0)} de ${esc(l.paginas)}</span><span>${pct}%</span></div>
        <div class="barra"><div style="width:${pct}%"></div></div>` : ''}
      </div>
      <button class="btn secundario reanudar" data-reanudar="${esc(l.id)}">${ic('play_arrow')}Reanudar</button>
    </div>
  </div>`;
}

function renderBiblioteca() {
  const q = norm($('#buscador').value);
  const orden = { leyendo: 0, pendiente: 1, leido: 2, abandonado: 3 };
  // Las ediciones especiales (coleccionista…) van en su apartado, no en la estantería
  const lista = libros
    .filter(l => !l.edicion)
    .filter(FILTROS[filtro])
    .filter(l => filtro !== 'valorados' || !filtroEstrellas || l.valoracion === filtroEstrellas)
    .filter(l => !q || norm([l.titulo, l.autor, l.ubicacion, (sagaDe(l) || {}).nombre].join(' ')).includes(q))
    .sort((a, b) => (filtro === 'valorados' ? b.valoracion - a.valoracion : orden[a.lectura] - orden[b.lectura]) ||
                    String(b.actualizado).localeCompare(String(a.actualizado)));

  // Chips con contador
  const nombres = { todos: t('todos'), leyendo: t('leyendo'), pendiente: t('porLeer'), leido: t('leidos'), deseado: t('deseos'), prestado: t('prestados'), valorados: t('valorados') };
  $('#chips').innerHTML = Object.keys(FILTROS).map(k =>
    `<button data-filtro="${k}" class="${k === filtro ? 'active' : ''}">${nombres[k]}<span class="n">${libros.filter(FILTROS[k]).length}</span></button>`).join('');

  // Dentro de "Valorados": una fila solo con estrellas para quedarse con una puntuación
  $('#chipsEstrellas').hidden = filtro !== 'valorados';
  $('#chipsEstrellas').innerHTML = filtro !== 'valorados' ? '' : [5, 4, 3, 2, 1].map(n =>
    `<button data-estrellas="${n}" class="${n === filtroEstrellas ? 'active' : ''}" aria-label="${n === 1 ? t('estrella') : t('estrellas', { n })}" aria-pressed="${n === filtroEstrellas}">
      <span class="estrellitas">${'★'.repeat(n)}</span><span class="n">${libros.filter(l => l.valoracion === n).length}</span></button>`).join('');

  // Resumen: cifras, sagas con huecos y lo que estoy leyendo
  let panel = '';
  if (libros.length) {
    const tengo = libros.filter(l => l.tengo).length;
    const leyendo = libros.filter(l => l.lectura === 'leyendo');
    const leidos = libros.filter(l => l.lectura === 'leido').length;
    const esteAnio = leidosDelAnio(libros, new Date().getFullYear()).length;
    panel += `<div class="metricas">
      <div class="metrica"><div class="et">${t('registrados')}</div><div class="num">${libros.length}</div><div class="sub">${t('enTotal')}</div></div>
      <div class="metrica"><div class="et">${t('enCasa')}</div><div class="num">${tengo}</div><div class="sub">${tengo === 1 ? t('libro') : t('libros')}</div></div>
      <div class="metrica activa"><div class="et">● ${t('leyendo')}</div><div class="num">${leyendo.length}</div><div class="sub">${t('ahora')}</div></div>
      <div class="metrica"><div class="et">${t('leidos')}</div><div class="num">${leidos}</div><div class="sub">${t('esteAnio', { n: esteAnio })}</div></div>
    </div>`;

    const conHuecos = sagas.map(s => ({ s, p: progresoSaga(s) })).filter(x => x.p.faltanTener > 0);
    if (conHuecos.length) {
      const total = conHuecos.reduce((n, x) => n + x.p.faltanTener, 0);
      const nombresSagas = conHuecos.map(x => x.s.nombre);
      panel += `<button class="alerta-sagas" data-ir="screenSagas" data-filtro-sagas="faltan">
        <span class="cuadro">${ic('bookmark_border')}</span>
        <span class="txt">
          <strong>${total === 1 ? t('teFalta1') : t('teFaltan', { n: total })}</strong>
          <span class="detalle-alerta">${t('sagasAMedias', { nombres: esc(nombresSagas.slice(0, 2).join(', ')) })}${nombresSagas.length > 2 ? t('yMas', { n: nombresSagas.length - 2 }) : ''}</span>
        </span>
        ${ic('arrow_forward')}
      </button>`;
    }

    if (leyendo.length && filtro === 'todos' && !q) {
      panel += `<div class="titulo-seccion"><h2>${t('leyendoAhora')}</h2>${leyendo.length > 1 ? `<span>${leyendo.length} ${t('libros')}</span>` : ''}</div>`;
      panel += leyendo.map(tarjetaLeyendo).join('');
    }

    const pausados = libros.filter(l => l.lectura === 'abandonado');
    if (pausados.length && filtro === 'todos' && !q) {
      panel += `<div class="titulo-seccion"><h2>${t('enPausa')}</h2><span>${pausados.length === 1 ? '1 ' + t('libro') : pausados.length + ' ' + t('libros')}</span></div>`;
      panel += pausados.map(tarjetaPausada).join('');
    }

    const ediciones = libros.filter(l => l.edicion).sort((a, b) => String(a.titulo).localeCompare(String(b.titulo), 'es'));
    if (ediciones.length && filtro === 'todos' && !q) {
      panel += `<div class="titulo-seccion"><h2>${t('edicionesEspeciales')}</h2><span>${ediciones.length === 1 ? '1 ' + t('libro') : ediciones.length + ' ' + t('libros')}</span></div>`;
      panel += ediciones.map(tarjetaLibro).join('');
    }
  }
  $('#panelResumen').innerHTML = panel;
  $('#panelResumen').hidden = !panel;
  $('#tituloEstanteria').innerHTML = libros.length ? `<h2>${t('miEstanteria')}</h2><span>${t('deTotal', { n: lista.length, total: libros.length })}</span>` : '';
  $('#tituloEstanteria').hidden = !libros.length;

  $('#listaLibros').innerHTML = lista.length ? lista.map(tarjetaLibro).join('') :
    libros.length ? `<p class="vacio">${t('nadaFiltro')}</p>` :
    `<div class="bienvenida">
       ${ic('auto_stories')}
       <h2>${t('vaciaTitulo')}</h2>
       <p>${t('vaciaSub')}</p>
       <button class="btn" data-ir="screenAnadir">${ic('library_add')}${t('primerLibro')}</button>
     </div>`;
}

// ── RENDER: DETALLE DE UN LIBRO ─────────────

function ubicacionesConocidas() {
  const cuenta = {};
  libros.forEach(l => { if (l.ubicacion) cuenta[l.ubicacion] = (cuenta[l.ubicacion] || 0) + 1; });
  return Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a]).slice(0, 8);
}

function chipsUbicacion(actual, atributo) {
  return ubicacionesConocidas().map(u =>
    `<button ${atributo}="${esc(u)}" class="${u === actual ? 'active' : ''}">${esc(u)}</button>`).join('');
}

const ICONOS = { leido: 'check_circle', leyendo: 'auto_stories', tengo: 'menu_book', deseado: 'favorite', falta: 'bookmark_border' };
const TEXTOS = new Proxy({}, { get: (_, k) => ({ leido: t('leido'), leyendo: t('leyendo'), tengo: t('enCasa'), deseado: t('enDeseos'), falta: t('teFalta') })[k] });

// "Harry Potter y la cámara secreta" dentro de la saga Harry Potter → "La cámara secreta"
function tituloCorto(titulo, saga) {
  const t = String(titulo);
  // Prefijo literal (no normalizado): con artículos o tildes distintas el corte caería mal
  if (!t.toLowerCase().startsWith(String(saga).toLowerCase()) || t.length === saga.length) return t;
  const resto = t.slice(saga.length).replace(/^[\s.:,\-–—]*(y\s+)?/i, '');
  return resto ? resto.charAt(0).toUpperCase() + resto.slice(1) : t;
}

function estantesSaga(s, actualId) {
  return `<div class="estantes">${progresoSaga(s).filas.map(f => {
    const actual = f.libro && f.libro.id === actualId;
    return `<div class="estante ${f.estado}${actual ? ' actual' : ''}" title="${esc(f.titulo)}">
      ${ic(ICONOS[f.estado], f.estado === 'leido')}
      <span class="t">${f.num !== '' ? esc(f.num) + '. ' : ''}${esc(tituloCorto(f.titulo, s.nombre))}</span>
      <span class="e">${actual ? t('este') : TEXTOS[f.estado]}</span>
    </div>`;
  }).join('')}</div>`;
}

function abrirDetalle(id) {
  const l = libroPorId(id);
  if (!l) return;
  const s = sagaDe(l);
  const pct = porcentaje(l);

  let bloqueSaga;
  if (s) {
    const p = progresoSaga(s);
    bloqueSaga = `<div class="bloque caja-saga" data-abrir-saga="${esc(s.id)}">
      <div class="cab-bloque"><span>${ic('collections_bookmark')}Saga</span><span>${l.saga_num !== '' ? 'Libro ' + esc(l.saga_num) + ' de ' + p.total : p.total + ' libros'}</span></div>
      <h3>${esc(s.nombre)}</h3>
      <p class="meta">${textoFaltan(p).replace(/^./, c => c.toUpperCase())}</p>
      ${estantesSaga(s, l.id)}
    </div>`;
  } else {
    bloqueSaga = `<button class="btn secundario" data-buscar-saga="${esc(l.id)}">${ic('travel_explore')}¿Es parte de una saga?</button>`;
  }

  // En pausa se sigue viendo por dónde ibas, apagado y con «Reanudar» en vez de los botones de páginas
  const pausado = l.lectura === 'abandonado';
  const bloqueProgreso = l.lectura === 'leyendo' || pausado ? `
    <div class="bloque${pausado ? ' pausado' : ''}">
      <div class="cab-bloque"><span>${ic(pausado ? 'pause' : 'menu_book')}${pausado ? 'En pausa' : 'Progreso'}</span><span>${pct ? pct + '%' : ''}</span></div>
      ${l.paginas ? `<div class="barra"><div style="width:${pct}%"></div></div>` : ''}
      <div class="progreso-lectura">
        <div class="fila"><span>Página <strong>${esc(l.pagina || 0)}</strong>${l.paginas ? ' de ' + esc(l.paginas) : ''}</span>
        ${l.paginas && l.pagina ? `<span>Faltan ${Math.max(0, l.paginas - l.pagina)} págs.</span>` : ''}</div>
        ${pausado ? `<button class="btn reanudar" data-reanudar="${esc(l.id)}">${ic('play_arrow')}Reanudar</button>` : `
        <div class="pasos">
          <button data-sumar-paginas="${esc(l.id)}" data-n="10">+10</button>
          <button data-sumar-paginas="${esc(l.id)}" data-n="25">+25</button>
          <input type="number" inputmode="numeric" data-campo="pagina" value="${esc(l.pagina)}" placeholder="Página" aria-label="Página actual">
        </div>`}
      </div>
    </div>` : '';

  abrirModal(`
    <div class="detalle" data-id="${esc(l.id)}">
      <div class="cabecera">
        ${portadaHTML(l, 'grande')}
        <div>
          <h2>${esc(l.titulo)}</h2>
          <p class="autor">${esc(l.autor)}</p>
          <p class="meta">${[l.editorial, l.anio, l.paginas ? l.paginas + ' págs.' : ''].filter(Boolean).map(esc).join(' · ')}</p>
          <div class="estrellas" data-campo="valoracion">
            ${[1, 2, 3, 4, 5].map(n => `<button data-valor="${n}" class="${l.valoracion >= n ? 'on' : ''}" aria-label="${n} estrellas">★</button>`).join('')}
          </div>
          ${l.valoracion ? '<button class="btn-link" data-quitar-valoracion>Quitar valoración</button>' : ''}
        </div>
      </div>

      <div class="foto-lomo">
        <img id="fotoLomoFicha" alt="Foto del lomo" hidden>
        <button class="btn secundario" data-foto-lomo="${esc(l.id)}">${ic('photo_camera')}Foto del lomo</button>
        <button class="btn-link" data-quitar-foto="${esc(l.id)}" hidden>Quitar foto</button>
      </div>

      <div class="segmentado" data-campo="tengo">
        <button data-valor="true"  class="${l.tengo ? 'active' : ''}">${ic('menu_book')}Lo tengo</button>
        <button data-valor="false" class="${!l.tengo ? 'active' : ''}">${ic('favorite')}Lo quiero</button>
      </div>

      <div class="segmentado" data-campo="lectura">
        ${Object.entries(ESTADOS).map(([k, v]) => `<button data-valor="${k}" class="${l.lectura === k ? 'active' : ''}">${v}</button>`).join('')}
      </div>

      ${bloqueProgreso}
      ${bloqueSaga}

      <div class="bloque">
        <div class="cab-bloque"><span>${ic('shelves')}En casa</span></div>
        <label>Ubicación <input data-campo="ubicacion" value="${esc(l.ubicacion)}" placeholder="Ej. Salón, balda 3"></label>
        <div class="chips-ubicacion">${chipsUbicacion(l.ubicacion, 'data-poner-ubicacion')}</div>
        <label>Prestado a <input data-campo="prestado_a" value="${esc(l.prestado_a)}" placeholder="Nadie"></label>
        <label>Notas <textarea data-campo="notas" rows="3" placeholder="Regalo, edición firmada, lo que quieras recordar…">${esc(l.notas)}</textarea></label>
      </div>

      <details>
        <summary>Editar datos del libro</summary>
        <label>Título <input data-campo="titulo" value="${esc(l.titulo)}"></label>
        <label>Edición <input data-campo="edicion" value="${esc(l.edicion)}" placeholder="Ej. Coleccionista (vacío = edición normal)"></label>
        <label>Autor <input data-campo="autor" value="${esc(l.autor)}"></label>
        <label>Nº en la saga <input data-campo="saga_num" type="number" min="0" step="0.5" value="${esc(l.saga_num)}"></label>
        <label>Páginas <input data-campo="paginas" type="number" value="${esc(l.paginas)}"></label>
        <label>Portada (URL) <input data-campo="portada" value="${esc(l.portada)}"></label>
        <label>ISBN <input data-campo="isbn" inputmode="numeric" autocomplete="off" value="${esc(l.isbn)}"></label>
      </details>

      <div class="acciones">
        <button class="btn peligro" data-borrar-libro="${esc(l.id)}">${ic('delete')}Borrar</button>
        <button class="btn" data-cerrar>Hecho</button>
      </div>
    </div>`);
  cargarFotoFicha(l.id);
}

function cambiarCampo(id, campo, valor) {
  const l = libroPorId(id);
  if (!l) return;
  const antes = l.lectura;
  if (campo === 'tengo') valor = valor === 'true';
  // Tocar una estrella fija esa valoración; quitarla es solo con el botón "Quitar valoración"
  if (campo === 'valoracion') valor = Number(valor) || 0;
  if (['saga_num', 'pagina', 'paginas'].includes(campo)) valor = valor === '' ? '' : Number(valor);
  if (campo === 'isbn') {
    valor = limpiarIsbn(valor);
    if (valor && !isbnValido(valor)) {
      toast(t('isbnRevisa'));
      if (modalAbierto) abrirDetalle(id);   // vuelve a poner el que había
      return;
    }
  }
  l[campo] = valor;
  const campos = [campo];
  if (campo === 'lectura' && valor === 'leido') {
    if (!l.fin) l.fin = ahora().slice(0, 10);
    campos.push('fin');
    if (l.paginas) { l.pagina = l.paginas; campos.push('pagina'); }
  }
  guardarCampos(l, campos);

  if (['tengo', 'lectura', 'valoracion', 'pagina', 'ubicacion'].includes(campo) && modalAbierto) abrirDetalle(id);
  // Al empezar o terminar un libro: avisar de la saga (o buscarla)
  if (campo === 'lectura' && valor !== antes && (valor === 'leyendo' || valor === 'leido')) avisarSaga(l, true);
}

function sumarPaginas(id, n) {
  const l = libroPorId(id);
  if (!l) return;
  let p = (Number(l.pagina) || 0) + n;
  if (l.paginas) p = Math.min(p, Number(l.paginas));
  l.pagina = p;
  guardarCampos(l, ['pagina']);
  if (modalAbierto) abrirDetalle(id);
  if (l.paginas && p >= l.paginas) toast(t('terminadoToca'), { ms: 6000, accion: () => cambiarCampo(id, 'lectura', 'leido') });
}

// ── SAGAS ───────────────────────────────────

// El libro de una fila de la saga: por número y, si no, por título. Si hay
// varios con el mismo número (datos de antes del arreglo), el que encaje por título.
function libroDeEntrada(s, e) {
  const encaja = l => mejorEntrada(s.libros, l.titulo, s.nombre) === e;
  const mismoNum = libros.filter(l => !l.edicion && l.saga_id === s.id && l.saga_num !== '' && Number(l.saga_num) === Number(e.num));
  // Por título solo los que aún no tienen número en esta saga: uno que ya es
  // el 1 no puede aparecer también en la fila 3
  return (mismoNum.length > 1 && mismoNum.find(encaja)) || mismoNum[0] ||
         libros.find(l => !l.edicion && (!l.saga_id || (l.saga_id === s.id && l.saga_num === '')) && encaja(l));
}

// Libros de una misma saga con el mismo número: antes, en sagas cuyo nombre va
// dentro de todos los títulos (Asesino de brujas), todos acababan con el del
// primero. Se recoloca cada uno en su número si ese número está libre.
function repararNumerosSaga() {
  let cambios = false;
  for (const s of sagas) {
    const suyos = libros.filter(l => l.saga_id === s.id && l.saga_num !== '');
    for (const l of suyos) {
      if (suyos.filter(x => Number(x.saga_num) === Number(l.saga_num)).length < 2) continue;
      const e = mejorEntrada(s.libros, l.titulo, s.nombre);
      if (!e || e.num === '' || Number(e.num) === Number(l.saga_num)) continue;
      if (suyos.some(x => x !== l && Number(x.saga_num) === Number(e.num))) continue;
      l.saga_num = Number(e.num);
      l.actualizado = ahora();
      encolar({ accion: 'guardarLibro', libro: l });
      cambios = true;
    }
  }
  if (cambios) guardarLocal();
}

function progresoSaga(s) {
  const filas = [...s.libros].sort((a, b) => (a.num === '' ? 999 : a.num) - (b.num === '' ? 999 : b.num))
    .map(e => {
      const l = libroDeEntrada(s, e);
      const estado = !l ? 'falta' : l.lectura === 'leido' ? 'leido' : l.lectura === 'leyendo' ? 'leyendo' : l.tengo ? 'tengo' : 'deseado';
      return { ...e, libro: l, estado };
    });
  const leidos = filas.filter(f => f.estado === 'leido').length;
  const tienes = filas.filter(f => f.libro && f.libro.tengo).length;
  return { filas, total: filas.length, leidos, tienes, faltanLeer: filas.length - leidos, faltanTener: filas.length - tienes };
}

function textoFaltan(p) {
  if (p.faltanLeer === 0) return '¡saga terminada! 🎉';
  // Si estás leyendo uno, lo natural es contar lo que queda después de ese
  const leyendo = p.filas.filter(f => f.estado === 'leyendo').length;
  const quedan = p.faltanLeer - leyendo;
  let t;
  if (leyendo && quedan === 0) t = 'es el último que te queda';
  else if (leyendo)           t = `después de este, te ${quedan === 1 ? 'queda 1 más' : 'quedan ' + quedan + ' más'}`;
  else                        t = `te ${p.faltanLeer === 1 ? 'falta 1' : 'faltan ' + p.faltanLeer} por leer`;
  if (p.faltanTener) t += ` (${p.faltanTener === 1 ? '1 no lo tienes' : p.faltanTener + ' no los tienes'})`;
  return t;
}

function barra(p) {
  const pct = p.total ? Math.round(p.leidos / p.total * 100) : 0;
  return `<div class="barra${pct === 100 ? ' completa' : ''}"><div style="width:${pct}%"></div></div>`;
}

// El aviso central de la app: "tienes el 1 de Harry Potter → te faltan 6"
function avisarSaga(l, buscarSiNo) {
  const s = sagaDe(l);
  if (s) {
    const p = progresoSaga(s);
    const pos = l.saga_num !== '' ? `libro ${l.saga_num} de ${p.total}` : `${p.total} libros`;
    toast(`📚 <b>${esc(s.nombre)}</b>: ${pos}. ${textoFaltan(p).replace(/^./, c => c.toUpperCase())}.<small>Toca para ver la saga</small>`,
      { ms: 8000, accion: () => abrirSaga(s.id) });
  } else if (buscarSiNo && !l.saga_buscada) {
    comprobarSaga(l, false);
  }
}

function vincular(l, s, num) {
  l.saga_id = s.id;
  l.saga_num = num === '' || num == null ? '' : Number(num);
}

async function comprobarSaga(l, manual) {
  // 1. ¿Encaja en una saga que ya tengo guardada?
  for (const s of sagas) {
    const e = mejorEntrada(s.libros, l.titulo, s.nombre);
    if (e) {
      vincular(l, s, e.num);
      guardarCampos(l, ['saga_id', 'saga_num']);
      avisarSaga(l, false);
      if (manual) abrirDetalle(l.id);
      return;
    }
  }

  // 2. Buscar fuera
  toast('🔍 Buscando si «' + esc(l.titulo) + '» es parte de una saga…', { ms: 0 });
  let propuesta = null;
  try { propuesta = await descubrirSaga(l); } catch (e) { console.warn(e); }
  l.saga_buscada = true;
  guardarCampos(l, ['saga_buscada']);

  if (propuesta) {
    ocultarToast();
    abrirEditorSaga(propuesta, l);
  } else if (manual) {
    toast(t('noSaga'), {
      ms: 6000, accion: () => abrirEditorSaga({ nombre: '', autor: l.autor, fuente: 'manual', libros: [{ titulo: l.titulo, num: 1, incluir: true }] }, l)
    });
  } else {
    ocultarToast();
  }
}

// Editor de saga: sirve para revisar una propuesta, crear una a mano o editar una guardada
function abrirEditorSaga(saga, libro) {
  const esPropuesta = !saga.id && saga.fuente !== 'manual';
  const avisos = {
    wikidata:    'Lista sacada de Wikidata. Los desmarcados son extras (precuelas, obras de teatro…): márcalos si quieres contarlos.',
    openlibrary: 'Lista aproximada de Open Library: desmarca lo que no sea de la saga y corrige el orden si hace falta.',
    manual:      'Escribe los libros de la saga en orden.'
  };
  const marcado = libro ? saga.libros.indexOf(mejorEntrada(saga.libros, libro.titulo, saga.nombre)) : -1;

  const fila = (e, i) => `
    <div class="fila-ed">
      <input type="checkbox" class="inc" ${e.incluir !== false ? 'checked' : ''} aria-label="Incluir">
      <input type="number" class="num" value="${esc(e.num)}" min="0" step="0.5" aria-label="Número">
      <input class="tit" value="${esc(e.titulo)}" placeholder="Título">
      ${libro ? `<label class="este" title="Este es el libro que tengo"><input type="radio" name="este" ${i === marcado ? 'checked' : ''}>es este</label>` : ''}
    </div>`;

  abrirModal(`
    <div class="editor-saga">
      <h2>${esPropuesta ? '📚 ¡Hay más libros!' : saga.id ? 'Editar saga' : 'Nueva saga'}</h2>
      ${esPropuesta && libro ? `<p>«${esc(libro.titulo)}» parece parte de <b>${esc(saga.nombre)}</b>, con ${saga.libros.filter(e => e.incluir !== false).length} libros.</p>` : ''}
      <p class="sub">${avisos[saga.fuente] || avisos.manual}</p>
      <label>Nombre de la saga <input id="edNombre" value="${esc(saga.nombre)}"></label>
      <label>Autor <input id="edAutor" value="${esc(saga.autor)}"></label>
      <div id="edFilas">${saga.libros.map(fila).join('')}</div>
      <button class="btn-link" id="edAnadirFila">+ Añadir un libro</button>
      <div class="acciones">
        ${saga.id ? `<button class="btn peligro" data-borrar-saga="${esc(saga.id)}">${ic('delete')}Borrar</button>` : ''}
        <button class="btn secundario" data-cerrar>${esPropuesta ? 'No es una saga' : 'Cancelar'}</button>
        <button class="btn" id="edGuardar">Guardar saga</button>
      </div>
    </div>`);

  $('#edAnadirFila').onclick = () => {
    const nums = [...document.querySelectorAll('#edFilas .num')].map(x => Number(x.value) || 0);
    $('#edFilas').insertAdjacentHTML('beforeend', fila({ titulo: '', num: (Math.max(0, ...nums) + 1), incluir: true }, -1));
    $('#edFilas .fila-ed:last-child .tit').focus();
  };

  $('#edGuardar').onclick = () => {
    const nombre = $('#edNombre').value.trim();
    if (!nombre) { toast('Ponle un nombre a la saga'); return; }
    let numEste = null;
    const lista = [];
    document.querySelectorAll('#edFilas .fila-ed').forEach(f => {
      const titulo = f.querySelector('.tit').value.trim();
      const num = f.querySelector('.num').value === '' ? '' : Number(f.querySelector('.num').value);
      const radio = f.querySelector('input[name=este]');
      if (radio && radio.checked) numEste = num;
      if (titulo && f.querySelector('.inc').checked) lista.push({ titulo, num });
    });
    if (lista.length < 1) { toast('La saga necesita al menos un libro'); return; }
    lista.sort((a, b) => (a.num === '' ? 999 : a.num) - (b.num === '' ? 999 : b.num));

    const s = normalizarSaga({
      id: saga.id || uid(), nombre, autor: $('#edAutor').value.trim(),
      fuente: saga.fuente || 'manual', wikidata: saga.wikidata || '', libros: lista
    });
    guardarSaga(s);

    if (libro && numEste !== null) { vincular(libro, s, numEste); guardarCampos(libro, ['saga_id', 'saga_num']); }
    // Enlazar otros libros que ya tuviera de esta saga
    libros.filter(l => !l.saga_id).forEach(l => {
      const e = mejorEntrada(s.libros, l.titulo, s.nombre);
      if (e) { vincular(l, s, e.num); guardarCampos(l, ['saga_id', 'saga_num']); }
    });

    cerrarModal();
    if (libro && libro.saga_id === s.id) setTimeout(() => avisarSaga(libro, false), 300);
    else toast(t('sagaGuardada'));
  };
}

const FILTROS_SAGA = {
  todas:     { nombre: 'Todas',     f: () => true },
  faltan:    { nombre: 'Te faltan', f: p => p.faltanTener > 0 },
  completas: { nombre: 'Completas', f: p => p.faltanTener === 0 }
};
let filtroSagas = 'todas';

// Un tomo en la fila de la saga: su portada, o un hueco si te falta
function tomoHTML(s, f, i) {
  const n = f.num !== '' ? 'Tomo ' + esc(romano(f.num)) : 'Tomo';
  const titulo = esc(tituloCorto(f.titulo, s.nombre));
  if (!f.libro) {
    return `<div class="tomo falta">
      <div class="hueco" aria-hidden="true">${f.num !== '' ? esc(romano(f.num)) : '?'}</div>
      <small>${n}</small><span>${titulo}</span>
      <button class="quiero" data-quiero-tomo="${esc(s.id)}" data-indice="${i}" aria-label="Añadir «${esc(f.titulo)}» a Lo quiero">+ Lo quiero</button>
    </div>`;
  }
  return `<div class="tomo ${f.estado}" data-libro="${esc(f.libro.id)}">
    ${portadaHTML(f.libro, 'mini')}
    <small>${n} · ${TEXTOS[f.estado]}</small><span>${titulo}</span>
  </div>`;
}

function renderSagas() {
  const cont = $('#listaSagas');
  const todas = sagas.map(s => ({ s, p: progresoSaga(s) }));
  const completas = todas.filter(x => x.p.faltanTener === 0).length;

  // Libros que no pertenecen a ninguna saga: apartado propio al final de la pantalla
  const sueltos = libros.filter(l => !sagaDe(l) && !l.edicion).sort((a, b) => String(a.titulo).localeCompare(String(b.titulo), 'es'));
  const bloqueSueltos = sueltos.length ? `<section class="sueltos">
      <div class="ceja">Sueltos · ${sueltos.length === 1 ? '1 libro' : sueltos.length + ' libros'}</div>
      ${sueltos.map(tarjetaLibro).join('')}
    </section>` : '';

  $('#resumenSagas').innerHTML = sagas.length ? `<div class="resumen-sagas">
      <span class="cuadro">${ic('collections_bookmark')}</span>
      <div>
        <strong>${sagas.length === 1 ? '1 saga en marcha' : sagas.length + ' sagas en marcha'}</strong>
        <span>${completas} ${completas === 1 ? 'completa' : 'completas'} · ${sagas.length - completas} con tomos por reunir</span>
      </div>
    </div>` : '';

  $('#chipsSagas').innerHTML = sagas.length ? Object.entries(FILTROS_SAGA).map(([k, v]) =>
    `<button data-filtro-saga="${k}" class="${k === filtroSagas ? 'active' : ''}">${v.nombre}<span class="n">${todas.filter(x => v.f(x.p)).length}</span></button>`).join('')
    + `<button data-nueva-saga>${ic('add')}Nueva</button>` : '';

  if (!sagas.length) {
    cont.innerHTML = `<div class="bienvenida">
      ${ic('collections_bookmark')}
      <h2>Aún no hay sagas</h2>
      <p>Se crean solas cuando añades un libro que forma parte de una. También puedes crear una a mano.</p>
      <button class="btn" data-nueva-saga>${ic('add')}Crear una saga a mano</button>
    </div>${bloqueSueltos}`;
    return;
  }
  const lista = todas.filter(x => FILTROS_SAGA[filtroSagas].f(x.p))
    .sort((a, b) => (a.p.faltanTener === 0) - (b.p.faltanTener === 0) || a.s.nombre.localeCompare(b.s.nombre));
  cont.innerHTML = (lista.length ? lista.map(({ s, p }) => {
    const pct = p.total ? Math.round(p.tienes / p.total * 100) : 0;
    return `<article class="saga" data-abrir-saga="${esc(s.id)}">
      <div class="cab">
        <div>
          <div class="ceja">Saga · ${p.total === 1 ? '1 tomo' : p.total + ' tomos'}</div>
          <h3>${esc(s.nombre)}</h3>
          <p class="autor">${esc(s.autor)}</p>
        </div>
        ${p.faltanTener ? `<span class="etiqueta-saga falta">${p.faltanTener === 1 ? 'Falta 1' : 'Faltan ' + p.faltanTener}</span>`
                        : `<span class="etiqueta-saga completa">${ic('task_alt')}Completa</span>`}
      </div>
      <div class="barra${pct === 100 ? ' completa' : ''}"><div style="width:${pct}%"></div></div>
      <div class="cifras"><span>${p.tienes} de ${p.total} en casa · ${p.leidos} ${p.leidos === 1 ? 'leído' : 'leídos'}</span><span class="pct">${pct}%</span></div>
      <div class="tomos">${p.filas.map((f, i) => tomoHTML(s, f, i)).join('')}</div>
    </article>`;
  }).join('') : '<p class="vacio">Ninguna saga con ese filtro.</p>') + bloqueSueltos;
}

function abrirSaga(id) {
  const s = sagaPorId(id);
  if (!s) return;
  const p = progresoSaga(s);
  abrirModal(`
    <div class="vista-saga">
      <h2>${esc(s.nombre)}</h2>
      <p class="autor">${esc(s.autor)}</p>
      ${barra(p)}
      <p class="meta">Leídos ${p.leidos} de ${p.total} · ${p.tienes} en casa · ${textoFaltan(p)}</p>
      <ol class="filas-saga">
        ${p.filas.map((f, i) => `
          <li class="${f.estado}">
            <span class="icono">${ic(ICONOS[f.estado], f.estado === 'leido')}</span>
            <span class="n">${f.num === '' ? '·' : esc(f.num)}</span>
            <span class="t" ${f.libro ? `data-libro="${esc(f.libro.id)}"` : ''}>${esc(f.titulo)}<small>${TEXTOS[f.estado]}</small></span>
            ${f.libro ? '' : `
              <span class="botones">
                <button data-crear-de-saga="${i}" data-tengo="true" title="Lo tengo">${ic('add')}Lo tengo</button>
                <button data-crear-de-saga="${i}" data-tengo="false" class="suave" title="Lo quiero">${ic('favorite')}</button>
              </span>`}
          </li>`).join('')}
      </ol>
      <div class="acciones">
        <button class="btn secundario" data-editar-saga="${esc(s.id)}">${ic('edit_note')}Editar</button>
        <button class="btn" data-cerrar>Cerrar</button>
      </div>
    </div>`);
  $('#modalHoja').dataset.saga = s.id;
}

function crearDesdeSaga(sagaId, indice, tengo, abrir = true) {
  const s = sagaPorId(sagaId);
  const f = progresoSaga(s).filas[indice];
  if (!f) return;
  const l = normalizarLibro({
    id: uid(), titulo: f.titulo, autor: s.autor, tengo, lectura: 'pendiente',
    saga_id: s.id, saga_num: f.num, saga_buscada: true, alta: ahora()
  });
  guardarLibro(l);
  toast(tengo ? '📗 Añadido a tu biblioteca' : '♡ Añadido a tus deseos');
  if (abrir) abrirSaga(sagaId);
}

// ── AÑADIR ──────────────────────────────────

let previewActual = null;   // la ficha abierta; una búsqueda de saga de otra ya cerrada se ignora

function abrirPreview(d, aviso) {
  const duplicado = libros.find(l => (d.isbn && l.isbn === d.isbn) || (d.titulo && mismoTitulo(l.titulo, d.titulo) && mismoAutor(l.autor, d.autor)));
  const sel = { estado: 'buscando', sagaId: null, num: '', propuesta: null };
  const token = {};
  previewActual = token;

  abrirModal(`
    <div class="preview">
      ${aviso ? `<p class="aviso">${esc(aviso)}</p>` : ''}
      ${duplicado ? `<p class="aviso">Ya tienes «${esc(duplicado.titulo)}» en tu biblioteca.</p>` : ''}
      <div class="cabecera">
        ${portadaHTML(d, 'grande')}
        <div class="campos">
          <div class="ceja">${d.titulo ? 'Libro encontrado' : 'Libro nuevo'}</div>
          <label>Título <input id="pvTitulo" value="${esc(d.titulo)}"></label>
          <label>Autor <input id="pvAutor" value="${esc(d.autor)}"></label>
          <p class="meta">${[d.editorial, d.anio, d.paginas ? d.paginas + ' págs.' : ''].filter(Boolean).map(esc).join(' · ')}</p>
          ${isbnValido(limpiarIsbn(d.isbn)) ? `<span class="verificado">${ic('check_circle')}ISBN verificado</span>` : ''}
        </div>
      </div>
      <label>ISBN <input id="pvIsbn" inputmode="numeric" autocomplete="off" value="${esc(d.isbn)}" placeholder="Opcional"></label>

      <section class="paso">
        <div class="paso-t"><span>1 · Saga</span><small id="pvSagaNota"></small></div>
        <div id="pvSaga"></div>
      </section>

      <section class="paso">
        <div class="paso-t"><span>2 · ¿Cómo lo tienes?</span></div>
        <div class="opciones" id="pvLectura">
          <button data-valor="pendiente" class="active">Por leer<small>en la estantería</small></button>
          <button data-valor="leyendo">Leyendo<small>ya empezado</small></button>
          <button data-valor="leido">Ya leído<small>terminado</small></button>
        </div>
        <div class="opciones dos" id="pvTengo">
          <button data-valor="true" class="active">${ic('menu_book')}Lo tengo<small>está en casa</small></button>
          <button data-valor="false">${ic('favorite')}Lo quiero<small>lista de deseos</small></button>
        </div>
      </section>

      <section class="paso">
        <div class="paso-t"><span>3 · ¿Dónde lo guardas?</span><small>opcional</small></div>
        <div class="chips-ubicacion" id="pvChipsUbicacion">${chipsUbicacion('', 'data-ubicacion-preview')}</div>
        <input id="pvUbicacion" placeholder="Otra balda, por ejemplo «Salón, balda 3»" aria-label="Ubicación en casa">
      </section>

      <div class="acciones">
        <button class="btn secundario" data-cerrar>Cancelar</button>
        <button class="btn" id="pvAnadir">${ic('library_add')}Guardar en mi biblioteca</button>
      </div>
    </div>`);

  // Paso 1: la saga se busca al abrir la ficha, con la misma lógica que comprobarSaga
  function pintarSaga() {
    const s = sel.sagaId ? sagaPorId(sel.sagaId) : null;
    let html, nota = '';
    if (sel.estado === 'buscando') {
      html = `<p class="cargando-saga">${ic('travel_explore')}Buscando saga…</p>`;
      nota = 'puedes guardar sin esperar';
    } else if (s) {
      html = `<div class="campo-saga"><span>${esc(s.nombre)}</span><button type="button" id="pvQuitarSaga">Quitar</button></div>
        <div class="contador"><span>Número de tomo</span><span class="botones-num">
          <button type="button" id="pvMenos" aria-label="Tomo anterior">−</button><b>${sel.num === '' ? '–' : esc(sel.num)}</b><button type="button" id="pvMas" aria-label="Tomo siguiente">+</button>
        </span></div>`;
      nota = 'detectada sola';
    } else if (sel.propuesta) {
      const n = sel.propuesta.libros.filter(e => e.incluir !== false).length;
      html = `<div class="campo-saga"><span>${esc(sel.propuesta.nombre)} · ${n} tomos<em>nueva</em></span><button type="button" id="pvQuitarSaga">Quitar</button></div>
        <p class="sub">Al guardar podrás revisar la lista de tomos.</p>`;
      nota = 'encontrada';
    } else if (sagas.length) {
      html = `<select id="pvElegirSaga" aria-label="Elegir una saga guardada"><option value="">Sin saga</option>${
        [...sagas].sort((a, b) => a.nombre.localeCompare(b.nombre)).map(x => `<option value="${esc(x.id)}">${esc(x.nombre)}</option>`).join('')}</select>`;
    } else {
      html = '<p class="sub">Sin saga.</p>';
    }
    $('#pvSaga').innerHTML = html;
    $('#pvSagaNota').textContent = nota;
    const quitar = $('#pvQuitarSaga');
    if (quitar) quitar.onclick = () => { Object.assign(sel, { estado: 'hecho', sagaId: null, propuesta: null, num: '' }); pintarSaga(); };
    const menos = $('#pvMenos');
    if (menos) menos.onclick = () => { sel.num = Math.max(1, (Number(sel.num) || 1) - 1); pintarSaga(); };
    const mas = $('#pvMas');
    if (mas) mas.onclick = () => { sel.num = (Number(sel.num) || 0) + 1; pintarSaga(); };
    const elegir = $('#pvElegirSaga');
    if (elegir) elegir.onchange = () => { if (elegir.value) { Object.assign(sel, { sagaId: elegir.value, num: '' }); pintarSaga(); } };
  }

  async function buscarSaga() {
    if (!d.titulo) { sel.estado = 'hecho'; pintarSaga(); return; }
    for (const s of sagas) {
      const e = mejorEntrada(s.libros, d.titulo, s.nombre);
      if (e) { Object.assign(sel, { estado: 'hecho', sagaId: s.id, num: e.num }); pintarSaga(); return; }
    }
    let propuesta = null;
    try { propuesta = await descubrirSaga({ titulo: d.titulo, autor: d.autor || '' }); } catch (err) { console.warn(err); }
    if (previewActual !== token || sel.estado !== 'buscando') return;
    Object.assign(sel, { estado: 'hecho', propuesta });
    pintarSaga();
  }

  document.querySelectorAll('#pvTengo button, #pvLectura button').forEach(b => b.onclick = () => {
    b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
  });
  document.querySelectorAll('#pvChipsUbicacion button').forEach(b => b.onclick = () => {
    $('#pvUbicacion').value = b.dataset.ubicacionPreview;
    document.querySelectorAll('#pvChipsUbicacion button').forEach(x => x.classList.toggle('active', x === b));
  });

  $('#pvAnadir').onclick = () => {
    const titulo = $('#pvTitulo').value.trim();
    if (!titulo) { toast(t('faltaTitulo')); return; }
    const isbn = limpiarIsbn($('#pvIsbn').value);
    if (isbn && !isbnValido(isbn)) { toast(t('isbnRevisa')); return; }
    const lectura = $('#pvLectura .active').dataset.valor;
    const l = normalizarLibro({
      ...d, id: uid(), isbn, titulo, autor: $('#pvAutor').value.trim(),
      tengo: $('#pvTengo .active').dataset.valor === 'true', lectura,
      ubicacion: $('#pvUbicacion').value.trim(),
      alta: ahora(), fin: lectura === 'leido' ? ahora().slice(0, 10) : ''
    });

    let revisar = null;
    const s = sel.sagaId ? sagaPorId(sel.sagaId) : null;
    if (s) { vincular(l, s, sel.num); l.saga_buscada = true; }
    else if (sel.propuesta) { l.saga_buscada = true; revisar = sel.propuesta; }
    else if (sel.estado === 'hecho') l.saga_buscada = true;
    const seguiaBuscando = sel.estado === 'buscando';
    previewActual = null;

    guardarLibro(l);
    cerrarModal();
    $('#resultados').innerHTML = '';
    $('#inputIsbn').value = '';
    if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
    toast('✅ «' + esc(l.titulo) + '» guardado');
    // Una saga descubierta fuera siempre la revisa el usuario antes de guardarla
    if (revisar) setTimeout(() => abrirEditorSaga(revisar, l), 400);
    else if (l.saga_id) setTimeout(() => avisarSaga(l, false), 400);
    else if (seguiaBuscando) setTimeout(() => comprobarSaga(l, false), 400);
  };

  pintarSaga();
  buscarSaga();
}

// ── ACTIVIDAD ───────────────────────────────

// ── FOTO DEL LOMO (solo en este móvil: IndexedDB, no se sincroniza) ──
const FOTOS_DB = 'biblioteca-fotos';
const fotosURL = new Map();   // clave → URL temporal de la foto, para no recrearla en cada pintado
const claveFoto = id => (config.perfil || '') + '|' + id;

function abrirFotosDB() {
  return new Promise((ok, ko) => {
    const req = indexedDB.open(FOTOS_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('lomos');
    req.onsuccess = () => ok(req.result);
    req.onerror = () => ko(req.error);
  });
}

// Lee, guarda (blob) o borra (sin blob: operación 'borrar') una foto
async function operarFoto(clave, blob, borrar) {
  const db = await abrirFotosDB();
  return new Promise((ok, ko) => {
    const tx = db.transaction('lomos', blob || borrar ? 'readwrite' : 'readonly');
    const almacen = tx.objectStore('lomos');
    const peticion = blob ? almacen.put(blob, clave) : borrar ? almacen.delete(clave) : almacen.get(clave);
    tx.oncomplete = () => { db.close(); ok(peticion.result); };
    tx.onerror = () => { db.close(); ko(tx.error); };
  });
}

// Recorta (si hay recorte) y reduce la foto a 300 px de ancho en JPEG: pesa poco y sobra para un lomo
async function reducirFoto(archivo, rec) {
  const img = await createImageBitmap(archivo);
  const sx = rec ? rec.x : 0, sy = rec ? rec.y : 0;
  const sw = rec ? rec.w : img.width, sh = rec ? rec.h : img.height;
  const escala = Math.min(1, 300 / sw);
  const c = document.createElement('canvas');
  c.width = Math.round(sw * escala);
  c.height = Math.round(sh * escala);
  c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.8));
}

// Muestra la foto con un rectángulo que el usuario mueve y ajusta por las esquinas.
// Devuelve el recorte en píxeles de la imagen original, o null si cancela.
function pedirRecorte(archivo) {
  return new Promise(resolver => {
    const url = URL.createObjectURL(archivo);
    abrirModal(`
      <div class="recorte">
        <p class="sub">Encuadra el canto del libro dentro del rectángulo.</p>
        <div class="recorte-zona">
          <img id="recImg" src="${url}" alt="">
          <div id="recCaja" class="recorte-caja"><i class="esq" data-esq="nw"></i><i class="esq" data-esq="se"></i></div>
        </div>
        <div class="acciones">
          <button class="btn secundario" id="recNo">Cancelar</button>
          <button class="btn" id="recSi">Recortar</button>
        </div>
      </div>`);
    const img = $('#recImg'), caja = $('#recCaja');
    const caja0 = { x: 0, y: 0, w: 0, h: 0 };
    let op = null;

    const pintar = () => {
      caja.style.left = caja0.x + 'px';
      caja.style.top = caja0.y + 'px';
      caja.style.width = caja0.w + 'px';
      caja.style.height = caja0.h + 'px';
    };
    const iniciar = () => {
      const W = img.clientWidth, H = img.clientHeight;
      Object.assign(caja0, { x: W * 0.2, y: H * 0.1, w: W * 0.6, h: H * 0.8 });
      pintar();
    };
    if (img.complete && img.naturalWidth) iniciar(); else img.onload = iniciar;

    caja.onpointerdown = e => {
      op = { esq: e.target.dataset.esq || '', x0: e.clientX, y0: e.clientY, ini: { ...caja0 } };
      caja.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    caja.onpointermove = e => {
      if (!op) return;
      const W = img.clientWidth, H = img.clientHeight, min = 40;
      const dx = e.clientX - op.x0, dy = e.clientY - op.y0, i = op.ini;
      if (!op.esq) {                                   // mover el rectángulo entero
        caja0.x = Math.min(Math.max(0, i.x + dx), W - i.w);
        caja0.y = Math.min(Math.max(0, i.y + dy), H - i.h);
      } else if (op.esq === 'se') {                    // esquina inferior derecha
        caja0.w = Math.min(Math.max(min, i.w + dx), W - i.x);
        caja0.h = Math.min(Math.max(min, i.h + dy), H - i.y);
      } else {                                         // esquina superior izquierda
        const x = Math.min(Math.max(0, i.x + dx), i.x + i.w - min);
        const y = Math.min(Math.max(0, i.y + dy), i.y + i.h - min);
        caja0.x = x; caja0.y = y;
        caja0.w = i.x + i.w - x; caja0.h = i.y + i.h - y;
      }
      pintar();
    };
    const soltar = () => { op = null; };
    caja.onpointerup = soltar;
    caja.onpointercancel = soltar;

    $('#recNo').onclick = () => resolver(null);
    $('#recSi').onclick = () => {
      const escala = img.naturalWidth / img.clientWidth;
      resolver({ x: caja0.x * escala, y: caja0.y * escala, w: caja0.w * escala, h: caja0.h * escala });
    };
  });
}

async function urlFoto(id) {
  const clave = claveFoto(id);
  if (fotosURL.has(clave)) return fotosURL.get(clave);
  const blob = await operarFoto(clave);
  if (!blob) return '';
  const url = URL.createObjectURL(blob);
  fotosURL.set(clave, url);
  return url;
}

function elegirFotoLomo(id) {
  const entrada = document.createElement('input');
  entrada.type = 'file';
  entrada.accept = 'image/*';
  entrada.capture = 'environment';
  entrada.onchange = async () => {
    if (!entrada.files[0]) return;
    const archivo = entrada.files[0];
    const rec = await pedirRecorte(archivo);
    if (!rec) { abrirDetalle(id); return; }      // cancelado: vuelve a la ficha
    try {
      const blob = await reducirFoto(archivo, rec);
      await operarFoto(claveFoto(id), blob);
      const vieja = fotosURL.get(claveFoto(id));
      if (vieja) URL.revokeObjectURL(vieja);
      fotosURL.delete(claveFoto(id));
      toast(t('fotoGuardada'));
      renderActividad();
    } catch (e) { toast(t('fotoNoGuardada')); }
    abrirDetalle(id);
  };
  entrada.click();
}

async function quitarFotoLomo(id) {
  await operarFoto(claveFoto(id), null, true);
  const vieja = fotosURL.get(claveFoto(id));
  if (vieja) URL.revokeObjectURL(vieja);
  fotosURL.delete(claveFoto(id));
  cargarFotoFicha(id);
  renderActividad();
}

async function cargarFotoFicha(id) {
  const img = $('#fotoLomoFicha');
  if (!img) return;
  const url = await urlFoto(id);
  img.hidden = !url;
  img.src = url;
  const quitar = document.querySelector(`[data-quitar-foto="${id}"]`);
  if (quitar) quitar.hidden = !url;
}

// Pone la foto en los lomos que la tienen
async function pintarFotosLomos() {
  const lomos = document.querySelectorAll('.lomo[data-libro]');
  for (const el of lomos) {
    const url = await urlFoto(el.dataset.libro);
    if (url) { el.classList.add('con-foto'); el.style.backgroundImage = `url("${url}")`; }
  }
}

// Reordenar lomos arrastrándolos (solo mientras está activado el modo "Reordenar")
let reordenandoBaldas = false;
let arrastre = null;   // { el, id, x0, y0, pid, activo }

// Orden manual de cada balda, solo en este dispositivo: { "Salón · balda 2": [ids] }
const ordenBaldas = () => leerLS(lsDatos('baldas'), {});
// Nombres de las baldas que se han vaciado (siguen existiendo aunque no tengan libros)
const nombresBaldas = () => leerLS(lsDatos('nombres_baldas'), []);

// Un lomo en la balda: ancho según las páginas, color según el título
function lomoHTML(l) {
  const p = Number(l.paginas);
  const ancho = p ? Math.round(Math.min(46, Math.max(20, p / 22))) : 26;
  return `<button class="lomo" data-libro="${esc(l.id)}" title="${esc(l.titulo)}" style="--h:${tono(l.titulo)};width:${ancho}px" aria-label="${esc(l.titulo)}"><span>${esc(l.titulo)}</span></button>`;
}

// Burbuja con el título completo: aparece al mantener pulsado un lomo (fuera del modo Reordenar)
let pulsacion = null;       // { el, x, y, timer, largo }
let suprimirClick = false;  // tras una pulsación larga, el toque que suelta no abre la ficha
let burbuja = null;

function mostrarBurbuja(el) {
  if (!burbuja) {
    burbuja = document.createElement('div');
    burbuja.className = 'burbuja-lomo';
    document.body.appendChild(burbuja);
  }
  burbuja.textContent = el.getAttribute('aria-label');
  const r = el.getBoundingClientRect();
  burbuja.style.left = (r.left + r.width / 2) + 'px';
  burbuja.style.top = (r.top - 8) + 'px';
  burbuja.classList.add('visible');
}

function ocultarBurbuja() {
  if (burbuja) burbuja.classList.remove('visible');
}

function iniciarPulsacion(e) {
  ocultarBurbuja();
  suprimirClick = false;
  const el = e.target.closest('.balda-act .lomo');
  if (!el || reordenandoBaldas || e.button > 0) return;
  pulsacion = { el, x: e.clientX, y: e.clientY, largo: false, timer: null };
  pulsacion.timer = setTimeout(() => {
    pulsacion.largo = true;
    mostrarBurbuja(el);
  }, 500);
}

function moverPulsacion(e) {
  if (!pulsacion || pulsacion.largo) return;
  if (Math.hypot(e.clientX - pulsacion.x, e.clientY - pulsacion.y) > 8) cancelarPulsacion();
}

function cancelarPulsacion() {
  if (pulsacion) clearTimeout(pulsacion.timer);
  pulsacion = null;
}

function soltarPulsacion() {
  if (!pulsacion) return;
  const largo = pulsacion.largo;
  cancelarPulsacion();
  if (largo) {
    suprimirClick = true;
    setTimeout(ocultarBurbuja, 1500);
  }
}

// Tono de madera de cada estantería: la 1 marrón, luego se repiten
const TONOS_ESTANTERIA = ['#6b4a2b', '#3f5b3a', '#3a4c6b', '#6b3a4c'];

// Agrupa las baldas por estantería ("Salón, estantería 1") en el orden que ya traen
function agruparEstanterias(baldas) {
  const grupos = [];
  baldas.forEach(s => {
    const p = partirUbicacion(s.nombre);
    const nombre = p ? `${p.lugar}, estantería ${p.estanteria}` : '';
    let g = grupos[grupos.length - 1];
    if (!g || g.nombre !== nombre) {
      g = { nombre, num: p ? p.estanteria : 0, baldas: [] };
      grupos.push(g);
    }
    g.baldas.push(s);
  });
  grupos.forEach(g => { g.color = g.num ? TONOS_ESTANTERIA[(g.num - 1) % TONOS_ESTANTERIA.length] : 'transparent'; });
  return grupos;
}

// La balda se muestra por su número ("Balda 3"); lo que no tiene ese formato, tal cual
const etiquetaBalda = nombre => { const p = partirUbicacion(nombre); return p ? t('balda', { n: p.balda }) : (nombre === 'Sin ubicación' ? t('sinUbicacion') : nombre); };

// Lomos ordenados por el usuario. Arrastrar dentro de una balda cambia el orden (solo aquí);
// soltarlo en otra balda cambia su ubicación de verdad, que sí se sincroniza.
function iniciarArrastre(e) {
  const el = e.target.closest('.baldas-act.reordenando .lomo');
  if (!el || e.button > 0) return;
  arrastre = { el, id: el.dataset.libro, x0: e.clientX, y0: e.clientY, pid: e.pointerId, activo: false };
}

// Mientras se arrastra, el lomo que se mueve es una copia flotante en <body>: así no
// queda recortada por la balda (que tiene scroll) ni crea barras de desplazamiento.
// El original se queda en su hueco.
function moverArrastre(e) {
  if (!arrastre || e.pointerId !== arrastre.pid) return;
  const dx = e.clientX - arrastre.x0, dy = e.clientY - arrastre.y0;
  if (!arrastre.activo) {
    if (Math.hypot(dx, dy) < 6) return;      // un toque corto no es arrastre
    arrastre.activo = true;
    const r = arrastre.el.getBoundingClientRect();
    const fantasma = arrastre.el.cloneNode(true);
    fantasma.classList.add('fantasma');
    fantasma.style.left = r.left + 'px';
    fantasma.style.top = r.top + 'px';
    fantasma.style.width = r.width + 'px';
    fantasma.style.height = r.height + 'px';
    document.body.appendChild(fantasma);
    arrastre.fantasma = fantasma;
    arrastre.el.classList.add('hueco');
  }
  arrastre.fantasma.style.transform = `translate(${dx}px, ${dy}px)`;
}

function quitarFantasma(a) {
  if (a.fantasma) a.fantasma.remove();
  a.el.classList.remove('hueco');
}

function soltarArrastre(e) {
  if (!arrastre || e.pointerId !== arrastre.pid) return;
  const a = arrastre;
  arrastre = null;
  quitarFantasma(a);
  if (!a.activo) return;

  const bajo = document.elementFromPoint(e.clientX, e.clientY);
  const destinoEl = bajo && bajo.closest('.balda-act .lomos');
  if (!destinoEl) return;                      // soltado fuera de una balda: vuelve a su sitio

  const origenEl = a.el.closest('.lomos');
  const otros = [...destinoEl.querySelectorAll('.lomo')].filter(x => x !== a.el);
  let indice = otros.findIndex(x => { const r = x.getBoundingClientRect(); return e.clientX < r.left + r.width / 2; });
  if (indice < 0) indice = otros.length;
  const idsDestino = otros.map(x => x.dataset.libro);
  idsDestino.splice(indice, 0, a.id);

  const mapa = ordenBaldas();
  const nombreDestino = destinoEl.dataset.balda;
  const nombreOrigen = origenEl.dataset.balda;
  mapa[nombreDestino] = idsDestino;
  const guardados = new Set(nombresBaldas());
  if (nombreDestino !== 'Sin ubicación') guardados.add(nombreDestino);
  if (destinoEl !== origenEl) {
    mapa[nombreOrigen] = [...origenEl.querySelectorAll('.lomo')].map(x => x.dataset.libro).filter(x => x !== a.id);
    // La balda de origen se queda aunque se vacíe (si tenía más libros, ya existe)
    if (nombreOrigen !== 'Sin ubicación') guardados.add(nombreOrigen);
    cambiarCampo(a.id, 'ubicacion', nombreDestino === 'Sin ubicación' ? '' : nombreDestino);
  }
  guardarLS(lsDatos('baldas'), mapa);
  guardarLS(lsDatos('nombres_baldas'), [...guardados]);
  renderActividad();
}


function cancelarArrastre() {
  if (arrastre) quitarFantasma(arrastre);
  arrastre = null;
}

function renderActividad() {
  const hoy = new Date();
  const anio = hoy.getFullYear();
  const leidosTotal = libros.filter(l => l.lectura === 'leido').length;
  const enCasa = libros.filter(l => l.tengo).length;
  const delAnio = leidosDelAnio(libros, anio).length;
  const meta = Number(reto[anio]) || 0;
  const autor = autorMasLeido(libros);
  const completas = sagas.filter(s => progresoSaga(s).faltanTener === 0).length;
  const meses = porMes(libros, anio);
  const maxMes = Math.max(1, ...meses);
  const orden = ordenBaldas();
  const baldas = estantes(libros, nombresBaldas())
    .map(s => ({ ...s, libros: ordenarBalda(s.libros, orden[s.nombre]) }));
  const prestados = libros.filter(l => l.tengo && l.prestado_a).length;
  const nombre = config.perfil ? nombrePerfil(config.perfil) : t('tuBiblioteca');

  let cuerpoReto;
  if (meta) {
    const r = ritmo(delAnio, meta, hoy);
    cuerpoReto = `<div class="reto-cab"><h3>${t('miReto', { anio })}</h3><span>${t('deMeta', { n: delAnio, meta })}</span></div>
      <div class="barra${r.cumplido ? ' completa' : ''}"><div style="width:${Math.min(100, Math.round(delAnio / meta * 100))}%"></div></div>
      <p class="sub">${esc(textoRitmo(r))}</p>`;
  } else {
    cuerpoReto = `<div class="reto-cab"><h3>${t('miReto', { anio })}</h3></div>
      <p class="sub">${t('cuantosAnio', { n: delAnio })}</p>`;
  }

  $('#panelActividad').innerHTML = `
    <div class="perfil-act">
      <div class="avatar grande">${config.perfil ? esc(nombre[0]) : ic('person')}</div>
      <div>
        <h2>${esc(nombre)}</h2>
        <p class="sub">${leidosTotal === 1 ? t('libroLeido') : t('librosLeidos', { n: leidosTotal })} · ${enCasa} ${t('enCasa').toLowerCase()}</p>
      </div>
    </div>

    <section class="reto">
      ${cuerpoReto}
      <button class="btn-borde" id="retoBoton" aria-expanded="false">${meta ? t('cambiarMeta') : t('elegirMeta')}</button>
      <div class="selector-meta" id="retoSelector" hidden>
        <div class="grande">
          <button id="retoMenos" aria-label="${t('unLibroMenos')}">−</button>
          <output id="retoValor">${meta || 12}</output>
          <button id="retoMas" aria-label="${t('unLibroMas')}">+</button>
        </div>
        <input type="range" id="retoRango" min="1" max="100" value="${meta || 12}" aria-label="${t('librosAnioAria', { anio })}">
        <div class="marcas"><span>1</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
        <button class="btn" id="retoGuardar">${t('guardarMeta')}</button>
      </div>
    </section>

    <section class="bloque-act" id="retosTodos" hidden></section>

    <div class="cifras-act">
      <div class="cifra-act"><small>${t('paginasLeidas')}</small><b>${paginasDelAnio(libros, anio).toLocaleString(idiomaActual() === 'en' ? 'en-GB' : 'es-ES')}</b><span>${t('enAnio', { anio })}</span></div>
      <div class="cifra-act"><small>${t('esteAnio', { n: '' }).trim()}</small><b>${delAnio}</b><span>${delAnio === 1 ? t('libroLeido').replace('1 ', '') : t('libros')}</span></div>
      <div class="cifra-act"><small>${t('autorMasLeido')}</small><b>${autor ? esc(autor.autor) : '—'}</b><span>${autor ? (autor.n === 1 ? '1 ' + t('libro') : autor.n + ' ' + t('libros')) : t('aunNinguno')}</span></div>
      <div class="cifra-act"><small>${t('sagasCompletas')}</small><b>${t('deSagas', { n: completas, total: sagas.length })}</b><span>${t('conTodosTomos')}</span></div>
    </div>

    <section class="bloque-act">
      <div class="titulo-seccion"><h2>${t('librosPorMes')}</h2><span>${anio}</span></div>
      <div class="grafico" role="img" aria-label="Libros terminados cada mes de ${anio}: ${meses.join(', ')}">
        ${meses.map((n, i) => `<div class="mes${i > hoy.getMonth() ? ' futuro' : ''}${i === hoy.getMonth() ? ' actual' : ''}">
          <span class="n">${n || ''}</span><i style="height:${Math.round(n / maxMes * 100)}%"></i><span class="m">${MESES_CORTOS[i]}</span>
        </div>`).join('')}
      </div>
    </section>

    <section class="bloque-act">
      <div class="titulo-seccion"><h2>${t('dondeEstan')}</h2><span>${enCasa} ${t('enCasa').toLowerCase()}</span></div>
      ${baldas.length ? `<div class="reordenar-cab"><button class="btn-link" data-reordenar>${reordenandoBaldas ? t('listo') : t('reordenar')}</button></div>` : ''}
      ${baldas.length || prestados ? `<div class="baldas-act${reordenandoBaldas ? ' reordenando' : ''}">
        ${agruparEstanterias(baldas).map(g => `<section class="estanteria-act" style="--color:${g.color}">
          ${g.nombre ? `<h3 class="estanteria-nombre">${esc(g.nombre)}</h3>` : ''}
          ${g.baldas.map(s => `<div class="balda-act">
            <div class="balda-nombre"><span>${esc(etiquetaBalda(s.nombre))}</span><b>${s.libros.length}</b></div>
            <div class="lomos" data-balda="${esc(s.nombre)}">${s.libros.map(lomoHTML).join('')}</div>
            <div class="tabla"></div>
          </div>`).join('')}
        </section>`).join('')}
        ${prestados ? `<p class="sub">${t('prestadosFuera', { n: prestados })}</p>` : ''}
      </div>` : `<p class="sub">${t('baldasVacio')}</p>`}
    </section>`;

  const boton = $('#retoBoton'), selector = $('#retoSelector'), rango = $('#retoRango'), valor = $('#retoValor');
  const poner = v => { v = Math.min(100, Math.max(1, v)); rango.value = v; valor.textContent = v; };
  boton.onclick = () => { selector.hidden = !selector.hidden; boton.setAttribute('aria-expanded', String(!selector.hidden)); };
  rango.oninput = () => poner(Number(rango.value));
  $('#retoMenos').onclick = () => poner(Number(rango.value) - 1);
  $('#retoMas').onclick = () => poner(Number(rango.value) + 1);
  $('#retoGuardar').onclick = () => {
    const nueva = Number(rango.value);
    guardarMeta(anio, nueva);
    toast(t('metaToast', { anio, n: nueva, libros: nueva === 1 ? t('libro') : t('libros') }));
  };
  pintarRetosTodos();
  pintarFotosLomos();
}

// ── AJUSTES ─────────────────────────────────

function renderAjustes() {
  if (!$('#cfgUrl').value) $('#cfgUrl').value = config.url || '';
  $('#campoUrl').hidden = !!URL_SCRIPT;
  $('#formPerfil').hidden = conectado();
  $('#bloqueConectado').hidden = !conectado();
  $('#perfilActual').textContent = nombrePerfil(config.perfil);
  // El interruptor solo si el Code.gs ya sabe de retos
  $('#bloqueVisible').hidden = !(conectado() && retosTodos && retosTodos.ok);
  $('#cfgVisible').checked = retoVisible();
  pintarAvatar();
  if (!conectado() && !$('#cfgPerfil').value) cargarPerfiles();
  pintarSync();
}

function exportar() {
  const datos = { app: 'mi-biblioteca', version: 1, exportado: ahora(), libros, sagas };
  const blob = new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'mi-biblioteca-' + ahora().slice(0, 10) + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importar(fichero) {
  try {
    const d = JSON.parse(await fichero.text());
    if (!Array.isArray(d.libros)) throw new Error('no es una copia de Mi Biblioteca');
    libros = combinar(libros, d.libros.map(normalizarLibro));
    sagas  = combinar(sagas, (d.sagas || []).map(normalizarSaga));
    guardarLocal();
    if (conectado()) {
      cola.push(...trozosSubida(libros, sagas));
      guardarLS(lsDatos('cola'), cola);
      vaciarCola();
    }
    renderTodo();
    toast(t('copiaImportada', { n: d.libros.length }));
  } catch (e) {
    toast(t('noImportar', { error: esc(e.message) }), { ms: 5000 });
  }
}

// ── TEMA Y AVATAR ───────────────────────────

const COLOR_TEMA = { noche: '#120f1c', pergamino: '#efe4cc' };

// 'noche' | 'pergamino' | 'auto' → el que se pinta
function temaResuelto(t) {
  if (t === 'auto') return matchMedia('(prefers-color-scheme: dark)').matches ? 'noche' : 'pergamino';
  return t === 'pergamino' ? 'pergamino' : 'noche';
}

function aplicarTema(t) {
  const real = temaResuelto(t);
  document.documentElement.dataset.tema = real;
  $('#metaTema').setAttribute('content', COLOR_TEMA[real]);
  document.querySelectorAll('#selectorTema button').forEach(b => b.classList.toggle('active', b.dataset.tema === t));
  recolorearCielo();
}

function pintarAvatar() {
  $('#avatar').innerHTML = config.perfil ? esc(nombrePerfil(config.perfil)[0]) : ic('person');
}

// ── EVENTOS ─────────────────────────────────

function renderTodo() {
  renderBiblioteca();
  renderSagas();
  renderActividad();
  pintarSync();
  pintarAvatar();
}

function engancharEventos() {
  document.querySelectorAll('nav.bottom button').forEach(b => b.onclick = () => irA(b.dataset.screen));

  $('#chips').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    filtro = b.dataset.filtro;
    filtroEstrellas = 0;
    guardarLS(LS.filtro, filtro);
    renderBiblioteca();
  };
  $('#chipsEstrellas').onclick = e => {
    const b = e.target.closest('[data-estrellas]');
    if (!b) return;
    const n = Number(b.dataset.estrellas);
    filtroEstrellas = filtroEstrellas === n ? 0 : n;   // tocar la misma otra vez: todos los valorados
    renderBiblioteca();
  };
  $('#chipsSagas').onclick = e => {
    const b = e.target.closest('[data-filtro-saga]');
    if (!b) return;
    filtroSagas = b.dataset.filtroSaga;
    renderSagas();
  };
  $('#buscador').oninput = renderBiblioteca;

  $('#btnEscanear').onclick = iniciarEscaner;
  $('#btnPararEscaner').onclick = pararEscaner;
  $('#formIsbn').onsubmit = e => { e.preventDefault(); buscarPorIsbn($('#inputIsbn').value); };
  $('#formTexto').onsubmit = e => { e.preventDefault(); buscarPorTexto($('#inputTexto').value); };
  $('#btnManual').onclick = () => abrirPreview({});
  $('#pestanasAnadir').onclick = e => {
    const b = e.target.closest('[data-pestana]');
    if (!b) return;
    document.querySelectorAll('#pestanasAnadir [data-pestana]').forEach(x => {
      x.classList.toggle('active', x === b);
      x.setAttribute('aria-pressed', String(x === b));
    });
    $('#panelEscanear').hidden = b.dataset.pestana !== 'escanear';
    $('#panelBuscar').hidden = b.dataset.pestana !== 'buscar';
    if (b.dataset.pestana !== 'escanear') pararEscaner();
  };
  $('#selectorIdioma').onclick = e => {
    const b = e.target.closest('[data-idioma]');
    if (!b) return;
    guardarLS(LS.idioma, b.dataset.idioma);
    aplicarIdioma(b.dataset.idioma);
    renderTodo();
    renderAjustes();
    const activa = document.querySelector('.screen.active');
    if (activa && NOMBRES_SECCION[activa.id]) $('#nombreSeccion').textContent = t(NOMBRES_SECCION[activa.id]);
  };
  $('#selectorTema').onclick = e => {
    const b = e.target.closest('[data-tema]');
    if (!b) return;
    guardarLS(LS.tema, b.dataset.tema);
    aplicarTema(b.dataset.tema);
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (leerLS(LS.tema, 'noche') === 'auto') aplicarTema('auto');
  });

  $('#formPerfil').onsubmit = e => { e.preventDefault(); entrarPerfil($('#cfgPerfil').value, $('#cfgPin').value.trim()); };
  $('#cfgUrl').onchange = cargarPerfiles;
  $('#cfgVisible').onchange = e => cambiarVisible(e.target.checked);
  $('#btnSincronizar').onclick = async () => { toast(t('sincronizando'), { ms: 0 }); await descargar(true); toast(config.error ? '⚠️ ' + esc(config.error) : t('alDia')); };
  $('#btnSalir').onclick = () => {
    if (cola.length && !confirm(t('cambiosSinEnviar', { n: cola.length }))) return;
    salirPerfil();
  };
  $('#btnExportar').onclick = exportar;
  $('#inputImportar').onchange = e => { if (e.target.files[0]) importar(e.target.files[0]); e.target.value = ''; };

  $('#modal').onclick = e => { if (e.target.id === 'modal') cerrarModal(); };

  // Arrastre de lomos (pantalla Actividad, modo Reordenar)
  document.addEventListener('pointerdown', iniciarArrastre);
  document.addEventListener('pointermove', moverArrastre);
  document.addEventListener('pointerup', soltarArrastre);
  document.addEventListener('pointercancel', cancelarArrastre);
  document.addEventListener('pointerdown', iniciarPulsacion);
  document.addEventListener('pointermove', moverPulsacion);
  document.addEventListener('pointerup', soltarPulsacion);
  document.addEventListener('pointercancel', cancelarPulsacion);
  // Mantener pulsado un lomo en Reordenar no abre el menú del móvil (Copiar, Seleccionar todo)
  document.addEventListener('contextmenu', e => { if (e.target.closest('.baldas-act.reordenando')) e.preventDefault(); });

  // Delegación: todo lo que se pinta dinámicamente
  document.addEventListener('click', e => {
    if (suprimirClick) { suprimirClick = false; return; }   // venía de una pulsación larga
    const t = e.target.closest('[data-libro],[data-resultado],[data-cerrar],[data-ir],[data-manual],[data-abrir-saga],[data-buscar-saga],[data-borrar-libro],[data-borrar-saga],[data-editar-saga],[data-crear-de-saga],[data-sumar-paginas],[data-terminar],[data-poner-ubicacion],[data-nueva-saga],[data-quiero-tomo],[data-reanudar],[data-quitar-valoracion],[data-reordenar],[data-foto-lomo],[data-quitar-foto],.segmentado[data-campo] button,.estrellas button');
    if (!t) return;
    const ds = t.dataset;

    if (t.matches('.segmentado[data-campo] button, .estrellas button')) {
      const id = t.closest('.detalle').dataset.id;
      cambiarCampo(id, t.parentElement.dataset.campo, ds.valor);
    }
    else if (ds.quitarValoracion !== undefined) { cambiarCampo(t.closest('.detalle').dataset.id, 'valoracion', 0); }
    else if (ds.reordenar !== undefined) { reordenandoBaldas = !reordenandoBaldas; renderActividad(); }
    else if (ds.fotoLomo !== undefined)   { elegirFotoLomo(ds.fotoLomo); }
    else if (ds.quitarFoto !== undefined) { quitarFotoLomo(ds.quitarFoto); }
    else if (ds.libro)                   { if (!t.closest('.reordenando')) abrirDetalle(ds.libro); }
    else if (ds.resultado !== undefined) { abrirPreview($('#resultados')._datos[Number(ds.resultado)]); }
    else if (ds.cerrar !== undefined)    { cerrarModal(); }
    else if (ds.ir)                      { if (ds.filtroSagas) { filtroSagas = ds.filtroSagas; renderSagas(); } irA(ds.ir); }
    else if (ds.manual !== undefined)    { e.preventDefault(); abrirPreview({ titulo: $('#inputTexto').value }); }
    else if (ds.abrirSaga)               { abrirSaga(ds.abrirSaga); }
    else if (ds.buscarSaga)              { comprobarSaga(libroPorId(ds.buscarSaga), true); }
    else if (ds.editarSaga)              { abrirEditorSaga(sagaPorId(ds.editarSaga)); }
    else if (ds.sumarPaginas)            { sumarPaginas(ds.sumarPaginas, Number(ds.n)); }
    else if (ds.terminar)                { cambiarCampo(ds.terminar, 'lectura', 'leido'); }
    else if (ds.nuevaSaga !== undefined) { abrirEditorSaga({ nombre: '', autor: '', fuente: 'manual', libros: [{ titulo: '', num: 1, incluir: true }] }); }
    else if (ds.reanudar)                { cambiarCampo(ds.reanudar, 'lectura', 'leyendo'); }
    else if (ds.quieroTomo)              { crearDesdeSaga(ds.quieroTomo, Number(ds.indice), false, false); }
    else if (ds.ponerUbicacion !== undefined) {
      const id = t.closest('.detalle').dataset.id;
      const l = libroPorId(id);
      cambiarCampo(id, 'ubicacion', l.ubicacion === ds.ponerUbicacion ? '' : ds.ponerUbicacion);
    }
    else if (ds.crearDeSaga !== undefined) {
      crearDesdeSaga($('#modalHoja').dataset.saga, Number(ds.crearDeSaga), ds.tengo === 'true');
    }
    else if (ds.borrarLibro) {
      if (confirm(t('borrarLibro'))) { borrarLibroYSaga(ds.borrarLibro); cerrarModal(); }
    }
    else if (ds.borrarSaga) {
      if (confirm(t('borrarSaga'))) { borrarSaga(ds.borrarSaga); cerrarModal(); }
    }
  });

  // Campos de texto del detalle: se guardan al salir del campo
  document.addEventListener('change', e => {
    const campo = e.target.dataset && e.target.dataset.campo;
    const det = e.target.closest('.detalle');
    if (campo && det) cambiarCampo(det.dataset.id, campo, e.target.value.trim());
  });

  window.addEventListener('online', () => descargar());
  // Al volver a la app (desbloquear el móvil, cambiar de app o pestaña) se resincroniza
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') descargar(); });
}

// ── ARRANQUE ────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  iniciarCielo($('#cielo'));
  cargarLocal();
  engancharEventos();
  aplicarIdioma(leerLS(LS.idioma, 'es'));
  aplicarTema(leerLS(LS.tema, 'noche'));
  renderTodo();
  renderAjustes();
  // Primera vez en este móvil: directo a elegir perfil
  if (config.url && !conectado() && !libros.length) irA('screenAjustes');
  descargar();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW:', e));
});
