function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const status = [400, 413, 415].includes(err.status) ? err.status : 500;
  // Los errores del SDK y del parser pueden incluir cabeceras y datos personales.
  if (status === 500) console.error("Error interno al procesar la solicitud", req.method);
  res.status(status).json({
    ok: false,
    errors: [status === 500
      ? "Ocurrió un error inesperado en el servidor. Intenta de nuevo en unos minutos."
      : "No se pudo procesar la solicitud. Revisa los datos enviados."]
  });
}

module.exports = errorHandler;
