import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { Contrato, Cuarto, Perfil, RolUsuario } from '../../types/database';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { translateError } from '../../utils/errorMessages';
import { Badge } from '../Badge';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useToast } from '../ui/Toast';
import { EditarContratoModal } from './EditarContratoModal';
import { CrearUsuarioModal } from './CrearUsuarioModal';
import { descargarPdfContratoIndividual, descargarPdfReporteGlobal } from '../../utils/pdfGenerator';
import { FileCheck, FileX, Edit2, KeyRound, Copy, RefreshCw, MessageSquare, FileDown, UserPlus, Shield, Users, ChevronDown } from 'lucide-react';

function generarClaveTemporal(nombre?: string | null): string {
  const base = (nombre || 'Inquilino')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 8) || 'Acceso';
  const sufijo = Math.random().toString(16).slice(2, 8).toUpperCase();
  return `${base}-${sufijo}`;
}

interface ContratosAdminProps {
  adminPerfil?: Perfil;
}

export const ContratosAdmin: React.FC<ContratosAdminProps> = ({ adminPerfil }) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [editingPerfil, setEditingPerfil] = useState<Perfil | null>(null);
  const [editingContrato, setEditingContrato] = useState<(Contrato & { perfiles: Perfil; cuartos: Cuarto }) | null>(null);
  const [resetPerfil, setResetPerfil] = useState<Perfil | null>(null);
  const [tempPasswordInput, setTempPasswordInput] = useState('');
  const [savedTempPassword, setSavedTempPassword] = useState<string | null>(null);
  const [contratoPorFinalizar, setContratoPorFinalizar] = useState<{ id: string; cuartoNumero: string } | null>(null);
  const [nombreInput, setNombreInput] = useState('');
  const [telefonoInput, setTelefonoInput] = useState('');
  const [dniInput, setDniInput] = useState('');
  const [rolInput, setRolInput] = useState<RolUsuario>('INQUILINO');
  const [exportingGlobal, setExportingGlobal] = useState(false);
  const [showCrearUsuario, setShowCrearUsuario] = useState(false);
  const [filtroRolCuenta, setFiltroRolCuenta] = useState<'TODOS' | 'ADMIN' | 'INQUILINO'>('TODOS');
  const [expandedContratos, setExpandedContratos] = useState<string[]>([]);

  const toggleContratoExpand = (id: string) => {
    setExpandedContratos((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const { data: todosPerfiles = [] } = useQuery<Perfil[]>({
    queryKey: ['perfiles-todos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('perfiles')
        .select('*')
        .order('rol', { ascending: true })
        .order('nombre_completo', { ascending: true });
      if (error) throw error;
      return data || [];
    },
  });

  const { data: cuartos = [] } = useQuery<Cuarto[]>({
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

  const { data: contratos = [], isLoading } = useQuery<(Contrato & { perfiles: Perfil; cuartos: Cuarto })[]>({
    queryKey: ['contratos-admin-list'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contratos')
        .select('*, perfiles(*), cuartos(*)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data as any) || [];
    },
  });

  const finalizarContratoMutation = useMutation({
    mutationFn: async (contratoId: string) => {
      const { error } = await supabase
        .from('contratos')
        .update({
          estado: 'FINALIZADO',
          fecha_fin: new Date().toISOString().split('T')[0],
        })
        .eq('id', contratoId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contratos-admin-list'] });
      queryClient.invalidateQueries({ queryKey: ['cuartos'] });
    },
  });

  const updatePerfilMutation = useMutation({
    mutationFn: async () => {
      if (!editingPerfil) return;
      const cleanName = nombreInput.trim();
      if (cleanName.length < 2) {
        throw new Error('Ingrese el nombre completo del usuario.');
      }
      const esCuentaPropia = editingPerfil.id === adminPerfil?.id;
      const rolFinal: RolUsuario = esCuentaPropia ? editingPerfil.rol : rolInput;
      const cambioRol = rolFinal !== editingPerfil.rol;

      const { error } = await supabase
        .from('perfiles')
        .update({
          nombre_completo: cleanName,
          telefono: telefonoInput.trim() || null,
          dni: dniInput.trim() || null,
          rol: rolFinal,
          ...(cambioRol ? { onboarding_completado: false, onboarding_completado_at: null } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', editingPerfil.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contratos-admin-list'] });
      queryClient.invalidateQueries({ queryKey: ['contratos-activos'] });
      queryClient.invalidateQueries({ queryKey: ['perfiles-inquilinos'] });
      queryClient.invalidateQueries({ queryKey: ['perfiles-todos'] });
      setEditingPerfil(null);
    },
  });

  const iniciarEdicionPerfil = (perfil: Perfil) => {
    setEditingPerfil(perfil);
    setNombreInput(perfil.nombre_completo || '');
    setTelefonoInput(perfil.telefono || '');
    setDniInput(perfil.dni || '');
    setRolInput(perfil.rol);
  };

  const handleDescargarReporteGlobal = async () => {
    try {
      setExportingGlobal(true);
      const activos = contratos.filter((c) => c.estado === 'ACTIVO');
      await descargarPdfReporteGlobal(cuartos, activos, adminPerfil);
      showToast('Reporte global en PDF generado correctamente.', 'success');
    } catch {
      showToast('No se pudo generar el reporte PDF.', 'error');
    } finally {
      setExportingGlobal(false);
    }
  };

  const resetPasswordMutation = useMutation({
    mutationFn: async () => {
      if (!resetPerfil) return;
      const cleanPass = tempPasswordInput.trim();
      if (cleanPass.length < 6) {
        throw new Error('La contrasena temporal debe tener al menos 6 caracteres.');
      }
      const { error } = await supabase.rpc('admin_reset_password_temporal', {
        p_usuario_id: resetPerfil.id,
        p_password_temporal: cleanPass,
      });
      if (error) throw error;
      return cleanPass;
    },
    onSuccess: (cleanPass) => {
      if (cleanPass) {
        setSavedTempPassword(cleanPass);
      }
      queryClient.invalidateQueries({ queryKey: ['contratos-admin-list'] });
      showToast('Contrasena temporal asignada. El inquilino debera cambiarla al ingresar.', 'success');
    },
    onError: (err: unknown) => {
      showToast(translateError(err, 'No se pudo asignar la clave temporal.'), 'error');
    },
  });

  const abrirModalClaveTemporal = (perfil: Perfil) => {
    setResetPerfil(perfil);
    setTempPasswordInput(generarClaveTemporal(perfil.nombre_completo));
    setSavedTempPassword(null);
  };

  const buildWhatsAppTempPassUrl = (perfil: Perfil, clave: string) => {
    const cleanPhone = (perfil.telefono || '').replace(/\D/g, '');
    const phone = cleanPhone.startsWith('51') ? cleanPhone : `51${cleanPhone}`;
    const msg = `Estimado(a) ${perfil.nombre_completo || 'inquilino'}, la administracion ha generado su clave temporal de acceso al portal de alquileres. Correo: ${perfil.email} | Clave temporal: ${clave}. Al iniciar sesion, el sistema le solicitara crear su nueva contrasena personal.`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  };

  if (isLoading) {
    return (
      <div className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
        Cargando listado general de contratos...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
            Directorio de Contratos e Inquilinos
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Edicion de tarifas, descarga de contratos PDF, normas y datos de contacto
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowCrearUsuario(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5 stroke-[1.75]" />
            Crear cuenta
          </button>
          <button
            type="button"
            onClick={handleDescargarReporteGlobal}
            disabled={exportingGlobal}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 transition-colors disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5 stroke-[1.75]" />
            {exportingGlobal ? 'Generando PDF...' : 'Reporte global PDF'}
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {contratos.length > 0 && (
          <div className="flex md:hidden items-center justify-between">
            <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
              Contratos ({contratos.length})
            </span>
            <button
              type="button"
              onClick={() =>
                setExpandedContratos(
                  expandedContratos.length === contratos.length ? [] : contratos.map((c) => c.id)
                )
              }
              className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white underline"
            >
              {expandedContratos.length === contratos.length ? 'Contraer todo' : 'Expandir todo'}
            </button>
          </div>
        )}

        {contratos.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-xl p-8 text-center text-xs text-zinc-400 dark:text-zinc-500">
            No existen contratos emitidos en el sistema.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:gap-3">
            {contratos.map((c) => {
              const inquilino = c.perfiles;
              const cuarto = c.cuartos;
              const esActivo = c.estado === 'ACTIVO';
              const totalMensual = Number(c.monto_alquiler) + (c.incluye_cable ? Number(c.monto_cable) : 0);
              const isExpanded = expandedContratos.includes(c.id);

              return (
                <div
                  key={c.id}
                  className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-xl p-3.5 md:p-4 shadow-xs"
                >
                  {/* Fila compacta colapsable en movil */}
                  <button
                    type="button"
                    onClick={() => toggleContratoExpand(c.id)}
                    aria-expanded={isExpanded}
                    className="md:hidden w-full flex items-center justify-between gap-2 text-left"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm shrink-0">
                          {cuarto?.numero || 'Habitacion'}
                        </span>
                        <Badge variant={esActivo ? 'emerald' : 'zinc'}>
                          {esActivo ? 'Activo' : 'Finalizado'}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                        {inquilino?.nombre_completo || inquilino?.email} · Corte dia {c.dia_corte}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                        {formatCurrency(totalMensual)}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 stroke-[1.75] text-zinc-400 transition-transform ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {/* Contenido detallado (siempre abierto en escritorio, desplegable en movil) */}
                  <div className={`${isExpanded ? 'block mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-800' : 'hidden'} md:block space-y-3`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 dark:border-zinc-800 pb-3">
                    <div className="hidden md:flex items-center gap-2">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm">
                        {cuarto?.numero || 'Habitacion'}
                      </span>
                      <span className="text-zinc-400">·</span>
                      <span className="text-xs text-zinc-800 dark:text-zinc-200 font-medium">
                        {inquilino?.nombre_completo || inquilino?.email}
                      </span>
                      <Badge variant={esActivo ? 'emerald' : 'zinc'}>
                        {esActivo ? 'Activo' : 'Finalizado'}
                      </Badge>
                    </div>

                    <div className="flex items-center gap-2">
                      {c.reglas_aceptadas ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                          <FileCheck className="w-3.5 h-3.5 stroke-[1.75]" />
                          Normas aceptadas ({formatDate(c.fecha_aceptacion_reglas)})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800">
                          <FileX className="w-3.5 h-3.5 stroke-[1.75]" />
                          Normas pendientes de firma digital
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-zinc-600 dark:text-zinc-400">
                    <div className={c.incluye_cable || Number(c.monto_garantia) > 0 ? 'block' : 'hidden md:block'}>
                      <span className="text-zinc-400 dark:text-zinc-500 block text-[11px]">
                        {c.incluye_cable || Number(c.monto_garantia) > 0 ? 'Desglose economico' : 'Condiciones economicas'}
                      </span>
                      <span className="hidden md:inline font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                        {formatCurrency(Number(c.monto_alquiler) + (c.incluye_cable ? Number(c.monto_cable) : 0))} mensual
                      </span>
                      {c.incluye_cable && (
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block tabular-nums">
                          Habitacion {formatCurrency(c.monto_alquiler)} + {formatCurrency(c.monto_cable)} cable
                        </span>
                      )}
                      {Number(c.monto_garantia) > 0 && (
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block tabular-nums">
                          Garantia: {formatCurrency(c.monto_garantia)}
                        </span>
                      )}
                    </div>

                    <div>
                      <span className="text-zinc-400 dark:text-zinc-500 block text-[11px]">Vigencia</span>
                      <span className="hidden md:block text-zinc-800 dark:text-zinc-200">Dia {c.dia_corte} de cada mes</span>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                        Inicio: {formatDate(c.fecha_inicio)}
                      </span>
                      {c.fecha_fin && (
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                          Termino: {formatDate(c.fecha_fin)}
                        </span>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400 dark:text-zinc-500 block text-[11px]">Contacto del inquilino</span>
                        {inquilino && (
                          <button
                            onClick={() => iniciarEdicionPerfil(inquilino)}
                            title="Editar datos de contacto"
                            className="text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 p-0.5"
                          >
                            <Edit2 className="w-3 h-3 stroke-[1.75]" />
                          </button>
                        )}
                      </div>
                      <span className="block truncate text-zinc-800 dark:text-zinc-200">{inquilino?.email}</span>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                        Tel: {inquilino?.telefono || 'No registrado'} · DNI: {inquilino?.dni || 'No reg.'}
                      </span>
                      {inquilino?.debe_cambiar_contrasena && (
                        <Badge variant="amber" className="mt-1">
                          Cambio de clave pendiente
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void descargarPdfContratoIndividual(c, adminPerfil);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 transition-colors font-medium"
                    >
                      <FileDown className="w-3.5 h-3.5 stroke-[1.75]" />
                      Contrato PDF
                    </button>
                    {esActivo && (
                      <button
                        type="button"
                        onClick={() => setEditingContrato(c)}
                        className="inline-flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 transition-colors font-medium"
                      >
                        <Edit2 className="w-3.5 h-3.5 stroke-[1.75]" />
                        Editar contrato
                      </button>
                    )}
                    {inquilino && inquilino.rol === 'INQUILINO' && (
                      <button
                        type="button"
                        onClick={() => abrirModalClaveTemporal(inquilino)}
                        className="inline-flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 transition-colors font-medium"
                      >
                        <KeyRound className="w-3.5 h-3.5 stroke-[1.75]" />
                        Clave temporal
                      </button>
                    )}
                    {esActivo && (
                      <button
                        type="button"
                        onClick={() => setContratoPorFinalizar({ id: c.id, cuartoNumero: cuarto?.numero || 'Habitacion' })}
                        disabled={finalizarContratoMutation.isPending}
                        className="text-xs text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 transition-colors font-medium disabled:opacity-50"
                      >
                        Finalizar contrato
                      </button>
                    )}
                  </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Directorio de Cuentas (Administradores Familiares e Inquilinos) */}
      <div className="space-y-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 stroke-[1.75] text-zinc-600 dark:text-zinc-400" />
            <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 uppercase tracking-wider">
              Cuentas y accesos registrados ({todosPerfiles.length})
            </h3>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 self-start">
            {(['TODOS', 'ADMIN', 'INQUILINO'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFiltroRolCuenta(f)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  filtroRolCuenta === f
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {f === 'TODOS' ? 'Todos' : f === 'ADMIN' ? 'Administradores' : 'Inquilinos'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {todosPerfiles
            .filter((p) => filtroRolCuenta === 'TODOS' || p.rol === filtroRolCuenta)
            .map((u) => (
              <div
                key={u.id}
                className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-xl p-3 flex items-start justify-between gap-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {u.nombre_completo || u.email}
                    </span>
                    <Badge variant={u.rol === 'ADMIN' ? 'zinc' : 'emerald'}>
                      {u.rol === 'ADMIN' ? (
                        <span className="inline-flex items-center gap-1">
                          <Shield className="w-3 h-3 stroke-[1.75]" />
                          Admin
                        </span>
                      ) : (
                        'Inquilino'
                      )}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">{u.email}</p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    Tel: {u.telefono || 'No reg.'} · DNI: {u.dni || 'No reg.'}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => iniciarEdicionPerfil(u)}
                    title="Editar datos de usuario"
                    aria-label="Editar datos de usuario"
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <Edit2 className="w-3.5 h-3.5 stroke-[1.75]" />
                  </button>
                  {u.rol === 'INQUILINO' && (
                    <button
                      type="button"
                      onClick={() => abrirModalClaveTemporal(u)}
                      title="Asignar clave temporal"
                      aria-label="Asignar clave temporal"
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <KeyRound className="w-3.5 h-3.5 stroke-[1.75]" />
                    </button>
                  )}
                </div>
              </div>
            ))}
        </div>
      </div>

      {/* Modal Editar Datos del Inquilino */}
      <Modal
        open={Boolean(editingPerfil)}
        onClose={() => setEditingPerfil(null)}
        title={`Datos del Inquilino · ${editingPerfil?.nombre_completo || editingPerfil?.email || ''}`}
        maxWidthClass="max-w-sm"
      >
        {editingPerfil && (
          <div className="p-4 space-y-3 text-xs">
            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Nombre completo
              </label>
              <input
                type="text"
                value={nombreInput}
                onChange={(e) => setNombreInput(e.target.value)}
                placeholder="Ej. Ery More More"
                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>

            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Numero de Celular (para WhatsApp)
              </label>
              <input
                type="tel"
                value={telefonoInput}
                onChange={(e) => setTelefonoInput(e.target.value)}
                placeholder="Ej. 987654321"
                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>

            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                DNI / Documento de Identidad
              </label>
              <input
                type="text"
                value={dniInput}
                onChange={(e) => setDniInput(e.target.value)}
                placeholder="Ej. 72345678"
                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>

            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Rol de acceso
              </label>
              {editingPerfil.id === adminPerfil?.id ? (
                <div className="px-3 py-2 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Administrador (no puede cambiar el rol de su propia cuenta activa)
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700">
                  {(['INQUILINO', 'ADMIN'] as RolUsuario[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRolInput(r)}
                      className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        rolInput === r
                          ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-xs'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {r === 'ADMIN' ? 'Administrador' : 'Inquilino'}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setEditingPerfil(null)}
                className="px-3 py-1.5 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => updatePerfilMutation.mutate(undefined, {
                  onSuccess: () => showToast('Datos del inquilino actualizados.', 'success'),
                  onError: (err: unknown) => showToast(translateError(err, 'No se pudieron actualizar los datos.'), 'error'),
                })}
                disabled={updatePerfilMutation.isPending}
                className="bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-3 py-1.5 rounded-lg font-medium disabled:opacity-50"
              >
                Guardar cambios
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

      <CrearUsuarioModal
        open={showCrearUsuario}
        onClose={() => setShowCrearUsuario(false)}
      />

      <Modal
        open={Boolean(resetPerfil)}
        onClose={() => {
          setResetPerfil(null);
          setSavedTempPassword(null);
        }}
        title={`Clave temporal · ${resetPerfil?.nombre_completo || resetPerfil?.email || ''}`}
        subtitle="El inquilino debera definir su propia contrasena personal al iniciar sesion"
        maxWidthClass="max-w-sm"
      >
        {resetPerfil && (
          <div className="p-4 space-y-3.5 text-xs">
            <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">Correo de acceso</span>
              <span className="font-medium text-zinc-900 dark:text-zinc-100 break-all">{resetPerfil.email}</span>
            </div>

            {savedTempPassword ? (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-1">
                  <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium block">
                    Clave temporal activa
                  </span>
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-sm font-semibold text-emerald-900 dark:text-emerald-100 tracking-wide">
                      {savedTempPassword}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(savedTempPassword);
                        showToast('Clave copiada al portapapeles.', 'info');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-medium"
                    >
                      <Copy className="w-3.5 h-3.5 stroke-[1.75]" />
                      Copiar
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                  {resetPerfil.telefono && (
                    <a
                      href={buildWhatsAppTempPassUrl(resetPerfil, savedTempPassword)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 font-medium"
                    >
                      <MessageSquare className="w-3.5 h-3.5 stroke-[1.75]" />
                      Enviar por WhatsApp
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setResetPerfil(null);
                      setSavedTempPassword(null);
                    }}
                    className="bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-3.5 py-2 rounded-lg font-medium"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-medium text-zinc-700 dark:text-zinc-300">
                      Contrasena temporal (min. 6 caracteres)
                    </label>
                    <button
                      type="button"
                      onClick={() => setTempPasswordInput(generarClaveTemporal(resetPerfil.nombre_completo))}
                      className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      <RefreshCw className="w-3 h-3 stroke-[1.75]" />
                      Generar otra
                    </button>
                  </div>
                  <input
                    type="text"
                    value={tempPasswordInput}
                    onChange={(e) => setTempPasswordInput(e.target.value)}
                    className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 font-mono focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setResetPerfil(null)}
                    className="px-3 py-2 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg font-medium"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => resetPasswordMutation.mutate()}
                    disabled={tempPasswordInput.trim().length < 6 || resetPasswordMutation.isPending}
                    className="bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-3.5 py-2 rounded-lg font-medium disabled:opacity-50"
                  >
                    {resetPasswordMutation.isPending ? 'Asignando...' : 'Asignar clave temporal'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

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
        description={`Confirma dar por finalizado el contrato de ${contratoPorFinalizar?.cuartoNumero ?? 'esta habitacion'}?`}
        confirmLabel="Finalizar contrato"
        variant="danger"
        isPending={finalizarContratoMutation.isPending}
      />
    </div>
  );
};
