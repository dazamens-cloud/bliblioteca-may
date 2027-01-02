// =============================================
// idioma.js - Mi Biblioteca
// Preferencia de idioma: español / inglés.
// Se guarda por dispositivo en localStorage (mb_idioma).
// Sin preferencia guardada, español (no se cambia a quien ya usa la app).
// t(clave, { n: 3 }) interpola {n}. Si falta una clave en inglés, cae a español.
// =============================================

const IDIOMAS = ['es', 'en'];

const TEXTOS_IDIOMA = {
  es: {
    app: 'Mi Biblioteca', biblioteca: 'Biblioteca', sagas: 'Sagas', anadir: 'Añadir',
    actividad: 'Actividad', perfilAjustes: 'Perfil y ajustes', anadirLibro: 'Añadir libro',
    buscarPh: 'Buscar por título, autor, saga o balda',
    escanear: 'Escanear', buscar: 'Buscar', aMano: 'A mano',
    escanearCodigo: 'Escanear código de barras', apuntaCodigo: 'Apunta al código de barras del libro',
    cancelar: 'Cancelar', pistaPc: 'En el PC, o si no tienes cámara, usa «Buscar» y escribe el ISBN.',
    tituloOAutor: 'Título o autor',
    aspecto: 'Aspecto', noche: 'Noche', pergamino: 'Pergamino', automatico: 'Automático',
    aspectoSub: 'Automático usa noche o pergamino según tenga el móvil el modo oscuro.',
    idioma: 'Idioma', idiomaSub: 'También manda en las ediciones que se prefieren al buscar: en inglés, las de ISBN 978-0 y 978-1.',
    perfil: 'Perfil',
    perfilSub: 'Cada persona tiene su propia biblioteca y entra con su PIN. Los libros se guardan en la hoja y los ves desde cualquier dispositivo. Sin perfil, se quedan solo en este móvil.',
    urlWeb: 'URL de la aplicación web (acaba en /exec)', eligePerfil: 'Elige tu perfil', entrar: 'Entrar',
    estasEn: 'Estás en la biblioteca de', sincronizar: 'Sincronizar', cambiarPerfil: 'Cambiar de perfil',
    mostrarReto: 'Mostrar mi reto a los demás',
    mostrarRetoSub: 'Solo cuántos libros llevas este año y tu meta, en Actividad de los demás perfiles.',
    copia: 'Copia de seguridad', copiaSub: 'Un fichero con todos tus libros y sagas.',
    exportar: 'Exportar', importar: 'Importar', creditos: 'Datos de libros: Open Library y Wikidata.',
    todos: 'Todos', leyendo: 'Leyendo', porLeer: 'Por leer', leidos: 'Leídos', deseos: 'Deseos',
    prestados: 'Prestados', valorados: '★ Valorados', estrella: '1 estrella', estrellas: '{n} estrellas',
    registrados: 'Registrados', enTotal: 'en total', enCasa: 'En casa', libro: 'libro', libros: 'libros',
    ahora: 'ahora', esteAnio: '{n} este año',
    teFalta1: 'Te falta 1 libro', teFaltan: 'Te faltan {n} libros', sagasAMedias: 'Sagas a medias: {nombres}',
    yMas: ' y {n} más', leyendoAhora: 'Leyendo ahora', enPausa: 'En pausa',
    edicionesEspeciales: 'Ediciones especiales', miEstanteria: 'Mi estantería', deTotal: '{n} de {total}',
    nadaFiltro: 'Nada por aquí con ese filtro.', vaciaTitulo: 'Tu biblioteca está vacía',
    vaciaSub: 'Escanea el código de barras de un libro para empezar.', primerLibro: 'Añadir el primer libro',
    leido: 'Leído', pausado: 'Pausado', enDeseos: 'En deseos', teFalta: 'Te falta', este: 'Este',
    tuBiblioteca: 'Tu biblioteca', miReto: 'Mi reto de {anio}', deMeta: '{n} de {meta} libros',
    cuantosAnio: '¿Cuántos libros quieres leer este año? Llevas {n}.',
    cambiarMeta: 'Cambiar meta', elegirMeta: 'Elegir meta', guardarMeta: 'Guardar meta',
    unLibroMenos: 'Un libro menos', unLibroMas: 'Un libro más', librosAnioAria: 'Libros que quieres leer en {anio}',
    paginasLeidas: 'Páginas leídas', enAnio: 'en {anio}', autorMasLeido: 'Autor más leído',
    aunNinguno: 'aún ninguno', sagasCompletas: 'Sagas completas', deSagas: '{n} de {total}',
    conTodosTomos: 'con todos los tomos', librosPorMes: 'Libros por mes',
    dondeEstan: 'Dónde están tus libros', reordenar: 'Reordenar', listo: 'Listo',
    prestadosFuera: 'Prestados fuera: {n}',
    baldasVacio: 'Cuando añadas libros con su balda, aquí verás cómo se reparten.',
    balda: 'Balda {n}', sinUbicacion: 'Sin ubicación',
    librosLeidos: '{n} libros leídos', libroLeido: '1 libro leído',
    soloMovil: 'Solo en este móvil, sin perfil', sincronizado: '{nombre}: sincronizado con la hoja',
    eligePerfilPin: 'Elige un perfil y escribe el PIN', entrando: 'Entrando…',
    hola: '✅ Hola, {nombre}. {n} libros.', noEntrar: '❌ No se pudo entrar: {error}',
    sesionCaducada: '🔒 La sesión ha caducado. Vuelve a entrar con tu PIN.',
    isbnNoValido: 'Ese ISBN no parece válido', isbnRevisa: 'Ese ISBN no parece válido: revisa los números',
    buscando: 'Buscando…', buscandoBN: 'Buscando en la Biblioteca Nacional…',
    noEncuentro: 'No lo encuentro en ninguna base de datos. Rellénalo a mano.',
    sincronizando: 'Sincronizando…', alDia: '☁️ Al día',
    metaToast: '🎯 Tu meta de {anio}: {n} {libros}',
    copiaImportada: '✅ Copia importada: {n} libros', noImportar: '❌ No se pudo importar: {error}',
    borrarLibro: '¿Borrar este libro de tu biblioteca?',
    borrarSaga: '¿Borrar la saga? Los libros se quedan, solo se desvinculan.',
    cambiosSinEnviar: 'Hay {n} cambios sin enviar a la hoja. Se enviarán cuando vuelvas a entrar. ¿Salir?',
    sinPerfiles: 'No hay perfiles: créalos en Apps Script', noCargarPerfiles: 'No se pudieron cargar los perfiles',
    pinIncorrecto: 'PIN incorrecto', perfilNoExiste: 'ese perfil no existe',
    terminadoToca: '¿Terminado? Toca aquí para marcarlo como leído',
    sagaGuardada: 'Saga guardada', faltaTitulo: 'Falta el título',
    noSaga: 'No he encontrado ninguna saga. Toca aquí para crearla a mano.',
    fotoGuardada: '📷 Foto del lomo guardada', fotoNoGuardada: 'No se pudo guardar la foto',
    tu: '(tú)',
    retoCumplido: '¡Reto cumplido!', retoPropina: '¡Reto cumplido! Llevas {n} de propina.',
    esteMes: 'este mes', en1Mes: 'en 1 mes', enMeses: 'en {n} meses',
    teQueda1: 'Te queda 1 libro {plazo}.', teQuedan: 'Te quedan {n} libros {plazo}.',
    porDelante: 'Vas {n} por delante del ritmo. ', porDetras: 'Vas {n} por detrás del ritmo. ',
    justoRitmo: 'Vas justo al ritmo. ', nLibros: '{n} libros', unLibro: '1 libro'
  },
  en: {
    app: 'My Library', biblioteca: 'Library', sagas: 'Series', anadir: 'Add',
    actividad: 'Activity', perfilAjustes: 'Profile & settings', anadirLibro: 'Add a book',
    buscarPh: 'Search by title, author, series or shelf',
    escanear: 'Scan', buscar: 'Search', aMano: 'By hand',
    escanearCodigo: 'Scan barcode', apuntaCodigo: "Point at the book's barcode",
    cancelar: 'Cancel', pistaPc: 'On a computer, or without a camera, use “Search” and type the ISBN.',
    tituloOAutor: 'Title or author',
    aspecto: 'Appearance', noche: 'Night', pergamino: 'Parchment', automatico: 'Automatic',
    aspectoSub: "Automatic uses night or parchment depending on your phone's dark mode.",
    idioma: 'Language', idiomaSub: 'It also sets which editions are preferred when searching: in English, ISBN 978-0 and 978-1 editions.',
    perfil: 'Profile',
    perfilSub: 'Each person has their own library and signs in with a PIN. Books are saved to the sheet, so you can see them on any device. Without a profile, they stay only on this phone.',
    urlWeb: 'Web app URL (ends in /exec)', eligePerfil: 'Choose your profile', entrar: 'Sign in',
    estasEn: "You're in the library of", sincronizar: 'Sync', cambiarPerfil: 'Switch profile',
    mostrarReto: 'Show my challenge to others',
    mostrarRetoSub: "Only how many books you've read this year and your goal, in other profiles' Activity.",
    copia: 'Backup', copiaSub: 'A file with all your books and series.',
    exportar: 'Export', importar: 'Import', creditos: 'Book data: Open Library and Wikidata.',
    todos: 'All', leyendo: 'Reading', porLeer: 'To read', leidos: 'Read', deseos: 'Wishlist',
    prestados: 'Lent out', valorados: '★ Rated', estrella: '1 star', estrellas: '{n} stars',
    registrados: 'Catalogued', enTotal: 'in total', enCasa: 'At home', libro: 'book', libros: 'books',
    ahora: 'now', esteAnio: '{n} this year',
    teFalta1: "You're missing 1 book", teFaltan: "You're missing {n} books", sagasAMedias: 'Unfinished series: {nombres}',
    yMas: ' and {n} more', leyendoAhora: 'Reading now', enPausa: 'Paused',
    edicionesEspeciales: 'Special editions', miEstanteria: 'My bookshelf', deTotal: '{n} of {total}',
    nadaFiltro: 'Nothing here with that filter.', vaciaTitulo: 'Your library is empty',
    vaciaSub: "Scan a book's barcode to get started.", primerLibro: 'Add your first book',
    leido: 'Read', pausado: 'Paused', enDeseos: 'On wishlist', teFalta: 'Missing', este: 'This one',
    tuBiblioteca: 'Your library', miReto: 'My {anio} challenge', deMeta: '{n} of {meta} books',
    cuantosAnio: 'How many books do you want to read this year? You have {n} so far.',
    cambiarMeta: 'Change goal', elegirMeta: 'Set a goal', guardarMeta: 'Save goal',
    unLibroMenos: 'One book fewer', unLibroMas: 'One book more', librosAnioAria: 'Books you want to read in {anio}',
    paginasLeidas: 'Pages read', enAnio: 'in {anio}', autorMasLeido: 'Most-read author',
    aunNinguno: 'none yet', sagasCompletas: 'Complete series', deSagas: '{n} of {total}',
    conTodosTomos: 'with every volume', librosPorMes: 'Books per month',
    dondeEstan: 'Where your books are', reordenar: 'Rearrange', listo: 'Done',
    prestadosFuera: 'Lent out: {n}',
    baldasVacio: 'When you add books with a shelf, you will see how they are spread out here.',
    balda: 'Shelf {n}', sinUbicacion: 'No location',
    librosLeidos: '{n} books read', libroLeido: '1 book read',
    soloMovil: 'Only on this phone, no profile', sincronizado: '{nombre}: synced with the sheet',
    eligePerfilPin: 'Choose a profile and enter the PIN', entrando: 'Signing in…',
    hola: '✅ Hi, {nombre}. {n} books.', noEntrar: "❌ Couldn't sign in: {error}",
    sesionCaducada: '🔒 Your session has expired. Sign in again with your PIN.',
    isbnNoValido: "That ISBN doesn't look valid", isbnRevisa: "That ISBN doesn't look valid: check the numbers",
    buscando: 'Searching…', buscandoBN: 'Searching the National Library…',
    noEncuentro: "I can't find it in any database. Fill it in by hand.",
    sincronizando: 'Syncing…', alDia: '☁️ Up to date',
    metaToast: '🎯 Your {anio} goal: {n} {libros}',
    copiaImportada: '✅ Backup imported: {n} books', noImportar: "❌ Couldn't import: {error}",
    borrarLibro: 'Delete this book from your library?',
    borrarSaga: 'Delete the series? The books stay, they just get unlinked.',
    cambiosSinEnviar: 'There are {n} changes not yet sent to the sheet. They will be sent next time you sign in. Leave?',
    sinPerfiles: 'No profiles: create them in Apps Script', noCargarPerfiles: "Couldn't load the profiles",
    pinIncorrecto: 'Wrong PIN', perfilNoExiste: "that profile doesn't exist",
    terminadoToca: 'Finished? Tap here to mark it as read',
    sagaGuardada: 'Series saved', faltaTitulo: 'The title is missing',
    noSaga: "I couldn't find any series. Tap here to create it by hand.",
    fotoGuardada: '📷 Spine photo saved', fotoNoGuardada: "Couldn't save the photo",
    tu: '(you)',
    retoCumplido: 'Challenge complete!', retoPropina: 'Challenge complete! You are {n} over.',
    esteMes: 'this month', en1Mes: 'in 1 month', enMeses: 'in {n} months',
    teQueda1: 'You have 1 book to go {plazo}.', teQuedan: 'You have {n} books to go {plazo}.',
    porDelante: 'You are {n} ahead of pace. ', porDetras: 'You are {n} behind pace. ',
    justoRitmo: 'You are right on pace. ', nLibros: '{n} books', unLibro: '1 book'
  }
};

