// =============================================
// actividad.js - Mi Biblioteca
// Cálculos de la pantalla Actividad y del reto anual. Funciones puras:
// reciben los libros (y la fecha de hoy) y no tocan el DOM, así se
// prueban con Node (tests/actividad.test.js).
// =============================================

const MESES_CORTOS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

// "2026-03-14" es del año 2026
function esDelAnio(fecha, anio) { return String(fecha || '').startsWith(String(anio)); }

// Un leído sin fecha de fin cuenta en el total, pero no en ningún año
function leidosDelAnio(libros, anio) {
  return libros.filter(l => l.lectura === 'leido' && esDelAnio(l.fin, anio));
}

function porMes(libros, anio) {
  const meses = new Array(12).fill(0);
  leidosDelAnio(libros, anio).forEach(l => {
    const m = Number(String(l.fin).slice(5, 7));
    if (m >= 1 && m <= 12) meses[m - 1]++;
  });
  return meses;
}

function paginasDelAnio(libros, anio) {
  return leidosDelAnio(libros, anio).reduce((n, l) => n + (Number(l.paginas) || 0), 0);
}

// Autor con más libros leídos. Empate: el primero por orden alfabético.
function autorMasLeido(libros) {
  const cuenta = {};
  libros.filter(l => l.lectura === 'leido' && String(l.autor || '').trim())
    .forEach(l => { const a = String(l.autor).trim(); cuenta[a] = (cuenta[a] || 0) + 1; });
  const orden = Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a] || a.localeCompare(b, 'es'));
  return orden.length ? { autor: orden[0], n: cuenta[orden[0]] } : null;
}

// Los libros de una balda en el orden que dejó el usuario (orden = ids). Los que no tienen
// sitio guardado van al final, en su orden de siempre.
function ordenarPor(items, clave, orden) {
  const pos = new Map((orden || []).map((k, i) => [k, i]));
  const peso = x => pos.has(clave(x)) ? pos.get(clave(x)) : Infinity;
  return [...items].sort((a, b) => {
    const pa = peso(a), pb = peso(b);
    return pa === pb ? 0 : pa < pb ? -1 : 1;
  });
}

function ordenarBalda(libros, orden) { return ordenarPor(libros, l => l.id, orden); }


// "Salón, estantería 2, balda 3" → { lugar: "Salón", estanteria: 2, balda: 3 }. Otro texto → null.
function partirUbicacion(texto) {
  const m = /^(.*),\s*estanter[ií]a\s*(\d+),\s*balda\s*(\d+)\s*$/i.exec(String(texto || '').trim());
  return m ? { lugar: m[1].trim(), estanteria: Number(m[2]), balda: Number(m[3]) } : null;
}

// Libros que tienes, agrupados por balda (con sus libros). Los prestados no están en su balda.
// "extra" son baldas guardadas aunque estén vacías (las que vacías a mano).
// Orden: lugar, estantería y balda por número; lo que no tenga ese formato va al final.
function estantes(libros, extra = []) {
  const grupos = {};
  extra.forEach(n => { if (n && n !== 'Sin ubicación') grupos[n] = []; });
  libros.filter(l => l.tengo && !l.prestado_a).forEach(l => {
    const u = String(l.ubicacion || '').trim() || 'Sin ubicación';
    (grupos[u] = grupos[u] || []).push(l);
  });
  return Object.keys(grupos)
    .map(nombre => ({ nombre, libros: grupos[nombre] }))
    .sort((a, b) => {
      const pa = partirUbicacion(a.nombre), pb = partirUbicacion(b.nombre);
      if (pa && pb) return pa.lugar.localeCompare(pb.lugar, 'es') || pa.estanteria - pb.estanteria || pa.balda - pb.balda;
      if (pa || pb) return pa ? -1 : 1;
      return b.libros.length - a.libros.length || (a.nombre === 'Sin ubicación') - (b.nombre === 'Sin ubicación') || a.nombre.localeCompare(b.nombre, 'es');
    });
}

// Ritmo del reto: cuántos libros "tocaría" llevar hoy para llegar a la meta
function ritmo(leidos, meta, hoy) {
  const anio = hoy.getFullYear();
  const inicio = new Date(anio, 0, 1);
  const dias = Math.round((new Date(anio + 1, 0, 1) - inicio) / 864e5);
  const dia = Math.round((new Date(anio, hoy.getMonth(), hoy.getDate()) - inicio) / 864e5) + 1;
  const esperado = Math.round(meta * dia / dias);
  return {
    esperado,
    diferencia: leidos - esperado,
    quedan: Math.max(0, meta - leidos),
    sobran: Math.max(0, leidos - meta),
    mesesQuedan: 11 - hoy.getMonth(),
    cumplido: leidos >= meta
  };
}

function textoRitmo(r) {
  // t() viene de idioma.js; en las pruebas de Node no existe y se usa español
  const tt = typeof t !== 'undefined' ? t : (k, v) => ({
    retoCumplido: '¡Reto cumplido!', retoPropina: '¡Reto cumplido! Llevas {n} de propina.',
    esteMes: 'este mes', en1Mes: 'en 1 mes', enMeses: 'en {n} meses',
    teQueda1: 'Te queda 1 libro {plazo}.', teQuedan: 'Te quedan {n} libros {plazo}.',
    porDelante: 'Vas {n} por delante del ritmo. ', porDetras: 'Vas {n} por detrás del ritmo. ',
    justoRitmo: 'Vas justo al ritmo. ', nLibros: '{n} libros', unLibro: '1 libro'
  })[k].replace(/\{(\w+)\}/g, (_, x) => (v || {})[x]);
  const libros = n => n === 1 ? tt('unLibro') : tt('nLibros', { n });
  if (r.cumplido) return r.sobran ? tt('retoPropina', { n: r.sobran }) : tt('retoCumplido');
  const plazo = r.mesesQuedan === 0 ? tt('esteMes') : r.mesesQuedan === 1 ? tt('en1Mes') : tt('enMeses', { n: r.mesesQuedan });
  const resto = r.quedan === 1 ? tt('teQueda1', { plazo }) : tt('teQuedan', { n: r.quedan, plazo });
  if (r.diferencia > 0) return tt('porDelante', { n: libros(r.diferencia) }) + resto;
  if (r.diferencia < 0) return tt('porDetras', { n: libros(-r.diferencia) }) + resto;
  return tt('justoRitmo') + resto;
}

if (typeof module !== 'undefined') {
  module.exports = { MESES_CORTOS, esDelAnio, leidosDelAnio, porMes, paginasDelAnio, autorMasLeido, estantes, partirUbicacion, ordenarBalda, ritmo, textoRitmo };
}
