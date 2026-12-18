import { supabase } from '../lib/supabase';

export type PrivateBucket = 'comprobantes-yape' | 'fotos-incidencias';

/**
 * Extrae la ruta interna del objeto dentro del bucket, soportando tanto
 * rutas relativas nuevas ("uid/archivo.webp") como URLs publicas heredadas.
 */
function extractObjectPath(bucket: PrivateBucket, storedValue: string): string {
  const marker = `/${bucket}/`;
  const idx = storedValue.indexOf(marker);
  if (idx !== -1) {
    return decodeURIComponent(storedValue.slice(idx + marker.length).split('?')[0]);
  }
  return storedValue;
}

/**
 * Genera una URL firmada temporal (5 minutos) para acceder a archivos
 * almacenados en buckets privados bajo politicas RLS de Storage.
 */
export async function getSignedStorageUrl(
  bucket: PrivateBucket,
  storedValue: string,
  expiresInSeconds = 300
): Promise<string> {
  const objectPath = extractObjectPath(bucket, storedValue);
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(objectPath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error('No se pudo obtener acceso temporal al archivo.');
  }

  return data.signedUrl;
}
