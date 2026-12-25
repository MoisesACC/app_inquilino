import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { Perfil, Contrato, Cuarto, Pago } from './types/database';
import { getPeruCurrentPeriod } from './utils/formatters';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { AuthScreen } from './components/AuthScreen';
import { LegalTermsModal } from './components/LegalTermsModal';
import { ResetPasswordModal } from './components/ResetPasswordModal';
import { OnboardingTour, hasLocalOnboardingDone } from './components/OnboardingTour';
import { HelpCenterModal } from './components/HelpCenterModal';
import { PerfilModal } from './components/PerfilModal';
import { LiquidGlassFilter } from './components/LiquidGlassFilter';
import { Theme, getInitialTheme, applyTheme } from './utils/theme';

// Vistas Admin
import { CuartosAdmin } from './components/admin/CuartosAdmin';
import { PagosAdmin } from './components/admin/PagosAdmin';
import { IncidenciasAdmin } from './components/admin/IncidenciasAdmin';
import { ContratosAdmin } from './components/admin/ContratosAdmin';

// Vistas Inquilino
import { ResumenInquilino } from './components/tenant/ResumenInquilino';
import { SubirPagoYape } from './components/tenant/SubirPagoYape';
import { ReportarIncidencia } from './components/tenant/ReportarIncidencia';

