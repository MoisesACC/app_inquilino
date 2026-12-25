/**
 * Traduce mensajes de error tecnicos o en ingles provenientes de Supabase Auth,
 * Storage, PostgREST o red a mensajes claros y sobrios en espanol.
 */
export function translateError(
  err: unknown,
  fallback = 'Ocurrio un error inesperado. Intente nuevamente.'
): string {
  const raw =
    typeof err === 'string'
      ? err
      : err instanceof Error
      ? err.message
      : (err as { message?: string; error_description?: string } | null)?.message ||
        (err as { error_description?: string } | null)?.error_description ||
        '';

  const msg = raw.trim();
  if (!msg) return fallback;

  const lower = msg.toLowerCase();

  // Supabase Auth
  if (lower.includes('invalid login credentials')) {
    return 'Correo o contrasena incorrectos.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Su cuenta aun no esta confirmada. Revise su correo o solicite activacion al propietario.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Este correo ya esta registrado. Inicie sesion o solicite una clave temporal.';
  }
  if (lower.includes('new password should be different')) {
    return 'La nueva contrasena debe ser diferente a la contrasena actual.';
  }
  if (lower.includes('password should be at least')) {
    return 'La contrasena debe tener al menos 6 caracteres.';
  }
  if (lower.includes('auth session missing') || lower.includes('jwt expired') || lower.includes('refresh token')) {
    return 'Su sesion ha expirado. Vuelva a iniciar sesion.';
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('only request this after')
  ) {
    return 'Demasiados intentos en poco tiempo. Espere unos segundos e intente nuevamente.';
  }
  if (
    lower.includes('unable to validate email') ||
    lower.includes('email address') && lower.includes('invalid')
  ) {
    return 'El formato del correo electronico no es valido.';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'El ingreso con Google aun no esta habilitado. Utilice Correo y Clave.';
  }
  if (lower.includes('signup is disabled')) {
    return 'El registro de cuentas nuevas esta deshabilitado temporalmente.';
  }

  // Supabase Storage
  if (lower.includes('exceeded the maximum allowed size') || lower.includes('payload too large')) {
    return 'La imagen supera el tamano maximo permitido (2 MB). Intente con otra fotografia.';
  }
  if (lower.includes('mime type') || lower.includes('invalid image')) {
    return 'Formato de imagen no permitido. Utilice archivos JPG, PNG o WebP.';
  }
  if (lower.includes('object not found')) {
    return 'No se encontro el archivo solicitado.';
  }

  // PostgreSQL / RLS / PostgREST
  if (lower.includes('row-level security')) {
    return 'No tiene permisos para realizar esta operacion.';
  }
  if (lower.includes('duplicate key value')) {
    return 'Ya existe un registro activo duplicado para estos datos.';
  }
  if (lower.includes('violates check constraint')) {
    return 'Uno de los valores ingresados no cumple con las reglas permitidas.';
  }
  if (lower.includes('violates foreign key constraint')) {
    return 'No se puede completar la operacion porque existen registros asociados.';
  }

  // Red
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('network request failed')
  ) {
    return 'Error de conexion. Verifique su acceso a internet e intente nuevamente.';
  }

  // Si el mensaje ya viene en espanol desde nuestros triggers/RPCs o validaciones, conservarlo
  return msg;
}