function idiomaGuardado() {
  try {
    const v = JSON.parse(localStorage.getItem('mb_idioma'));
    return IDIOMAS.includes(v) ? v : 'es';
  } catch (e) { return 'es'; }
}

let idiomaActualValor = typeof localStorage !== 'undefined' ? idiomaGuardado() : 'es';
const idiomaActual = () => idiomaActualValor;

function t(clave, vars) {
  let s = (TEXTOS_IDIOMA[idiomaActualValor] || {})[clave] ?? TEXTOS_IDIOMA.es[clave] ?? clave;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll('{' + k + '}', v);
  return s;
}

// Prefijos ISBN preferidos según idioma: es → España (978-84, 979-13),
// en → mundo anglófono (978-0, 978-1: EE. UU., Reino Unido, Canadá en inglés…)
const PREFIJOS_ISBN = { es: ['97884', '97913'], en: ['9780', '9781'] };

function elegirIsbnPorIdioma(lista, idioma) {
  const l = (lista || []).filter(i => String(i).length === 13);
  for (const p of PREFIJOS_ISBN[idioma] || PREFIJOS_ISBN.es) {
    const encontrado = l.find(i => String(i).startsWith(p));
    if (encontrado) return encontrado;
  }
  return l[0] || (lista || [])[0] || '';
}

// Pinta los textos fijos del HTML marcados con data-i18n / data-i18n-ph / data-i18n-aria
function aplicarIdioma(idioma) {
  if (IDIOMAS.includes(idioma)) idiomaActualValor = idioma;
  if (typeof document === 'undefined') return idiomaActualValor;
  document.documentElement.lang = idiomaActualValor;
  document.title = t('app');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  document.querySelectorAll('#selectorIdioma button').forEach(b =>
    b.classList.toggle('active', b.dataset.idioma === idiomaActualValor));
  return idiomaActualValor;
}

if (typeof module !== 'undefined') {
  module.exports = { IDIOMAS, TEXTOS_IDIOMA, t, idiomaActual, aplicarIdioma, elegirIsbnPorIdioma, PREFIJOS_ISBN };
}
