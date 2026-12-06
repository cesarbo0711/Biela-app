import { useMemo, useState } from 'react';
import MotoSiluetaSVG from './MotoSiluetaSVG';
import './MotoHealthDiagram.css';

const PARTS = [
  {
    key: 'motor',
    label: 'Aceite / Motor',
    interval: 2000,
    keywords: ['aceite', 'oil', 'motor'],
  },
  {
    key: 'encendido',
    label: 'Bujía / Filtro / Carburación',
    interval: 5000,
    keywords: ['bujia', 'bujía', 'carbur', 'inyecc', 'chispa', 'spark', 'filtro'],
  },
  {
    key: 'transmision',
    label: 'Cadena / Arrastre',
    labelScooter: 'Correa CVT',
    interval: 8000,
    keywords: ['cadena', 'arrastre', 'piñon', 'pinon', 'corona', 'kit', 'sprocket', 'transmision', 'correa', 'cvt', 'rodillo', 'variador'],
  },
  {
    key: 'frenos',
    label: 'Frenos / Pastillas',
    interval: 6000,
    keywords: ['freno', 'pastilla', 'banda', 'disco', 'brake'],
  },
  {
    key: 'cauchos',
    label: 'Cauchos / Neumáticos',
    interval: 15000,
    keywords: ['caucho', 'neum', 'llanta', 'goma', 'tire'],
  },
];

const normalize = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const getStatus = (pct, hasRecord) => {
  if (!hasRecord) return { key: 'neutral', label: 'Sin registro', color: '#94a3b8' };
  if (pct <= 0) return { key: 'danger', label: 'Mantenimiento vencido', color: '#ef4444' };
  if (pct < 20) return { key: 'warn', label: 'Próximo a mantenimiento', color: '#f59e0b' };
  return { key: 'ok', label: 'Óptimo', color: '#84cc16' };
};

function computePart(part, kilometrajeActual, historialMantenimientos) {
  const kmActual = Math.max(0, Number(kilometrajeActual) || 0);
  const historial = Array.isArray(historialMantenimientos) ? historialMantenimientos : [];

  const matches = historial.filter((item) => {
    const nombre = normalize(item?.catalogo_servicios?.nombre || item?.servicio || '');
    const notas = normalize(item?.notas || '');
    const haystack = `${nombre} ${notas}`;
    return part.keywords.some((k) => haystack.includes(normalize(k)));
  });

  let lastKm = null;
  if (matches.length > 0) {
    lastKm = matches.reduce((max, item) => {
      const km = Number(item?.km_al_momento);
      if (!Number.isFinite(km)) return max;
      return Math.max(max, km);
    }, -Infinity);
    if (!Number.isFinite(lastKm)) lastKm = null;
  }

  let kmRecorridos;
  if (lastKm !== null) {
    kmRecorridos = Math.max(0, kmActual - lastKm);
  } else {
    kmRecorridos = part.interval > 0 ? kmActual % part.interval : 0;
  }

  const remainingKm = Math.max(0, part.interval - kmRecorridos);
  const pctRemaining = part.interval > 0 ? Math.max(0, Math.min(100, (remainingKm / part.interval) * 100)) : 0;
  const status = getStatus(pctRemaining, lastKm !== null);

  return {
    ...part,
    kmActual,
    kmRecorridos,
    remainingKm,
    pctRemaining,
    status,
    lastKm,
  };
}

export default function MotoHealthDiagram({
  kilometrajeActual = 0,
  historialMantenimientos = [],
  catalogoServicios = [],
  onRegistrarServicio,
  tipoMoto,
}) {
  const [activeKey, setActiveKey] = useState(PARTS[0].key);

  const parts = useMemo(
    () => PARTS.map((p) => computePart(p, kilometrajeActual, historialMantenimientos)),
    [kilometrajeActual, historialMantenimientos]
  );

  const estadoSistemas = useMemo(
    () => parts.reduce((acc, part) => ({ ...acc, [part.key]: part }), {}),
    [parts]
  );

  const esScooter = String(tipoMoto || '').includes('Scooter');
  const etiquetaSistema = (part) => (esScooter && part?.labelScooter ? part.labelScooter : part?.label);

  const active = parts.find((p) => p.key === activeKey) || parts[0];
  const activeLabel = etiquetaSistema(active);

  const findCatalogMatch = (keywords) => {
    const list = Array.isArray(catalogoServicios) ? catalogoServicios : [];
    const match = list.find((c) => {
      const nombre = normalize(c?.nombre || '');
      return keywords.some((k) => nombre.includes(normalize(k)));
    });
    return match?.id ?? null;
  };

  const handleRegister = () => {
    const serviceId = findCatalogMatch(active.keywords);
    if (onRegistrarServicio) onRegistrarServicio(serviceId);
  };

  return (
    <div className="moto-health">
      <div className="moto-health__stage">
        <MotoSiluetaSVG
          tipoMoto={tipoMoto}
          estadoSistemas={estadoSistemas}
          activeKey={activeKey}
          onSelectSistema={setActiveKey}
        />
      </div>

      <div className="moto-health__legend" role="group" aria-label="Sistemas monitoreados">
        {parts.map((part) => (
          <button
            key={part.key}
            type="button"
            className={`moto-health__legend-item${activeKey === part.key ? ' is-active' : ''}`}
            onClick={() => setActiveKey(part.key)}
            aria-pressed={activeKey === part.key}
          >
            <span
              className="moto-health__legend-dot"
              style={{ backgroundColor: part.status.color }}
              aria-hidden="true"
            />
            <span className="moto-health__legend-label">{etiquetaSistema(part)}</span>
            <span className="moto-health__legend-state">{part.status.label}</span>
          </button>
        ))}
      </div>

      {active && (
        <div className="moto-health__panel" style={{ '--mh-color': active.status.color }}>
          <div className="moto-health__panel-head">
            <div>
              <div className="moto-health__title">{activeLabel}</div>
              <div className="moto-health__status">{active.status.label}</div>
            </div>
            <div className="moto-health__pct">{Math.round(active.pctRemaining)}%</div>
          </div>

          <div className="moto-health__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(active.pctRemaining)}>
            <div
              className="moto-health__bar-fill"
              style={{ width: `${active.pctRemaining}%`, backgroundColor: active.status.color }}
            />
          </div>

          <div className="moto-health__stats">
            <div className="moto-health__stat">
              <span className="k">Vida útil</span>
              <span className="v">{Math.round(active.pctRemaining)}% restante</span>
            </div>
            <div className="moto-health__stat">
              <span className="k">Recorridos</span>
              <span className="v">{active.kmRecorridos.toLocaleString('en-US')} km desde último cambio</span>
            </div>
            <div className="moto-health__stat">
              <span className="k">Restantes</span>
              <span className="v">{active.remainingKm.toLocaleString('en-US')} km recomendados</span>
            </div>
            <div className="moto-health__stat">
              <span className="k">Intervalo</span>
              <span className="v">cada {active.interval.toLocaleString('en-US')} km</span>
            </div>
          </div>

          <button type="button" className="moto-health__cta" onClick={handleRegister}>
            Registrar servicio ahora
          </button>
        </div>
      )}
    </div>
  );
}
