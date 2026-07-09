/**
 * Middleware de proteção contra NoSQL Injection.
 *
 * Percorre recursivamente req.body, req.query e req.params,
 * rejeitando qualquer chave que comece com `$` (operadores MongoDB).
 * Leve, sem dependências externas.
 */

function hasDollarKeys(obj, depth = 0) {
  if (depth > 10) return false; // Evita recursão infinita
  if (obj === null || obj === undefined) return false;
  if (typeof obj !== 'object') return false;

  // Arrays: verificar cada item
  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (hasDollarKeys(item, depth + 1)) return true;
    }
    return false;
  }

  // Objects: verificar chaves e valores
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$')) return true;
    if (hasDollarKeys(obj[key], depth + 1)) return true;
  }

  return false;
}

export function mongoSanitize(req, res, next) {
  if (hasDollarKeys(req.body)) {
    return res.status(400).json({
      success: false,
      error: 'Payload contém operadores inválidos.'
    });
  }

  if (hasDollarKeys(req.query)) {
    return res.status(400).json({
      success: false,
      error: 'Query contém operadores inválidos.'
    });
  }

  if (hasDollarKeys(req.params)) {
    return res.status(400).json({
      success: false,
      error: 'Parâmetros contêm operadores inválidos.'
    });
  }

  return next();
}
