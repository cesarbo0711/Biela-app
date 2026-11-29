import { useCallback, useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Tooltip, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Crosshair,
  DollarSign,
  Fuel,
  Globe,
  MapPin,
  Phone,
  Plus,
  Sparkles,
  ThumbsUp,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../supabase'; 
import { useNavigate } from 'react-router-dom';
import { MapSkeleton } from '../components/BielaSkeletons.jsx';

const defaultCenter = [9.9115, -67.3538];
const FRESCURA_MINUTOS = 210;
const RADIO_VERIFICACION_M = 450;
const NIVELES_COLA = ['Sin cola', 'Cola corta', 'Cola larga'];

function MapCenterTracker({ onCenterChange }) {
  const map = useMapEvents({
    moveend: () => onCenterChange(map.getCenter()),
  });
  return null;
}

function minutosDesde(fechaISO) {
  if (!fechaISO) return Infinity;
  const diferencia = Date.now() - new Date(fechaISO).getTime();
  if (!Number.isFinite(diferencia)) return Infinity;
  return Math.floor(diferencia / 60000);
}

function esReporteCaducado(bomba) {
  if (!['Surtiendo', 'Solo Gasoil'].includes(bomba?.estado_actual)) return false;
  return minutosDesde(bomba?.ultima_actualizacion) > FRESCURA_MINUTOS;
}

function estadoVisual(bomba) {
  return esReporteCaducado(bomba) ? 'Caducado' : bomba?.estado_actual;
}

function distanciaHaversine(lat1, lng1, lat2, lng2) {
  const radianes = Math.PI / 180;
  const dLat = (lat2 - lat1) * radianes;
  const dLng = (lng2 - lng1) * radianes;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * radianes) * Math.cos(lat2 * radianes) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function verificarProximidad(ubicacion, latitud, longitud) {
  if (!ubicacion || !Number.isFinite(Number(latitud)) || !Number.isFinite(Number(longitud))) return false;
  return distanciaHaversine(
    ubicacion.lat,
    ubicacion.lng,
    Number(latitud),
    Number(longitud),
  ) <= RADIO_VERIFICACION_M;
}

function obtenerUbicacion() {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation?.getCurrentPosition) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 4000, maximumAge: 0 },
    );
  });
}

function colorCola(nivel) {
  if (nivel === 'Sin cola') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300';
  if (nivel === 'Cola corta') return 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300';
  return 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300';
}

function estadoTheme(estado) {
  if (estado === 'Surtiendo') return { texto: 'text-lime-600 dark:text-lime-300', punto: '#84cc16' };
  if (estado === 'Cerrada') return { texto: 'text-red-600 dark:text-red-400', punto: '#ef4444' };
  if (estado === 'Solo Gasoil') return { texto: 'text-amber-600 dark:text-amber-400', punto: '#f59e0b' };
  return { texto: 'text-zinc-500 dark:text-zinc-400', punto: '#6b7280' };
}

