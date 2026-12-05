import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { BookOpenCheck, Camera, ChevronRight, Fuel, Sparkles, X } from 'lucide-react';
import './AppWalkthrough.css';

const TOUR_STEPS = [
  {
    id: 'garaje-ocr',
    eyebrow: 'Garaje Digital',
    tab: 'Garaje',
    title: 'Tu Garaje Inteligente (OCR)',
    description:
      'Registra tu moto y deja que la cámara lea el odómetro por ti. Menos escritura manual, más precisión desde el primer día.',
    bullets: ['Foto al tablero', 'Kilometraje detectado', 'Ficha lista para vender o mantener'],
    icon: Camera,
  },
  {
    id: 'bitacora-pasaporte',
    eyebrow: 'Confianza Biela',
    tab: 'Bitácora',
    title: 'Bitácora Anti-Trampa y Pasaporte',
    description:
      'Tus mantenimientos quedan en una bitácora verificable. Solo puedes registrar hoy o hasta 3 días atrás para proteger tu historial real.',
    bullets: ['Regla de 3 días', 'Sin retroceso de KM', 'Pasaporte digital confiable'],
    icon: BookOpenCheck,
  },
  {
    id: 'radar-calculadora',
    eyebrow: 'Ruta y Ahorro',
    tab: 'Radar',
    title: 'Radar y Calculadora BCV',
    description:
      'Encuentra gasolina cerca y calcula tu carga en USD o Bs con tasa BCV. Decide rápido antes de salir o cuando ya estás en ruta.',
    bullets: ['Bombas cercanas', 'USD / Bs al instante', 'Ruta directa desde el mapa'],
    icon: Fuel,
  },
  {
    id: 'bujia-offline',
    eyebrow: 'Asistente 24/7',
    tab: 'BujIA',
    title: 'BujIA 24/7 (Texto, Foto y Voz) + Offline',
    description:
      'Pide ayuda por texto, foto o voz. Si pierdes señal, Biela guarda lo importante y sincroniza cuando vuelve la conexión.',
    bullets: ['Diagnóstico por foto/voz', 'Funciona sin señal', 'Sincronización automática'],
    icon: Sparkles,
  },
];

export default function AppWalkthrough({ open, onClose, onComplete }) {
  const [searchParams] = useSearchParams();
  const [autoOpen, setAutoOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  const handleClose = () => {
    setStepIndex(0);
    setAutoOpen(false);
    if (typeof onClose === 'function') onClose();
  };

  const handleComplete = () => {
    setStepIndex(0);
    setAutoOpen(false);
    if (typeof onComplete === 'function') onComplete();
    else if (typeof onClose === 'function') onClose();
  };

  useEffect(() => {
    let forzado = false;
    try {
      forzado = localStorage.getItem('biela_forzar_tutorial') === 'true';
    } catch {
      /* almacenamiento no disponible */
    }
    const porQuery =
      searchParams.get('tutorial') === '1' || searchParams.get('tour') === '1';

    if (forzado || porQuery) {
      try {
        localStorage.removeItem('biela_forzar_tutorial');
      } catch {
        /* almacenamiento no disponible */
      }
      const frame = requestAnimationFrame(() => setAutoOpen(true));
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [searchParams]);

  const abierto = typeof open === 'boolean' ? open || autoOpen : autoOpen;

  useEffect(() => {
    if (!abierto) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return undefined;
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        setStepIndex(0);
        setAutoOpen(false);
        if (typeof onClose === 'function') onClose();
      }
      if (event.key === 'ArrowRight') {
        setStepIndex((current) => Math.min(current + 1, TOUR_STEPS.length - 1));
      }
      if (event.key === 'ArrowLeft') {
        setStepIndex((current) => Math.max(current - 1, 0));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [abierto, onClose]);

  if (!abierto) return null;

  const safeIndex = Math.min(stepIndex, TOUR_STEPS.length - 1);
  const step = TOUR_STEPS[safeIndex];
  const Icon = step.icon;
  const isLast = safeIndex === TOUR_STEPS.length - 1;
  const progress = ((safeIndex + 1) / TOUR_STEPS.length) * 100;

  const handleNext = () => {
    if (isLast) {
      handleComplete();
      return;
    }
    setStepIndex((current) => Math.min(current + 1, TOUR_STEPS.length - 1));
  };

  return (
    <AnimatePresence>
      <motion.div
        className="biela-tour-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={handleClose}
      >
        <motion.div
          className="biela-tour-card"
          role="dialog"
          aria-modal="true"
          aria-label="Guía rápida de Biela"
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="biela-tour-top">
            <div className="biela-tour-brand">
              <span className="biela-tour-badge">Guía rápida</span>
              <span className="biela-tour-step-count tabular-nums">
                {safeIndex + 1}/{TOUR_STEPS.length}
              </span>
            </div>
            <button type="button" className="biela-tour-close" onClick={handleClose} aria-label="Cerrar guía">
              <X size={18} strokeWidth={1.75} />
            </button>
          </div>

          <div className="biela-tour-tabs" role="tablist" aria-label="Pasos de la guía">
            {TOUR_STEPS.map((item, index) => {
              const TabIcon = item.icon;
              const active = index === safeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`biela-tour-tab ${active ? 'active' : ''}`}
                  onClick={() => setStepIndex(index)}
                >
                  <TabIcon size={14} strokeWidth={1.75} />
                  <span>{item.tab}</span>
                </button>
              );
            })}
          </div>

          <div className="biela-tour-progress" aria-hidden="true">
            <span className="biela-tour-progress-bar" style={{ width: `${progress}%` }} />
          </div>

          <div className="biela-tour-content">
            <div className="biela-tour-icon-wrap" aria-hidden="true">
              <Icon size={28} strokeWidth={1.75} />
            </div>
            <span className="biela-tour-eyebrow">{step.eyebrow}</span>
            <h2 className="biela-tour-title">{step.title}</h2>
            <p className="biela-tour-description">{step.description}</p>

            <div className="biela-tour-bullets">
              {step.bullets.map((bullet) => (
                <span key={bullet} className="biela-tour-bullet">
                  <span className="biela-tour-bullet-dot" aria-hidden="true" />
                  {bullet}
                </span>
              ))}
            </div>
          </div>

          <div className="biela-tour-footer">
            <button type="button" className="biela-tour-skip" onClick={handleClose}>
              Omitir
            </button>

            <div className="biela-tour-actions">
              <button
                type="button"
                className="biela-tour-secondary"
                onClick={() => setStepIndex((current) => Math.max(current - 1, 0))}
                disabled={safeIndex === 0}
              >
                Atrás
              </button>
              <button type="button" className="biela-tour-primary" onClick={handleNext}>
                <span>{isLast ? 'Entrar al Garaje' : 'Siguiente'}</span>
                <ChevronRight size={17} strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
