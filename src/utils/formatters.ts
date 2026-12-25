import type { Pago } from '../types/database';

/**
 * Formateador de moneda en Soles Peruanos (PEN) con dos decimales exactos.
 */
export function formatCurrency(amount: number): string {
  return `S/ ${Number(amount).toLocaleString('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Retorna la fecha actual en zona horaria de Peru (America/Lima) en formato YYYY-MM-DD.
 */
export function getPeruTodayISO(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/**
 * Retorna el periodo actual en zona horaria de Peru (America/Lima) en formato YYYY-MM.
 */
export function getPeruCurrentPeriod(): string {
  return getPeruTodayISO().slice(0, 7);
}

export type BillingCycleState =
  | 'AL_DIA'
  | 'EN_REVISION'
  | 'RECHAZADO'
  | 'POR_VENCER'
  | 'VENCIDO';

export interface BillingCycleStatus {
  periodoActual: string;
  fechaCorteISO: string;
  estado: BillingCycleState;
  diasAtraso: number;
}

/**
 * Calcula el estado real del ciclo de facturacion del mes en curso (America/Lima),
 * ajustando automaticamente el dia de corte en meses cortos (ej. febrero).
 */
export function getBillingCycleStatus(
  diaCorte: number,
  pagoPeriodoActual: Pago | null | undefined
): BillingCycleStatus {
  const hoyISO = getPeruTodayISO();
  const [yearStr, monthStr, dayStr] = hoyISO.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const ultimoDiaDelMes = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const diaCorteEfectivo = Math.max(1, Math.min(diaCorte, ultimoDiaDelMes));
  const fechaCorteISO = `${yearStr}-${monthStr}-${String(diaCorteEfectivo).padStart(2, '0')}`;
  const periodoActual = `${yearStr}-${monthStr}`;
  const diasAtraso = Math.max(0, day - diaCorteEfectivo);

  if (pagoPeriodoActual?.estado === 'APROBADO') {
    return { periodoActual, fechaCorteISO, estado: 'AL_DIA', diasAtraso: 0 };
  }
  if (pagoPeriodoActual?.estado === 'EN_REVISION') {
    return { periodoActual, fechaCorteISO, estado: 'EN_REVISION', diasAtraso: 0 };
  }
  if (pagoPeriodoActual?.estado === 'RECHAZADO') {
    return { periodoActual, fechaCorteISO, estado: 'RECHAZADO', diasAtraso };
  }
  if (diasAtraso > 0) {
    return { periodoActual, fechaCorteISO, estado: 'VENCIDO', diasAtraso };
  }
  return { periodoActual, fechaCorteISO, estado: 'POR_VENCER', diasAtraso: 0 };
}

/**
 * Formateador de fechas a formato estandar local (DD/MM/AAAA).
 */
export function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return '-';
  const [year, month, day] = dateString.split('T')[0].split('-');
  if (!year || !month || !day) return dateString;
  return `${day}/${month}/${year}`;
}

/**
 * Genera el enlace oficial a WhatsApp con un mensaje administrativo formal,
 * sin emojis ni signos de exclamacion, para el cobro de mensualidades.
 */
export function generateWhatsAppReminderUrl(params: {
  phone: string;
  tenantName: string;
  roomNumber: string;
  period: string;
  amount: number;
}): string {
  const cleanPhone = params.phone.replace(/\D/g, '');
  const phoneWithCountry = cleanPhone.startsWith('51') ? cleanPhone : `51${cleanPhone}`;

  const message = `Estimado(a) ${params.tenantName}, le saluda la administracion del inmueble. Le recordamos que el alquiler correspondiente al ${params.roomNumber} por el periodo ${params.period}, ascendente al monto de ${formatCurrency(params.amount)}, se encuentra pendiente. Agradeceremos adjuntar la constancia de pago en el sistema. Saludos cordiales.`;

  return `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(message)}`;
}
