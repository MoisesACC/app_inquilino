import React, { useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { RolUsuario } from '../types/database';

interface OnboardingTourProps {
  userId: string;
  rol: RolUsuario;
  hasContrato?: boolean;
  shouldRun: boolean;
  onFinish: () => void;
}

const LOCAL_STORAGE_PREFIX = 'onboarding_done_';

export function hasLocalOnboardingDone(userId: string, rol: RolUsuario): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${userId}_${rol}`) === '1';
}

function findVisibleSelector(selectors: string[]): string | undefined {
  for (const selector of selectors) {
    const el = document.querySelector<HTMLElement>(selector);
    if (el && el.offsetParent !== null) {
      return selector;
    }
  }
  return undefined;
}

/**
 * Recorrido guiado interactivo adaptado al rol (ADMIN o INQUILINO).
 * Carga driver.js de forma diferida (dynamic import) para no penalizar el LCP inicial.
 */
export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  userId,
  rol,
  hasContrato = false,
  shouldRun,
  onFinish,
}) => {
  const queryClient = useQueryClient();
  const runningRef = useRef(false);

  const completeMutation = useMutation({
    mutationFn: async () => {
      localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${userId}_${rol}`, '1');
      const { error } = await supabase
        .from('perfiles')
        .update({
          onboarding_completado: true,
          onboarding_completado_at: new Date().toISOString(),
        })
        .eq('id', userId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['perfil', userId] });
    },
  });

  useEffect(() => {
    if (!shouldRun || runningRef.current) return;

    let cancelled = false;
    let driverInstance: { destroy: () => void } | null = null;

    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      runningRef.current = true;

      try {
        const [{ driver }] = await Promise.all([
          import('driver.js'),
          import('driver.js/dist/driver.css'),
        ]);

        if (cancelled) return;

        let rawSteps: { element?: string; popover: { title: string; description: string } }[] = [];

        if (rol === 'ADMIN') {
          rawSteps = [
            {
              element: findVisibleSelector(['[data-tour="admin-dashboard"]']),
              popover: {
                title: 'Resumen financiero y servicios',
                description:
                  'Visualice la ocupacion, cobranza del mes, balance neto, servicios del predio (luz, agua, gas, internet, cable) y el control de autovaluo anual.',
              },
            },
            {
              element: findVisibleSelector([
                '[data-tour="tab-cuartos-desktop"]',
                '[data-tour="tab-cuartos-mobile"]',
              ]),
              popover: {
                title: 'Habitaciones y estado al dia',
                description:
                  'Desde aqui asigna contratos, edita mensualidades, descarga contratos en PDF y verifica rapidamente que inquilino esta al dia o vencido.',
              },
            },
            {
              element: findVisibleSelector([
                '[data-tour="tab-pagos-desktop"]',
                '[data-tour="tab-pagos-mobile"]',
              ]),
              popover: {
                title: 'Pagos y comprobantes Yape',
                description:
                  'Revise el estado de cobranza del mes, apruebe capturas enviadas por inquilinos o registre pagos recibidos por WhatsApp adjuntando su voucher.',
              },
            },
            {
              element: findVisibleSelector([
                '[data-tour="tab-incidencias-desktop"]',
                '[data-tour="tab-incidencias-mobile"]',
              ]),
              popover: {
                title: 'Averias e incidencias',
                description:
                  'Gestione los desperfectos reportados con foto por los inquilinos y actualice su avance hasta marcarlos como solucionados.',
              },
            },
            {
              element: findVisibleSelector([
                '[data-tour="tab-contratos-desktop"]',
                '[data-tour="tab-contratos-mobile"]',
              ]),
              popover: {
                title: 'Contratos, cuentas y roles',
                description:
                  'Cree cuentas de inquilinos o administradores familiares, cambie roles, asigne claves temporales y descargue el reporte global en PDF.',
              },
            },
            {
              element: findVisibleSelector(['[data-tour="header-notifications"]']),
              popover: {
                title: 'Campana de notificaciones',
                description:
                  'Reciba avisos centralizados sobre comprobantes Yape por revisar, averias nuevas y recordatorios de autovaluo.',
              },
            },
          ];
        } else if (hasContrato) {
          rawSteps = [
            {
              element: findVisibleSelector(['[data-tour="resumen-cuota"]']),
              popover: {
                title: 'Resumen de cuota y corte',
                description:
                  'Aqui visualiza el monto mensual de su habitacion, el servicio de cable si aplica, su fecha de corte y el estado de su ultimo pago.',
              },
            },
            {
              element: findVisibleSelector([
                '[data-tour="tab-pagos-desktop"]',
                '[data-tour="tab-pagos-mobile"]',
              ]),
              popover: {
                title: 'Reportar pago por Yape',
                description:
                  'Cuando realice su transferencia, adjunte la captura desde esta seccion. Tambien podra consultar su historial completo y ver sus comprobantes.',
              },
            },
            {
              element: findVisibleSelector([
                '[data-tour="tab-incidencias-desktop"]',
                '[data-tour="tab-incidencias-mobile"]',
              ]),
              popover: {
                title: 'Reportar averias con foto',
                description:
                  'Si detecta goteos, fallas electricas o de cerrajeria, registre el caso con una fotografia para su pronta atencion.',
              },
            },
            {
              element: findVisibleSelector(['[data-tour="resumen-normas"]']),
              popover: {
                title: 'Normas y seguridad del predio',
                description:
                  'Recuerde cerrar con llave la puerta principal al salir o entrar. Puede repetir esta guia cuando lo necesite desde el Centro de Ayuda.',
              },
            },
          ];
        } else {
          // Inquilino nuevo que aun no tiene habitacion/contrato asignado
          rawSteps = [
            {
              element: findVisibleSelector(['[data-tour="header-profile"]']),
              popover: {
                title: 'Complete su perfil',
                description:
                  'Desde este boton puede actualizar su nombre completo, DNI y numero de celular para su contrato.',
              },
            },
            {
              element: findVisibleSelector(['[data-tour="header-notifications"]']),
              popover: {
                title: 'Avisos y notificaciones',
                description:
                  'Aqui vera confirmaciones de pagos aprobados, avisos de averias y recordatorios de vencimiento.',
              },
            },
            {
              element: findVisibleSelector(['[data-tour="header-help"]']),
              popover: {
                title: 'Centro de Ayuda y guias',
                description:
                  'Consulte en cualquier momento como adjuntar pagos por Yape, reportar averias o instalar la aplicacion en su celular.',
              },
            },
          ];
        }

        const steps = rawSteps.filter((step) => Boolean(step.element));

        if (steps.length === 0) {
          runningRef.current = false;
          onFinish();
          return;
        }

        const instance = driver({
          showProgress: true,
          allowClose: true,
          popoverClass: 'alquiler-tour-popover',
          progressText: 'Paso {{current}} de {{total}}',
          nextBtnText: 'Siguiente',
          prevBtnText: 'Anterior',
          doneBtnText: 'Finalizar',
          steps,
          onDestroyed: () => {
            runningRef.current = false;
            if (!completeMutation.isPending) {
              completeMutation.mutate();
            }
            onFinish();
          },
        });

        driverInstance = instance;
        instance.drive();
      } catch {
        runningRef.current = false;
        onFinish();
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      driverInstance?.destroy();
      runningRef.current = false;
    };
  }, [shouldRun, userId, rol, hasContrato]);

  return null;
};
