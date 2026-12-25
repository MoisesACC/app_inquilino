import imageCompression from 'browser-image-compression';

export interface CompressionOptions {
  maxSizeMB?: number;
  maxWidthOrHeight?: number;
  useWebWorker?: boolean;
}

const MAX_HARD_BYTES = 1800 * 1024; // 1.8 MB (por debajo del limite de 2 MB en Supabase)

/**
 * Optimiza capturas de pago y fotografias de averias manteniendo alta nitidez.
 * Incluye respaldo automatico a JPEG para navegadores como Safari iOS donde
 * WebP puede hacer fallback a PNG pesado.
 */
export async function compressImage(
  file: File,
  customOptions?: CompressionOptions
): Promise<File> {
  const fileNameWithoutExt =
    file.name.substring(0, file.name.lastIndexOf('.')) || file.name || 'imagen';

  const baseOptions = {
    maxSizeMB: customOptions?.maxSizeMB ?? 0.65, // ~650 KB para vouchers Yape y texto fino nitido
    maxWidthOrHeight: customOptions?.maxWidthOrHeight ?? 2048,
    useWebWorker: customOptions?.useWebWorker ?? true,
    initialQuality: 0.92,
  };

  try {
    let resultBlob = await imageCompression(file, {
      ...baseOptions,
      fileType: 'image/webp',
    });

    // Safari iOS puede devolver image/png si no codifica WebP via canvas;
    // en ese caso (o si sigue muy pesado) recomprimimos a JPEG nitido.
    const webpFailed = resultBlob.type && resultBlob.type !== 'image/webp';
    if (webpFailed || resultBlob.size > MAX_HARD_BYTES) {
      resultBlob = await imageCompression(file, {
        maxSizeMB: 0.65,
        maxWidthOrHeight: 1920,
        useWebWorker: true,
        fileType: 'image/jpeg',
        initialQuality: 0.88,
      });
    }

    // Ultimo seguro si la foto original es muy grande
    if (resultBlob.size > MAX_HARD_BYTES) {
      resultBlob = await imageCompression(file, {
        maxSizeMB: 0.45,
        maxWidthOrHeight: 1440,
        useWebWorker: true,
        fileType: 'image/jpeg',
        initialQuality: 0.78,
      });
    }

    const finalMime =
      resultBlob.type === 'image/webp'
        ? 'image/webp'
        : resultBlob.type === 'image/png'
        ? 'image/png'
        : 'image/jpeg';

    const ext = finalMime === 'image/webp' ? 'webp' : finalMime === 'image/png' ? 'png' : 'jpg';
    const finalName = `${fileNameWithoutExt}_${Date.now()}.${ext}`;

    return new File([resultBlob], finalName, {
      type: finalMime,
      lastModified: Date.now(),
    });
  } catch (error) {
    console.error('Error al comprimir la imagen:', error);
    throw new Error('No se pudo procesar la imagen seleccionada. Intente con otro archivo.');
  }
}
