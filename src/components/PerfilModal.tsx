import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { Perfil } from '../types/database';
import { translateError } from '../utils/errorMessages';
import { Modal } from './ui/Modal';
import { useToast } from './ui/Toast';
import { User, Phone, CreditCard, Mail } from 'lucide-react';

interface PerfilModalProps {
  open: boolean;
  onClose: () => void;
  perfil: Perfil;
}

export const PerfilModal: React.FC<PerfilModalProps> = ({ open, onClose, perfil }) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [nombreCompleto, setNombreCompleto] = useState(perfil.nombre_completo || '');
  const [telefono, setTelefono] = useState(perfil.telefono || '');
  const [dni, setDni] = useState(perfil.dni || '');

  useEffect(() => {
    if (open) {
      setNombreCompleto(perfil.nombre_completo || '');
      setTelefono(perfil.telefono || '');
      setDni(perfil.dni || '');
    }
  }, [open, perfil]);

  const updateMutation = useMutation({
    mutationFn: async () => {
      const cleanName = nombreCompleto.trim();
      const cleanPhone = telefono.trim();
      const cleanDni = dni.trim();

      if (cleanName.length < 2) {
        throw new Error('Ingrese su nombre completo (minimo 2 caracteres).');
      }
      if (cleanDni && !/^\d{8,12}$/.test(cleanDni)) {
        throw new Error('El DNI o documento debe contener entre 8 y 12 digitos.');
      }

      const { error } = await supabase
        .from('perfiles')
        .update({
          nombre_completo: cleanName,
          telefono: cleanPhone || null,
          dni: cleanDni || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', perfil.id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['perfil', perfil.id] });
      queryClient.invalidateQueries({ queryKey: ['contratos-activos'] });
      queryClient.invalidateQueries({ queryKey: ['contratos-admin-list'] });
      queryClient.invalidateQueries({ queryKey: ['perfiles-inquilinos'] });
      showToast('Datos de perfil actualizados correctamente.', 'success');
      onClose();
    },
    onError: (err: unknown) => {
      showToast(translateError(err, 'No se pudo actualizar su perfil.'), 'error');
    },
  });

  const esAdmin = perfil.rol === 'ADMIN';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Mi Perfil"
      subtitle={
        esAdmin
          ? 'Sus datos de propietario se reflejan automaticamente en los contratos PDF'
          : 'Mantenga actualizados sus datos personales y de contacto'
      }
      maxWidthClass="max-w-md"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          updateMutation.mutate();
        }}
        className="p-5 space-y-4 text-xs"
      >
        <div>
          <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Correo de acceso (solo lectura)
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 stroke-[1.75] text-zinc-400 absolute left-3 top-2.5" />
            <input
              type="email"
              value={perfil.email}
              disabled
              className="w-full pl-9 pr-3 py-2 border border-zinc-200 dark:border-zinc-800 rounded-xl bg-zinc-100/80 dark:bg-zinc-900/70 text-zinc-500 dark:text-zinc-400 cursor-not-allowed"
            />
          </div>
        </div>

        <div>
          <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Nombre completo
          </label>
          <div className="relative">
            <User className="w-4 h-4 stroke-[1.75] text-zinc-400 absolute left-3 top-2.5" />
            <input
              type="text"
              required
              value={nombreCompleto}
              onChange={(e) => setNombreCompleto(e.target.value)}
              placeholder="Ej. Moises Crisanto"
              className="w-full pl-9 pr-3 py-2 text-base sm:text-xs border border-zinc-300 dark:border-zinc-700 rounded-xl bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              DNI / Documento
            </label>
            <div className="relative">
              <CreditCard className="w-4 h-4 stroke-[1.75] text-zinc-400 absolute left-3 top-2.5" />
              <input
                type="text"
                inputMode="numeric"
                value={dni}
                onChange={(e) => setDni(e.target.value.replace(/\D/g, '').slice(0, 12))}
                placeholder="Ej. 48857227"
                className="w-full pl-9 pr-3 py-2 text-base sm:text-xs border border-zinc-300 dark:border-zinc-700 rounded-xl bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Celular (WhatsApp)
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 stroke-[1.75] text-zinc-400 absolute left-3 top-2.5" />
              <input
                type="tel"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="Ej. 927202015"
                className="w-full pl-9 pr-3 py-2 text-base sm:text-xs border border-zinc-300 dark:border-zinc-700 rounded-xl bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 font-medium transition-colors"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={updateMutation.isPending}
            className="bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50"
          >
            {updateMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
