/**
 * Middleware reutilizável de validação de body com Zod.
 *
 * Uso: router.post('/login', validateBody(loginSchema), controller.login)
 *
 * Em caso de validação falha, retorna 400 com detalhes dos erros.
 */
export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const errors = result.error.issues.map(issue => ({
        field: issue.path.join('.'),
        message: issue.message
      }));

      return res.status(400).json({
        success: false,
        error: 'Dados inválidos.',
        details: errors
      });
    }

    // Substitui req.body pelo objeto validado e sanitizado
    req.body = result.data;
    return next();
  };
}
