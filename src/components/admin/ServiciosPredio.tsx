import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { EstadoGasto, ServicioConfig, ServicioMensual, TipoServicio } from '../../types/database';
import { formatCurrency, formatDate, getPeruCurrentPeriod, getPeruTodayISO } from '../../utils/formatters';
import { translateError } from '../../utils/errorMessages';
import { Badge } from '../Badge';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { useToast } from '../ui/Toast';
import {
  Zap,
  ChevronDown,
  Copy,
  CheckCircle2,
  Edit2,
  Settings,
  Plus,
  RefreshCw,
} from 'lucide-react';

export const ServiciosPredio: React.FC = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const periodoActual = getPeruCurrentPeriod();

  const [periodoSeleccionado, setPeriodoSeleccionado] = useState(periodoActual);
  const [expanded, setExpanded] = useState(false);

  // Modal editar recibo del mes
  const [editingRecibo, setEditingRecibo] = useState<ServicioMensual | null>(null);
  const [montoReciboInput, setMontoReciboInput] = useState(0);
  const [estadoReciboInput, setEstadoReciboInput] = useState<EstadoGasto>('PENDIENTE');
  const [fechaPagoReciboInput, setFechaPagoReciboInput] = useState(getPeruTodayISO);
  const [notasReciboInput, setNotasReciboInput] = useState('');

  // Modal configurar plantilla de servicios
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [editingConfig, setEditingConfig] = useState<ServicioConfig | null>(null);
  const [nombreCfg, setNombreCfg] = useState('');
  const [tipoCfg, setTipoCfg] = useState<TipoServicio>('OTRO');
  const [codigoCfg, setCodigoCfg] = useState('');
  const [esFijoCfg, setEsFijoCfg] = useState(false);
  const [montoHabCfg, setMontoHabCfg] = useState(0);

  // 1. Plantilla de servicios activos
  const { data: serviciosConfig = [] } = useQuery<ServicioConfig[]>({
    queryKey: ['servicios-config'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('servicios_config')
        .select('*')
        .eq('activo', true)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data || [];
    },
  });

  // 2. Recibos del periodo seleccionado
  const { data: recibosMes = [], isLoading: loadingRecibos } = useQuery<ServicioMensual[]>({
    queryKey: ['servicios-mensuales', periodoSeleccionado],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('servicios_mensuales')
        .select('*, servicios_config(*)')
        .eq('periodo', periodoSeleccionado)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data as unknown as ServicioMensual[]) || [];
    },
  });

  const totalMes = recibosMes.reduce((acc, r) => acc + Number(r.monto), 0);
  const pagadosCount = recibosMes.filter((r) => r.estado === 'PAGADO').length;
  const faltantesParaGenerar = serviciosConfig.filter(
    (cfg) => !recibosMes.some((r) => r.servicio_id === cfg.id)
  );

  // Mutacion: Cargar los servicios activos faltantes para el periodo seleccionado
  const generarMesMutation = useMutation({
    mutationFn: async () => {
      if (faltantesParaGenerar.length === 0) return;
      const rows = faltantesParaGenerar.map((cfg) => ({
        servicio_id: cfg.id,
        periodo: periodoSeleccionado,
        monto: cfg.es_monto_fijo ? Number(cfg.monto_habitual) : 0,
        estado: 'PENDIENTE' as const,
        notas: cfg.es_monto_fijo
          ? 'Tarifa fija precargada automaticamente'
          : `Monto variable (referencia anterior: ${formatCurrency(cfg.monto_habitual)})`,
      }));
      const { error } = await supabase.from('servicios_mensuales').insert(rows);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['servicios-mensuales', periodoSeleccionado] });
      showToast(`Servicios precargados para el periodo ${periodoSeleccionado}.`, 'success');
    },
    onError: (err: unknown) => {
      showToast(translateError(err, 'No se pudieron cargar los servicios del mes.'), 'error');
    },
  });

  // Mutacion: Actualizar recibo mensual
  const updateReciboMutation = useMutation({
    mutationFn: async () => {
      if (!editingRecibo) return;
      if (!Number.isFinite(montoReciboInput) || montoReciboInput < 0) {
        throw new Error('Ingrese un monto valido.');
      }
      const { error } = await supabase
        .from('servicios_mensuales')
        .update({
          monto: montoReciboInput,
          estado: estadoReciboInput,
          fecha_pago: estadoReciboInput === 'PAGADO' ? fechaPagoReciboInput || getPeruTodayISO() : null,
          notas: notasReciboInput.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', editingRecibo.id);
      if (error) throw error;

      // Actualizar monto referencial para servicios variables cuando se registra monto > 0
      if (
        editingRecibo.servicios_config &&
        !editingRecibo.servicios_config.es_monto_fijo &&
        montoReciboInput > 0
      ) {
        await supabase
          .from('servicios_config')
          .update({
            monto_habitual: montoReciboInput,
            updated_at: new Date().toISOString(),
          })
          .eq('id', editingRecibo.servicio_id);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['servicios-mensuales', periodoSeleccionado] });
      queryClient.invalidateQueries({ queryKey: ['servicios-config'] });
      showToast('Recibo de servicio actualizado.', 'success');
      setEditingRecibo(null);
    },
    onError: (err: unknown) => {
      showToast(translateError(err, 'No se pudo actualizar el servicio.'), 'error');
    },
  });

  // Mutacion: Marcar pagado rapido
  const marcarPagadoMutation = useMutation({
    mutationFn: async (recibo: ServicioMensual) => {
      const { error } = await supabase
        .from('servicios_mensuales')
        .update({
          estado: 'PAGADO',
          fecha_pago: getPeruTodayISO(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', recibo.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['servicios-mensuales', periodoSeleccionado] });
      showToast('Servicio marcado como pagado.', 'success');
    },
    onError: (err: unknown) => {
      showToast(translateError(err, 'No se pudo actualizar el estado.'), 'error');
    },
  });

  // Mutacion: Guardar plantilla de servicio (crear o editar)
  const saveConfigMutation = useMutation({
    mutationFn: async () => {
      if (nombreCfg.trim().length < 2) throw new Error('Ingrese el nombre del servicio.');
      if (!Number.isFinite(montoHabCfg) || montoHabCfg < 0) throw new Error('Monto habitual invalido.');

      const payload = {
        nombre: nombreCfg.trim(),
        tipo: tipoCfg,
        codigo_servicio: codigoCfg.trim() || null,
        es_monto_fijo: esFijoCfg,
        monto_habitual: montoHabCfg,
        updated_at: new Date().toISOString(),
      };

      if (editingConfig) {
        const { error } = await supabase
          .from('servicios_config')
          .update(payload)
          .eq('id', editingConfig.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('servicios_config')
          .insert({ ...payload, activo: true });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['servicios-config'] });
      queryClient.invalidateQueries({ queryKey: ['servicios-mensuales', periodoSeleccionado] });
      showToast(editingConfig ? 'Servicio actualizado.' : 'Servicio agregado.', 'success');
      setEditingConfig(null);
      setNombreCfg('');
      setCodigoCfg('');
      setMontoHabCfg(0);
    },
    onError: (err: unknown) => {
      showToast(translateError(err, 'No se pudo guardar la configuracion.'), 'error');
    },
  });

  const abrirEditarRecibo = (r: ServicioMensual) => {
    setEditingRecibo(r);
    setMontoReciboInput(Number(r.monto));
    setEstadoReciboInput(r.estado);
    setFechaPagoReciboInput(r.fecha_pago || getPeruTodayISO());
    setNotasReciboInput(r.notas || '');
  };

  const iniciarEditarConfig = (cfg: ServicioConfig) => {
    setEditingConfig(cfg);
    setNombreCfg(cfg.nombre);
    setTipoCfg(cfg.tipo);
    setCodigoCfg(cfg.codigo_servicio || '');
    setEsFijoCfg(cfg.es_monto_fijo);
    setMontoHabCfg(Number(cfg.monto_habitual));
  };

  const iniciarNuevoConfig = () => {
    setEditingConfig(null);
    setNombreCfg('');
    setTipoCfg('OTRO');
    setCodigoCfg('');
    setEsFijoCfg(false);
    setMontoHabCfg(0);
  };

  return (
    <div className="glass-card rounded-2xl p-3.5 md:p-4 space-y-3">
      {/* Cabecera colapsable */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-zinc-900/6 dark:bg-white/10 flex items-center justify-center text-zinc-700 dark:text-zinc-200 shrink-0">
            <Zap className="w-4 h-4 stroke-[1.75]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight truncate">
                Servicios del Predio
              </h3>
              <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                {periodoSeleccionado}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums truncate">
              {recibosMes.length > 0
                ? `${pagadosCount} de ${recibosMes.length} pagados · Luz, Agua, Gas, Internet y Cable`
                : 'Sin recibos cargados en este periodo'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
            {formatCurrency(totalMes)}
          </span>
          <ChevronDown
            className={`w-4 h-4 stroke-[1.75] text-zinc-400 transition-transform ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </div>
      </button>

      {/* Cuerpo desplegable */}
      {expanded && (
        <div className="pt-3 border-t border-zinc-200/60 dark:border-white/10 space-y-3">
          {/* Controles del periodo */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label htmlFor="periodo-servicios" className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Periodo:
              </label>
              <input
                id="periodo-servicios"
                type="month"
                value={periodoSeleccionado}
                onChange={(e) => setPeriodoSeleccionado(e.target.value)}
                className="appearance-none border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {faltantesParaGenerar.length > 0 && (
                <button
                  type="button"
                  onClick={() => generarMesMutation.mutate()}
                  disabled={generarMesMutation.isPending}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 text-[11px] font-medium transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 stroke-[1.75] ${generarMesMutation.isPending ? 'animate-spin' : ''}`} />
                  Cargar servicios ({periodoSeleccionado})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  iniciarNuevoConfig();
                  setShowConfigModal(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <Settings className="w-3 h-3 stroke-[1.75]" />
                Configurar
              </button>
            </div>
          </div>

          {/* Lista de recibos del mes */}
          {loadingRecibos ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3 text-center">
              Cargando servicios del periodo...
            </p>
          ) : recibosMes.length === 0 ? (
            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800 text-center space-y-2">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                No hay servicios registrados para {periodoSeleccionado}.
              </p>
              {serviciosConfig.length > 0 && (
                <button
                  type="button"
                  onClick={() => generarMesMutation.mutate()}
                  disabled={generarMesMutation.isPending}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 text-xs font-medium transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[1.75]" />
                  Cargar los {serviciosConfig.length} servicios de {periodoSeleccionado}
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-zinc-200/60 dark:divide-white/10">
              {recibosMes.map((r) => {
                const cfg = r.servicios_config;
                return (
                  <div
                    key={r.id}
                    className="py-2.5 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {cfg?.nombre || 'Servicio'}
                        </span>
                        <Badge variant={r.estado === 'PAGADO' ? 'emerald' : 'amber'}>
                          {r.estado === 'PAGADO' ? 'Pagado' : 'Pendiente'}
                        </Badge>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
                          {cfg?.es_monto_fijo ? 'Fijo' : 'Variable'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {cfg?.codigo_servicio && (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(cfg.codigo_servicio!);
                              showToast(`Codigo ${cfg.codigo_servicio} copiado para Yape.`, 'info');
                            }}
                            title="Copiar codigo de servicio para Yape"
                            className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white underline decoration-dotted"
                          >
                            Cod: {cfg.codigo_servicio}
                            <Copy className="w-3 h-3 stroke-[1.75]" />
                          </button>
                        )}
                        {r.fecha_pago && <span>· Pagado: {formatDate(r.fecha_pago)}</span>}
                        {!cfg?.es_monto_fijo && Number(r.monto) === 0 && cfg?.monto_habitual ? (
                          <span>· Ref. ant: {formatCurrency(cfg.monto_habitual)}</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums mr-1">
                        {formatCurrency(r.monto)}
                      </span>
                      <div className="flex items-center gap-1">
                        {r.estado === 'PENDIENTE' && Number(r.monto) > 0 && (
                          <button
                            type="button"
                            onClick={() => marcarPagadoMutation.mutate(r)}
                            disabled={marcarPagadoMutation.isPending}
                            title="Marcar este servicio como pagado"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 transition-colors disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 stroke-[1.75]" />
                            Marcar pagado
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => abrirEditarRecibo(r)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                        >
                          <Edit2 className="w-3 h-3 stroke-[1.75]" />
                          {Number(r.monto) === 0 ? 'Ingresar' : 'Editar'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal Editar Recibo Mensual */}
      <Modal
        open={Boolean(editingRecibo)}
        onClose={() => setEditingRecibo(null)}
        title={`${editingRecibo?.servicios_config?.nombre || 'Servicio'} · ${periodoSeleccionado}`}
        subtitle={
          editingRecibo?.servicios_config?.codigo_servicio
            ? `Codigo de servicio: ${editingRecibo.servicios_config.codigo_servicio}`
            : undefined
        }
        maxWidthClass="max-w-sm"
      >
        {editingRecibo && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateReciboMutation.mutate();
            }}
            className="p-5 space-y-3.5 text-xs"
          >
            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Monto del recibo (S/)
              </label>
              <input
                type="number"
                step="0.10"
                min="0"
                required
                value={montoReciboInput}
                onChange={(e) => setMontoReciboInput(Number(e.target.value))}
                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Estado
                </label>
                <Select
                  value={estadoReciboInput}
                  onChange={(v) => setEstadoReciboInput(v as EstadoGasto)}
                  ariaLabel="Estado del recibo"
                  options={[
                    { value: 'PENDIENTE', label: 'Pendiente' },
                    { value: 'PAGADO', label: 'Pagado' },
                  ]}
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Fecha de pago
                </label>
                <input
                  type="date"
                  value={fechaPagoReciboInput}
                  onChange={(e) => setFechaPagoReciboInput(e.target.value)}
                  disabled={estadoReciboInput !== 'PAGADO'}
                  className="w-full appearance-none border border-zinc-300 dark:border-zinc-700 rounded-xl px-2.5 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 disabled:opacity-50"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Notas (opcional)
              </label>
              <input
                type="text"
                value={notasReciboInput}
                onChange={(e) => setNotasReciboInput(e.target.value)}
                placeholder="Ej. Pagado por Yape"
                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setEditingRecibo(null)}
                className="px-3 py-2 rounded-lg font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={updateReciboMutation.isPending}
                className="bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-4 py-2 rounded-lg font-medium disabled:opacity-50"
              >
                {updateReciboMutation.isPending ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Configurar Plantilla de Servicios */}
      <Modal
        open={showConfigModal}
        onClose={() => setShowConfigModal(false)}
        title="Configurar Servicios del Predio"
        subtitle="Edite tarifas fijas, codigos de suministro o agregue nuevos servicios"
        maxWidthClass="max-w-lg"
      >
        <div className="p-5 space-y-4 text-xs">
          {/* Lista existente */}
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {serviciosConfig.map((cfg) => (
              <div
                key={cfg.id}
                className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">{cfg.nombre}</span>
                  <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {cfg.tipo} · Cod: {cfg.codigo_servicio || '-'} · {cfg.es_monto_fijo ? 'Fijo' : 'Variable'} ({formatCurrency(cfg.monto_habitual)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => iniciarEditarConfig(cfg)}
                  className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
                >
                  Editar
                </button>
              </div>
            ))}
          </div>

          {/* Formulario crear / editar servicio */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveConfigMutation.mutate();
            }}
            className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {editingConfig ? `Editando: ${editingConfig.nombre}` : 'Agregar nuevo servicio'}
              </span>
              {editingConfig && (
                <button
                  type="button"
                  onClick={iniciarNuevoConfig}
                  className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline"
                >
                  Crear nuevo
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Nombre de empresa
                </label>
                <input
                  type="text"
                  required
                  value={nombreCfg}
                  onChange={(e) => setNombreCfg(e.target.value)}
                  placeholder="Ej. Claro Internet"
                  className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Tipo de servicio
                </label>
                <Select
                  value={tipoCfg}
                  onChange={(v) => setTipoCfg(v as TipoServicio)}
                  ariaLabel="Tipo de servicio"
                  options={[
                    { value: 'LUZ', label: 'Luz' },
                    { value: 'AGUA', label: 'Agua' },
                    { value: 'GAS', label: 'Gas' },
                    { value: 'INTERNET', label: 'Internet' },
                    { value: 'CABLE', label: 'Cable' },
                    { value: 'OTRO', label: 'Otro' },
                  ]}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Codigo de suministro / cliente
                </label>
                <input
                  type="text"
                  value={codigoCfg}
                  onChange={(e) => setCodigoCfg(e.target.value)}
                  placeholder="Ej. 951467"
                  className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Monto habitual / fijo (S/)
                </label>
                <input
                  type="number"
                  step="0.10"
                  min="0"
                  value={montoHabCfg}
                  onChange={(e) => setMontoHabCfg(Number(e.target.value))}
                  className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer select-none text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={esFijoCfg}
                onChange={(e) => setEsFijoCfg(e.target.checked)}
                className="rounded border-zinc-300 dark:border-zinc-700 text-zinc-900"
              />
              <span>Tarifa fija mensual (se precarga automaticamente cada mes con este monto)</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="px-3 py-2 rounded-lg font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Cerrar
              </button>
              <button
                type="submit"
                disabled={saveConfigMutation.isPending}
                className="bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-4 py-2 rounded-lg font-medium disabled:opacity-50"
              >
                {saveConfigMutation.isPending
                  ? 'Guardando...'
                  : editingConfig
                  ? 'Actualizar servicio'
                  : 'Agregar servicio'}
              </button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
};
