import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { RolUsuario } from '../../types/database';
import { translateError } from '../../utils/errorMessages';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/Toast';
import { Copy, MessageSquare, RefreshCw, Shield, User } from 'lucide-react';

interface CrearUsuarioModalProps {
  open: boolean;
  onClose: () => void;
}

function generarClave(nombre?: string): string {
  const base =
    (nombre || 'Acceso')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/\s+/)[0]
      .replace(/[^a-zA-Z]/g, '')
      .slice(0, 8) || 'Acceso';
  const sufijo = Math.random().toString(16).slice(2, 8).toUpperCase();
  return `${base}-${sufijo}`;
}

function sugerirCorreo(nombre: string): string {
  const parts = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return `${parts[0]}@inquilinos.pe`;
  return `${parts[0][0]}${parts[1]}@inquilinos.pe`;
}

export const CrearUsuarioModal: React.FC<CrearUsuarioModalProps> = ({ open, onClose }) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(() => generarClave());
  const [rol, setRol] = useState<RolUsuario>('INQUILINO');
  const [telefono, setTelefono] = useState('');
  const [dni, setDni] = useState('');
  const [forzarCambio, setForzarCambio] = useState(true);

  const [creado, setCreado] = useState<{
    nombre: string;
    email: string;
    password: string;
    rol: RolUsuario;
    telefono: string;
  } | null>(null);

  const resetAndClose = () => {
    setNombre('');
    setEmail('');
    setPassword(generarClave());
    setRol('INQUILINO');
    setTelefono('');
    setDni('');
    setForzarCambio(true);
    setCreado(null);
    onClose();
  };

  const crearUsuarioMutation = useMutation({
    mutationFn: async () => {
      const cleanName = nombre.trim();
      const cleanEmail = email.trim().toLowerCase();
      const cleanPass = password.trim();

      if (cleanName.length < 2) throw new Error('Ingrese el nombre completo.');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
        throw new Error('Ingrese un correo electronico valido.');
      }
      if (cleanPass.length < 6) {
        throw new Error('La contrasena debe tener al menos 6 caracteres.');
      }

      const { error } = await supabase.rpc('admin_crear_usuario', {
        p_email: cleanEmail,
        p_password: cleanPass,
        p_nombre_completo: cleanName,
        p_rol: rol,
        p_telefono: telefono.trim() || null,
        p_dni: dni.trim() || null,
        p_debe_cambiar_contrasena: forzarCambio,
      });

      if (error) throw error;

      return {
        nombre: cleanName,
        email: cleanEmail,
        password: cleanPass,
        rol,
        telefono: telefono.trim(),
      };
    },
    onSuccess: (res) => {
      setCreado(res);
      queryClient.invalidateQueries({ queryKey: ['perfiles-inquilinos'] });
      queryClient.invalidateQueries({ queryKey: ['perfiles-todos'] });
      queryClient.invalidateQueries({ queryKey: ['contratos-admin-list'] });
      showToast('Cuenta creada y lista para iniciar sesion.', 'success');
    },
    onError: (err: unknown) => {
      showToast(translateError(err, 'No se pudo crear la cuenta.'), 'error');
    },
  });

  const buildWhatsAppUrl = () => {
    if (!creado) return '#';
    const cleanPhone = creado.telefono.replace(/\D/g, '');
    const phone = cleanPhone.startsWith('51') ? cleanPhone : `51${cleanPhone}`;
    const portalUrl = window.location.origin;
    const rolTexto = creado.rol === 'ADMIN' ? 'Administrador' : 'Inquilino';
    const msg = `Estimado(a) ${creado.nombre}, se ha creado su acceso (${rolTexto}) en el sistema de alquileres (${portalUrl}). Correo: ${creado.email} | Clave temporal: ${creado.password}. Al iniciar sesion podra definir su contrasena personal.`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  };

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title={creado ? 'Cuenta creada correctamente' : 'Crear nueva cuenta de acceso'}
      subtitle={
        creado
          ? 'Comparta estas credenciales con el usuario para su primer ingreso'
          : 'Registre un nuevo inquilino o un administrador familiar sin salir del panel'
      }
      maxWidthClass="max-w-lg"
    >
      {creado ? (
        <div className="p-5 space-y-4 text-xs">
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-emerald-900 dark:text-emerald-100">
                {creado.nombre}
              </span>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-white/80 dark:bg-zinc-900 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800">
                {creado.rol === 'ADMIN' ? 'Administrador' : 'Inquilino'}
              </span>
            </div>
            <div className="space-y-1 text-emerald-900/90 dark:text-emerald-200">
              <p>
                Correo: <code className="font-mono font-semibold">{creado.email}</code>
              </p>
              <p>
                Clave: <code className="font-mono font-semibold">{creado.password}</code>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                const texto = `Correo: ${creado.email}\nClave: ${creado.password}`;
                void navigator.clipboard?.writeText(texto);
                showToast('Credenciales copiadas al portapapeles.', 'info');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 font-medium"
            >
              <Copy className="w-3.5 h-3.5 stroke-[1.75]" />
              Copiar datos
            </button>

            {creado.telefono && (
              <a
                href={buildWhatsAppUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 font-medium"
              >
                <MessageSquare className="w-3.5 h-3.5 stroke-[1.75]" />
                Enviar por WhatsApp
              </a>
            )}

            <button
              type="button"
              onClick={resetAndClose}
              className="bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-4 py-2 rounded-lg font-medium"
            >
              Listo
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            crearUsuarioMutation.mutate();
          }}
          className="p-5 space-y-4 text-xs"
        >
          {/* Selector de rol */}
          <div>
            <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Tipo de cuenta / Rol
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRol('INQUILINO')}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  rol === 'INQUILINO'
                    ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-900/5 dark:bg-white/10'
                    : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                  <User className="w-3.5 h-3.5 stroke-[1.75]" />
                  Inquilino
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Solo ve su cuarto, pagos y reportes de averias.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setRol('ADMIN')}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  rol === 'ADMIN'
                    ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-900/5 dark:bg-white/10'
                    : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                  <Shield className="w-3.5 h-3.5 stroke-[1.75]" />
                  Administrador
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Acceso completo para familiares / gestion del predio.
                </p>
              </button>
            </div>
          </div>

          <div>
            <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Nombre completo
            </label>
            <input
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Carlos Perez"
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block font-medium text-zinc-700 dark:text-zinc-300">
                Correo de acceso
              </label>
              {nombre.trim().length >= 2 && (
                <button
                  type="button"
                  onClick={() => setEmail(sugerirCorreo(nombre))}
                  className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline"
                >
                  Sugerir correo
                </button>
              )}
            </div>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Ej. cperez@inquilinos.pe o correo real"
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block font-medium text-zinc-700 dark:text-zinc-300">
                Contrasena inicial (min. 6 caracteres)
              </label>
              <button
                type="button"
                onClick={() => setPassword(generarClave(nombre))}
                className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                <RefreshCw className="w-3 h-3 stroke-[1.75]" />
                Generar
              </button>
            </div>
            <input
              type="text"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-base sm:text-xs font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                DNI (opcional)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={dni}
                onChange={(e) => setDni(e.target.value.replace(/\D/g, '').slice(0, 12))}
                placeholder="Ej. 72345678"
                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>

            <div>
              <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Celular / WhatsApp (opcional)
              </label>
              <input
                type="tel"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="Ej. 987654321"
                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-base sm:text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>
          </div>

          <label className="flex items-start gap-2 cursor-pointer select-none text-zinc-600 dark:text-zinc-400 pt-1">
            <input
              type="checkbox"
              checked={forzarCambio}
              onChange={(e) => setForzarCambio(e.target.checked)}
              className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 text-zinc-900"
            />
            <span>
              Solicitar cambio de contrasena obligatorio en el primer inicio de sesion (recomendado).
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={resetAndClose}
              className="px-3 py-2 rounded-lg font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={crearUsuarioMutation.isPending}
              className="bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-4 py-2 rounded-lg font-medium disabled:opacity-50"
            >
              {crearUsuarioMutation.isPending ? 'Creando cuenta...' : 'Crear cuenta'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};
