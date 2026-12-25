import React from 'react';
import { Modal } from './ui/Modal';
import { Badge } from './Badge';
import { Bell, Receipt, Wrench, FileText, Landmark, CheckCheck } from 'lucide-react';

export interface NotificationItem {
  id: string;
  category: 'pago' | 'averia' | 'contrato' | 'autovaluo';
  severity: 'emerald' | 'amber' | 'rose' | 'zinc';
  title: string;
  description: string;
  targetTab: string;
  dateLabel?: string;
}

interface NotificacionesModalProps {
  open: boolean;
  onClose: () => void;
  items: NotificationItem[];
  readIds: string[];
  onSelectItem: (item: NotificationItem) => void;
  onMarkAllRead: () => void;
}

export const NotificacionesModal: React.FC<NotificacionesModalProps> = ({
  open,
  onClose,
  items,
  readIds,
  onSelectItem,
  onMarkAllRead,
}) => {
  const readSet = new Set(readIds);
  const unreadCount = items.filter((item) => !readSet.has(item.id)).length;

  const getIcon = (category: NotificationItem['category']) => {
    switch (category) {
      case 'pago':
        return Receipt;
      case 'averia':
        return Wrench;
      case 'contrato':
        return FileText;
      case 'autovaluo':
        return Landmark;
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Centro de Notificaciones"
      subtitle={
        unreadCount > 0
          ? `${unreadCount} ${unreadCount === 1 ? 'aviso pendiente' : 'avisos pendientes'} de revision`
          : 'Sin avisos nuevos por revisar'
      }
      maxWidthClass="max-w-lg"
    >
      <div className="p-4 space-y-3">
        {items.length > 0 && unreadCount > 0 && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <CheckCheck className="w-3.5 h-3.5 stroke-[1.75]" />
              Marcar todo como leido
            </button>
          </div>
        )}

        {items.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <div className="w-10 h-10 rounded-2xl bg-zinc-100 dark:bg-zinc-800/80 mx-auto flex items-center justify-center text-zinc-400">
              <Bell className="w-4 h-4 stroke-[1.75]" />
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              No hay notificaciones activas en este momento.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((item) => {
              const Icon = getIcon(item.category);
              const isRead = readSet.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectItem(item)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                    isRead
                      ? 'bg-white/50 dark:bg-zinc-950/40 border-zinc-200/60 dark:border-zinc-800/70 opacity-75 hover:opacity-100'
                      : 'bg-white dark:bg-zinc-900 border-zinc-300/80 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-zinc-900/6 dark:bg-white/10 flex items-center justify-center text-zinc-700 dark:text-zinc-200 shrink-0 mt-0.5">
                    <Icon className="w-4 h-4 stroke-[1.75]" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {item.title}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isRead && (
                          <span className="w-2 h-2 rounded-full bg-rose-600" aria-hidden="true" />
                        )}
                        <Badge variant={item.severity}>
                          {item.category === 'pago'
                            ? 'Pago'
                            : item.category === 'averia'
                            ? 'Averia'
                            : item.category === 'autovaluo'
                            ? 'Autovaluo'
                            : 'Contrato'}
                        </Badge>
                      </div>
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {item.description}
                    </p>
                    {item.dateLabel && (
                      <span className="block text-[10px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                        {item.dateLabel}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};
