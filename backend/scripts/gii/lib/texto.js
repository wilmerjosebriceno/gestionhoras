/**
 * Normalizacion de texto para que sea representable tanto en UTF8 como en
 * LATIN9 (la base del proyecto usa LATIN9 y la del ERP UTF8).
 */

const REEMPLAZOS = {
  '\u2014': '-', '\u2013': '-', '\u2012': '-', '\u2015': '-',
  '\u201c': '"', '\u201d': '"', '\u2018': "'", '\u2019': "'",
  '\u2026': '...', '\u2192': '->', '\u2190': '<-', '\u21d2': '=>',
  '\u2194': '<->', '\u2022': '-', '\u00b7': '-',
  '\u2265': '>=', '\u2264': '<=', '\u2260': '!=',
  '\u2713': 'OK', '\u2714': 'OK', '\u2717': 'X', '\u2718': 'X',
  '\u20ac': 'EUR', '\u2122': '', '\u00ae': '', '\u00a9': '',
  '\u00a0': ' ',
};

/** Deja solo caracteres representables en ISO-8859-1/LATIN9. */
function limpiarTexto(valor) {
  return String(valor)
    .replace(/\u0000/g, '')
    .replace(/[\u2010-\u2015\u2018-\u201f\u2026\u2190-\u21ff\u2022\u00b7\u2264\u2265\u2260\u2713\u2714\u2717\u2718\u20ac\u2122\u00ae\u00a9]/g,
      (c) => (REEMPLAZOS[c] !== undefined ? REEMPLAZOS[c] : '?'))
    .replace(/[^\u0000-\u00ff]/g, '?');
}

/** Limpia recursivamente cadenas y arreglos de cadenas. */
function limpiar(valor) {
  if (typeof valor === 'string') return limpiarTexto(valor);
  if (Array.isArray(valor)) return valor.map(limpiar);
  return valor;
}

module.exports = { limpiarTexto, limpiar };
