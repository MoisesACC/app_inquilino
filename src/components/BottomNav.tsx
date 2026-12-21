import React, { useRef, useState } from 'react';
import { BedDouble, Receipt, AlertCircle, Users, LucideIcon } from 'lucide-react';
import { RolUsuario } from '../types/database';

interface TabItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

interface BottomNavProps {
  rol: RolUsuario;
  activeTab: string;
  onTabChange: (tab: string) => void;
  pendingPaymentsCount?: number;
  reportedIncidentsCount?: number;
}

/**
 * Barra de navegacion inferior tipo Liquid Glass con capsula arrastrable (Pointer Events).
 * Permite cambiar de vista con un toque o deslizando el dedo horizontalmente sobre la barra.
 */
export const BottomNav: React.FC<BottomNavProps> = ({
  rol,
  activeTab,
  onTabChange,
  pendingPaymentsCount = 0,
  reportedIncidentsCount = 0,
}) => {
  const adminTabs: TabItem[] = [
    { id: 'cuartos', label: 'Cuartos', icon: BedDouble },
    { id: 'pagos', label: 'Pagos', icon: Receipt, badge: pendingPaymentsCount },
    { id: 'incidencias', label: 'Averias', icon: AlertCircle, badge: reportedIncidentsCount },
    { id: 'contratos', label: 'Contratos', icon: Users },
  ];

  const tenantTabs: TabItem[] = [
    { id: 'resumen', label: 'Mi Cuarto', icon: BedDouble },
    { id: 'pagos', label: 'Pagos', icon: Receipt },
    { id: 'incidencias', label: 'Averias', icon: AlertCircle },
  ];

  const tabs: TabItem[] = rol === 'ADMIN' ? adminTabs : tenantTabs;
  const count = tabs.length;
  const activeIndex = Math.max(0, tabs.findIndex((t) => t.id === activeTab));

  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const startXRef = useRef<number>(0);
  const movedRef = useRef<boolean>(false);

  const getIndexFromClientX = (clientX: number): { index: number; ratio: number } => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { index: activeIndex, ratio: activeIndex };
    const relative = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
    const exact = (relative / rect.width) * count;
    const clampedRatio = Math.max(0, Math.min(count - 1, exact - 0.5));
    const idx = Math.max(0, Math.min(count - 1, Math.floor(exact)));
    return { index: idx, ratio: clampedRatio };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startXRef.current = e.clientX;
    movedRef.current = false;
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Fallback silencioso si el navegador no soporta pointer capture
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (Math.abs(e.clientX - startXRef.current) > 6) {
      movedRef.current = true;
    }
    if (!movedRef.current) return;

    const { index, ratio } = getIndexFromClientX(e.clientX);
    setDragRatio(ratio);
    if (tabs[index] && tabs[index].id !== activeTab) {
      onTabChange(tabs[index].id);
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (movedRef.current) {
      const { index } = getIndexFromClientX(e.clientX);
      if (tabs[index]) {
        onTabChange(tabs[index].id);
      }
    }
    setDragging(false);
    setDragRatio(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // No-op
    }
  };

  const lensPosition = dragRatio !== null ? dragRatio : activeIndex;
  const lensWidthPct = 100 / count;

  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 px-4 pb-[max(0.65rem,env(safe-area-inset-bottom,0px))] pointer-events-none">
      <nav
        aria-label="Navegacion principal movil"
        className="pointer-events-auto lg-dock rounded-full p-1.5 select-none touch-none max-w-md mx-auto"
      >
        <div
          ref={trackRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          className="relative grid h-12 items-center"
          style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
        >
          {/* Capsula Liquid Glass deslizante */}
          <div
            aria-hidden="true"
            className="lg-lens absolute top-0 bottom-0 left-0 rounded-full pointer-events-none"
            style={{
              width: `${lensWidthPct}%`,
              transform: `translateX(${lensPosition * 100}%) scale(${dragging && movedRef.current ? 1.05 : 1})`,
              transition:
                dragging && movedRef.current
                  ? 'transform 0.04s linear'
                  : 'transform 0.34s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />

          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-tour={`tab-${tab.id}-mobile`}
                onClick={() => onTabChange(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative z-10 h-full min-w-[44px] flex flex-col items-center justify-center gap-0.5 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100 ${
                  isActive
                    ? 'text-zinc-950 dark:text-white font-semibold'
                    : 'text-zinc-600 dark:text-zinc-400 font-medium'
                }`}
              >
                <div className="relative">
                  <Icon
                    className={`w-4 h-4 stroke-[1.85] ${
                      isActive
                        ? 'stroke-zinc-950 dark:stroke-white'
                        : 'stroke-zinc-600 dark:stroke-zinc-400'
                    }`}
                  />
                  {Boolean(tab.badge && tab.badge > 0) && (
                    <span className="absolute -top-1 -right-2.5 min-w-[15px] h-[15px] px-1 bg-rose-600 text-white text-[9px] font-semibold flex items-center justify-center rounded-full tabular-nums">
                      {tab.badge}
                    </span>
                  )}
                </div>
                <span className="text-[10px] tracking-tight leading-none">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
