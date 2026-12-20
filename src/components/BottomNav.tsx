import React from 'react';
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
  const gridColsClass = tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-4';

  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] pointer-events-none">
      <nav
        aria-label="Navegacion principal movil"
        className="pointer-events-auto glass-bar border rounded-2xl p-1"
      >
        <div className={`grid ${gridColsClass} gap-1`}>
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
                className={`min-h-[48px] min-w-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-all relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100 ${
                  isActive
                    ? 'bg-zinc-900/8 dark:bg-white/14 text-zinc-950 dark:text-zinc-50 font-medium shadow-[inset_0_1px_0_0_rgba(255,255,255,0.2)]'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <div className="relative">
                  <Icon
                    className={`w-4 h-4 stroke-[1.75] ${
                      isActive ? 'stroke-zinc-950 dark:stroke-zinc-50' : 'stroke-zinc-600 dark:stroke-zinc-400'
                    }`}
                  />
                  {Boolean(tab.badge && tab.badge > 0) && (
                    <span className="absolute -top-1 -right-2 w-3.5 h-3.5 bg-rose-600 text-white text-[9px] font-semibold flex items-center justify-center rounded-full tabular-nums">
                      {tab.badge}
                    </span>
                  )}
                </div>
                <span className="text-[10px] tracking-tight leading-tight">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
