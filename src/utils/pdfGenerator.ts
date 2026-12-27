import { Contrato, Cuarto, Perfil } from '../types/database';
import { formatCurrency, formatDate } from './formatters';

const DIRECCION_INMUEBLE =
  'Urb. Los Jazmines del Naranjal, Mz K1 Lt. 31, Calle Las Lilas - San Martin de Porres, Lima';

const NORMAS_CONVIVENCIA = [
  '1. No se permite tomar bebidas alcoholicas ni fomentar escandalos o ruidos molestos en horario nocturno que afecten el descanso de los demas ocupantes.',
  '2. Esta prohibido que otra persona resida en la habitacion ademas del inquilino principal sin autorizacion previa del propietario.',
  '3. El pago de la habitacion debe realizarse puntualmente bajo la modalidad de mes adelantado en la fecha de corte pactada.',
  '4. Respetar y mantener limpio el bano asignado, la habitacion y los espacios comunes del inmueble.',
  '5. Por seguridad nocturna obligatoria, cerrar siempre con llave y seguro la puerta principal de acceso a la calle al ingresar o salir.',
  '6. Reportar de inmediato cualquier averia sanitaria o electrica con evidencia fotografica en el portal de alquileres.',
  '7. En caso de incumplimiento reiterado de las normas establecidas, se comunicara al inquilino la necesidad de desocupar la habitacion otorgando un plazo razonable.',
];

interface OwnerInfo {
  nombre: string;
  dni: string;
  telefono: string;
}

function resolveOwner(adminPerfil?: Perfil | null): OwnerInfo {
  return {
    nombre: adminPerfil?.nombre_completo?.trim() || 'Moises Crisanto',
    dni: adminPerfil?.dni?.trim() || '48857227',
    telefono: adminPerfil?.telefono?.trim() || '927202015',
  };
}

function sanitizeFileName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
}

/**
 * Abre una pestana de vista previa de forma sincrona durante el clic del usuario
 * para evitar bloqueos de popups antes de cargar jsPDF de manera diferida.
 */
function openPendingPreviewWindow(): Window | null {
  try {
    const win = window.open('', '_blank');
    if (win) {
      win.document.title = 'Cargando vista previa PDF...';
      win.document.body.style.margin = '0';
      win.document.body.style.fontFamily = 'Inter, system-ui, sans-serif';
      win.document.body.style.background = '#09090b';
      win.document.body.style.color = '#e4e4e7';
      win.document.body.style.display = 'flex';
      win.document.body.style.alignItems = 'center';
      win.document.body.style.justifyContent = 'center';
      win.document.body.style.minHeight = '100vh';
      win.document.body.style.fontSize = '13px';
      win.document.body.textContent = 'Generando vista previa del documento PDF...';
    }
    return win;
  } catch {
    return null;
  }
}

function presentPdfInPreview(
  doc: {
    setProperties: (props: { title: string }) => void;
    output: (type: 'blob') => Blob;
    save: (filename: string) => void;
  },
  fileName: string,
  previewWindow: Window | null
): void {
  doc.setProperties({ title: fileName });
  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);

  if (previewWindow && !previewWindow.closed) {
    previewWindow.location.replace(blobUrl);
  } else {
    const fallbackWin = window.open(blobUrl, '_blank', 'noopener,noreferrer');
    if (!fallbackWin) {
      doc.save(fileName);
    }
  }

  window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 60_000);
}

/**
 * Genera y abre en vista previa (nueva pestana) el PDF individual de contrato.
 */
