import React, { useEffect, useId, useMemo, useState } from 'react';
import { Search, ChevronDown, BookOpen, ShieldCheck, LifeBuoy, RotateCcw } from 'lucide-react';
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
    title: 'Como adjuntar su comprobante de Yape',
    steps: [
      'Realice la transferencia por el monto total indicado en su resumen (incluye S/ 15.00 de cable si aplica).',
      'Tome una captura de pantalla legible donde se vea el monto, la fecha y el codigo de operacion.',
      'Ingrese a la pestana Pagos, verifique el periodo (mes/ano) y seleccione la captura.',
      'El sistema comprimira la imagen automaticamente a WebP ligero y registrara el pago en estado En revision hasta que el propietario confirme el abono.',
    ],
  },
  {
    id: 'guia-averia',
    title: 'Como reportar una averia o desperfecto',
    steps: [
      'Ingrese a la pestana Incidencias desde la barra inferior o superior.',
      'Escriba un asunto breve (ej. "Goteo en lavatorio") y describa cuando inicio la falla.',
      'Adjunte una fotografia clara del desperfecto para acelerar la evaluacion.',
      'Podra consultar el avance (Reportado, En atencion o Solucionado) desde el mismo modulo.',
    ],
  },
  {
    id: 'guia-corte',
    title: 'Como funciona la fecha de corte y el cable opcional',
    steps: [
      'El alquiler se abona por mes adelantado segun el dia de corte asignado en su contrato.',
      'La tarifa base cubre habitacion, agua y energia electrica domestica estandar.',
      'El servicio de TV por cable es opcional y suma S/ 15.00 fijos a la cuota mensual cuando esta activo.',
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
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQS[0].id);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setSearchQuery(initialQuery);
    }
  }, [open, initialTab, initialQuery]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredGuides = useMemo(() => {
    if (!normalizedQuery) return GUIDES;
    return GUIDES.filter(
      (g) =>
        g.title.toLowerCase().includes(normalizedQuery) ||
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
    { id: 'guias', label: 'Guias y FAQ', icon: BookOpen },
    { id: 'legal', label: 'Normas y Privacidad', icon: ShieldCheck },
    { id: 'soporte', label: 'Soporte', icon: LifeBuoy },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Centro de Ayuda"
      subtitle="Guias operativas, preguntas frecuentes y normativa del alquiler"
      maxWidthClass="max-w-2xl"
    >
      <div className="p-5 space-y-4">
        {/* Pestanas accesibles WAI-ARIA */}
        <div
          role="tablist"
          aria-label="Secciones del Centro de Ayuda"
          className="flex gap-1.5 border-b border-zinc-200 dark:border-zinc-800 pb-3 overflow-x-auto"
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
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100 ${
                  selected
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 stroke-[1.75]" />
                {tab.label}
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
                placeholder="Buscar por tema (ej. Yape, averia, corte, clave)..."
                aria-label="Buscar en guias y preguntas frecuentes"
                className="w-full pl-9 pr-3 py-2 text-xs border border-zinc-300 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100"
              />
            </div>

            {/* Guias paso a paso */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider">
                Guias paso a paso
              </h3>
              {filteredGuides.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3">
                  No se encontraron guias para "{searchQuery}".
                </p>
              ) : (
                <div className="space-y-2.5">
                  {filteredGuides.map((guide) => (
                    <div
                      key={guide.id}
                      className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/70 space-y-2"
                    >
                      <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {guide.title}
                      </h4>
                      <ol className="list-decimal list-inside space-y-1 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {guide.steps.map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Acordeon FAQ */}
            <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider">
                Preguntas frecuentes
              </h3>
              {filteredFaqs.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3">
                  Sin coincidencias en preguntas frecuentes.
                </p>
              ) : (
                <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                  {filteredFaqs.map((faq) => {
                    const isOpen = openFaqId === faq.id;
                    const headerId = `${baseId}-faq-btn-${faq.id}`;
                    const panelId = `${baseId}-faq-panel-${faq.id}`;
                    return (
                      <div key={faq.id} className="bg-white dark:bg-zinc-900">
                        <button
                          type="button"
                          id={headerId}
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                          className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-xs font-medium text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100"
                        >
                          <span>{faq.question}</span>
                          <ChevronDown
                            className={`w-4 h-4 stroke-[1.75] text-zinc-500 shrink-0 transition-transform ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <div
                            id={panelId}
                            role="region"
                            aria-labelledby={headerId}
                            className="px-4 pb-3.5 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed"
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
            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-1.5">
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
                Condiciones de Alquiler y Pagos
              </h3>
              <p>
                El arrendamiento opera bajo modalidad de mes adelantado. El servicio de TV por cable es
                opcional (S/ 15.00 fijos mensuales). El envio de una captura de Yape inicia la
                revision administrativa y no constituye cancelacion hasta la verificacion efectiva del
                abono.
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-1.5">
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

            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-1.5">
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
            <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-2">
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
                Atencion directa del Propietario / Administracion
              </h3>
              <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Para consultas urgentes sobre su contrato, emergencias de agua o energia electrica,
                comuniquese directamente con la administracion por correo a{' '}
                <span className="font-medium text-zinc-900 dark:text-zinc-100">
                  moisesaaroncc03@gmail.com
                </span>{' '}
                o mediante el canal de WhatsApp registrado en su contrato.
              </p>
            </div>

            {canRestartTour && onRestartTour && (
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                  className="inline-flex items-center justify-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 px-3.5 py-2 rounded-lg font-medium transition-colors shrink-0"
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
