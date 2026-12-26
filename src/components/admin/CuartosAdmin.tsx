import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { Cuarto, Contrato, Pago, Perfil } from '../../types/database';
import {
  formatCurrency,
  formatDate,
  getBillingCycleStatus,
  getPeruCurrentPeriod,
  getPeruTodayISO,
} from '../../utils/formatters';
import { translateError } from '../../utils/errorMessages';
import { Badge } from '../Badge';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Select } from '../ui/Select';
import { useToast } from '../ui/Toast';
import { DashboardFinanciero } from './DashboardFinanciero';
import { EditarContratoModal } from './EditarContratoModal';
import { descargarPdfContratoIndividual, descargarPdfReporteGlobal } from '../../utils/pdfGenerator';
import { Plus, Tv, UserCheck, RefreshCw, Edit2, FileDown, ChevronDown } from 'lucide-react';

interface CuartosAdminProps {
  adminPerfil?: Perfil;
}

export const CuartosAdmin: React.FC<CuartosAdminProps> = ({ adminPerfil }) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [selectedCuarto, setSelectedCuarto] = useState<Cuarto | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingContrato, setEditingContrato] = useState<(Contrato & { cuartos?: Cuarto; perfiles?: Perfil }) | null>(null);
  const [contratoPorFinalizar, setContratoPorFinalizar] = useState<{ id: string; cuartoNumero: string } | null>(null);
  const [exportingGlobal, setExportingGlobal] = useState(false);
  const [expandedCuartos, setExpandedCuartos] = useState<number[]>([]);
  const periodoActual = getPeruCurrentPeriod();

  // Formulario nuevo contrato
  const [inquilinoId, setInquilinoId] = useState('');
  const [fechaInicio, setFechaInicio] = useState(getPeruTodayISO);
  const [diaCorte, setDiaCorte] = useState(1);
  const [montoAlquiler, setMontoAlquiler] = useState(400);
  const [montoGarantia, setMontoGarantia] = useState(0);
  const [incluyeCable, setIncluyeCable] = useState(false);
  const [montoCable, setMontoCable] = useState(20);
  const [mesAdelantado, setMesAdelantado] = useState(true);

  // 1. Cargar Cuartos
  const { data: cuartos = [], isLoading: loadingCuartos } = useQuery<Cuarto[]>({
    queryKey: ['cuartos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cuartos')
        .select('*')
        .order('id', { ascending: true });
      if (error) throw error;
      return data || [];
    },
  });

  // 2. Cargar Contratos Activos con datos de inquilino
  const { data: contratos = [], isLoading: loadingContratos } = useQuery<(Contrato & { perfiles: Perfil })[]>({
    queryKey: ['contratos-activos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contratos')
        .select('*, perfiles(*)')
        .eq('estado', 'ACTIVO');
      if (error) throw error;
      return (data as any) || [];
    },
  });

  // 2b. Pagos del periodo actual (comparte cache con DashboardFinanciero)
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

  // 3. Cargar lista de Inquilinos registrados (siempre fresca para detectar registros nuevos)
  const {
    data: perfiles = [],
    isFetching: isFetchingPerfiles,
    isError: isErrorPerfiles,
    refetch: refetchPerfiles,
  } = useQuery<Perfil[]>({
    queryKey: ['perfiles-inquilinos'],
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async () => {
      const { data, error } = await supabase
        .from('perfiles')
        .select('*')
        .eq('rol', 'INQUILINO')
        .order('nombre_completo', { ascending: true });
      if (error) throw error;
      return data || [];
    },
  });

  // Total de habitaciones
  const totalCuartos = cuartos.length;

  const toggleCuartoExpand = (cuartoId: number) => {
    setExpandedCuartos((prev) =>
      prev.includes(cuartoId) ? prev.filter((id) => id !== cuartoId) : [...prev, cuartoId]
    );
  };

  const todosExpandidos = cuartos.length > 0 && expandedCuartos.length === cuartos.length;

  const toggleTodosCuartos = () => {
    if (todosExpandidos) {
      setExpandedCuartos([]);
    } else {
      setExpandedCuartos(cuartos.map((c) => c.id));
    }
  };

  const getPagoPeriodoContrato = (contratoId: string): Pago | null => {
    const lista = pagosPeriodo.filter((p) => p.contrato_id === contratoId);
    if (lista.length === 0) return null;
    return (
      lista.find((p) => p.estado === 'APROBADO') ||
      lista.find((p) => p.estado === 'EN_REVISION') ||
      lista[0]
    );
  };

  const handleDescargarReporteGlobal = async () => {
    try {
      setExportingGlobal(true);
      const contratosConCuarto = contratos.map((c) => ({
        ...c,
        cuartos: cuartos.find((q) => q.id === c.cuarto_id),
      }));
      await descargarPdfReporteGlobal(cuartos, contratosConCuarto, adminPerfil);
      showToast('Reporte global en PDF generado correctamente.', 'success');
    } catch {
      showToast('No se pudo generar el reporte PDF.', 'error');
    } finally {
      setExportingGlobal(false);
    }
  };

  // Mutacion: Crear Contrato
  const createContratoMutation = useMutation({
    mutationFn: async () => {
      if (!selectedCuarto || !inquilinoId) {
        throw new Error('Seleccione una habitacion y un inquilino.');
      }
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

      const montoCableConfig = Number.isFinite(montoCable) && montoCable >= 0 ? montoCable : 20.0;
      const { data: nuevoContrato, error: contratoError } = await supabase
        .from('contratos')
        .insert({
          cuarto_id: selectedCuarto.id,
          inquilino_id: inquilinoId,
          fecha_inicio: fechaInicio,
          dia_corte: diaCorte,
          monto_alquiler: montoAlquiler,
          monto_garantia: montoGarantia,
          incluye_cable: incluyeCable,
          monto_cable: montoCableConfig,
          mes_adelantado_inicial: mesAdelantado,
          estado: 'ACTIVO',
          reglas_aceptadas: false,
        })
        .select()
        .single();

      if (contratoError) throw contratoError;

      // Generar el primer cobro del mes adelantado usando la tarifa real del contrato
      const periodoActual = fechaInicio.substring(0, 7);
      const montoCableAplicado = incluyeCable ? Number(nuevoContrato.monto_cable) : 0.0;
      const montoTotalPrimerMes = Number(nuevoContrato.monto_alquiler) + montoCableAplicado;

      const { error: pagoError } = await supabase.from('pagos').insert({
        contrato_id: nuevoContrato.id,
        inquilino_id: inquilinoId,
        periodo: periodoActual,
        monto_base: Number(nuevoContrato.monto_alquiler),
        monto_cable: montoCableAplicado,
        monto_total: montoTotalPrimerMes,
        metodo_pago: 'EFECTIVO',
        estado: 'PENDIENTE',
        observaciones: 'Cuota de ingreso por mes adelantado',
      });

      if (pagoError) throw pagoError;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cuartos'] });
      queryClient.invalidateQueries({ queryKey: ['contratos-activos'] });
      queryClient.invalidateQueries({ queryKey: ['contratos-activos-para-pagos'] });
      queryClient.invalidateQueries({ queryKey: ['contratos-admin-list'] });
      queryClient.invalidateQueries({ queryKey: ['pagos-admin'] });
      queryClient.invalidateQueries({ queryKey: ['count-pagos-pendientes'] });
      setShowModal(false);
      setSelectedCuarto(null);
    },
  });

  // Mutacion: Finalizar contrato
  const finalizarContratoMutation = useMutation({
    mutationFn: async (contratoId: string) => {
      const { error } = await supabase
        .from('contratos')
        .update({ estado: 'FINALIZADO', fecha_fin: getPeruTodayISO() })
        .eq('id', contratoId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cuartos'] });
      queryClient.invalidateQueries({ queryKey: ['contratos-activos'] });
      queryClient.invalidateQueries({ queryKey: ['contratos-activos-para-pagos'] });
      queryClient.invalidateQueries({ queryKey: ['contratos-admin-list'] });
    },
  });

  const abrirModalContrato = (cuarto: Cuarto) => {
    setSelectedCuarto(cuarto);
    setMontoAlquiler(cuarto.precio_base);
    setInquilinoId('');
    setShowModal(true);
    void refetchPerfiles();
  };

  if (loadingCuartos || loadingContratos) {
    return (
      <div className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
        Cargando estado de las habitaciones...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
            Control de Habitaciones
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {totalCuartos} unidades habitacionales bajo arrendamiento mensual
          </p>
        </div>

        <button
          type="button"
          onClick={handleDescargarReporteGlobal}
          disabled={exportingGlobal}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 transition-colors disabled:opacity-50 self-start sm:self-auto"
        >
          <FileDown className="w-3.5 h-3.5 stroke-[1.75]" />
          {exportingGlobal ? 'Generando PDF...' : 'Reporte global PDF'}
        </button>
      </div>

      {/* Dashboard Financiero y Control de Autovaluo */}
      <DashboardFinanciero cuartos={cuartos} contratos={contratos} />

      {/* Control rapido de acordeon solo en movil */}
      <div className="flex md:hidden items-center justify-between pt-1">
        <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
          Habitaciones ({totalCuartos}) · Periodo {periodoActual}
        </span>
        <button
          type="button"
          onClick={toggleTodosCuartos}
          className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white underline"
        >
          {todosExpandidos ? 'Contraer todo' : 'Expandir todo'}
        </button>
      </div>

      {/* Grid de Habitaciones (colapsables en movil, completas en escritorio) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
        {cuartos.map((cuarto) => {
          const contratoActivo = contratos.find((c) => c.cuarto_id === cuarto.id);
          const estaOcupado = cuarto.estado === 'OCUPADO' || !!contratoActivo;
          const montoAlquilerVigente = contratoActivo ? Number(contratoActivo.monto_alquiler) : Number(cuarto.precio_base);
          const montoCableVigente = contratoActivo && contratoActivo.incluye_cable ? Number(contratoActivo.monto_cable) : 0;
          const totalMensualVigente = montoAlquilerVigente + montoCableVigente;
          const pagoMes = contratoActivo ? getPagoPeriodoContrato(contratoActivo.id) : null;
          const cicloPago = contratoActivo ? getBillingCycleStatus(contratoActivo.dia_corte, pagoMes) : null;
          const isExpanded = expandedCuartos.includes(cuarto.id);

          const renderEstadoPagoBadge = () => {
            if (!cicloPago) return null;
            if (cicloPago.estado === 'AL_DIA') {
              return <Badge variant="emerald">Al dia</Badge>;
            }
            if (cicloPago.estado === 'EN_REVISION') {
              return <Badge variant="amber">En revision</Badge>;
            }
            if (cicloPago.estado === 'VENCIDO') {
              return <Badge variant="rose">Vencido · {cicloPago.diasAtraso}d</Badge>;
            }
            if (cicloPago.estado === 'RECHAZADO') {
              return <Badge variant="rose">Rechazado</Badge>;
            }
            return <Badge variant="amber">Pendiente</Badge>;
          };

          return (
            <div
              key={cuarto.id}
              className="glass-card rounded-2xl p-3.5 md:p-4 flex flex-col justify-between transition-all hover:border-zinc-300 dark:hover:border-white/20"
            >
              {/* Cabecera compacta clickable en movil (acordeon) */}
              <button
                type="button"
                onClick={() => toggleCuartoExpand(cuarto.id)}
                aria-expanded={isExpanded}
                className="md:hidden w-full flex items-center justify-between gap-2 text-left"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight shrink-0">
                      {cuarto.numero}
                    </h3>
                    {estaOcupado ? (
                      renderEstadoPagoBadge()
                    ) : (
                      <Badge variant="emerald">Disponible</Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                    {contratoActivo
                      ? `${contratoActivo.perfiles?.nombre_completo || contratoActivo.perfiles?.email} · Corte dia ${contratoActivo.dia_corte}`
                      : `Piso ${cuarto.piso} · Sin contrato`}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {formatCurrency(totalMensualVigente)}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 stroke-[1.75] text-zinc-400 transition-transform ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              </button>

              {/* Contenido completo (siempre visible en escritorio, colapsable en movil) */}
              <div className={`${isExpanded ? 'block mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-800/80' : 'hidden'} md:flex md:flex-col md:flex-1 md:justify-between`}>
                <div>
                  <div className="hidden md:flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
                        {cuarto.numero}
                      </h3>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">Piso {cuarto.piso}</p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      <Badge variant={estaOcupado ? 'rose' : 'emerald'}>
                        {estaOcupado ? 'Ocupado' : 'Disponible'}
                      </Badge>
                      {estaOcupado && renderEstadoPagoBadge()}
                    </div>
                  </div>

                  <div className="hidden md:flex md:mt-3 py-2 border-y border-zinc-100 dark:border-zinc-800/80 items-center justify-between text-xs">
                    <span className="text-zinc-500 dark:text-zinc-400">
                      {contratoActivo ? 'Mensualidad vigente' : 'Tarifa referencial'}
                    </span>
                    <div className="text-right">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                        {formatCurrency(totalMensualVigente)}
                      </span>
                      {contratoActivo && contratoActivo.incluye_cable && (
                        <span className="block text-[10px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {formatCurrency(montoAlquilerVigente)} + {formatCurrency(montoCableVigente)} cable
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Info Inquilino */}
                  {contratoActivo ? (
                    <div className="md:mt-3 bg-zinc-50 dark:bg-zinc-950 p-2.5 rounded-lg border border-zinc-200/60 dark:border-zinc-800/80 text-xs space-y-1">
                      <div className="hidden md:flex items-center gap-1.5 text-zinc-900 dark:text-zinc-200 font-medium">
                        <UserCheck className="w-3.5 h-3.5 stroke-[1.75] text-zinc-700 dark:text-zinc-400" />
                        <span className="truncate">{contratoActivo.perfiles?.nombre_completo || contratoActivo.perfiles?.email}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span>
                          Piso {cuarto.piso}
                          <span className="hidden md:inline"> · Corte: dia {contratoActivo.dia_corte}</span>
                        </span>
                        <span className="text-zinc-500 dark:text-zinc-400 tabular-nums">
                          Inicio: {formatDate(contratoActivo.fecha_inicio)}
                        </span>
                      </div>
                      {contratoActivo.incluye_cable && (
                        <div className="flex items-center justify-between text-[11px] text-zinc-600 dark:text-zinc-300 pt-0.5 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Tv className="w-3 h-3 stroke-[1.75]" />
                            Desglose con cable
                          </span>
                          <span>
                            {formatCurrency(montoAlquilerVigente)} + {formatCurrency(montoCableVigente)}
                          </span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="md:mt-3 text-xs text-zinc-400 dark:text-zinc-600 italic">
                      Sin contrato vigente asignado.
                    </p>
                  )}
                </div>

                {/* Acciones */}
                <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-zinc-800/80">
                  {estaOcupado && contratoActivo ? (
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingContrato({ ...contratoActivo, cuartos: cuarto })}
                        className="inline-flex items-center justify-center gap-1 text-[11px] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 py-1.5 px-2 rounded-lg transition-colors border border-zinc-200 dark:border-zinc-700 font-medium"
                      >
                        <Edit2 className="w-3 h-3 stroke-[1.75]" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void descargarPdfContratoIndividual({ ...contratoActivo, cuartos: cuarto }, adminPerfil);
                        }}
                        className="inline-flex items-center justify-center gap-1 text-[11px] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 py-1.5 px-2 rounded-lg transition-colors border border-zinc-200 dark:border-zinc-700 font-medium"
                      >
                        <FileDown className="w-3 h-3 stroke-[1.75]" />
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => setContratoPorFinalizar({ id: contratoActivo.id, cuartoNumero: cuarto.numero })}
                        disabled={finalizarContratoMutation.isPending}
                        className="text-center text-[11px] text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 py-1.5 px-2 rounded-lg transition-colors border border-rose-200 dark:border-rose-900 font-medium disabled:opacity-50"
                      >
                        Finalizar
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => abrirModalContrato(cuarto)}
                      className="w-full flex items-center justify-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 py-1.5 px-3 rounded-lg text-xs font-medium transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[1.75]" />
                      Asignar contrato
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal para Crear Contrato */}
      <Modal
        open={Boolean(showModal && selectedCuarto)}
        onClose={() => setShowModal(false)}
        title={`Asignar Contrato · ${selectedCuarto?.numero ?? ''}`}
        subtitle={
          selectedCuarto
            ? `Piso ${selectedCuarto.piso} · Tarifa referencial: ${formatCurrency(selectedCuarto.precio_base)}`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        {selectedCuarto && (
          <div className="p-5 space-y-4">
            <div className="space-y-3 text-xs">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block font-medium text-zinc-700 dark:text-zinc-300">
                    Seleccionar Inquilino
                  </label>
                  <button
                    type="button"
                    onClick={() => void refetchPerfiles()}
                    disabled={isFetchingPerfiles}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 stroke-[1.75] ${isFetchingPerfiles ? 'animate-spin' : ''}`} />
                    {isFetchingPerfiles ? 'Actualizando...' : 'Actualizar lista'}
                  </button>
                </div>
                <Select
                  value={inquilinoId}
                  onChange={setInquilinoId}
                  ariaLabel="Seleccionar Inquilino"
                  placeholder={
                    isFetchingPerfiles && perfiles.length === 0
                      ? 'Cargando inquilinos...'
                      : 'Seleccione un inquilino registrado...'
                  }
                  options={perfiles.map((p) => ({
                    value: p.id,
                    label: p.nombre_completo || p.email,
                    description: p.telefono ? `${p.email} · ${p.telefono}` : p.email,
                  }))}
                />
                {isErrorPerfiles && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                    No se pudo cargar la lista de inquilinos. Toque "Actualizar lista" para reintentar.
                  </p>
                )}
                {!isErrorPerfiles && !isFetchingPerfiles && perfiles.length === 0 && (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                    No hay inquilinos registrados. Pida al inquilino registrarse con su correo en el sistema.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Fecha de Inicio
                  </label>
                  <input
                    type="date"
                    value={fechaInicio}
                    onChange={(e) => setFechaInicio(e.target.value)}
                    className="w-full min-w-0 max-w-full appearance-none border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white/90 dark:bg-zinc-950/80 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Dia de Corte Mensual
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={diaCorte}
                    onChange={(e) => setDiaCorte(Number(e.target.value))}
                    className="w-full min-w-0 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white/90 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Alquiler Mensual (S/)
                  </label>
                  <input
                    type="number"
                    step="10"
                    value={montoAlquiler}
                    onChange={(e) => setMontoAlquiler(Number(e.target.value))}
                    className="w-full min-w-0 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white/90 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100 tabular-nums"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Garantia (S/)
                  </label>
                  <input
                    type="number"
                    step="10"
                    value={montoGarantia}
                    onChange={(e) => setMontoGarantia(Number(e.target.value))}
                    className="w-full min-w-0 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white/90 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100 tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none text-zinc-800 dark:text-zinc-200">
                    <input
                      type="checkbox"
                      checked={incluyeCable}
                      onChange={(e) => setIncluyeCable(e.target.checked)}
                      className="rounded border-zinc-300 dark:border-zinc-700 text-zinc-900"
                    />
                    <span>
                      Servicio opcional de TV por Cable (adiciona <span className="font-medium tabular-nums">{formatCurrency(montoCable)}</span> al mes)
                    </span>
                  </label>
                  {incluyeCable && (
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={montoCable}
                      onChange={(e) => setMontoCable(Number(e.target.value))}
                      aria-label="Tarifa mensual de cable"
                      className="w-24 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums"
                    />
                  )}
                </div>

                <label className="flex items-center gap-2 cursor-pointer select-none text-zinc-800 dark:text-zinc-200">
                  <input
                    type="checkbox"
                    checked={mesAdelantado}
                    onChange={(e) => setMesAdelantado(e.target.checked)}
                    className="rounded border-zinc-300 dark:border-zinc-700 text-zinc-900"
                  />
                  <span>
                    Modalidad obligatoria de mes adelantado al ingresar
                  </span>
                </label>
              </div>

              <div className="bg-zinc-50 dark:bg-zinc-950 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-400">
                Al activar el contrato se emitira el primer recibo en estado PENDIENTE por un total de{' '}
                <strong className="text-zinc-900 dark:text-zinc-100 tabular-nums">
                  {formatCurrency(Number(montoAlquiler) + (incluyeCable ? Number(montoCable) : 0))}
                </strong>.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-3 py-2 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => createContratoMutation.mutate(undefined, {
                  onSuccess: () => showToast('Contrato activado y primer recibo generado.', 'success'),
                  onError: (err: unknown) => {
                    showToast(translateError(err, 'No se pudo crear el contrato.'), 'error');
                  },
                })}
                disabled={!inquilinoId || createContratoMutation.isPending}
                className="bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-4 py-2 rounded-lg text-xs font-medium transition-colors disabled:opacity-50"
              >
                {createContratoMutation.isPending ? 'Activando...' : 'Crear contrato activo'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <EditarContratoModal
        open={Boolean(editingContrato)}
        onClose={() => setEditingContrato(null)}
        contrato={editingContrato}
      />

      <ConfirmDialog
        open={Boolean(contratoPorFinalizar)}
        onClose={() => setContratoPorFinalizar(null)}
        onConfirm={() => {
          if (!contratoPorFinalizar) return;
          finalizarContratoMutation.mutate(contratoPorFinalizar.id, {
            onSuccess: () => {
              showToast(`Contrato de ${contratoPorFinalizar.cuartoNumero} finalizado.`, 'success');
              setContratoPorFinalizar(null);
            },
            onError: () => showToast('No se pudo finalizar el contrato.', 'error'),
          });
        }}
        title="Finalizar contrato"
        description={`Confirma dar por finalizado el contrato vigente de ${contratoPorFinalizar?.cuartoNumero ?? 'esta habitacion'}? La habitacion pasara a estado Disponible.`}
        confirmLabel="Finalizar contrato"
        variant="danger"
        isPending={finalizarContratoMutation.isPending}
      />
    </div>
  );
};