export async function descargarPdfContratoIndividual(
  contrato: Contrato & { cuartos?: Cuarto; perfiles?: Perfil },
  adminPerfil?: Perfil | null
): Promise<void> {
  const previewWindow = openPendingPreviewWindow();
  try {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const owner = resolveOwner(adminPerfil);
  const cuartoNumero = contrato.cuartos?.numero || `Cuarto ${contrato.cuarto_id}`;
  const piso = contrato.cuartos?.piso ?? 2;
  const inquilinoNombre = contrato.perfiles?.nombre_completo || contrato.perfiles?.email || 'Inquilino';
  const inquilinoDni = contrato.perfiles?.dni || 'No registrado';
  const inquilinoTel = contrato.perfiles?.telefono || 'No registrado';
  const alquiler = Number(contrato.monto_alquiler);
  const cable = contrato.incluye_cable ? Number(contrato.monto_cable) : 0;
  const totalMensual = alquiler + cable;

  const marginX = 20;
  const maxWidth = 170;
  let y = 22;

  // Titulo principal
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(24, 24, 27);
  doc.text('CONTRATO DE ALQUILER DE HABITACION', 105, y, { align: 'center' });
  y += 3;
  doc.setDrawColor(24, 24, 27);
  doc.setLineWidth(0.5);
  doc.line(52, y, 158, y);

  y += 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(39, 39, 42);

  const intro =
    `Se dispone el alquiler del ${cuartoNumero} ubicado en el piso ${piso} del inmueble situado en ` +
    `${DIRECCION_INMUEBLE}, a favor del Sr.(a) ${inquilinoNombre}. El acuerdo de pago mensual es de ` +
    `${formatCurrency(alquiler)} por concepto de habitacion (incluye servicios basicos de agua y luz), ` +
    `${contrato.incluye_cable ? `mas ${formatCurrency(cable)} por servicio opcional de TV por cable (Total mensual: ${formatCurrency(totalMensual)}), ` : ''}` +
    `bajo la modalidad de mes adelantado (sin garantia adicional` +
    `${Number(contrato.monto_garantia) > 0 ? `, con garantia registrada de ${formatCurrency(contrato.monto_garantia)}` : ''}).`;

  const introLines = doc.splitTextToSize(intro, maxWidth);
  doc.text(introLines, marginX, y);
  y += introLines.length * 5.2 + 4;

  // Cuadro resumen de condiciones
  doc.setFillColor(244, 244, 245);
  doc.setDrawColor(212, 212, 216);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, maxWidth, 30, 2, 2, 'FD');

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(24, 24, 27);
  doc.text('Resumen de condiciones vigentes', marginX + 4, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(63, 63, 70);
  doc.text(`Habitacion: ${cuartoNumero} (Piso ${piso})`, marginX + 4, y + 13);
  doc.text(`Fecha de ocupacion: ${formatDate(contrato.fecha_inicio)}`, marginX + 90, y + 13);
  doc.text(`Dia de corte mensual: Dia ${contrato.dia_corte} de cada mes`, marginX + 4, y + 19);
  doc.text(
    `TV por cable: ${contrato.incluye_cable ? `Si (${formatCurrency(cable)})` : 'No incluido'}`,
    marginX + 90,
    y + 19
  );
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(24, 24, 27);
  doc.text(`Cuota mensual total: ${formatCurrency(totalMensual)}`, marginX + 4, y + 25.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Estado de normas: ${contrato.reglas_aceptadas ? `Aceptadas (${formatDate(contrato.fecha_aceptacion_reglas)})` : 'Pendiente de aceptacion digital'}`,
    marginX + 90,
    y + 25.5
  );

  y += 38;

  // Normas de convivencia
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(24, 24, 27);
  doc.text('NORMAS DE CONVIVENCIA PARA EL INQUILINO', marginX, y);
  y += 2;
  doc.setLineWidth(0.3);
  doc.line(marginX, y, marginX + 86, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(39, 39, 42);

  for (const norma of NORMAS_CONVIVENCIA) {
    const lines = doc.splitTextToSize(norma, maxWidth);
    doc.text(lines, marginX, y);
    y += lines.length * 4.8 + 2.2;
  }

  y += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(
    'En senal de conformidad con las condiciones economicas y normas descritas, suscriben el presente contrato:',
    marginX,
    y
  );

  // Bloque de firmas
  y += 24;
  doc.setDrawColor(113, 113, 122);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, marginX + 68, y);
  doc.line(marginX + 98, y, marginX + 166, y);

  y += 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('FIRMA INQUILINO', marginX + 34, y, { align: 'center' });
  doc.text('FIRMA PROPIETARIO', marginX + 132, y, { align: 'center' });

  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(63, 63, 70);
  doc.text(`Nombre: ${inquilinoNombre}`, marginX, y);
  doc.text(`Dueno: ${owner.nombre}`, marginX + 98, y);
  y += 5;
  doc.text(`DNI: ${inquilinoDni}`, marginX, y);
  doc.text(`DNI: ${owner.dni}`, marginX + 98, y);
  y += 5;
  doc.text(`Celular: ${inquilinoTel}`, marginX, y);
  doc.text(`Celular: ${owner.telefono}`, marginX + 98, y);

  // Nota al pie
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(113, 113, 122);
  doc.text(
    '* El servicio adicional de TV por cable es opcional con tarifa vigente de S/ 20.00 mensuales.',
    105,
    278,
    { align: 'center' }
  );
  doc.text(
    `Documento emitido digitalmente el ${formatDate(new Date().toISOString())} · Proteccion de datos Ley N 29733 (Peru)`,
    105,
    284,
    { align: 'center' }
  );

  const fileName = `contrato_${sanitizeFileName(cuartoNumero)}_${sanitizeFileName(inquilinoNombre)}.pdf`;
  presentPdfInPreview(doc, fileName, previewWindow);
  } catch (err) {
    if (previewWindow && !previewWindow.closed) previewWindow.close();
    throw err;
  }
}

/**
 * Genera y abre en vista previa (nueva pestana) el PDF global de habitaciones activas.
 */
export async function descargarPdfReporteGlobal(
  cuartos: Cuarto[],
  contratosActivos: (Contrato & { cuartos?: Cuarto; perfiles?: Perfil })[],
  adminPerfil?: Perfil | null
): Promise<void> {
  const previewWindow = openPendingPreviewWindow();
  try {
    const { jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const owner = resolveOwner(adminPerfil);

  const totalCuartos = cuartos.length;
  const ocupados = contratosActivos.length;
  const disponibles = Math.max(0, totalCuartos - ocupados);
  const rentaMensualTotal = contratosActivos.reduce(
    (acc, c) => acc + Number(c.monto_alquiler) + (c.incluye_cable ? Number(c.monto_cable) : 0),
    0
  );

  // Encabezado
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(24, 24, 27);
  doc.text('REPORTE GLOBAL DE HABITACIONES Y CONTRATOS ACTIVOS', 14, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(82, 82, 91);
  doc.text(`${DIRECCION_INMUEBLE}`, 14, 24);
  doc.text(
    `Propietario: ${owner.nombre} (DNI ${owner.dni}) · Fecha de emision: ${formatDate(new Date().toISOString())}`,
    14,
    29.5
  );

  // Resumen ejecutivo
  doc.setFillColor(244, 244, 245);
  doc.setDrawColor(212, 212, 216);
  doc.roundedRect(14, 34, 269, 14, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(24, 24, 27);
  doc.text(`Total habitaciones: ${totalCuartos}`, 20, 42.5);
  doc.text(`Ocupadas: ${ocupados}`, 76, 42.5);
  doc.text(`Disponibles: ${disponibles}`, 118, 42.5);
  doc.text(`Renta mensual vigente: ${formatCurrency(rentaMensualTotal)}`, 164, 42.5);
  doc.text(`Proyeccion anual: ${formatCurrency(rentaMensualTotal * 12)}`, 230, 42.5);

  const sortedContratos = [...contratosActivos].sort((a, b) => a.cuarto_id - b.cuarto_id);

  const bodyRows = sortedContratos.map((c) => {
    const cuarto = c.cuartos || cuartos.find((q) => q.id === c.cuarto_id);
    const alquiler = Number(c.monto_alquiler);
    const cable = c.incluye_cable ? Number(c.monto_cable) : 0;
    return [
      cuarto?.numero || `Cuarto ${c.cuarto_id}`,
      `Piso ${cuarto?.piso ?? '-'}`,
      c.perfiles?.nombre_completo || c.perfiles?.email || '-',
      c.perfiles?.dni || '-',
      c.perfiles?.telefono || '-',
      formatDate(c.fecha_inicio),
      `Dia ${c.dia_corte}`,
      formatCurrency(alquiler),
      c.incluye_cable ? formatCurrency(cable) : 'No',
      formatCurrency(alquiler + cable),
    ];
  });

  autoTable(doc, {
    startY: 53,
    head: [[
      'Habitacion',
      'Piso',
      'Inquilino',
      'DNI',
      'Celular',
      'Inicio',
      'Corte',
      'Alquiler',
      'Cable',
      'Total Mes',
    ]],
    body: bodyRows,
    foot: [[
      'TOTAL ACTIVOS',
      `${ocupados} unid.`,
      '',
      '',
      '',
      '',
      '',
      formatCurrency(sortedContratos.reduce((a, c) => a + Number(c.monto_alquiler), 0)),
      formatCurrency(sortedContratos.reduce((a, c) => a + (c.incluye_cable ? Number(c.monto_cable) : 0), 0)),
      formatCurrency(rentaMensualTotal),
    ]],
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.8,
      textColor: [39, 39, 42],
      lineColor: [228, 228, 231],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [24, 24, 27],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [244, 244, 245],
      textColor: [24, 24, 27],
      fontStyle: 'bold',
    },
    columnStyles: {
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const fechaArchivo = new Date().toISOString().slice(0, 10);
  presentPdfInPreview(doc, `reporte_global_alquileres_${fechaArchivo}.pdf`, previewWindow);
  } catch (err) {
    if (previewWindow && !previewWindow.closed) previewWindow.close();
    throw err;
  }
}