export default function MapaGasolina() {
  const navigate = useNavigate();
  
  const [estacionesFull, setEstacionesFull] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [usuarioActual, setUsuarioActual] = useState(null);
  const [cargandoReporte, setCargandoReporte] = useState(false);
  
  const [filtroActivo, setFiltroActivo] = useState('Todas'); 
  const [modoAgregar, setModoAgregar] = useState(false);
  const [centroActual, setCentroActual] = useState({ lat: defaultCenter[0], lng: defaultCenter[1] });
  const [mostrarFormNuevo, setMostrarFormNuevo] = useState(false);
  const [nuevaBombaNombre, setNuevaBombaNombre] = useState('');
  const [nuevaBombaEstatus, setNuevaBombaEstatus] = useState('Surtiendo');
  const [nuevaBombaTipo, setNuevaBombaTipo] = useState('Dólares'); 
  const [nuevaBombaCola, setNuevaBombaCola] = useState('Sin cola');
  const [colaReporte, setColaReporte] = useState('Sin cola');
  
  // ESTADO PARA MOSTRAR/OCULTAR EL RESUMEN DE LA IA
  const [mostrarBujia, setMostrarBujia] = useState(false);

  const verificarUsuario = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    setUsuarioActual(user);
  }, []);

  const cargarEstaciones = useCallback(async () => {
    setCargando(true);
    try {
      const { data, error } = await supabase.from('estaciones_servicio').select('*');
      if (error) {
        console.error("Error Supabase:", error.message);
      } else {
        const estacionesValidas = data.filter(e => e.latitud != null && e.longitud != null);
        setEstacionesFull(estacionesValidas || []);
      }
    } catch (error) {
      console.error("Error Supabase:", error.message);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    const temporizador = window.setTimeout(() => {
      verificarUsuario();
      cargarEstaciones();
    }, 0);
    return () => window.clearTimeout(temporizador);
  }, [verificarUsuario, cargarEstaciones]);

  const estaciones = useMemo(() => {
    if (filtroActivo === 'Surtiendo') return estacionesFull.filter(b => b.estado_actual === 'Surtiendo');
    if (filtroActivo === 'Dólares') return estacionesFull.filter(b => b.tipo === 'Dólares');
    if (filtroActivo === 'Subsidiada') return estacionesFull.filter(b => b.tipo === 'Subsidiada');
    return estacionesFull;
  }, [filtroActivo, estacionesFull]);

  const reportarEstatus = async (estacionId, nuevoEstado) => {
    if (!usuarioActual) return alert("Debes iniciar sesión para reportar");
    setCargandoReporte(true);
    const bomba = estacionesFull.find(item => item.id === estacionId);
    const ubicacion = await obtenerUbicacion();
    const verificado = verificarProximidad(ubicacion, bomba?.latitud, bomba?.longitud);
    const mismoEstado = bomba?.estado_actual === nuevoEstado;
    const confirmaciones = mismoEstado ? Math.max(1, Number(bomba?.confirmaciones || 1) + 1) : 1;
    const { error } = await supabase.from('estaciones_servicio')
      .update({
        estado_actual: nuevoEstado,
        nivel_cola: colaReporte,
        confirmaciones,
        verificado_gps: verificado,
        ultima_actualizacion: new Date().toISOString(),
      })
      .eq('id', estacionId);
    setCargandoReporte(false);
    if (error) alert("Error reportando: " + error.message);
    else {
      alert(`¡Reporte exitoso! Marcada como: ${nuevoEstado}`);
      cargarEstaciones(); 
    }
  };

  const confirmarBomba = async (bomba) => {
    if (!usuarioActual) return alert("Debes iniciar sesión para confirmar");
    setCargandoReporte(true);
    const ubicacion = await obtenerUbicacion();
    const verificado = verificarProximidad(ubicacion, bomba.latitud, bomba.longitud);
    const { error } = await supabase.from('estaciones_servicio')
      .update({
        confirmaciones: Math.max(1, Number(bomba.confirmaciones || 1) + 1),
        verificado_gps: verificado,
        ultima_actualizacion: new Date().toISOString(),
      })
      .eq('id', bomba.id);
    setCargandoReporte(false);
    if (error) alert("Error confirmando: " + error.message);
    else {
      alert("¡Gracias! Confirmaste que la bomba sigue igual.");
      cargarEstaciones();
    }
  };

  const guardarNuevaBomba = async () => {
    if (!usuarioActual) return alert("Debes iniciar sesión para agregar bombas");
    if (!nuevaBombaNombre.trim()) return alert("Ponle un nombre a la bomba mi pana");
    setCargandoReporte(true);
    const ubicacion = await obtenerUbicacion();
    const verificado = verificarProximidad(ubicacion, centroActual.lat, centroActual.lng);
    const { error } = await supabase.from('estaciones_servicio').insert({
      nombre: nuevaBombaNombre, latitud: centroActual.lat, longitud: centroActual.lng,
      estado_actual: nuevaBombaEstatus, tipo: nuevaBombaTipo, nivel_cola: nuevaBombaCola,
      confirmaciones: 1, verificado_gps: verificado,
      ultima_actualizacion: new Date().toISOString(), reportado_por: usuarioActual.id 
    });
    setCargandoReporte(false);
    if (error) alert("Error guardando la bomba: " + error.message);
    else {
      alert("¡Bomba agregada con éxito al mapa!");
      setMostrarFormNuevo(false); setModoAgregar(false); setNuevaBombaNombre(''); setNuevaBombaCola('Sin cola');
      cargarEstaciones();
    }
  };

  const eliminarBomba = async (estacionId, nombre) => {
    const confirmar = window.confirm(`¿Seguro que quieres borrar la bomba "${nombre}" del radar?`);
    if (!confirmar) return;
    setCargandoReporte(true);
    const { error } = await supabase.from('estaciones_servicio')
      .delete().eq('id', estacionId).eq('reportado_por', usuarioActual.id); 
    setCargandoReporte(false);
    if (error) alert("Error borrando la bomba: " + error.message);
    else {
      alert("Bomba eliminada del mapa.");
      document.dispatchEvent(new Event('mousedown'));
      cargarEstaciones();
    }
  };

  const crearIconoPorEstado = (estado) => {
    let colorPrincipal = '#6b7280'; 
    let colorFondo = 'rgba(107, 114, 128, 0.2)';
    let latido = '';
    let inicial = '?';
    
    if (estado === 'Caducado') {
      colorPrincipal = '#6b7280';
      colorFondo = 'rgba(107, 114, 128, 0.18)';
    } else if (estado === 'Surtiendo') {
      colorPrincipal = '#22c55e'; 
      colorFondo = 'rgba(34, 197, 94, 0.2)';
      latido = 'animate-pulse';
      inicial = 'S';
    } else if (estado === 'Cerrada') {
      colorPrincipal = '#ef4444'; 
      colorFondo = 'rgba(239, 68, 68, 0.2)';
      inicial = 'C';
    } else if (estado === 'Solo Gasoil') {
      colorPrincipal = '#f97316'; 
      colorFondo = 'rgba(249, 115, 22, 0.2)';
      inicial = 'G';
    }

    const htmlString = `
      <div class="relative flex items-center justify-center w-[44px] h-[44px]">
        <div class="absolute w-full h-full rounded-full opacity-60 ${latido}" style="background-color: ${colorFondo}; border: 1px solid ${colorPrincipal};"></div>
        <div class="z-10 flex items-center justify-center w-7 h-7 rounded-full border-[2.5px] border-neutral-900 shadow-xl" style="background-color: ${colorPrincipal};">
           <span class="text-neutral-900 font-extrabold text-[11px]">${inicial}</span>
        </div>
      </div>
    `;

    return L.divIcon({
      className: 'bg-transparent border-0',
      html: htmlString,
      iconSize: [44, 44],
      iconAnchor: [22, 22], 
      popupAnchor: [0, -22],
      tooltipAnchor: [0, -25]
    });
  };

  const tiempoRelativo = (fechaISO) => {
    if (!fechaISO) return "Nunca";
    const min = Math.floor((new Date() - new Date(fechaISO)) / 60000);
    if (min < 1) return "Justo ahora";
    if (min < 60) return `Hace ${min} min`;
    if (min < 1440) return `Hace ${Math.floor(min / 60)} hr`;
    return `Hace ${Math.floor(min / 1440)} días`;
  };

  // RESUMEN INTELIGENTE DE LA IA
  const mensajeBujia = () => {
    const activas = estacionesFull.filter(b => b.estado_actual === 'Surtiendo' && !esReporteCaducado(b)).length;
    if (activas === 0) return "¡Épale mi pana! Ahorita la cosa está frita, no veo bombas surtiendo en el radar. Pega un ojo al gasoil o espera un rato a que reporten.";
    if (activas === 1) return `¡Chamo, arranca ya! Solo veo UNA bomba surtiendo gasolina, no te vayas a quedar seco.`;
    return `¡Epa! Hay ${activas} bombas soltando gasolina ahorita mismo. Tienes opciones para escoger, ¡revisa el mapa y arranca!`;
  };

  return (
    <div className="biela-fade-in flex flex-col h-screen bg-[var(--bg-base)] text-[var(--text-main)] overflow-hidden relative">
      <header className="flex flex-col gap-3 border-b border-[var(--border-color)] bg-[var(--bg-surface)]/95 p-4 shadow-md backdrop-blur z-[1000] relative">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Volver"
            className="grid h-10 w-10 place-items-center rounded-full border border-[var(--border-color)] text-[var(--text-muted)] transition-colors hover:text-[var(--text-main)]"
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-lg font-bold tracking-tight">Radar de Bombas</h1>
          <button
            type="button"
            onClick={() => setModoAgregar(!modoAgregar)}
            aria-label={modoAgregar ? 'Cancelar agregar bomba' : 'Agregar bomba'}
            className={`grid h-10 w-10 place-items-center rounded-full border transition-colors ${modoAgregar ? 'border-red-500/40 bg-red-500/10 text-red-500' : 'border-transparent bg-lime-500 text-black'}`}
          >
            {modoAgregar ? <X size={18} /> : <Plus size={20} />}
          </button>
        </div>

        {!modoAgregar && (
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
            {[
              { id: 'Todas', label: 'Todas', Icono: Globe },
              { id: 'Surtiendo', label: 'Surtiendo', Icono: CheckCircle2 },
              { id: 'Dólares', label: 'Dólares', Icono: DollarSign },
              { id: 'Subsidiada', label: 'Subsidiada', Icono: Fuel },
            ].map(({ id, label, Icono }) => (
              <button
                key={id}
                type="button"
                onClick={() => setFiltroActivo(id)}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold whitespace-nowrap transition-colors ${
                  filtroActivo === id
                    ? 'border-transparent bg-lime-500 text-black'
                    : 'border-[var(--border-color)] text-[var(--text-muted)]'
                }`}
              >
                <Icono size={13} /> {label}
              </button>
            ))}
          </div>
        )}
      </header>

      {modoAgregar && !mostrarFormNuevo && (
        <div className="pointer-events-none absolute top-32 left-0 right-0 z-[2000] flex justify-center animate-fade-in">
          <div className="rounded-full border border-lime-500/40 bg-[var(--bg-surface)]/90 px-4 py-2 text-xs font-bold text-[var(--text-main)] shadow-lg backdrop-blur">
            Mueve el mapa para ubicar la bomba
          </div>
        </div>
      )}

      <div className="flex-grow relative z-0">
        {modoAgregar && (
          <div className="pointer-events-none absolute top-1/2 left-1/2 z-[1000] -translate-x-1/2 -translate-y-1/2 text-lime-500 drop-shadow-lg">
            <Crosshair size={40} />
          </div>
        )}

        <MapContainer center={defaultCenter} zoom={14} className="biela-map h-full w-full">
          {modoAgregar && <MapCenterTracker onCenterChange={setCentroActual} />}
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="" />

          {!modoAgregar && estaciones.map((bomba) => {
            const caducada = esReporteCaducado(bomba);
            const estadoIcono = estadoVisual(bomba);
            const temaEstado = estadoTheme(estadoIcono);
            const nivelCola = bomba.nivel_cola || 'Sin cola';
            const ModalidadIcono = bomba.tipo === 'Dólares' ? DollarSign : Fuel;
            return (
              <Marker key={bomba.id} position={[bomba.latitud, bomba.longitud]} icon={crearIconoPorEstado(estadoIcono)}>
                <Tooltip direction="top" offset={[0, -10]} opacity={1} permanent className="biela-map-tooltip text-[10px] font-bold uppercase tracking-wider">
                  {bomba.nombre}{caducada ? ' · sin reporte reciente' : ''}
                </Tooltip>

                <Popup className="biela-dark-popup">
                  <div className="relative text-[var(--text-main)]">
                    {usuarioActual && bomba.reportado_por === usuarioActual.id && (
                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); eliminarBomba(bomba.id, bomba.nombre); }}
                        disabled={cargandoReporte}
                        aria-label="Eliminar bomba"
                        className="absolute right-11 top-3 z-50 grid h-7 w-7 place-items-center rounded-full border border-[var(--border-color)] text-[var(--text-muted)] transition-colors hover:text-red-500"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}

                    <div className="border-b border-[var(--border-color)] px-4 pb-3 pt-4 pr-11">
                      <h3 className="text-base font-bold tracking-tight">{bomba.nombre}</h3>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                        <ModalidadIcono size={13} />
                        <span>{bomba.tipo || 'General'}</span>
                        <span className="opacity-40">/</span>
                        <span className="truncate">{bomba.direccion || bomba.referencia || 'Sin referencia'}</span>
                      </div>
                      {bomba.telefono && (
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                          <Phone size={12} /> {bomba.telefono}
                        </div>
                      )}
                    </div>

                    <div className="mx-4 mt-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/60 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-xs font-bold">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: temaEstado.punto }} />
                          <span className={temaEstado.texto}>
                            {estadoIcono === 'Caducado' ? 'Sin reporte reciente' : estadoIcono}
                          </span>
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${colorCola(nivelCola)}`}>{nivelCola}</span>
                      </div>

                      {caducada && (
                        <div className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                          <AlertTriangle size={13} />
                          Reporte de hace {Math.max(1, Math.floor(minutosDesde(bomba.ultima_actualizacion) / 60))} h — confirma antes de ir
                        </div>
                      )}

                      <div className="mt-2 space-y-1 text-[11px] text-[var(--text-muted)]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Clock size={13} />
                          <span>{tiempoRelativo(bomba.ultima_actualizacion)}</span>
                          <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${bomba.verificado_gps ? 'border-lime-500/30 bg-lime-500/10 text-lime-600 dark:text-lime-300' : 'border-[var(--border-color)]'}`}>
                            {bomba.verificado_gps ? <MapPin size={12} /> : <Globe size={12} />}
                            {bomba.verificado_gps ? 'En sitio' : 'Remoto'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Users size={13} />
                          <span>Confirmado por {bomba.confirmaciones || 1} piloto(s)</span>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 pt-3">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Actualizar estado</p>
                      <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-color)] p-1">
                        {NIVELES_COLA.map((nivel) => (
                          <button
                            key={nivel}
                            type="button"
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setColaReporte(nivel); }}
                            className={`min-h-9 rounded-lg px-1 text-[10px] font-bold transition-colors ${colaReporte === nivel ? colorCola(nivel) : 'text-[var(--text-muted)]'}`}
                          >
                            {nivel}
                          </button>
                        ))}
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); reportarEstatus(bomba.id, 'Surtiendo'); }}
                          disabled={cargandoReporte}
                          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-lime-500 px-2 text-xs font-bold text-black transition-opacity hover:opacity-90"
                        >
                          <CheckCircle2 size={14} /> Surtiendo
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); reportarEstatus(bomba.id, 'Cerrada'); }}
                          disabled={cargandoReporte}
                          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-2 text-xs font-bold text-red-600 transition-opacity hover:opacity-90 dark:text-red-300"
                        >
                          <X size={14} /> Cerrada
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); reportarEstatus(bomba.id, 'Solo Gasoil'); }}
                        disabled={cargandoReporte}
                        className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-[11px] font-bold text-amber-600 dark:text-amber-300"
                      >
                        <Fuel size={14} /> Solo gasoil
                      </button>

                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); confirmarBomba(bomba); }}
                        disabled={cargandoReporte}
                        className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-color)] text-xs font-bold text-[var(--text-main)] transition-colors hover:bg-[var(--bg-surface)]"
                      >
                        <ThumbsUp size={14} /> Confirmar que sigue igual
                      </button>
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
        {cargando && <MapSkeleton />}
      </div>

      {/* =========================================================
          BOTÓN FLOTANTE: BUJÍA (RESUMEN DE IA)
          ========================================================= */}
    {!modoAgregar && (
        <button
          type="button"
          onClick={() => setMostrarBujia(!mostrarBujia)}
          aria-label={mostrarBujia ? 'Cerrar resumen de Bujía' : 'Ver resumen de Bujía'}
          className={`absolute bottom-28 left-6 z-[2000] grid h-14 w-14 place-items-center rounded-full shadow-lg transition-transform hover:scale-105 active:scale-95 ${mostrarBujia ? 'border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-main)]' : 'bg-lime-500 text-black'}`}
        >
          {mostrarBujia ? <X size={20} /> : <Sparkles size={22} />}
        </button>
      )}

      {mostrarBujia && !modoAgregar && (
        <div className="absolute bottom-28 left-[4.5rem] ml-2 right-6 z-[2000] rounded-2xl rounded-bl-none border border-[var(--border-color)] bg-[var(--bg-surface)]/95 p-4 shadow-2xl backdrop-blur-md animate-in fade-in zoom-in duration-200">
          <div className="flex gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-lime-500/40 bg-lime-500/10 text-lime-600 dark:text-lime-300">
              <Sparkles size={18} />
            </div>
            <div>
              <h3 className="mb-1 text-xs font-bold uppercase tracking-widest text-lime-600 dark:text-lime-300">Bujía dice</h3>
              <p className="text-sm font-medium leading-tight text-[var(--text-main)]">
                {mensajeBujia()}
              </p>
            </div>
          </div>
        </div>
      )}

      {modoAgregar && !mostrarFormNuevo && (
        <div className="absolute bottom-28 left-0 right-0 z-[2000] px-6">
          <button
            type="button"
            onClick={() => setMostrarFormNuevo(true)}
            className="w-full rounded-2xl bg-lime-500 py-4 text-base font-bold text-black shadow-lg active:scale-95"
          >
            Agregar aquí
          </button>
        </div>
      )}

      {mostrarFormNuevo && (
        <div className="absolute inset-0 z-[3000] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-[var(--text-main)] shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold tracking-tight">Nueva estación</h2>
              <button
                type="button"
                onClick={() => setMostrarFormNuevo(false)}
                aria-label="Cerrar"
                className="grid h-8 w-8 place-items-center rounded-full border border-[var(--border-color)] text-[var(--text-muted)]"
              >
                <X size={15} />
              </button>
            </div>
            <div className="mb-4">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Nombre</label>
              <input
                type="text"
                value={nuevaBombaNombre}
                onChange={(e) => setNuevaBombaNombre(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-base)] p-3 text-sm text-[var(--text-main)] focus:border-lime-500 focus:outline-none"
                placeholder="Ej. Bomba Los Cedros"
              />
            </div>
            <div className="mb-4">
              <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Tipo de bomba</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setNuevaBombaTipo('Dólares')}
                  className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border text-[11px] font-bold transition-colors ${nuevaBombaTipo === 'Dólares' ? 'border-transparent bg-lime-500 text-black' : 'border-[var(--border-color)] text-[var(--text-muted)]'}`}
                >
                  <DollarSign size={14} /> Dólares
                </button>
                <button
                  type="button"
                  onClick={() => setNuevaBombaTipo('Subsidiada')}
                  className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border text-[11px] font-bold transition-colors ${nuevaBombaTipo === 'Subsidiada' ? 'border-transparent bg-lime-500 text-black' : 'border-[var(--border-color)] text-[var(--text-muted)]'}`}
                >
                  <Fuel size={14} /> Subsidiada
                </button>
              </div>
            </div>
            <div className="mb-4">
              <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Estatus actual</label>
              <div className="flex gap-2">
                {[
                  { id: 'Surtiendo', label: 'Surtiendo', Icono: CheckCircle2 },
                  { id: 'Cerrada', label: 'Cerrada', Icono: X },
                  { id: 'Solo Gasoil', label: 'Gasoil', Icono: Fuel },
                ].map(({ id, label, Icono }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setNuevaBombaEstatus(id)}
                    className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl border px-1 text-[10px] font-bold transition-colors ${nuevaBombaEstatus === id ? 'border-transparent bg-lime-500 text-black' : 'border-[var(--border-color)] text-[var(--text-muted)]'}`}
                  >
                    <Icono size={13} /> {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mb-4">
              <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Nivel de cola</label>
              <div className="flex gap-2">
                {NIVELES_COLA.map((nivel) => (
                  <button
                    key={nivel}
                    type="button"
                    onClick={() => setNuevaBombaCola(nivel)}
                    className={`min-h-10 flex-1 rounded-xl border px-1 text-[10px] font-bold transition-colors ${nuevaBombaCola === nivel ? colorCola(nivel) : 'border-[var(--border-color)] text-[var(--text-muted)]'}`}
                  >
                    {nivel}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-4 flex gap-3">
              <button
                type="button"
                onClick={() => setMostrarFormNuevo(false)}
                className="min-h-11 flex-1 rounded-xl border border-[var(--border-color)] text-xs font-bold text-[var(--text-muted)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={guardarNuevaBomba}
                disabled={cargandoReporte}
                className="min-h-11 flex-1 rounded-xl bg-lime-500 text-xs font-bold text-black"
              >
                {cargandoReporte ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}