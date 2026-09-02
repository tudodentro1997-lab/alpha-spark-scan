/**
 * Middleware de proteção contra NoSQL Injection e Prototype Pollution.
 *
 * Rejeita recursivamente req.body, req.query e req.params se qualquer chave
 * contiver operadores MongoDB ($), pontos (.), ou propriedades perigosas como
 * __proto__, constructor e prototype.
 */

function hasUnsafeKeys(obj, depth = 0) {
  if (depth > 10) return false; // Evita recursão infinita
  if (obj === null || obj === undefined) return false;
  if (typeof obj !== 'object') return false;

  // Arrays: verificar cada item
  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (hasUnsafeKeys(item, depth + 1)) return true;
    }
    return false;
  }

  // Objects: verificar chaves e valores
  for (const key of Object.keys(obj)) {
    // SECURITY: Bloqueia injeção NoSQL e Prototype Pollution
    if (
      key.startsWith('$') || 
      key.includes('.') || 
      key === '__proto__' || 
      key === 'constructor' || 
      key === 'prototype'
    ) {
      return true;
    }
    if (hasUnsafeKeys(obj[key], depth + 1)) return true;
  }

  return false;
}

export function mongoSanitize(req, res, next) {
  if (hasUnsafeKeys(req.body)) {
    return res.status(400).json({
      success: false,
      error: 'Payload contém operadores inválidos.'
    });
  }

  if (hasUnsafeKeys(req.query)) {
    return res.status(400).json({
      success: false,
      error: 'Payload contém operadores inválidos.'
    });
  }

  if (hasUnsafeKeys(req.params)) {
    return res.status(400).json({
      success: false,
      error: 'Payload contém operadores inválidos.'
    });
  }

  return next();
}
