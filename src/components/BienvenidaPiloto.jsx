import { Compass, Fuel, QrCode, Wrench, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import './BienvenidaPiloto.css';

const ETIQUETAS_USO = {
  trabajo: 'Uso intensivo',
  personal: 'Transporte personal',
  recreativo: 'Rutas y paseos',
};

function obtenerObjetivo(principal) {
  const valor = String(principal || '').toLowerCase();
  if (valor.includes('gasolina')) return 'gasolina';
  if (valor.includes('reventa')) return 'reventa';
  if (valor.includes('asistencia')) return 'asistencia';
  return 'mantenimiento';
}

export default function BienvenidaPiloto({ usuario, perfil, motos = [], onDismiss }) {
  const navigate = useNavigate();
  const nombre = String(perfil?.nombre || usuario?.user_metadata?.nombre || 'Piloto').trim();
  const primerNombre = nombre.split(/\s+/)[0] || 'Piloto';
  const kmSemanales = Number(perfil?.km_semanales_estimados) || 150;
  const diasAceite = Math.max(3, Math.round((2000 / kmSemanales) * 7));
  const uso = ETIQUETAS_USO[perfil?.tipo_uso] || 'Perfil activo';
  const objetivo = obtenerObjetivo(perfil?.objetivo_principal);
  const motoPrincipal = motos[0];

  const acciones = {
    mantenimiento: {
      label: 'Revisar bitácora y salud',
      Icon: Wrench,
      onClick: () => navigate(motoPrincipal ? `/moto/${motoPrincipal.id}` : '/dashboard'),
    },
    gasolina: {
      label: 'Registrar primer tanqueo',
      Icon: Fuel,
      onClick: () => navigate(motoPrincipal ? `/moto/${motoPrincipal.id}` : '/mapa-gasolina'),
    },
    reventa: {
      label: 'Ver Pasaporte QR de mi moto',
      Icon: QrCode,
      onClick: () => navigate(motoPrincipal ? `/moto/${motoPrincipal.id}` : '/dashboard'),
    },
    asistencia: {
      label: 'Explorar Radar de Bombas',
      Icon: Compass,
      onClick: () => navigate('/mapa-gasolina'),
    },
  };

  const accion = acciones[objetivo] || acciones.mantenimiento;
  const IconoAccion = accion.Icon;

  return (
    <section className="bienvenida-piloto" aria-label="Bienvenida personalizada">
      <div className="bienvenida-piloto-head">
        <div className="bienvenida-piloto-copy">
          <p className="bienvenida-piloto-kicker">Tu taller digital está listo</p>
          <h2>Hola, {primerNombre}</h2>
          <div className="bienvenida-piloto-badge">
            <span>Perfil: {uso}</span>
            <span className="tabular-nums">~{kmSemanales} km/sem</span>
          </div>
        </div>
        <button type="button" className="bienvenida-piloto-close" onClick={onDismiss} aria-label="Cerrar bienvenida">
          <X size={16} strokeWidth={1.75} />
        </button>
      </div>

      <p className="bienvenida-piloto-insight">
        A tu ritmo actual, estimamos tu próximo cambio de aceite cada <strong className="tabular-nums">~{diasAceite} días</strong>.
      </p>

      <button type="button" className="bienvenida-piloto-action" onClick={accion.onClick}>
        <IconoAccion size={17} strokeWidth={1.75} />
        {accion.label}
      </button>
    </section>
  );
}
