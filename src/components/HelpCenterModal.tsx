import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  Search,
  ChevronDown,
  BookOpen,
  ShieldCheck,
  LifeBuoy,
  RotateCcw,
  Receipt,
  Wrench,
  Calendar,
  Smartphone,
} from 'lucide-react';
import { Modal } from './ui/Modal';

export type HelpSectionTab = 'guias' | 'legal' | 'soporte';

interface HelpCenterModalProps {
  open: boolean;
  onClose: () => void;
  initialQuery?: string;
  initialTab?: HelpSectionTab;
  canRestartTour?: boolean;
  onRestartTour?: () => void;
}

interface GuideItem {
  id: string;
  title: string;
  summary: string;
  icon: React.ComponentType<{ className?: string }>;
  steps: string[];
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const GUIDES: GuideItem[] = [
  {
    id: 'guia-yape',
    title: 'Adjuntar comprobante de Yape',
    summary: 'Suba su captura y entienda el proceso de validacion',
    icon: Receipt,
    steps: [
      'Realice la transferencia por el monto total indicado en su resumen (incluye S/ 20.00 de cable si aplica).',
      'Tome una captura de pantalla legible donde se vea el monto, la fecha y el codigo de operacion.',
      'Ingrese a la pestana Pagos, verifique el periodo (mes/ano) y seleccione la captura.',
      'La imagen se comprime automaticamente a WebP ligero y el pago pasa a estado En revision hasta que el propietario confirme el abono.',
    ],
  },
  {
    id: 'guia-averia',
    title: 'Reportar una averia con foto',
    summary: 'Notifique goteos, fallas electricas o de cerrajeria',
    icon: Wrench,
    steps: [
      'Ingrese a la pestana Averias desde la barra inferior o superior.',
      'Escriba un asunto breve (ej. "Goteo en lavatorio") y describa cuando inicio la falla.',
      'Adjunte una fotografia clara del desperfecto para acelerar la evaluacion.',
      'Revise el avance (Reportado, En atencion o Solucionado) desde el mismo modulo.',
    ],
  },
  {
    id: 'guia-corte',
    title: 'Fecha de corte y cable opcional',
    summary: 'Que incluye su mensualidad y como se calcula',
    icon: Calendar,
    steps: [
      'El alquiler se abona por mes adelantado segun el dia de corte asignado en su contrato.',
      'La tarifa base cubre habitacion, agua y energia electrica domestica estandar.',
      'El servicio de TV por cable es opcional y suma S/ 20.00 fijos mensuales cuando esta activo.',
    ],
  },
  {
    id: 'guia-instalar',
    title: 'Instalar la app en su celular',
    summary: 'iPhone (Safari) y Android (Chrome o Brave)',
    icon: Smartphone,
    steps: [
      'En iPhone (Safari): toque el boton Compartir en la barra inferior y seleccione "Agregar a inicio".',
      'Confirme tocando "Agregar" en la esquina superior derecha para abrirla en pantalla completa sin barras de navegador.',
      'En Android (Chrome o Brave): abra el menu de tres puntos y elija "Instalar aplicacion" o "Agregar a pantalla principal".',
    ],
  },
];

const FAQS: FaqItem[] = [
  {
    id: 'faq-revision',
    question: 'Por que mi pago figura En revision despues de subir la captura?',
    answer:
      'Toda transferencia por Yape requiere validacion manual del ingreso en la cuenta bancaria del propietario. Una vez confirmado el abono, el estado cambia a Aprobado.',
  },
  {
    id: 'faq-rechazo',
    question: 'Que debo hacer si un comprobante fue rechazado?',
    answer:
      'Revise la observacion registrada en su historial de pagos (por ejemplo, imagen borrosa o monto incompleto) y vuelva a adjuntar una captura nitida desde la pestana Pagos.',
  },
  {
    id: 'faq-clave',
    question: 'Como recupero o cambio mi contrasena de acceso?',
    answer:
      'En la pantalla de inicio de sesion seleccione "Olvido su contrasena?" e ingrese su correo para recibir un enlace de restablecimiento. Si necesita ayuda directa, solicite el restablecimiento al administrador.',
  },
  {
    id: 'faq-seguridad',
    question: 'Cuales son las normas obligatorias de convivencia y seguridad?',
    answer:
      'Se debe evitar ruidos molestos, mantener el orden y limpieza de la habitacion y areas comunes, y cerrar con llave y seguro la puerta principal de la calle al entrar o salir.',
  },
];

export const HelpCenterModal: React.FC<HelpCenterModalProps> = ({
  open,
  onClose,
  initialQuery = '',
  initialTab = 'guias',
  canRestartTour = false,
  onRestartTour,
}) => {
  const baseId = useId();
  const [activeTab, setActiveTab] = useState<HelpSectionTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [openGuideId, setOpenGuideId] = useState<string | null>(GUIDES[0].id);
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setSearchQuery(initialQuery);
      if (initialQuery) {
        const q = initialQuery.toLowerCase();
        const match = GUIDES.find((g) => g.title.toLowerCase().includes(q));
        if (match) setOpenGuideId(match.id);
      }
    }
  }, [open, initialTab, initialQuery]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredGuides = useMemo(() => {
    if (!normalizedQuery) return GUIDES;
    return GUIDES.filter(
      (g) =>
        g.title.toLowerCase().includes(normalizedQuery) ||
        g.summary.toLowerCase().includes(normalizedQuery) ||
        g.steps.some((s) => s.toLowerCase().includes(normalizedQuery))
    );
  }, [normalizedQuery]);

  const filteredFaqs = useMemo(() => {
    if (!normalizedQuery) return FAQS;
    return FAQS.filter(
      (f) =>
        f.question.toLowerCase().includes(normalizedQuery) ||
        f.answer.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  const tabs: { id: HelpSectionTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'guias', label: 'Guias', icon: BookOpen },
    { id: 'legal', label: 'Normas', icon: ShieldCheck },
    { id: 'soporte', label: 'Soporte', icon: LifeBuoy },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Centro de Ayuda"
      subtitle="Guias interactivas, preguntas frecuentes y normativa"
      maxWidthClass="max-w-2xl"
    >
      <div className="p-4 sm:p-5 space-y-4">
        {/* Segmented Control 3 columnas siempre visibles (sin scroll horizontal) */}
        <div
          role="tablist"
          aria-label="Secciones del Centro de Ayuda"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70 border border-zinc-200/80 dark:border-white/5"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`${baseId}-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`${baseId}-panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100 ${
                  selected
                    ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5 stroke-[1.75] shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Panel 1: Guias y Preguntas Frecuentes */}
        {activeTab === 'guias' && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-guias`}
            aria-labelledby={`${baseId}-tab-guias`}
            className="space-y-5"
          >
            {/* Buscador */}
            <div className="relative">
              <Search className="w-4 h-4 stroke-[1.75] text-zinc-400 absolute left-3 top-2.5" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar guia (Yape, averia, Safari, clave)..."
                aria-label="Buscar en guias y preguntas frecuentes"
                className="w-full pl-9 pr-3 py-2 text-base sm:text-xs border border-zinc-300/80 dark:border-zinc-700/80 rounded-xl bg-white/80 dark:bg-zinc-950/70 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>

            {/* Guias interactivas en acordeon visual */}
            <div className="space-y-2.5">
              <h3 className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                Guias paso a paso
              </h3>
              {filteredGuides.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3">
                  No se encontraron guias para "{searchQuery}".
                </p>
              ) : (
                <div className="space-y-2">
                  {filteredGuides.map((guide) => {
                    const Icon = guide.icon;
                    const isOpen = openGuideId === guide.id || Boolean(normalizedQuery);
                    const btnId = `${baseId}-guide-btn-${guide.id}`;
                    const panelId = `${baseId}-guide-panel-${guide.id}`;
                    return (
                      <div
                        key={guide.id}
                        className="rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/70 dark:bg-zinc-950/50 overflow-hidden"
                      >
                        <button
                          type="button"
                          id={btnId}
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => setOpenGuideId(openGuideId === guide.id ? null : guide.id)}
                          className="w-full flex items-center justify-between gap-3 p-3.5 text-left hover:bg-zinc-900/3 dark:hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 shrink-0 rounded-lg bg-zinc-900/6 dark:bg-white/10 flex items-center justify-center text-zinc-800 dark:text-zinc-200">
                              <Icon className="w-4 h-4 stroke-[1.75]" />
                            </div>
                            <div className="min-w-0">
                              <span className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {guide.title}
                              </span>
                              <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                {guide.summary} · {guide.steps.length} pasos
                              </span>
                            </div>
                          </div>
                          <ChevronDown
                            className={`w-4 h-4 stroke-[1.75] text-zinc-400 shrink-0 transition-transform ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        {isOpen && (
                          <ol
                            id={panelId}
                            role="region"
                            aria-labelledby={btnId}
                            className="px-3.5 pb-3.5 pt-1 space-y-2 border-t border-zinc-100 dark:border-white/5"
                          >
                            {guide.steps.map((step, idx) => (
                              <li key={idx} className="flex items-start gap-2.5 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                                <span className="w-5 h-5 shrink-0 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[10px] font-semibold flex items-center justify-center mt-0.5 tabular-nums">
                                  {idx + 1}
                                </span>
                                <span>{step}</span>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Acordeon FAQ */}
            <div className="space-y-2.5 pt-2 border-t border-zinc-200/70 dark:border-white/10">
              <h3 className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                Preguntas frecuentes
              </h3>
              {filteredFaqs.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3">
                  Sin coincidencias en preguntas frecuentes.
                </p>
              ) : (
                <div className="divide-y divide-zinc-200/80 dark:divide-white/10 border border-zinc-200/80 dark:border-white/10 rounded-xl overflow-hidden">
                  {filteredFaqs.map((faq) => {
                    const isOpen = openFaqId === faq.id;
                    const headerId = `${baseId}-faq-btn-${faq.id}`;
                    const panelId = `${baseId}-faq-panel-${faq.id}`;
                    return (
                      <div key={faq.id} className="bg-white/70 dark:bg-zinc-950/50">
                        <button
                          type="button"
                          id={headerId}
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                          className="w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left text-xs font-medium text-zinc-900 dark:text-zinc-100 hover:bg-zinc-900/3 dark:hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100"
                        >
                          <span>{faq.question}</span>
                          <ChevronDown
                            className={`w-4 h-4 stroke-[1.75] text-zinc-400 shrink-0 transition-transform ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <div
                            id={panelId}
                            role="region"
                            aria-labelledby={headerId}
                            className="px-3.5 pb-3.5 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed"
                          >
                            {faq.answer}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Panel 2: Normas y Privacidad (Ley 29733) */}
        {activeTab === 'legal' && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-legal`}
            aria-labelledby={`${baseId}-tab-legal`}
            className="space-y-3 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed"
          >
            <div className="p-3.5 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/70 dark:bg-zinc-950/50 space-y-1.5">
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
                Condiciones de Alquiler y Pagos
              </h3>
              <p>
                El arrendamiento opera bajo modalidad de mes adelantado. El servicio de TV por cable es
                opcional (S/ 20.00 fijos mensuales). El envio de una captura de Yape inicia la
                revision administrativa y no constituye cancelacion hasta la verificacion efectiva del
                abono.
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/70 dark:bg-zinc-950/50 space-y-1.5">
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
                Reglamento de Convivencia y Seguridad
              </h3>
              <p>
                Esta prohibido generar ruidos molestos o fiestas que afecten el descanso. Cada
                ocupante debe mantener limpia su habitacion y espacios comunes, reportar averias con
                evidencia fotografica y cerrar con llave y seguro la puerta principal de la calle al
                entrar o salir.
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/70 dark:bg-zinc-950/50 space-y-1.5">
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
                Politica de Privacidad y Almacenamiento (Ley N° 29733 - Peru)
              </h3>
              <p>
                Los datos personales (nombre, correo, telefono, DNI, comprobantes de pago y fotos de
                averias) se almacenan de forma privada exclusivamente para la administracion interna
                del alquiler y no se ceden a terceros. Esta plataforma no utiliza cookies de rastreo
                publicitario ni analitica de terceros; unicamente emplea almacenamiento tecnico local
                para mantener su sesion activa y su preferencia de tema visual.
              </p>
            </div>
          </div>
        )}

        {/* Panel 3: Soporte y Tour */}
        {activeTab === 'soporte' && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-soporte`}
            aria-labelledby={`${baseId}-tab-soporte`}
            className="space-y-4 text-xs"
          >
            <div className="p-4 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/70 dark:bg-zinc-950/50 space-y-2">
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
                Atencion directa del Propietario / Administracion
              </h3>
              <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Para consultas urgentes sobre su contrato, emergencias de agua o energia electrica,
                comuniquese directamente con la administracion por correo a{' '}
                <span className="font-medium text-zinc-900 dark:text-zinc-100 break-all">
                  moisesaaroncc03@gmail.com
                </span>{' '}
                o mediante el canal de WhatsApp registrado en su contrato.
              </p>
            </div>

            {canRestartTour && onRestartTour && (
              <div className="p-4 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/70 dark:bg-zinc-950/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-semibold text-zinc-900 dark:text-zinc-100">
                    Recorrido guiado del portal
                  </h4>
                  <p className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Vuelva a visualizar los 4 pasos basicos sobre pagos, averias y normas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onRestartTour}
                  className="inline-flex items-center justify-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-3.5 py-2.5 rounded-xl font-medium transition-colors shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5 stroke-[1.75]" />
                  Repetir recorrido guiado
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