export const App: React.FC = () => {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('cuartos');
  const [theme, setThemeState] = useState<Theme>(getInitialTheme);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [forceTour, setForceTour] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpQuery, setHelpQuery] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);

  // Inicializar tema visual
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setThemeState(nextTheme);
    applyTheme(nextTheme);
  };

  // 1. Escuchar sesion de Supabase
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      setAuthLoading(false);
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // 2. Consulta de Perfil del Usuario
  const { data: perfil, isLoading: loadingPerfil } = useQuery<Perfil | null>({
    queryKey: ['perfil', session?.user?.id],
    queryFn: async () => {
      if (!session?.user?.id) return null;
      const { data, error } = await supabase
        .from('perfiles')
        .select('*')
        .eq('id', session.user.id)
        .single();
      if (error) {
        return {
          id: session.user.id,
          email: session.user.email || '',
          nombre_completo: session.user.user_metadata?.full_name || 'Usuario',
          telefono: null,
          dni: null,
          rol: 'INQUILINO',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
      }
      return data;
    },
    enabled: !!session?.user?.id,
  });

  // 3. Consulta de Contrato Activo si es inquilino
  const { data: contratoActivo, refetch: refetchContrato } = useQuery<(Contrato & { cuartos: Cuarto }) | null>({
    queryKey: ['contrato-activo', session?.user?.id],
    queryFn: async () => {
      if (!session?.user?.id || perfil?.rol !== 'INQUILINO') return null;
      const { data, error } = await supabase
        .from('contratos')
        .select('*, cuartos(*)')
        .eq('inquilino_id', session.user.id)
        .eq('estado', 'ACTIVO')
        .maybeSingle();

      if (error) return null;
      return (data as any) || null;
    },
    enabled: !!session?.user?.id && perfil?.rol === 'INQUILINO',
  });

  // 4. Consulta del pago del periodo actual para el Inquilino (America/Lima)
  const { data: ultimoPago } = useQuery<Pago | null>({
    queryKey: ['ultimo-pago-inquilino', session?.user?.id, contratoActivo?.id, getPeruCurrentPeriod()],
    queryFn: async () => {
      if (!session?.user?.id || !contratoActivo?.id || perfil?.rol !== 'INQUILINO') return null;
      const { data, error } = await supabase
        .from('pagos')
        .select('*')
        .eq('contrato_id', contratoActivo.id)
        .eq('inquilino_id', session.user.id)
        .eq('periodo', getPeruCurrentPeriod())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) return null;
      return data;
    },
    enabled: !!session?.user?.id && !!contratoActivo?.id && perfil?.rol === 'INQUILINO',
  });

  // 5. Contadores para badges del Admin
  const { data: countPagosPendientes = 0 } = useQuery<number>({
    queryKey: ['count-pagos-pendientes'],
    queryFn: async () => {
      if (perfil?.rol !== 'ADMIN') return 0;
      const { count, error } = await supabase
        .from('pagos')
        .select('*', { count: 'exact', head: true })
        .in('estado', ['PENDIENTE', 'EN_REVISION']);
      if (error) return 0;
      return count || 0;
    },
    enabled: perfil?.rol === 'ADMIN',
  });

  const { data: countIncidencias = 0 } = useQuery<number>({
    queryKey: ['count-incidencias-pendientes'],
    queryFn: async () => {
      if (perfil?.rol !== 'ADMIN') return 0;
      const { count, error } = await supabase
        .from('incidencias')
        .select('*', { count: 'exact', head: true })
        .eq('estado', 'REPORTADO');
      if (error) return 0;
      return count || 0;
    },
    enabled: perfil?.rol === 'ADMIN',
  });

  // Inicializar pestana por defecto segun rol
  useEffect(() => {
    if (perfil) {
      if (perfil.rol === 'ADMIN') {
        setActiveTab('cuartos');
      } else {
        setActiveTab('resumen');
      }
    }
  }, [perfil?.rol]);

  if (authLoading || (session && loadingPerfil)) {
    return (
      <div className="min-h-dvh flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
        Iniciando sistema de gestion...
      </div>
    );
  }

  if (!session || !perfil) {
    return <AuthScreen />;
  }

  const esAdmin = perfil.rol === 'ADMIN';

  return (
    <div className="min-h-dvh flex flex-col text-zinc-900 dark:text-zinc-100 pb-24 md:pb-8 transition-colors selection:bg-zinc-900 selection:text-white dark:selection:bg-zinc-100 dark:selection:text-zinc-900">
      <LiquidGlassFilter />
      <Header
        perfil={perfil}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenHelp={() => {
          setHelpQuery('');
          setHelpOpen(true);
        }}
        onOpenProfile={() => setProfileOpen(true)}
      />

      <PerfilModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        perfil={perfil}
      />

      <HelpCenterModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        initialQuery={helpQuery}
        canRestartTour={!esAdmin && Boolean(contratoActivo?.reglas_aceptadas)}
        onRestartTour={() => {
          setHelpOpen(false);
          setActiveTab('resumen');
          setForceTour(true);
        }}
      />

      {/* Modal obligatorio para cambiar contrasena temporal o completar recuperacion */}
      {(isPasswordRecovery || Boolean(perfil.debe_cambiar_contrasena)) && (
        <ResetPasswordModal
          userId={session.user.id}
          reason={perfil.debe_cambiar_contrasena ? 'temporary' : 'recovery'}
          onComplete={() => setIsPasswordRecovery(false)}
        />
      )}

      {/* Modal Obligatorio de Aceptacion de Reglas para Inquilinos */}
      {!esAdmin && contratoActivo && !contratoActivo.reglas_aceptadas && (
        <LegalTermsModal
          contratoId={contratoActivo.id}
          onAccepted={() => refetchContrato()}
        />
      )}

      {/* Onboarding guiado en el primer ingreso del inquilino */}
      {!esAdmin &&
        !perfil.debe_cambiar_contrasena &&
        !isPasswordRecovery &&
        contratoActivo &&
        contratoActivo.reglas_aceptadas && (
        <OnboardingTour
          userId={session.user.id}
          shouldRun={
            forceTour ||
            (!perfil.onboarding_completado &&
              !hasLocalOnboardingDone(session.user.id) &&
              activeTab === 'resumen')
          }
          onFinish={() => setForceTour(false)}
        />
      )}

      {/* Navegacion en pantallas medianas y grandes */}
      <div className="hidden md:block px-3 sm:px-4 pt-0.5">
        <div className="max-w-5xl mx-auto glass-header rounded-2xl flex items-center gap-1.5 px-3 py-2 transition-colors">
          {esAdmin ? (
            <>
              <button
                onClick={() => setActiveTab('cuartos')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  activeTab === 'cuartos'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                Habitaciones
              </button>
              <button
                onClick={() => setActiveTab('pagos')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors relative ${
                  activeTab === 'pagos'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                Pagos y Recaudacion
                {countPagosPendientes > 0 && (
                  <span className="ml-1.5 bg-rose-600 text-white text-[10px] px-1.5 py-0.2 rounded-full tabular-nums">
                    {countPagosPendientes}
                  </span>
                )}
              </button>
              <button
                onClick={() => setActiveTab('incidencias')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors relative ${
                  activeTab === 'incidencias'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                Averias e Incidencias
                {countIncidencias > 0 && (
                  <span className="ml-1.5 bg-rose-600 text-white text-[10px] px-1.5 py-0.2 rounded-full tabular-nums">
                    {countIncidencias}
                  </span>
                )}
              </button>
              <button
                onClick={() => setActiveTab('contratos')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  activeTab === 'contratos'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                Contratos e Inquilinos
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setActiveTab('resumen')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  activeTab === 'resumen'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                Resumen de mi habitacion
              </button>
              <button
                data-tour="tab-pagos-desktop"
                onClick={() => setActiveTab('pagos')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  activeTab === 'pagos'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                Reportar pago Yape
              </button>
              <button
                data-tour="tab-incidencias-desktop"
                onClick={() => setActiveTab('incidencias')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  activeTab === 'incidencias'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                Reportar averia
              </button>
            </>
          )}
        </div>
      </div>

      {/* Contenido Principal */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6">
        {esAdmin ? (
          <>
            {activeTab === 'cuartos' && <CuartosAdmin adminPerfil={perfil} />}
            {activeTab === 'pagos' && <PagosAdmin />}
            {activeTab === 'incidencias' && <IncidenciasAdmin />}
            {activeTab === 'contratos' && <ContratosAdmin adminPerfil={perfil} />}
          </>
        ) : contratoActivo ? (
          <>
            {activeTab === 'resumen' && (
              <ResumenInquilino
                contrato={contratoActivo}
                perfilInquilino={perfil}
                ultimoPago={ultimoPago}
                onGoToPago={() => setActiveTab('pagos')}
              />
            )}
            {activeTab === 'pagos' && (
              <SubirPagoYape
                contrato={contratoActivo}
                userId={session.user.id}
                onOpenHelp={() => {
                  setHelpQuery('Yape');
                  setHelpOpen(true);
                }}
              />
            )}
            {activeTab === 'incidencias' && (
              <ReportarIncidencia
                contrato={contratoActivo}
                userId={session.user.id}
                onOpenHelp={() => {
                  setHelpQuery('averia');
                  setHelpOpen(true);
                }}
              />
            )}
          </>
        ) : (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl p-8 text-center max-w-md mx-auto space-y-3 shadow-xs">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Sin contrato activo asignado
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Su cuenta de correo ({perfil.email}) esta registrada en la base de datos, pero el propietario todavia no ha vinculado su habitacion. Por favor, comuniquese con la administracion para que active su contrato de alquiler.
            </p>
          </div>
        )}
      </main>

      {/* Barra de Navegacion Inferior para Moviles */}
      <BottomNav
        rol={perfil.rol}
        activeTab={activeTab}
        onTabChange={(tab) => setActiveTab(tab)}
        pendingPaymentsCount={countPagosPendientes}
        reportedIncidentsCount={countIncidencias}
      />
    </div>
  );
};
