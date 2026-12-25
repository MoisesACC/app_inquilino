import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { Contrato, Cuarto, Perfil } from '../../types/database';
import { formatCurrency } from '../../utils/formatters';
import { translateError } from '../../utils/errorMessages';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/Toast';

interface EditarContratoModalProps {
  open: boolean;
  onClose: () => void;
  contrato: (Contrato & { cuartos?: Cuarto; perfiles?: Perfil }) | null;
}

export const EditarContratoModal: React.FC<EditarContratoModalProps> = ({
  open,
  onClose,
  contrato,
}) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [montoAlquiler, setMontoAlquiler] = useState(0);
  const [montoGarantia, setMontoGarantia] = useState(0);
  const [incluyeCable, setIncluyeCable] = useState(false);
  const [montoCable, setMontoCable] = useState(20);
  const [diaCorte, setDiaCorte] = useState(1);
  const [fechaInicio, setFechaInicio] = useState('');
  const [mesAdelantado, setMesAdelantado] = useState(true);
  const [sincronizarPendientes, setSincronizarPendientes] = useState(true);

  useEffect(() => {
    if (open && contrato) {
      setMontoAlquiler(Number(contrato.monto_alquiler));
      setMontoGarantia(Number(contrato.monto_garantia));
      setIncluyeCable(Boolean(contrato.incluye_cable));
      setMontoCable(Number(contrato.monto_cable || 20));
      setDiaCorte(Number(contrato.dia_corte));
      setFechaInicio(contrato.fecha_inicio);
      setMesAdelantado(Boolean(contrato.mes_adelantado_inicial));
      setSincronizarPendientes(true);
    }
  }, [open, contrato]);

  const totalMensual = Number(montoAlquiler || 0) + (incluyeCable ? Number(montoCable || 0) : 0);

  const updateContratoMutation = useMutation({
    mutationFn: async () => {
      if (!contrato) return;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaInicio)) {
        throw new Error('Ingrese una fecha de inicio valida.');
      }
      if (!Number.isInteger(diaCorte) || diaCorte < 1 || diaCorte > 31) {
        throw new Error('El dia de corte debe estar entre 1 y 31.');
      }
      if (!Number.isFinite(montoAlquiler) || montoAlquiler <= 0) {
        throw new Error('El monto de alquiler debe ser mayor a S/ 0.00.');
      }
      if (!Number.isFinite(montoGarantia) || montoGarantia < 0) {
        throw new Error('La garantia no puede ser negativa.');
      }
      if (!Number.isFinite(montoCable) || montoCable < 0) {
        throw new Error('La tarifa de cable no puede ser negativa.');
      }

      const { error } = await supabase
        .from('contratos')
        .update({
          monto_alquiler: montoAlquiler,
          monto_garantia: montoGarantia,
          incluye_cable: incluyeCable,
          monto_cable: montoCable,
          dia_corte: diaCorte,
          fecha_inicio: fechaInicio,
          mes_adelantado_inicial: mesAdelantado,
          updated_at: new Date().toISOString(),
        })
        .eq('id', contrato.id);

      if (error) throw error;

      if (sincronizarPendientes) {
        const cableAplicado = incluyeCable ? montoCable : 0;
        const { error: pagoSyncError } = await supabase
          .from('pagos')
          .update({
            monto_base: montoAlquiler,
            monto_cable: cableAplicado,
            monto_total: montoAlquiler + cableAplicado,
            updated_at: new Date().toISOString(),
          })
          .eq('contrato_id', contrato.id)
          .eq('estado', 'PENDIENTE')
          .is('comprobante_url', null);

        if (pagoSyncError) throw pagoSyncError;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cuartos'] });
      queryClient.invalidateQueries({ queryKey: ['contratos-activos'] });
      queryClient.invalidateQueries({ queryKey: ['contratos-admin-list'] });
      queryClient.invalidateQueries({ queryKey: ['contratos-activos-para-pagos'] });
      queryClient.invalidateQueries({ queryKey: ['pagos-admin'] });
      queryClient.invalidateQueries({ queryKey: ['contrato-activo'] });
      queryClient.invalidateQueries({ queryKey: ['ultimo-pago-inquilino'] });
      showToast('Contrato actualizado. El inquilino vera la nueva tarifa al ingresar.', 'success');
      onClose();
    },
    onError: (err: unknown) => {
      showToast(translateError(err, 'No se pudo actualizar el contrato.'), 'error');
    },
  });

  if (!contrato) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Editar Contrato · ${contrato.cuartos?.numero || 'Habitacion'}`}
      subtitle={contrato.perfiles?.nombre_completo || contrato.perfiles?.email || 'Inquilino'}
      maxWidthClass="max-w-lg"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          updateContratoMutation.mutate();
        }}
        className="p-5 space-y-4 text-xs"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Alquiler mensual (S/)
            </label>
            <input
              type="number"
              step="5"
              min="1"
              required
              value={montoAlquiler}
              onChange={(e) => setMontoAlquiler(Number(e.target.value))}
              className="w-full min-w-0 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
            />
          </div>

          <div className="min-w-0">
            <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Garantia (S/)
            </label>
            <input
              type="number"
              step="10"
              min="0"
              value={montoGarantia}
              onChange={(e) => setMontoGarantia(Number(e.target.value))}
              className="w-full min-w-0 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Fecha de inicio
            </label>
            <input
              type="date"
              required
              value={fechaInicio}
              onChange={(e) => setFechaInicio(e.target.value)}
              className="w-full min-w-0 max-w-full appearance-none border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
            />
          </div>

          <div className="min-w-0">
            <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Dia de corte mensual (1-31)
            </label>
            <input
              type="number"
              min="1"
              max="31"
              required
              value={diaCorte}
              onChange={(e) => setDiaCorte(Number(e.target.value))}
              className="w-full min-w-0 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
            />
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="flex items-center gap-2 cursor-pointer select-none text-zinc-800 dark:text-zinc-200">
              <input
                type="checkbox"
                checked={incluyeCable}
                onChange={(e) => setIncluyeCable(e.target.checked)}
                className="rounded border-zinc-300 dark:border-zinc-700 text-zinc-900"
              />
              <span>Incluye servicio de TV por Cable</span>
            </label>

            {incluyeCable && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Tarifa cable (S/):</span>
                <input
                  type="number"
                  step="5"
                  min="0"
                  value={montoCable}
                  onChange={(e) => setMontoCable(Number(e.target.value))}
                  className="w-24 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
                />
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 cursor-pointer select-none text-zinc-800 dark:text-zinc-200">
            <input
              type="checkbox"
              checked={mesAdelantado}
              onChange={(e) => setMesAdelantado(e.target.checked)}
              className="rounded border-zinc-300 dark:border-zinc-700 text-zinc-900"
            />
            <span>Modalidad de mes adelantado</span>
          </label>

          <label className="flex items-start gap-2 cursor-pointer select-none text-zinc-600 dark:text-zinc-400">
            <input
              type="checkbox"
              checked={sincronizarPendientes}
              onChange={(e) => setSincronizarPendientes(e.target.checked)}
              className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 text-zinc-900"
            />
            <span>
              Actualizar tambien recibos en estado PENDIENTE (sin comprobante) de este contrato. Los pagos ya aprobados no se modifican.
            </span>
          </label>
        </div>

        <div className="bg-zinc-50 dark:bg-zinc-950 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <span className="text-zinc-600 dark:text-zinc-400">Nueva cuota mensual total</span>
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
            {formatCurrency(totalMensual)}
          </span>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-lg font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={updateContratoMutation.isPending}
            className="bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50"
          >
            {updateContratoMutation.isPending ? 'Guardando...' : 'Guardar contrato'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
