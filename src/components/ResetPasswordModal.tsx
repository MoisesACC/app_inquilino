import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Check } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Modal } from './ui/Modal';
import { useToast } from './ui/Toast';

interface ResetPasswordModalProps {
  userId: string;
  reason?: 'temporary' | 'recovery';
  onComplete: () => void;
}

export const ResetPasswordModal: React.FC<ResetPasswordModalProps> = ({
  userId,
  reason = 'recovery',
  onComplete,
}) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isTemporary = reason === 'temporary';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (newPassword.length < 6) {
      setErrorMsg('La contrasena debe tener al menos 6 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg('Las contrasenas no coinciden.');
      return;
    }

    try {
      setLoading(true);
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) throw error;

      const { error: perfilError } = await supabase
        .from('perfiles')
        .update({ debe_cambiar_contrasena: false })
        .eq('id', userId);
      if (perfilError) throw perfilError;

      await queryClient.invalidateQueries({ queryKey: ['perfil', userId] });
      showToast('Contrasena actualizada correctamente.', 'success');
      onComplete();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message || 'No se pudo actualizar la contrasena.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open
      title={isTemporary ? 'Cambio obligatorio de contrasena' : 'Establecer nueva contrasena'}
      subtitle={
        isTemporary
          ? 'Ingreso con una clave temporal asignada por la administracion. Defina su nueva contrasena personal para continuar.'
          : 'Ingrese su nueva clave de acceso para completar la recuperacion.'
      }
      maxWidthClass="max-w-sm"
      closeOnBackdrop={false}
      hideCloseButton
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
        {errorMsg && (
          <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 dark:text-rose-400">
            {errorMsg}
          </div>
        )}

        <div>
          <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Nueva contrasena personal
          </label>
          <input
            type="password"
            required
            minLength={6}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Minimo 6 caracteres"
            className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
          />
        </div>

        <div>
          <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Confirmar nueva contrasena
          </label>
          <input
            type="password"
            required
            minLength={6}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Repita la contrasena"
            className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full mt-1 flex items-center justify-center gap-2 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 font-medium rounded-xl py-2.5 px-4 transition-colors disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 stroke-[1.75] animate-spin" />
          ) : (
            <Check className="w-4 h-4 stroke-[1.75]" />
          )}
          <span>{loading ? 'Guardando...' : 'Guardar nueva contrasena'}</span>
        </button>
      </form>
    </Modal>
  );
};
