import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { Pago, Contrato, Cuarto, Perfil } from '../../types/database';
import {
  formatCurrency,
  formatDate,
  generateWhatsAppReminderUrl,
  getPeruCurrentPeriod,
  getPeruTodayISO,
} from '../../utils/formatters';
import { getSignedStorageUrl } from '../../utils/storage';
import { Badge } from '../Badge';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Select } from '../ui/Select';
import { useToast } from '../ui/Toast';
import { Check, X, Eye, MessageSquare, Plus, ExternalLink } from 'lucide-react';

export const PagosAdmin: React.FC = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [comprobanteModalUrl, setComprobanteModalUrl] = useState<string | null>(null);
  const [loadingComprobanteId, setLoadingComprobanteId] = useState<string | null>(null);
  const [pagoPorRechazar, setPagoPorRechazar] = useState<string | null>(null);
  const [showManualPagoModal, setShowManualPagoModal] = useState(false);

  const handleVerComprobante = async (pagoId: string, storedPath: string) => {
    try {
      setLoadingComprobanteId(pagoId);
      const signedUrl = await getSignedStorageUrl('comprobantes-yape', storedPath);
      setComprobanteModalUrl(signedUrl);
    } catch {
      showToast('No se pudo cargar el comprobante de pago.', 'error');
    } finally {
      setLoadingComprobanteId(null);
    }
  };

  // Estados para nuevo pago manual en efectivo
  const [contratoIdManual, setContratoIdManual] = useState('');
  const [periodoManual, setPeriodoManual] = useState(getPeruCurrentPeriod);
  const [observacionesManual, setObservacionesManual] = useState('Abono en efectivo presencial');

  // 1. Cargar Pagos con relaciones
  const { data: pagos = [], isLoading } = useQuery<Pago[]>({
    queryKey: ['pagos-admin'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pagos')
        .select('*, perfiles(*), contratos(*, cuartos(*))')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data as any) || [];
    },
  });

  // 2. Cargar Contratos activos para el registro de pago manual
  const { data: contratosActivos = [] } = useQuery<(Contrato & { perfiles: Perfil; cuartos: Cuarto })[]>({
    queryKey: ['contratos-activos-para-pagos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contratos')
        .select('*, perfiles(*), cuartos(*)')
        .eq('estado', 'ACTIVO');
      if (error) throw error;
      return (data as any) || [];
    },
  });

  // Mutacion: Aprobar pago
  const aprobarPagoMutation = useMutation({
    mutationFn: async (pagoId: string) => {
      const { error } = await supabase
        .from('pagos')
        .update({
          estado: 'APROBADO',
          fecha_revision: new Date().toISOString(),
          fecha_pago: getPeruTodayISO(),
        })
        .eq('id', pagoId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pagos-admin'] });
      queryClient.invalidateQueries({ queryKey: ['resumen-pagos'] });
      queryClient.invalidateQueries({ queryKey: ['count-pagos-pendientes'] });
    },
  });

  // Mutacion: Rechazar comprobante
  const rechazarPagoMutation = useMutation({
    mutationFn: async ({ pagoId, motivo }: { pagoId: string; motivo: string }) => {
      const { error } = await supabase
        .from('pagos')
        .update({
          estado: 'RECHAZADO',
          fecha_revision: new Date().toISOString(),
          observaciones: motivo.trim() || 'Comprobante no legible o monto discordante',
        })
        .eq('id', pagoId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pagos-admin'] });
      queryClient.invalidateQueries({ queryKey: ['count-pagos-pendientes'] });
      showToast('Comprobante rechazado.', 'info');
      setPagoPorRechazar(null);
    },
    onError: () => {
      showToast('No se pudo rechazar el comprobante.', 'error');
    },
  });

  // Mutacion: Registrar pago manual en efectivo (evita duplicados y reutiliza recibo PENDIENTE)
  const registrarPagoManualMutation = useMutation({
    mutationFn: async () => {
      const contrato = contratosActivos.find((c) => c.id === contratoIdManual);
      if (!contrato) throw new Error('Contrato no seleccionado');

      const existenteVigente = pagos.find(
        (p) =>
          p.contrato_id === contrato.id &&
          p.periodo === periodoManual &&
          (p.estado === 'APROBADO' || p.estado === 'EN_REVISION')
      );
      if (existenteVigente) {
        throw new Error(
          existenteVigente.estado === 'APROBADO'
            ? `Ya existe un pago aprobado para el periodo ${periodoManual}.`
            : `Ya existe un comprobante en revision para el periodo ${periodoManual}. Apruebelo o rechacelo antes de registrar otro.`
        );
      }

      const existentePendiente = pagos.find(
        (p) =>
          p.contrato_id === contrato.id &&
          p.periodo === periodoManual &&
          p.estado === 'PENDIENTE'
      );

      const montoBase = Number(contrato.monto_alquiler);
      const montoCable = contrato.incluye_cable ? Number(contrato.monto_cable) : 0;
      const montoTotal = montoBase + montoCable;
      const hoyPeru = getPeruTodayISO();
      const ahoraISO = new Date().toISOString();

      if (existentePendiente) {
        const { error } = await supabase
          .from('pagos')
          .update({
            monto_base: montoBase,
            monto_cable: montoCable,
            monto_total: montoTotal,
            metodo_pago: 'EFECTIVO',
            estado: 'APROBADO',
            fecha_pago: hoyPeru,
            fecha_revision: ahoraISO,
            observaciones: observacionesManual,
          })
          .eq('id', existentePendiente.id);
        if (error) throw error;
        return;
      }

      const { error } = await supabase.from('pagos').insert({
        contrato_id: contrato.id,
        inquilino_id: contrato.inquilino_id,
        periodo: periodoManual,
        monto_base: montoBase,
        monto_cable: montoCable,
        monto_total: montoTotal,
        metodo_pago: 'EFECTIVO',
        estado: 'APROBADO',
        fecha_pago: hoyPeru,
        fecha_revision: ahoraISO,
        observaciones: observacionesManual,
      });

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pagos-admin'] });
      queryClient.invalidateQueries({ queryKey: ['count-pagos-pendientes'] });
      setShowManualPagoModal(false);
      setContratoIdManual('');
    },
  });

  // Filtrado de pagos
  const pagosPendientes = pagos.filter((p) => p.estado === 'PENDIENTE' || p.estado === 'EN_REVISION');
  const pagosHistorial = pagos.filter((p) => p.estado === 'APROBADO' || p.estado === 'RECHAZADO');

  const getBadgeVariant = (estado: Pago['estado']) => {
    switch (estado) {
      case 'APROBADO':
        return 'emerald';
      case 'EN_REVISION':
        return 'amber';
      case 'PENDIENTE':
      case 'RECHAZADO':
        return 'rose';
      default:
        return 'zinc';
    }
  };

  const getEstadoLabel = (estado: Pago['estado']) => {
    switch (estado) {
      case 'APROBADO':
        return 'Aprobado';
      case 'EN_REVISION':
        return 'En revision (Yape)';
      case 'PENDIENTE':
        return 'Pendiente';
      case 'RECHAZADO':
        return 'Rechazado';
    }
  };

  if (isLoading) {
    return (
      <div className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
        Cargando registro contable de pagos...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
            Control de Recaudacion
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Validacion de transferencias Yape y cobros en efectivo
          </p>
        </div>
        <button
          onClick={() => setShowManualPagoModal(true)}
          className="inline-flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors"
        >
          <Plus className="w-3.5 h-3.5 stroke-[1.75]" />
          Registrar pago en efectivo
        </button>
      </div>

      {/* Seccion 1: Por revisar o cobrar */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider">
          Cuotas por regularizar ({pagosPendientes.length})
        </h3>

        {pagosPendientes.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-xl p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
            No existen pagos pendientes ni comprobantes por verificar en este momento.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {pagosPendientes.map((pago) => {
              const cuarto = pago.contratos?.cuartos;
              const inquilino = pago.perfiles;
              const telefono = inquilino?.telefono;

              return (
                <div
                  key={pago.id}
                  className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm">
                        {cuarto?.numero || 'Habitacion'}
                      </span>
                      <span className="text-zinc-400">·</span>
                      <span className="text-xs text-zinc-600 dark:text-zinc-300">
                        {inquilino?.nombre_completo || inquilino?.email}
                      </span>
                      <Badge variant={getBadgeVariant(pago.estado)}>
                        {getEstadoLabel(pago.estado)}
                      </Badge>
                    </div>

                    <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>Periodo: <strong className="text-zinc-800 dark:text-zinc-200 tabular-nums">{pago.periodo}</strong></span>
                      <span>Metodo: <strong className="text-zinc-800 dark:text-zinc-200">{pago.metodo_pago}</strong></span>
                      <span>
                        Monto total: <strong className="text-zinc-900 dark:text-zinc-100 tabular-nums">{formatCurrency(pago.monto_total)}</strong>
                        {Number(pago.monto_cable) > 0 && (
                          <span className="text-zinc-500 dark:text-zinc-400 text-[11px] ml-1">(incluye S/ 15 cable)</span>
                        )}
                      </span>
                    </div>

                    {pago.observaciones && (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 italic">
                        Nota: {pago.observaciones}
                      </p>
                    )}
                  </div>

                  {/* Acciones */}
                  <div className="flex items-center gap-2 self-end sm:self-center">
                    {pago.comprobante_url && (
                      <button
                        onClick={() => handleVerComprobante(pago.id, pago.comprobante_url!)}
                        disabled={loadingComprobanteId === pago.id}
                        title="Ver captura de Yape"
                        className="inline-flex items-center gap-1 text-xs border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-750 text-zinc-800 dark:text-zinc-200 px-2.5 py-1.5 rounded-lg transition-colors font-medium disabled:opacity-50"
                      >
                        <Eye className="w-3.5 h-3.5 stroke-[1.75]" />
                        {loadingComprobanteId === pago.id ? 'Cargando...' : 'Ver captura'}
                      </button>
                    )}

                    {telefono && (
                      <a
                        href={generateWhatsAppReminderUrl({
                          phone: telefono,
                          tenantName: inquilino?.nombre_completo || 'Inquilino',
                          roomNumber: cuarto?.numero || 'Habitacion',
                          period: pago.periodo,
                          amount: pago.monto_total,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Enviar recordatorio formal por WhatsApp"
                        className="inline-flex items-center gap-1 text-xs border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-750 text-zinc-800 dark:text-zinc-200 px-2.5 py-1.5 rounded-lg transition-colors font-medium"
                      >
                        <MessageSquare className="w-3.5 h-3.5 stroke-[1.75]" />
                        WhatsApp
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => setPagoPorRechazar(pago.id)}
                      disabled={rechazarPagoMutation.isPending}
                      title="Rechazar pago o comprobante"
                      aria-label="Rechazar pago o comprobante"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-50"
                    >
                      <X className="w-4 h-4 stroke-[1.75]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => aprobarPagoMutation.mutate(pago.id, {
                        onSuccess: () => showToast('Pago aprobado correctamente.', 'success'),
                        onError: () => showToast('No se pudo aprobar el pago.', 'error'),
                      })}
                      disabled={aprobarPagoMutation.isPending}
                      className="min-h-[36px] inline-flex items-center gap-1 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[1.75]" />
                      Aprobar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Seccion 2: Historial de Pagos Procesados */}
      <div className="space-y-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
        <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider">
          Historial de operaciones resueltas ({pagosHistorial.length})
        </h3>

        {/* Tarjetas moviles para historial (< 768px) */}
        <div className="md:hidden space-y-2.5">
          {pagosHistorial.length === 0 ? (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-xl p-5 text-center text-xs text-zinc-400 dark:text-zinc-500">
              Sin registros historicos archivados.
            </div>
          ) : (
            pagosHistorial.map((p) => (
              <div
                key={p.id}
                className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-xl p-3.5 shadow-xs space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {p.contratos?.cuartos?.numero || '-'} · {p.perfiles?.nombre_completo || p.perfiles?.email}
                  </span>
                  <Badge variant={getBadgeVariant(p.estado)}>
                    {getEstadoLabel(p.estado)}
                  </Badge>
                </div>
                <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
                  <span className="tabular-nums">Periodo {p.periodo} · {p.metodo_pago}</span>
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {formatCurrency(p.monto_total)}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                  Fecha: {formatDate(p.fecha_pago || p.updated_at)}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Tabla escritorio para historial (>= 768px) */}
        <div className="hidden md:block bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-zinc-600 dark:text-zinc-300">
              <thead className="bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 font-medium">
                <tr>
                  <th className="py-2.5 px-3">Cuarto / Inquilino</th>
                  <th className="py-2.5 px-3">Periodo</th>
                  <th className="py-2.5 px-3">Metodo</th>
                  <th className="py-2.5 px-3">Monto</th>
                  <th className="py-2.5 px-3">Estado</th>
                  <th className="py-2.5 px-3">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {pagosHistorial.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-zinc-400 dark:text-zinc-500">
                      Sin registros historicos archivados.
                    </td>
                  </tr>
                ) : (
                  pagosHistorial.map((p) => (
                    <tr key={p.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/40">
                      <td className="py-2.5 px-3 font-medium text-zinc-900 dark:text-zinc-100">
                        {p.contratos?.cuartos?.numero || '-'} · {p.perfiles?.nombre_completo || p.perfiles?.email}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums">{p.periodo}</td>
                      <td className="py-2.5 px-3">{p.metodo_pago}</td>
                      <td className="py-2.5 px-3 font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                        {formatCurrency(p.monto_total)}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge variant={getBadgeVariant(p.estado)}>
                          {getEstadoLabel(p.estado)}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {formatDate(p.fecha_pago || p.updated_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal Visualizador de Captura Yape */}
      <Modal
        open={Boolean(comprobanteModalUrl)}
        onClose={() => setComprobanteModalUrl(null)}
        title="Constancia de Transferencia Yape"
        maxWidthClass="max-w-lg"
      >
        {comprobanteModalUrl && (
          <div className="p-4 space-y-3">
            <div className="max-h-[72dvh] overflow-auto flex items-center justify-center bg-zinc-100 dark:bg-zinc-950 rounded-xl p-2">
              <img
                src={comprobanteModalUrl}
                alt="Comprobante Yape"
                className="rounded-lg max-w-full h-auto object-contain"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Verifique titular, hora, codigo de operacion y abono efectivo antes de aprobar.
              </p>
              <a
                href={comprobanteModalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 px-3 py-1.5 rounded-lg transition-colors shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5 stroke-[1.75]" />
                Abrir completa
              </a>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Registrar Pago en Efectivo */}
      <Modal
        open={showManualPagoModal}
        onClose={() => setShowManualPagoModal(false)}
        title="Registrar Pago en Efectivo"
        subtitle="Ingreso manual directo de mensualidad cobrada en fisico"
        maxWidthClass="max-w-md"
      >
        <div className="p-5 space-y-4">
          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Seleccionar Habitacion / Inquilino Activo
              </label>
              <Select
                value={contratoIdManual}
                onChange={setContratoIdManual}
                ariaLabel="Seleccionar Habitacion o Inquilino Activo"
                placeholder="Seleccione contrato..."
                options={contratosActivos.map((c) => ({
                  value: c.id,
                  label: `${c.cuartos?.numero || 'Habitacion'} · ${c.perfiles?.nombre_completo || c.perfiles?.email}`,
                  description: `Cuota mensual: ${formatCurrency(Number(c.monto_alquiler) + (c.incluye_cable ? Number(c.monto_cable) : 0))}`,
                }))}
              />
            </div>

            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Periodo de Cobro (YYYY-MM)
              </label>
              <input
                type="month"
                value={periodoManual}
                onChange={(e) => setPeriodoManual(e.target.value)}
                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>

            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Observaciones / Detalle
              </label>
              <input
                type="text"
                value={observacionesManual}
                onChange={(e) => setObservacionesManual(e.target.value)}
                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setShowManualPagoModal(false)}
              className="px-3 py-2 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => registrarPagoManualMutation.mutate(undefined, {
                onSuccess: () => showToast('Pago en efectivo registrado.', 'success'),
                onError: (err: unknown) => {
                  const msg =
                    err instanceof Error
                      ? err.message
                      : (err as { message?: string })?.message || 'No se pudo registrar el pago.';
                  showToast(msg, 'error');
                },
              })}
              disabled={!contratoIdManual || registrarPagoManualMutation.isPending}
              className="bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-4 py-2 rounded-lg text-xs font-medium transition-colors disabled:opacity-50"
            >
              {registrarPagoManualMutation.isPending ? 'Guardando...' : 'Confirmar cobro'}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(pagoPorRechazar)}
        onClose={() => setPagoPorRechazar(null)}
        onConfirm={(motivo) => {
          if (!pagoPorRechazar) return;
          rechazarPagoMutation.mutate({
            pagoId: pagoPorRechazar,
            motivo: motivo || '',
          });
        }}
        title="Rechazar comprobante"
        description="Indique el motivo del rechazo para que quede registrado en el historial del inquilino."
        withInput
        inputLabel="Motivo del rechazo"
        inputPlaceholder="Ej. Captura borrosa o monto incompleto"
        confirmLabel="Confirmar rechazo"
        variant="danger"
        isPending={rechazarPagoMutation.isPending}
      />
    </div>
  );
};
