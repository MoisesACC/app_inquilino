import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import {
  CategoriaGasto,
  Contrato,
  Cuarto,
  EstadoGasto,
  GastoInmueble,
  Pago,
  ServicioMensual,
} from '../../types/database';
import { formatCurrency, formatDate, getPeruCurrentPeriod, getPeruTodayISO } from '../../utils/formatters';
import { translateError } from '../../utils/errorMessages';
import { Badge } from '../Badge';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { useToast } from '../ui/Toast';
import { ServiciosPredio } from './ServiciosPredio';
import { Landmark, Plus, CheckCircle2, Edit2, AlertTriangle, TrendingUp, ChevronDown } from 'lucide-react';

interface DashboardFinancieroProps {
  cuartos: Cuarto[];
  contratos: Contrato[];
}

export const DashboardFinanciero: React.FC<DashboardFinancieroProps> = ({ cuartos, contratos }) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const periodoActual = getPeruCurrentPeriod();
  const anioActual = Number(periodoActual.slice(0, 4));
  const mesActual = Number(periodoActual.slice(5, 7));

  const [showGastoModal, setShowGastoModal] = useState(false);
  const [autovaluoExpanded, setAutovaluoExpanded] = useState(false);
  const [editingGasto, setEditingGasto] = useState<GastoInmueble | null>(null);
  const [anioInput, setAnioInput] = useState(anioActual);
  const [categoriaInput, setCategoriaInput] = useState<CategoriaGasto>('AUTOVALUO');
  const [conceptoInput, setConceptoInput] = useState('Impuesto Predial y Arbitrios (Autovaluo anual)');
  const [montoInput, setMontoInput] = useState(1300);
  const [estadoInput, setEstadoInput] = useState<EstadoGasto>('PENDIENTE');
  const [fechaVencInput, setFechaVencInput] = useState(`${anioActual}-03-01`);
  const [notasInput, setNotasInput] = useState('');

  // Pagos aprobados del periodo actual
  const { data: pagosPeriodo = [] } = useQuery<Pago[]>({
    queryKey: ['pagos-periodo-dashboard', periodoActual],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pagos')
        .select('*')
        .eq('periodo', periodoActual);
      if (error) throw error;
      return data || [];
    },
  });

  // Gastos del inmueble / Autovaluo del anio
  const { data: gastos = [] } = useQuery<GastoInmueble[]>({
    queryKey: ['gastos-inmueble'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gastos_inmueble')
        .select('*')
        .order('anio', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  // Servicios del periodo actual (comparte cache con ServiciosPredio)
  const { data: serviciosMesActual = [] } = useQuery<ServicioMensual[]>({
    queryKey: ['servicios-mensuales', periodoActual],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('servicios_mensuales')
        .select('*, servicios_config(*)')
        .eq('periodo', periodoActual)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data as unknown as ServicioMensual[]) || [];
    },
  });

  // Calculos ejecutivos
  const totalCuartos = cuartos.length;
  const ocupadosCount = cuartos.filter(
    (c) => c.estado === 'OCUPADO' || contratos.some((con) => con.cuarto_id === c.id)
  ).length;
  const disponiblesCount = totalCuartos - ocupadosCount;
  const tasaOcupacion = totalCuartos > 0 ? Math.round((ocupadosCount / totalCuartos) * 100) : 0;

  const rentaMensualProyectada = contratos.reduce(
    (acc, curr) => acc + Number(curr.monto_alquiler) + (curr.incluye_cable ? Number(curr.monto_cable) : 0),
    0
  );
  const rentaAnualProyectada = rentaMensualProyectada * 12;

  const recaudadoMes = pagosPeriodo
    .filter((p) => p.estado === 'APROBADO')
    .reduce((acc, p) => acc + Number(p.monto_total), 0);
  const porcentajeCobro =
    rentaMensualProyectada > 0
      ? Math.min(100, Math.round((recaudadoMes / rentaMensualProyectada) * 100))
      : 0;

  const gastosAnioActual = gastos.filter((g) => g.anio === anioActual);
  const totalGastosAnuales = gastosAnioActual.reduce((acc, g) => acc + Number(g.monto), 0);
  const provisionMensualAutovaluo = totalGastosAnuales / 12;
  const totalServiciosMes = serviciosMesActual.reduce((acc, s) => acc + Number(s.monto), 0);
  const balanceNetoMes = recaudadoMes - totalServiciosMes - provisionMensualAutovaluo;
  const ingresoNetoAnual = Math.max(0, rentaAnualProyectada - totalGastosAnuales);

  const autovaluoActual = gastosAnioActual.find((g) => g.categoria === 'AUTOVALUO');
  const alertaAutovaluo =
    autovaluoActual &&
    autovaluoActual.estado === 'PENDIENTE' &&
    mesActual >= 1 &&
    mesActual <= 4;

  const abrirNuevoGasto = () => {
    setEditingGasto(null);
    setAnioInput(anioActual);
    setCategoriaInput('AUTOVALUO');
    setConceptoInput('Impuesto Predial y Arbitrios (Autovaluo anual)');
    setMontoInput(1300);
    setEstadoInput('PENDIENTE');
    setFechaVencInput(`${anioActual}-03-01`);
    setNotasInput('');
    setShowGastoModal(true);
  };

  const abrirEditarGasto = (g: GastoInmueble) => {
    setEditingGasto(g);
    setAnioInput(g.anio);
    setCategoriaInput(g.categoria);
    setConceptoInput(g.concepto);
    setMontoInput(Number(g.monto));
    setEstadoInput(g.estado);
    setFechaVencInput(g.fecha_vencimiento || '');
    setNotasInput(g.notas || '');
    setShowGastoModal(true);
  };

  const saveGastoMutation = useMutation({
    mutationFn: async () => {
      if (!conceptoInput.trim()) throw new Error('Ingrese un concepto valido.');
      if (!Number.isFinite(montoInput) || montoInput < 0) throw new Error('Ingrese un monto valido.');

      const payload = {
        anio: anioInput,
        categoria: categoriaInput,
        concepto: conceptoInput.trim(),
        monto: montoInput,
        estado: estadoInput,
        fecha_vencimiento: fechaVencInput || null,
        fecha_pago: estadoInput === 'PAGADO' ? getPeruTodayISO() : null,
        notas: notasInput.trim() || null,
        updated_at: new Date().toISOString(),
      };

      if (editingGasto) {
        const { error } = await supabase
          .from('gastos_inmueble')
          .update(payload)
          .eq('id', editingGasto.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('gastos_inmueble').insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gastos-inmueble'] });
      showToast(editingGasto ? 'Registro de gasto actualizado.' : 'Gasto registrado correctamente.', 'success');
      setShowGastoModal(false);
    },
    onError: (err: unknown) => {
      showToast(translateError(err, 'No se pudo guardar el gasto.'), 'error');
    },
  });

  const marcarPagadoMutation = useMutation({
    mutationFn: async (gastoId: string) => {
      const { error } = await supabase
        .from('gastos_inmueble')
        .update({
          estado: 'PAGADO',
          fecha_pago: getPeruTodayISO(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', gastoId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gastos-inmueble'] });
      showToast('Autovaluo marcado como pagado.', 'success');
    },
    onError: (err: unknown) => {
      showToast(translateError(err, 'No se pudo actualizar el estado.'), 'error');
    },
  });

  return (
    <div data-tour="admin-dashboard" className="space-y-4">
      {/* Metricas Principales */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-card p-3.5 rounded-2xl">
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block font-medium">
            Ocupacion ({ocupadosCount}/{totalCuartos})
          </span>
          <div className="flex items-baseline justify-between mt-0.5">
            <span className="text-lg font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {tasaOcupacion}%
            </span>
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">
              {disponiblesCount} disp.
            </span>
          </div>
        </div>

        <div className="glass-card p-3.5 rounded-2xl">
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block font-medium">
            Renta Mensual Vigente
          </span>
          <span className="text-lg font-bold text-zinc-900 dark:text-zinc-100 tabular-nums block mt-0.5">
            {formatCurrency(rentaMensualProyectada)}
          </span>
        </div>

        <div className="glass-card p-3.5 rounded-2xl">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium truncate">
              Cobrado ({periodoActual})
            </span>
            <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
              {porcentajeCobro}%
            </span>
          </div>
          <span className="text-lg font-bold text-zinc-900 dark:text-zinc-100 tabular-nums block mt-0.5">
            {formatCurrency(recaudadoMes)}
          </span>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all"
              style={{ width: `${porcentajeCobro}%` }}
            />
          </div>
        </div>

        <div className="glass-card p-3.5 rounded-2xl">
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block font-medium">
            Balance Neto ({periodoActual})
          </span>
          <span
            className={`text-lg font-bold tabular-nums block mt-0.5 ${
              balanceNetoMes >= 0
                ? 'text-zinc-900 dark:text-zinc-100'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatCurrency(balanceNetoMes)}
          </span>
          <span className="text-[10px] text-zinc-500 dark:text-zinc-400 tabular-nums">
            Serv. {formatCurrency(totalServiciosMes)} · Autov. {formatCurrency(provisionMensualAutovaluo)}
          </span>
        </div>
      </div>

      {/* Modulo de Servicios Fijos y Variables del Predio */}
      <ServiciosPredio />

      {/* Bloque colapsable de Autovaluo y Obligaciones Anuales */}
      <div className="glass-card rounded-2xl p-3.5 md:p-4 space-y-3">
        <button
          type="button"
          onClick={() => setAutovaluoExpanded((prev) => !prev)}
          aria-expanded={autovaluoExpanded}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-zinc-900/6 dark:bg-white/10 flex items-center justify-center text-zinc-700 dark:text-zinc-200 shrink-0">
              <Landmark className="w-4 h-4 stroke-[1.75]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight truncate">
                Autovaluo y Gastos Anuales ({anioActual})
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums truncate">
                Provision: {formatCurrency(provisionMensualAutovaluo)}/mes · Proy. neta: {formatCurrency(ingresoNetoAnual)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {formatCurrency(totalGastosAnuales)}
            </span>
            <ChevronDown
              className={`w-4 h-4 stroke-[1.75] text-zinc-400 transition-transform ${
                autovaluoExpanded ? 'rotate-180' : ''
              }`}
            />
          </div>
        </button>

        {alertaAutovaluo && (
          <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 stroke-[1.75] shrink-0 mt-0.5" />
            <span>
              Recordatorio de temporada (febrero - marzo): el autovaluo {anioActual} por{' '}
              <strong className="tabular-nums">{formatCurrency(autovaluoActual.monto)}</strong> figura pendiente de pago.
            </span>
          </div>
        )}

        {autovaluoExpanded && (
          <div className="pt-2 border-t border-zinc-200/60 dark:border-white/10 space-y-2.5">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={abrirNuevoGasto}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 px-3 py-1.5 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5 stroke-[1.75]" />
                Registrar gasto
              </button>
            </div>

            {gastosAnioActual.length === 0 ? (
              <p className="text-xs text-zinc-400 dark:text-zinc-500 py-2">
                Sin gastos registrados para {anioActual}. Agregue el autovaluo anual para calcular su provision mensual.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200/60 dark:divide-white/10">
                {gastosAnioActual.map((g) => (
                  <div
                    key={g.id}
                    className="py-2.5 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-zinc-900 dark:text-zinc-100">{g.concepto}</span>
                        <Badge variant={g.estado === 'PAGADO' ? 'emerald' : 'amber'}>
                          {g.estado === 'PAGADO' ? 'Pagado' : 'Pendiente'}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                        {g.categoria}
                        {g.fecha_vencimiento ? ` · Vence: ${formatDate(g.fecha_vencimiento)}` : ''}
                        {g.fecha_pago ? ` · Pagado: ${formatDate(g.fecha_pago)}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums mr-1">
                        {formatCurrency(g.monto)}
                      </span>
                      {g.estado === 'PENDIENTE' && (
                        <button
                          type="button"
                          onClick={() => marcarPagadoMutation.mutate(g.id)}
                          disabled={marcarPagadoMutation.isPending}
                          title="Marcar este gasto como pagado"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 transition-colors disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 stroke-[1.75]" />
                          Marcar pagado
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => abrirEditarGasto(g)}
                        title="Editar gasto"
                        aria-label="Editar gasto"
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                      >
                        <Edit2 className="w-3.5 h-3.5 stroke-[1.75]" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Registrar / Editar Gasto */}
      <Modal
        open={showGastoModal}
        onClose={() => setShowGastoModal(false)}
        title={editingGasto ? 'Editar gasto del inmueble' : 'Registrar autovaluo o gasto'}
        subtitle="Visible unicamente para la administracion"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveGastoMutation.mutate();
          }}
          className="p-5 space-y-3.5 text-xs"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Categoria
              </label>
              <Select
                value={categoriaInput}
                onChange={(v) => setCategoriaInput(v as CategoriaGasto)}
                ariaLabel="Categoria de gasto"
                options={[
                  { value: 'AUTOVALUO', label: 'Autovaluo' },
                  { value: 'SERVICIOS', label: 'Servicios' },
                  { value: 'MANTENIMIENTO', label: 'Mantenimiento' },
                  { value: 'OTRO', label: 'Otro' },
                ]}
              />
            </div>

            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Ano fiscal
              </label>
              <input
                type="number"
                min="2020"
                max="2100"
                value={anioInput}
                onChange={(e) => setAnioInput(Number(e.target.value))}
                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Concepto
            </label>
            <input
              type="text"
              required
              value={conceptoInput}
              onChange={(e) => setConceptoInput(e.target.value)}
              placeholder="Ej. Impuesto Predial y Arbitrios (Autovaluo)"
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Monto (S/)
              </label>
              <input
                type="number"
                step="10"
                min="0"
                required
                value={montoInput}
                onChange={(e) => setMontoInput(Number(e.target.value))}
                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>

            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Estado
              </label>
              <Select
                value={estadoInput}
                onChange={(v) => setEstadoInput(v as EstadoGasto)}
                ariaLabel="Estado del gasto"
                options={[
                  { value: 'PENDIENTE', label: 'Pendiente' },
                  { value: 'PAGADO', label: 'Pagado' },
                ]}
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Fecha estimada de pago (febrero / marzo)
            </label>
            <input
              type="date"
              value={fechaVencInput}
              onChange={(e) => setFechaVencInput(e.target.value)}
              className="w-full appearance-none border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
            />
          </div>

          <div>
            <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Notas (opcional)
            </label>
            <textarea
              rows={2}
              value={notasInput}
              onChange={(e) => setNotasInput(e.target.value)}
              placeholder="Ej. Pagado en Municipalidad de San Martin de Porres"
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              <TrendingUp className="w-3.5 h-3.5 stroke-[1.75]" />
              Provision: {formatCurrency(Number(montoInput || 0) / 12)}/mes
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowGastoModal(false)}
                className="px-3 py-2 rounded-lg font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saveGastoMutation.isPending}
                className="bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-4 py-2 rounded-lg font-medium disabled:opacity-50"
              >
                {saveGastoMutation.isPending ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
};
