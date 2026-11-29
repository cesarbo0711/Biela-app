import { useCallback, useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Tooltip, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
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
  if (nivel === 'Sin cola') return 'border-green-500/30 bg-green-500/15 text-green-400';
  if (nivel === 'Cola corta') return 'border-yellow-500/30 bg-yellow-500/15 text-yellow-400';
  return 'border-red-500/30 bg-red-500/15 text-red-400';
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
        console.error("❌ Error Supabase:", error.message);
      } else {
        const estacionesValidas = data.filter(e => e.latitud != null && e.longitud != null);
        setEstacionesFull(estacionesValidas || []);
      }
    } catch (error) {
      console.error("❌ Error Supabase:", error.message);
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

  const getColorPorEstado = (estado) => {
    if (estado === 'Surtiendo') return 'text-green-500 font-bold';
    if (estado === 'Cerrada') return 'text-red-500 font-bold';
    if (estado === 'Solo Gasoil') return 'text-orange-500 font-bold';
    return 'text-gray-400 font-bold';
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

  const isLight = document.documentElement.classList.contains('light-mode');

  return (
    <div className="biela-fade-in flex flex-col h-screen bg-[var(--bg-base)] text-[var(--text-main)] overflow-hidden relative">
      <header className="bg-[var(--bg-surface)]/95 p-4 flex flex-col border-b border-[var(--border-color)] z-[1000] relative shadow-md gap-3 backdrop-blur">
        <div className="flex items-center justify-between">
          <button onClick={() => navigate(-1)} className="text-[#84cc16] hover:opacity-80 transition-colors">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
          </button>
          <h1 className="text-xl font-bold tracking-wide">Radar de Bombas</h1>
          <button onClick={() => setModoAgregar(!modoAgregar)} className={`p-2 rounded-full transition-colors ${modoAgregar ? 'bg-red-500 text-white' : 'bg-[#84cc16] text-black'}`}>
            {modoAgregar ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg> : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>}
          </button>
        </div>

        {!modoAgregar && (
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
            <button onClick={() => setFiltroActivo('Todas')} className={`px-4 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${filtroActivo === 'Todas' ? 'bg-[#84cc16] text-black' : 'bg-neutral-800 text-neutral-400'}`}>🌎 Todas</button>
            <button onClick={() => setFiltroActivo('Surtiendo')} className={`px-4 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${filtroActivo === 'Surtiendo' ? 'bg-green-600 text-white' : 'bg-neutral-800 text-neutral-400'}`}>✅ Solo Surtiendo</button>
            <button onClick={() => setFiltroActivo('Dólares')} className={`px-4 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${filtroActivo === 'Dólares' ? 'bg-blue-600 text-white' : 'bg-neutral-800 text-neutral-400'}`}>💵 Dólares</button>
            <button onClick={() => setFiltroActivo('Subsidiada')} className={`px-4 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${filtroActivo === 'Subsidiada' ? 'bg-purple-600 text-white' : 'bg-neutral-800 text-neutral-400'}`}>🇻🇪 Subsidiada</button>
          </div>
        )}
      </header>

      {modoAgregar && !mostrarFormNuevo && (
        <div className="absolute top-32 left-0 right-0 z-[2000] flex justify-center animate-fade-in pointer-events-none">
          <div className="bg-neutral-900/90 border border-[#84cc16] text-white px-4 py-2 rounded-full text-sm font-bold shadow-lg backdrop-blur-sm">
            Mueve el mapa para ubicar la bomba
          </div>
        </div>
      )}

      <div className="flex-grow relative z-0">
        {modoAgregar && (
          <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-[1000] pointer-events-none">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#84cc16" strokeWidth="2" className="drop-shadow-lg">
              <circle cx="12" cy="12" r="10"></circle><line x1="12" y1="2" x2="12" y2="6"></line><line x1="12" y1="18" x2="12" y2="22"></line><line x1="2" y1="12" x2="6" y2="12"></line><line x1="18" y1="12" x2="22" y2="12"></line><circle cx="12" cy="12" r="2" fill="#84cc16"></circle>
            </svg>
          </div>
        )}

        <MapContainer center={defaultCenter} zoom={14} className="w-full h-full" style={isLight ? undefined : { filter: 'invert(90%) hue-rotate(180deg) brightness(95%) contrast(85%)' }}>
          {modoAgregar && <MapCenterTracker onCenterChange={setCentroActual} />}
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="" />

          {!modoAgregar && estaciones.map((bomba) => {
            const caducada = esReporteCaducado(bomba);
            const estadoIcono = estadoVisual(bomba);
            const nivelCola = bomba.nivel_cola || 'Sin cola';
            return (
              <Marker key={bomba.id} position={[bomba.latitud, bomba.longitud]} icon={crearIconoPorEstado(estadoIcono)}>
                <Tooltip direction="top" offset={[0, -10]} opacity={1} permanent className="bg-neutral-900/90 text-white font-bold text-[10px] uppercase tracking-wider border border-neutral-700 shadow-md backdrop-blur-sm rounded-md px-2 py-0.5">
                  {bomba.nombre}{caducada ? ' · reporte antiguo' : ''}
                </Tooltip>

                <Popup className="biela-dark-popup">
                  <div className="p-2 min-w-[220px] rounded-lg shadow-2xl -m-4 relative bg-[var(--bg-surface)] text-[var(--text-main)] dark:bg-neutral-900 dark:text-neutral-200">
                    {usuarioActual && bomba.reportado_por === usuarioActual.id && (
                      <button onClick={(e) => { e.preventDefault(); e.stopPropagation(); eliminarBomba(bomba.id, bomba.nombre); }} disabled={cargandoReporte} className="absolute top-2 right-2 text-neutral-500 hover:text-red-500 p-1 bg-neutral-950 rounded z-50 transition-colors pointer-events-auto">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                      </button>
                    )}
                    <div className="mb-2 border-b border-[var(--border-color)] pb-2 pr-6 dark:border-neutral-700">
                      <h3 className="font-bold text-[1.1rem] leading-tight">{bomba.nombre}</h3>
                      <div className="flex justify-between items-center mt-1">
                        <span className={`text-[0.65rem] font-bold uppercase tracking-widest px-1 py-0.5 rounded ${bomba.tipo === 'Dólares' ? 'bg-blue-900/50 text-blue-400' : 'bg-purple-900/50 text-purple-400'}`}>{bomba.tipo || 'General'}</span>
                        <span className="text-xs font-mono text-[#84cc16]">📞 {bomba.telefono || 'Sin Nro.'}</span>
                      </div>
                    </div>
                    {caducada && (
                      <div className="mb-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[0.68rem] font-bold text-amber-600 dark:text-amber-300">
                        ⚠️ Reporte antiguo (Hace {Math.max(1, Math.floor(minutosDesde(bomba.ultima_actualizacion) / 60))} hr) — Confirmar antes de ir
                      </div>
                    )}
                    <div className="mb-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-2 dark:border-neutral-800 dark:bg-neutral-950">
                      <p className="text-xs text-[var(--text-muted)] mb-1 font-semibold uppercase">Estatus Reportado</p>
                      <p className={`text-base tracking-wide ${getColorPorEstado(estadoIcono)}`}>● {estadoIcono}</p>
                      <p className="text-[0.7rem] text-[var(--text-muted)] mt-1">⏱️ {tiempoRelativo(bomba.ultima_actualizacion)}</p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="text-[0.68rem] font-bold uppercase tracking-wider text-[var(--text-muted)]">Cola</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[0.68rem] font-bold ${colorCola(nivelCola)}`}>{nivelCola}</span>
                      </div>
                      <p className="mt-1 text-[0.68rem] font-bold text-[var(--text-muted)]">
                        {bomba.verificado_gps ? '📍 Verificado en sitio' : '🌐 Reporte remoto'}
                      </p>
                      <p className="mt-1 text-[0.68rem] text-[var(--text-muted)]">👥 Confirmado por {bomba.confirmaciones || 1} piloto(s)</p>
                    </div>
                    <div className="mt-3 pt-3 border-t border-[var(--border-color)] pointer-events-auto dark:border-neutral-700">
                      <p className="text-xs font-bold text-[var(--text-muted)] mb-2 text-center">¿Estás en esta bomba?</p>
                      <div className="mb-2">
                        <p className="text-[0.65rem] font-bold uppercase tracking-widest text-[var(--text-muted)] mb-1">Nivel de cola al reportar</p>
                        <div className="flex gap-1">
                          {NIVELES_COLA.map((nivel) => (
                            <button key={nivel} type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setColaReporte(nivel); }} className={`flex-1 rounded-lg border px-1 py-1.5 text-[0.65rem] font-bold transition-colors ${colaReporte === nivel ? colorCola(nivel) : 'border-[var(--border-color)] text-[var(--text-muted)]'}`}>{nivel}</button>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-col gap-2 relative z-50">
                        <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); reportarEstatus(bomba.id, 'Surtiendo'); }} disabled={cargandoReporte} className="w-full bg-green-600 hover:bg-green-500 text-white text-xs font-bold py-3 px-3 rounded-lg shadow-lg active:scale-95">¡ESTÁN SURTIENDO!</button>
                        <div className="flex gap-2 w-full">
                          <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); reportarEstatus(bomba.id, 'Cerrada'); }} disabled={cargandoReporte} className="flex-1 bg-red-600 hover:bg-red-500 text-white text-[0.7rem] font-bold py-2.5 rounded-lg active:scale-95 uppercase">Cerrada</button>
                          <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); reportarEstatus(bomba.id, 'Solo Gasoil'); }} disabled={cargandoReporte} className="flex-1 bg-orange-500 hover:bg-orange-400 text-white text-[0.7rem] font-bold py-2.5 rounded-lg active:scale-95 uppercase">Gasoil</button>
                        </div>
                        <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); confirmarBomba(bomba); }} disabled={cargandoReporte} className="w-full rounded-lg border border-[#84cc16]/40 bg-[#84cc16]/10 py-2.5 text-[0.7rem] font-bold text-lime-700 active:scale-95 dark:text-lime-300">👍 Confirmar que sigue igual</button>
                      </div>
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
          onClick={() => setMostrarBujia(!mostrarBujia)}
          className={`absolute bottom-28 left-6 z-[2000] p-4 rounded-full shadow-lg transition-transform hover:scale-105 active:scale-95 flex items-center justify-center ${mostrarBujia ? 'bg-neutral-800 border-2 border-neutral-600' : 'bg-gradient-to-r from-lime-400 to-lime-600 shadow-[0_0_20px_rgba(132,204,22,0.5)]'}`}
        >
          {mostrarBujia ? (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          ) : (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="2.5"><path d="M12 2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h0a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"></path><path d="M4 8h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z"></path><line x1="8" y1="12" x2="8" y2="12"></line><line x1="16" y1="12" x2="16" y2="12"></line><path d="M10 16h4"></path></svg>
          )}
        </button>
      )}

      {/* CUADRO DE DIÁLOGO DE BUJÍA (RESUMEN) */}
      {mostrarBujia && !modoAgregar && (
        <div className="absolute bottom-28 left-[4.5rem] ml-2 right-6 z-[2000] bg-neutral-900/95 border border-lime-500/50 backdrop-blur-md rounded-2xl rounded-bl-none p-4 shadow-2xl animate-in fade-in zoom-in duration-200">
          <div className="flex gap-3">
             <div className="w-10 h-10 rounded-full bg-lime-500/20 border border-lime-500 flex items-center justify-center flex-shrink-0">
               <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#84cc16" strokeWidth="2"><path d="M12 2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h0a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"></path><path d="M4 8h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z"></path><path d="M10 16h4"></path></svg>
             </div>
             <div>
               <h3 className="text-lime-400 font-black text-sm uppercase tracking-wide mb-1">BujÍA dice:</h3>
               <p className="text-sm text-neutral-200 font-medium leading-tight">
                 {mensajeBujia()}
               </p>
             </div>
          </div>
        </div>
      )}

      {modoAgregar && !mostrarFormNuevo && (
        <div className="absolute bottom-28 left-0 right-0 z-[2000] px-6">
          <button onClick={() => setMostrarFormNuevo(true)} className="w-full bg-[#84cc16] text-black font-extrabold text-lg py-4 rounded-2xl shadow-[0_0_20px_rgba(132,204,22,0.4)] active:scale-95">¡Agregar aquí!</button>
        </div>
      )}

      {mostrarFormNuevo && (
        <div className="absolute inset-0 z-[3000] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-700 w-full max-w-sm rounded-2xl p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-white mb-4">Nueva Estación</h2>
            <div className="mb-4">
              <label className="text-xs text-neutral-400 font-bold uppercase mb-1 block">Nombre</label>
              <input type="text" value={nuevaBombaNombre} onChange={(e) => setNuevaBombaNombre(e.target.value)} className="w-full bg-neutral-950 border border-neutral-700 rounded-xl p-3 text-white focus:border-[#84cc16] focus:outline-none" placeholder="Ej. Bomba Los Cedros"/>
            </div>
            <div className="mb-4">
              <label className="text-xs text-neutral-400 font-bold uppercase mb-2 block">Tipo de Bomba</label>
              <div className="flex gap-2">
                <button onClick={() => setNuevaBombaTipo('Dólares')} className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${nuevaBombaTipo === 'Dólares' ? 'bg-blue-600 text-white' : 'bg-neutral-800 text-neutral-400'}`}>💵 Dólares</button>
                <button onClick={() => setNuevaBombaTipo('Subsidiada')} className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${nuevaBombaTipo === 'Subsidiada' ? 'bg-purple-600 text-white' : 'bg-neutral-800 text-neutral-400'}`}>🇻🇪 Subsidiada</button>
              </div>
            </div>
            <div className="mb-6">
              <label className="text-xs text-neutral-400 font-bold uppercase mb-2 block">Estatus Actual</label>
              <div className="flex gap-2">
                <button onClick={() => setNuevaBombaEstatus('Surtiendo')} className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${nuevaBombaEstatus === 'Surtiendo' ? 'bg-green-600 text-white border-2 border-green-400' : 'bg-neutral-800 text-neutral-400'}`}>Surtiendo</button>
                <button onClick={() => setNuevaBombaEstatus('Cerrada')} className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${nuevaBombaEstatus === 'Cerrada' ? 'bg-red-600 text-white border-2 border-red-400' : 'bg-neutral-800 text-neutral-400'}`}>Cerrada</button>
                <button onClick={() => setNuevaBombaEstatus('Solo Gasoil')} className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${nuevaBombaEstatus === 'Solo Gasoil' ? 'bg-orange-500 text-white border-2 border-orange-300' : 'bg-neutral-800 text-neutral-400'}`}>Gasoil</button>
              </div>
            </div>
            <div className="mb-4">
              <label className="text-xs text-neutral-400 font-bold uppercase mb-2 block">Nivel de cola</label>
              <div className="flex gap-2">
                {NIVELES_COLA.map((nivel) => (
                  <button key={nivel} onClick={() => setNuevaBombaCola(nivel)} className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${nuevaBombaCola === nivel ? colorCola(nivel) : 'bg-neutral-800 text-neutral-400'}`}>{nivel}</button>
                ))}
              </div>
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={() => setMostrarFormNuevo(false)} className="flex-1 bg-neutral-800 text-white py-3 rounded-xl font-bold active:scale-95">Cancelar</button>
              <button onClick={guardarNuevaBomba} disabled={cargandoReporte} className="flex-1 bg-[#84cc16] text-black py-3 rounded-xl font-bold active:scale-95">{cargandoReporte ? 'Guardando...' : 'Guardar'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}