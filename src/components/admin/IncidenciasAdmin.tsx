import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { Incidencia } from '../../types/database';
import { formatDate } from '../../utils/formatters';
import { getSignedStorageUrl } from '../../utils/storage';
import { Badge } from '../Badge';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/Toast';
import { CheckCircle2, Clock, Eye, ExternalLink } from 'lucide-react';

export const IncidenciasAdmin: React.FC = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [fotoModalUrl, setFotoModalUrl] = useState<string | null>(null);
  const [loadingFotoId, setLoadingFotoId] = useState<string | null>(null);

  const handleVerFoto = async (incidenciaId: string, storedPath: string) => {
    try {
      setLoadingFotoId(incidenciaId);
      const signedUrl = await getSignedStorageUrl('fotos-incidencias', storedPath);
      setFotoModalUrl(signedUrl);
    } catch {
      showToast('No se pudo cargar la fotografia adjunta.', 'error');
    } finally {
      setLoadingFotoId(null);
    }
  };

  const { data: incidencias = [], isLoading } = useQuery<Incidencia[]>({
    queryKey: ['incidencias-admin'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('incidencias')
        .select('*, cuartos(*), perfiles(*)')
        .order('fecha_reporte', { ascending: false });
      if (error) throw error;
      return (data as any) || [];
    },
  });

  const updateEstadoMutation = useMutation({
    mutationFn: async ({ id, estado }: { id: string; estado: Incidencia['estado'] }) => {
      const updateData: any = { estado };
      if (estado === 'SOLUCIONADO') {
        updateData.fecha_solucion = new Date().toISOString();
      }
      const { error } = await supabase
        .from('incidencias')
        .update(updateData)
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incidencias-admin'] });
      queryClient.invalidateQueries({ queryKey: ['count-incidencias-pendientes'] });
    },
  });

  const getBadgeVariant = (estado: Incidencia['estado']) => {
    switch (estado) {
      case 'REPORTADO':
        return 'rose';
      case 'EN_PROCESO':
        return 'amber';
      case 'SOLUCIONADO':
        return 'emerald';
      default:
        return 'zinc';
    }
  };

  const getEstadoLabel = (estado: Incidencia['estado']) => {
    switch (estado) {
      case 'REPORTADO':
        return 'Reportado';
      case 'EN_PROCESO':
        return 'En atencion';
      case 'SOLUCIONADO':
        return 'Solucionado';
    }
  };

  if (isLoading) {
    return (
      <div className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
        Cargando registro de incidencias y mantenimiento...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
          Gestion de Averias e Incidencias
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
          Reportes de mantenimiento generados por los inquilinos
        </p>
      </div>

      {incidencias.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-xl p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
          No se registran averias pendientes ni reclamos en las habitaciones.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {incidencias.map((inc) => (
            <div
              key={inc.id}
              className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-xl p-4 shadow-xs flex flex-col md:flex-row md:items-start justify-between gap-4"
            >
              <div className="space-y-1.5 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm">
                    {inc.cuartos?.numero || 'Habitacion'}
                  </span>
                  <span className="text-zinc-400">·</span>
                  <span className="text-xs text-zinc-600 dark:text-zinc-300 font-medium">{inc.titulo}</span>
                  <Badge variant={getBadgeVariant(inc.estado)}>
                    {getEstadoLabel(inc.estado)}
                  </Badge>
                </div>

                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                  {inc.descripcion}
                </p>

                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-3 pt-1">
                  <span>Reportado por: {inc.perfiles?.nombre_completo || inc.perfiles?.email}</span>
                  <span>·</span>
                  <span>Fecha: {formatDate(inc.fecha_reporte)}</span>
                  {inc.fecha_solucion && (
                    <>
                      <span>·</span>
                      <span className="text-emerald-700 dark:text-emerald-400">Resuelto: {formatDate(inc.fecha_solucion)}</span>
                    </>
                  )}
                </div>
              </div>

              {/* Acciones y Foto */}
              <div className="flex items-center gap-2 self-end md:self-start">
                {inc.foto_url && (
                  <button
                    onClick={() => handleVerFoto(inc.id, inc.foto_url!)}
                    disabled={loadingFotoId === inc.id}
                    className="inline-flex items-center gap-1 text-xs border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-750 text-zinc-800 dark:text-zinc-200 px-2.5 py-1.5 rounded-lg transition-colors font-medium disabled:opacity-50"
                  >
                    <Eye className="w-3.5 h-3.5 stroke-[1.75]" />
                    {loadingFotoId === inc.id ? 'Cargando...' : 'Ver foto'}
                  </button>
                )}

                {inc.estado === 'REPORTADO' && (
                  <button
                    onClick={() => updateEstadoMutation.mutate({ id: inc.id, estado: 'EN_PROCESO' })}
                    disabled={updateEstadoMutation.isPending}
                    className="inline-flex items-center gap-1 text-xs border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 px-2.5 py-1.5 rounded-lg transition-colors font-medium disabled:opacity-50"
                  >
                    <Clock className="w-3.5 h-3.5 stroke-[1.75]" />
                    En atencion
                  </button>
                )}

                {inc.estado !== 'SOLUCIONADO' && (
                  <button
                    onClick={() => updateEstadoMutation.mutate({ id: inc.id, estado: 'SOLUCIONADO' })}
                    disabled={updateEstadoMutation.isPending}
                    className="inline-flex items-center gap-1 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 stroke-[1.75]" />
                    Solucionado
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Foto de Averia */}
      <Modal
        open={Boolean(fotoModalUrl)}
        onClose={() => setFotoModalUrl(null)}
        title="Fotografia de Averia Adjunta"
        maxWidthClass="max-w-lg"
      >
        {fotoModalUrl && (
          <div className="p-4 space-y-3">
            <div className="max-h-[72dvh] overflow-auto flex items-center justify-center bg-zinc-100 dark:bg-zinc-950 rounded-xl p-2">
              <img
                src={fotoModalUrl}
                alt="Foto incidencia"
                className="rounded-lg max-w-full h-auto object-contain"
              />
            </div>
            <div className="flex justify-end">
              <a
                href={fotoModalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 px-3 py-1.5 rounded-lg transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 stroke-[1.75]" />
                Abrir imagen completa
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
