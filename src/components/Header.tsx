import React from 'react';
import { LogOut, Home, Sun, Moon, HelpCircle, User, Bell } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Perfil } from '../types/database';
import { Badge } from './Badge';
import { Theme } from '../utils/theme';

interface HeaderProps {
  perfil: Perfil;
  theme: Theme;
  onToggleTheme: () => void;
  onOpenHelp: () => void;
  onOpenProfile: () => void;
  onOpenNotifications: () => void;
  unreadNotificationsCount?: number;
}

export const Header: React.FC<HeaderProps> = ({
  perfil,
  theme,
  onToggleTheme,
  onOpenHelp,
  onOpenProfile,
  onOpenNotifications,
  unreadNotificationsCount = 0,
}) => {
  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <header className="sticky top-0 z-30 safe-area-header px-3 sm:px-4 pb-2 pointer-events-none">
      <div className="pointer-events-auto max-w-5xl mx-auto glass-header rounded-2xl px-2.5 py-2 sm:px-3.5 sm:py-2.5 flex items-center justify-between gap-1.5 sm:gap-2 transition-colors">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-8 h-8 shrink-0 rounded-xl bg-zinc-900 dark:bg-zinc-100 flex items-center justify-center text-white dark:text-zinc-900 shadow-xs">
            <Home className="w-4 h-4 stroke-[1.75]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[13px] sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight leading-tight truncate">
              Control de Alquileres
            </h1>
            <p className="text-[10.5px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-tight truncate">
              Gestion de Habitaciones · San Martin de Porres
            </p>
          </div>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <div className="hidden sm:flex flex-col items-end mr-1">
            <span className="text-xs font-medium text-zinc-900 dark:text-zinc-200">
              {perfil.nombre_completo || perfil.email}
            </span>
            <Badge variant={perfil.rol === 'ADMIN' ? 'zinc' : 'emerald'} className="mt-0.5">
              {perfil.rol === 'ADMIN' ? 'Propietario / Admin' : 'Inquilino'}
            </Badge>
          </div>

          <div className="h-4 w-px bg-zinc-300/70 dark:bg-zinc-700/70 hidden sm:block" />

          {/* Notificaciones */}
          <button
            type="button"
            data-tour="header-notifications"
            onClick={onOpenNotifications}
            title="Notificaciones"
            aria-label="Abrir notificaciones"
            className="relative min-h-[36px] min-w-[34px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-900/5 dark:hover:bg-white/10 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100"
          >
            <Bell className="w-4 h-4 stroke-[1.75]" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-semibold flex items-center justify-center tabular-nums">
                {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
              </span>
            )}
          </button>

          {/* Mi Perfil */}
          <button
            type="button"
            data-tour="header-profile"
            onClick={onOpenProfile}
            title="Mi Perfil"
            aria-label="Editar mi perfil"
            className="min-h-[36px] min-w-[34px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-900/5 dark:hover:bg-white/10 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100"
          >
            <User className="w-4 h-4 stroke-[1.75]" />
          </button>

          {/* Centro de Ayuda */}
          <button
            type="button"
            data-tour="header-help"
            onClick={onOpenHelp}
            title="Centro de Ayuda"
            aria-label="Abrir Centro de Ayuda"
            className="min-h-[36px] min-w-[34px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-900/5 dark:hover:bg-white/10 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100"
          >
            <HelpCircle className="w-4 h-4 stroke-[1.75]" />
          </button>

          {/* Switch Modo Claro / Oscuro */}
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            aria-label="Cambiar tema visual"
            className="min-h-[36px] min-w-[34px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-900/5 dark:hover:bg-white/10 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 stroke-[1.75] text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 stroke-[1.75] text-zinc-700" />
            )}
          </button>

          {/* Cerrar Sesion */}
          <button
            type="button"
            onClick={handleSignOut}
            title="Cerrar sesion"
            aria-label="Cerrar sesion"
            className="min-h-[36px] min-w-[34px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-900/5 dark:hover:bg-white/10 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100"
          >
            <LogOut className="w-4 h-4 stroke-[1.75]" />
          </button>
        </div>
      </div>
    </header>
  );
};
