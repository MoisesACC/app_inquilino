import React, { useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';

interface OnboardingTourProps {
  userId: string;
  shouldRun: boolean;
  onFinish: () => void;
}

const LOCAL_STORAGE_PREFIX = 'onboarding_done_';

export function hasLocalOnboardingDone(userId: string): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${userId}`) === '1';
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
 * Recorrido guiado de 4 pasos para el primer ingreso del inquilino.
 * Carga driver.js de forma diferida (dynamic import) para no penalizar el LCP inicial.
 */
export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  userId,
  shouldRun,
  onFinish,
}) => {
  const queryClient = useQueryClient();
  const runningRef = useRef(false);

  const completeMutation = useMutation({
    mutationFn: async () => {
      localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${userId}`, '1');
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

        const pagoSelector = findVisibleSelector([
          '[data-tour="tab-pagos-desktop"]',
          '[data-tour="tab-pagos-mobile"]',
        ]);
        const incidenciaSelector = findVisibleSelector([
          '[data-tour="tab-incidencias-desktop"]',
          '[data-tour="tab-incidencias-mobile"]',
        ]);
        const resumenSelector = findVisibleSelector(['[data-tour="resumen-cuota"]']);
        const normasSelector = findVisibleSelector(['[data-tour="resumen-normas"]']);

        const steps = [
          {
            element: resumenSelector,
            popover: {
              title: 'Resumen de cuota y corte',
              description:
                'Aqui visualiza el monto mensual de su habitacion, el servicio de cable si aplica, su fecha de corte y el estado de su ultimo pago.',
            },
          },
          {
            element: pagoSelector,
            popover: {
              title: 'Reportar pago por Yape',
              description:
                'Cuando realice su transferencia, adjunte la captura desde esta seccion. El estado quedara en revision hasta que el propietario valide el ingreso.',
            },
          },
          {
            element: incidenciaSelector,
            popover: {
              title: 'Reportar averias con foto',
              description:
                'Si detecta goteos, fallas electricas o de cerrajeria, registre el caso con una fotografia para su pronta atencion.',
            },
          },
          {
            element: normasSelector,
            popover: {
              title: 'Normas y seguridad del predio',
              description:
                'Recuerde cerrar con llave la puerta principal al salir o entrar. Puede repetir esta guia cuando lo necesite desde el Centro de Ayuda.',
            },
          },
        ].filter((step) => Boolean(step.element));

        if (steps.length === 0) {
          runningRef.current = false;
          completeMutation.mutate();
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
  }, [shouldRun, userId]);

  return null;
};
