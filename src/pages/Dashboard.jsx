import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronRight,
  Fuel,
  Gauge,
  Headphones,
  LifeBuoy,
  Radar,
  Share2,
  Wrench,
} from 'lucide-react';
import { supabase } from '../supabase';
import Garage from './Garage';
import AppWalkthrough from '../components/AppWalkthrough';
import BienvenidaPiloto from '../components/BienvenidaPiloto';
import { GarageSkeleton } from '../components/BielaSkeletons.jsx';
import { OFFLINE_SYNC_EVENT, getLocalCache, saveLocalCache } from '../utils/offlineStore';
import './Dashboard.css';

function formatearKm(valor) {
  return Number(valor || 0).toLocaleString('es-VE');
}

function estadoEstacion(estacion) {
  const estado = estacion?.estado_actual || 'Sin reporte';
  if (estado === 'Surtiendo') return { label: 'Surtiendo', tone: 'ok' };
  if (estado === 'Solo Gasoil') return { label: 'Solo gasoil', tone: 'warn' };
  if (estado === 'Cerrada') return { label: 'Cerrada', tone: 'danger' };
  return { label: estado, tone: 'neutral' };
}

export default function Dashboard({ usuario }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tutorialSolicitado =
    searchParams.get('tutorial') === '1' || searchParams.get('tour') === '1';
  const [showTour, setShowTour] = useState(() => {
    if (!usuario?.id) return false;
    if (tutorialSolicitado) return true;
    try {
      return localStorage.getItem('biela_forzar_tutorial') === 'true';
    } catch {
      return false;
    }
  });
  const [motos, setMotos] = useState([]);
  const [servicios, setServicios] = useState([]);
  const [estaciones, setEstaciones] = useState([]);
  const [perfil, setPerfil] = useState(null);
  const [motoActivaId, setMotoActivaId] = useState(null);
  const [mostrarBienvenida, setMostrarBienvenida] = useState(false);
  const [cargandoDatos, setCargandoDatos] = useState(true);
  const [abrirModalVehiculo, setAbrirModalVehiculo] = useState(false);

  useEffect(() => {
    if (!usuario?.id) return undefined;

    let activo = true;
    let temporizador;

    const programarTour = () => {
      if (activo) {
        temporizador = window.setTimeout(() => setShowTour(true), 600);
      }
    };

    let forzar = false;
    try {
      forzar = localStorage.getItem('biela_forzar_tutorial') === 'true';
    } catch {
      /* almacenamiento no disponible */
    }

    if (tutorialSolicitado || forzar) {
      try {
        localStorage.removeItem('biela_forzar_tutorial');
      } catch {
        /* almacenamiento no disponible */
      }
      const frame = requestAnimationFrame(() => {
        if (activo) setShowTour(true);
      });
      return () => {
        activo = false;
        cancelAnimationFrame(frame);
        if (temporizador) window.clearTimeout(temporizador);
      };
    }

    async function verificarTour() {
      try {
        const { data, error } = await supabase
          .from('perfiles')
          .select('nombre, objetivo_principal, tipo_uso, km_semanales_estimados, onboarding_completado')
          .eq('id', usuario.id)
          .maybeSingle();

        if (error) throw error;
        if (!activo) return;

        setPerfil(data || null);

        const bienvenidaNueva = localStorage.getItem(`biela_bienvenida_nueva_${usuario.id}`);
        const bienvenidaVista = localStorage.getItem(`biela_bienvenida_vista_${usuario.id}`) === 'true';
        if (bienvenidaNueva && !bienvenidaVista) {
          setMostrarBienvenida(true);
        }

        const vistoLocal = localStorage.getItem(`biela_tour_visto_${usuario.id}`) === 'true';
        const completado = data?.onboarding_completado === true;
        if (!vistoLocal && !completado) programarTour();
      } catch (err) {
        console.error('Error verificando guía rápida:', err);
        const vistoLocal = localStorage.getItem(`biela_tour_visto_${usuario.id}`) === 'true';
        if (!vistoLocal) programarTour();
      }
    }

    verificarTour();
    return () => {
      activo = false;
      if (temporizador) window.clearTimeout(temporizador);
    };
  }, [usuario?.id, tutorialSolicitado]);

  const cargarDatos = useCallback(async () => {
    await Promise.resolve();
    if (!usuario?.id) {
      setMotos([]);
      setServicios([]);
      setEstaciones([]);
      setCargandoDatos(false);
      return;
    }

    setCargandoDatos(true);
    try {
      const cacheMotos = await getLocalCache(`motos_${usuario.id}`, []);
      const cacheServicios = await getLocalCache(`servicios_${usuario.id}`, []);
      const cacheEstaciones = await getLocalCache('estaciones_servicio', []);
      if (Array.isArray(cacheMotos) && cacheMotos.length > 0) {
        setMotos(cacheMotos);
        setMotoActivaId((actual) => (
          cacheMotos.some((moto) => moto.id === actual) ? actual : cacheMotos[0]?.id || null
        ));
      }
      if (Array.isArray(cacheServicios)) setServicios(cacheServicios);
      if (Array.isArray(cacheEstaciones)) setEstaciones(cacheEstaciones.slice(0, 3));
      if ((cacheMotos || []).length > 0 || (cacheEstaciones || []).length > 0) {
        setCargandoDatos(false);
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setCargandoDatos(false);
        return;
      }

      const [motosRes, estacionesRes] = await Promise.all([
        supabase
          .from('motos')
          .select('*')
          .eq('user_id', usuario.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('estaciones_servicio')
          .select('*')
          .limit(3),
      ]);

      if (motosRes.error) throw motosRes.error;
      const listaMotos = motosRes.data || [];
      setMotos(listaMotos);
      const listaEstaciones = estacionesRes.error ? (Array.isArray(cacheEstaciones) ? cacheEstaciones.slice(0, 3) : []) : (estacionesRes.data || []);
      setEstaciones(listaEstaciones);
      setMotoActivaId((actual) => (
        listaMotos.some((moto) => moto.id === actual) ? actual : listaMotos[0]?.id || null
      ));
      await saveLocalCache(`motos_${usuario.id}`, listaMotos);
      if (!estacionesRes.error) await saveLocalCache('estaciones_servicio', estacionesRes.data || []);

      if (listaMotos.length === 0) {
        setServicios([]);
        await saveLocalCache(`servicios_${usuario.id}`, []);
        return;
      }

      const ids = listaMotos.map((moto) => moto.id);
      const { data: serviciosData, error: serviciosError } = await supabase
        .from('bitacora_servicios')
        .select('id, moto_id, km_al_momento, fecha_servicio, notas, catalogo_servicios (nombre, intervalo_km)')
        .in('moto_id', ids)
        .order('fecha_servicio', { ascending: false });

      if (serviciosError) throw serviciosError;
      const listaServicios = serviciosData || [];
      setServicios(listaServicios);
      await saveLocalCache(`servicios_${usuario.id}`, listaServicios);
    } catch (err) {
      console.error('Error cargando el garaje:', err);
    } finally {
      setCargandoDatos(false);
    }
  }, [usuario]);

  useEffect(() => {
    Promise.resolve().then(cargarDatos);
    const recargar = () => cargarDatos();
    window.addEventListener(OFFLINE_SYNC_EVENT, recargar);
    window.addEventListener('online', recargar);
    return () => {
      window.removeEventListener(OFFLINE_SYNC_EVENT, recargar);
      window.removeEventListener('online', recargar);
    };
  }, [cargarDatos]);

  const finalizarTour = async () => {
    if (!usuario?.id) return;
    localStorage.setItem(`biela_tour_visto_${usuario.id}`, 'true');
    setShowTour(false);

    try {
      await supabase.from('perfiles').upsert({
        id: usuario.id,
        onboarding_completado: true,
        updated_at: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Error guardando guía rápida:', err);
    }

    if (tutorialSolicitado) setSearchParams({}, { replace: true });
  };

  const cerrarBienvenida = () => {
    if (usuario?.id) {
      localStorage.setItem(`biela_bienvenida_vista_${usuario.id}`, 'true');
      localStorage.removeItem(`biela_bienvenida_nueva_${usuario.id}`);
    }
    setMostrarBienvenida(false);
  };

  const nombre = String(
    perfil?.nombre
      || usuario?.user_metadata?.nombre
      || usuario?.email?.split('@')[0]
      || 'Piloto',
  ).trim();
  const primerNombre = nombre.split(/\s+/)[0] || 'Piloto';
  const motoActiva = motos.find((moto) => moto.id === motoActivaId) || motos[0] || null;
  const ritmoSemanal = Number(perfil?.km_semanales_estimados) || 0;
  const resumen = motoActiva
    ? `${motoActiva.marca} ${motoActiva.modelo} · ${formatearKm(motoActiva.kilometraje)} km`
    : (ritmoSemanal ? `Ritmo semanal ~${ritmoSemanal} km` : 'Configura tu primera moto');

  const abrirRodada = () => {
    if (motoActiva) navigate(`/rodada/${motoActiva.id}`);
    else setAbrirModalVehiculo(true);
  };

  const abrirMoto = () => {
    if (motoActiva) navigate(`/moto/${motoActiva.id}`);
    else setAbrirModalVehiculo(true);
  };

  const abrirHistorial = () => {
    if (motoActiva) navigate(`/historial/${motoActiva.id}`);
    else setAbrirModalVehiculo(true);
  };

  return (
    <div className="dashboard-layout">
      <main className="dashboard-content pb-28">
        <div className="dashboard-shell max-w-4xl mx-auto">
          {mostrarBienvenida && (
            <BienvenidaPiloto
              usuario={usuario}
              perfil={perfil}
              motos={motos}
              onDismiss={cerrarBienvenida}
            />
          )}

          <header className="home-topbar">
            <div className="home-topbar-copy">
              <h1>¡Hola, {primerNombre}!</h1>
              <p>{resumen}</p>
            </div>
            <div className="home-topbar-actions">
              <button
                type="button"
                className="home-icon-btn"
                onClick={() => navigate('/chat')}
                aria-label="Abrir asistente BujIA"
                title="Asistente BujIA"
              >
                <Headphones size={19} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                className="home-icon-btn home-icon-btn-accent"
                onClick={abrirRodada}
                aria-label={motoActiva ? 'Iniciar rodada' : 'Añadir vehículo'}
                title={motoActiva ? 'Iniciar rodada' : 'Añadir vehículo'}
              >
                <Gauge size={19} strokeWidth={1.75} />
              </button>
            </div>
          </header>

          {cargandoDatos ? (
            <GarageSkeleton />
          ) : (
            <Garage
              usuario={usuario}
              motos={motos}
              servicios={servicios}
              recargar={cargarDatos}
              abrirModalAdd={abrirModalVehiculo}
              setAbrirModalAdd={setAbrirModalVehiculo}
              onMotoActivaChange={setMotoActivaId}
            />
          )}

          <section className="home-section" aria-labelledby="home-actions-title">
            <div className="home-section-head">
              <h2 id="home-actions-title">¿Qué quieres hacer hoy?</h2>
            </div>

            <div className="home-actions-wide">
              <Link to="/mapa-gasolina" className="home-action home-action-wide">
                <span className="home-action-icon"><Radar size={20} strokeWidth={1.75} /></span>
                <span className="home-action-copy">
                  <strong>Radar de bombas</strong>
                  <span>Abiertas cerca de ti</span>
                </span>
                <ChevronRight size={17} strokeWidth={1.75} className="home-action-chevron" />
              </Link>

              <button type="button" className="home-action home-action-wide" onClick={abrirRodada}>
                <span className="home-action-icon"><Gauge size={20} strokeWidth={1.75} /></span>
                <span className="home-action-copy">
                  <strong>Iniciar rodada</strong>
                  <span>GPS y telemetría</span>
                </span>
                <ChevronRight size={17} strokeWidth={1.75} className="home-action-chevron" />
              </button>
            </div>

            <div className="home-actions-grid">
              <button type="button" className="home-action home-action-square" onClick={abrirMoto}>
                <span className="home-action-icon"><Wrench size={19} strokeWidth={1.75} /></span>
                <span>Servicios</span>
              </button>
              <button type="button" className="home-action home-action-square" onClick={abrirMoto}>
                <span className="home-action-icon"><Fuel size={19} strokeWidth={1.75} /></span>
                <span>Gasolina</span>
              </button>
              <button type="button" className="home-action home-action-square" onClick={abrirHistorial}>
                <span className="home-action-icon"><Share2 size={19} strokeWidth={1.75} /></span>
                <span>Historial</span>
              </button>
              <Link to="/tiendas" className="home-action home-action-square">
                <span className="home-action-icon"><LifeBuoy size={19} strokeWidth={1.75} /></span>
                <span>Auxilio 24/7</span>
              </Link>
            </div>
          </section>

          <section className="home-section" aria-labelledby="home-stations-title">
            <div className="home-section-head">
              <h2 id="home-stations-title">Bombas cerca de ti</h2>
              <Link to="/mapa-gasolina" className="home-section-link">
                Ver todas <ChevronRight size={14} strokeWidth={1.75} />
              </Link>
            </div>

            <div className="home-stations">
              {estaciones.length === 0 ? (
                <div className="home-stations-empty">
                  <Fuel size={17} strokeWidth={1.75} />
                  <span>Sin estaciones reportadas todavía.</span>
                </div>
              ) : (
                estaciones.map((estacion) => {
                  const estado = estadoEstacion(estacion);
                  return (
                    <Link key={estacion.id} to="/mapa-gasolina" className="home-station">
                      <span className="home-station-icon"><Fuel size={17} strokeWidth={1.75} /></span>
                      <span className="home-station-copy">
                        <strong>{estacion.nombre || 'Estación de servicio'}</strong>
                        <span>{estacion.direccion || estacion.referencia || 'Zona cercana'}</span>
                      </span>
                      <span className="home-station-badge" data-tone={estado.tone}>
                        {estado.label}
                      </span>
                      <ChevronRight size={15} strokeWidth={1.75} className="home-station-chevron" />
                    </Link>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </main>

      <AppWalkthrough open={showTour} onClose={finalizarTour} onComplete={finalizarTour} />
    </div>
  );
}
