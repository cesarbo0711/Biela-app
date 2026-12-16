import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, Popup, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import {
  AlertTriangle,
  BadgeCheck,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  DollarSign,
  Droplet,
  Fuel,
  Globe,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  Route,
  Search as SearchIcon,
  Sparkles,
  ThumbsUp,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../supabase'; 
import { MapSkeleton } from '../components/BielaSkeletons.jsx';
import { Search } from '../components/Search.jsx';
import {
  OFFLINE_SYNC_EVENT,
  enqueueOfflineMutation,
  esErrorDeRed,
  getLocalCache,
  saveLocalCache,
} from '../utils/offlineStore';

const defaultCenter = [9.9115, -67.3538];
const FRESCURA_MINUTOS = 210;
const RADIO_VERIFICACION_M = 450;
const NIVELES_COLA = ['Sin cola', 'Cola corta', 'Cola larga'];
const CHIPS_LITROS = [3, 5, 8, 10, 12];
const RADIO_RUTA_M = 1500;
const RADIO_CLUSTER_PX = 54;
const TASA_BCV_LOCAL = 'biela_tasa_bcv';

function MapCenterTracker({ onCenterChange }) {
  const map = useMapEvents({
    moveend: () => onCenterChange(map.getCenter()),
  });
  return null;
}

function MapViewportTracker({ onZoomChange }) {
  const map = useMapEvents({
    zoomend: () => onZoomChange(map.getZoom()),
  });

  useEffect(() => {
    onZoomChange(map.getZoom());
  }, [map, onZoomChange]);

  return null;
}

function MapResizeSync() {
  const map = useMap();

  useEffect(() => {
    const invalidar = () => map.invalidateSize({ pan: false });
    const contenedor = map.getContainer();
    const padre = contenedor?.parentElement;
    const observer = typeof ResizeObserver !== 'undefined' && padre
      ? new ResizeObserver(invalidar)
      : null;

    observer?.observe(padre);
    const temporizador = window.setTimeout(invalidar, 180);
    window.addEventListener('orientationchange', invalidar);

    return () => {
      window.clearTimeout(temporizador);
      window.removeEventListener('orientationchange', invalidar);
      observer?.disconnect();
    };
  }, [map]);

  return null;
}

function MapInteraccionTracker({ interaccionRef }) {
  const listoRef = useRef(false);

  useEffect(() => {
    const temporizador = window.setTimeout(() => { listoRef.current = true; }, 700);
    return () => window.clearTimeout(temporizador);
  }, []);

  useMapEvents({
    dragstart: () => {
      if (listoRef.current) interaccionRef.current = true;
    },
    zoomstart: () => {
      if (listoRef.current) interaccionRef.current = true;
    },
  });

  return null;
}

function MapEncuadreInicial({ estaciones, interaccionRef }) {
  const map = useMap();
  const encuadreHechoRef = useRef(false);

  useEffect(() => {
    if (encuadreHechoRef.current || interaccionRef.current || !estaciones.length) return;

    const puntos = estaciones
      .map((estacion) => [Number(estacion.latitud), Number(estacion.longitud)])
      .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));

    if (!puntos.length) return;

    encuadreHechoRef.current = true;

    const encuadrar = () => {
      map.invalidateSize({ pan: false });

      if (puntos.length === 1) {
        map.setView(puntos[0], 13, { animate: false });
        return;
      }

      map.fitBounds(L.latLngBounds(puntos), {
        paddingTopLeft: [24, 150],
        paddingBottomRight: [24, 190],
        maxZoom: 13,
        animate: false,
      });
    };

    const temporizador = window.setTimeout(encuadrar, 140);
    return () => window.clearTimeout(temporizador);
  }, [estaciones, interaccionRef, map]);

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

function formatearBolivares(valor) {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(valor);
}

function formatearDistancia(metros) {
  if (!Number.isFinite(metros)) return '—';
  if (metros < 1000) return `${Math.round(metros)} m`;
  return `${new Intl.NumberFormat('es-VE', { maximumFractionDigits: 1 }).format(metros / 1000)} km`;
}

function normalizarTexto(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function colorCola(nivel) {
  if (nivel === 'Sin cola') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300';
  if (nivel === 'Cola corta') return 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300';
  return 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300';
}

function colorEstadoBadge(estado) {
  if (estado === 'Surtiendo') return 'border-lime-500/30 bg-lime-500/10 text-lime-600 dark:text-lime-300';
  if (estado === 'Cerrada') return 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300';
  if (estado === 'Solo Gasoil') return 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300';
  return 'border-[var(--border-color)] text-[var(--text-muted)]';
}

function distanciaPuntoASegmentoMetros(lat, lng, lat1, lng1, lat2, lng2) {
  const factorLat = 111320;
  const factorLng = 111320 * Math.cos(((lat1 + lat2 + lat) / 3) * (Math.PI / 180));
  const ax = (lng1 - lng) * factorLng;
  const ay = (lat1 - lat) * factorLat;
  const bx = (lng2 - lng) * factorLng;
  const by = (lat2 - lat) * factorLat;
  const dx = bx - ax;
  const dy = by - ay;
  const longitudSegmento = dx * dx + dy * dy;
  if (longitudSegmento === 0) return Math.hypot(ax, ay);
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / longitudSegmento));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

function distanciaMinimaARuta(estacion, ruta) {
  if (!ruta.length) return Infinity;
  const lat = Number(estacion.latitud);
  const lng = Number(estacion.longitud);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return Infinity;

  let minima = Infinity;
  for (let i = 1; i < ruta.length; i += 1) {
    const [lat1, lng1] = ruta[i - 1];
    const [lat2, lng2] = ruta[i];
    minima = Math.min(minima, distanciaPuntoASegmentoMetros(lat, lng, lat1, lng1, lat2, lng2));
    if (minima <= RADIO_RUTA_M) return minima;
  }
  return minima;
}

function agruparEstaciones(estaciones, zoom) {
  if (zoom > 13) {
    return estaciones.map((estacion) => ({
      tipo: 'estacion',
      key: `estacion-${estacion.id}`,
      estacion,
    }));
  }

  const puntos = estaciones.map((estacion) => ({
    estacion,
    punto: L.CRS.EPSG3857.latLngToPoint(
      L.latLng(Number(estacion.latitud), Number(estacion.longitud)),
      zoom,
    ),
  }));
  const visitados = new Set();
  const elementos = [];

  puntos.forEach((punto, indice) => {
    if (visitados.has(indice)) return;

    const pendientes = [indice];
    const grupo = [];
    visitados.add(indice);

    while (pendientes.length) {
      const actual = pendientes.pop();
      grupo.push(actual);

      puntos.forEach((candidato, candidatoIndice) => {
        if (visitados.has(candidatoIndice)) return;
        if (puntos[actual].punto.distanceTo(candidato.punto) <= RADIO_CLUSTER_PX) {
          visitados.add(candidatoIndice);
          pendientes.push(candidatoIndice);
        }
      });
    }

    if (grupo.length === 1) {
      const estacion = puntos[grupo[0]].estacion;
      elementos.push({ tipo: 'estacion', key: `estacion-${estacion.id}`, estacion });
      return;
    }

    const integrantes = grupo.map((posicion) => puntos[posicion].estacion);
    const lat = integrantes.reduce((total, estacion) => total + Number(estacion.latitud), 0) / integrantes.length;
    const lng = integrantes.reduce((total, estacion) => total + Number(estacion.longitud), 0) / integrantes.length;
    elementos.push({
      tipo: 'cluster',
      key: `cluster-${integrantes.map((estacion) => estacion.id).sort().join('-')}`,
      lat,
      lng,
      total: integrantes.length,
    });
  });

  return elementos;
}

function crearIconoCluster(total) {
  return L.divIcon({
    className: 'biela-cluster-icon',
    html: `
      <div class="biela-cluster-pin" style="width:44px;height:44px;background:#0f172a;border:3px solid #ffffff;box-shadow:0 0 0 6px rgba(15, 23, 42, 0.28);color:#ffffff;font-weight:800;">
        ${total}
      </div>
    `,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
}

const iconoUsuario = L.divIcon({
  className: 'biela-user-icon',
  html: `
    <div class="biela-user-marker" aria-hidden="true">
      <span class="biela-user-marker__ring"></span>
      <span class="biela-user-marker__dot"></span>
    </div>
  `,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const iconoDestino = L.divIcon({
  className: 'biela-destination-icon',
  html: '<div class="biela-destination-pin"></div>',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

function estadoTheme(estado) {
  if (estado === 'Surtiendo') return { texto: 'text-lime-600 dark:text-lime-300', punto: '#84cc16' };
  if (estado === 'Cerrada') return { texto: 'text-red-600 dark:text-red-400', punto: '#ef4444' };
  if (estado === 'Solo Gasoil') return { texto: 'text-amber-600 dark:text-amber-400', punto: '#f59e0b' };
  return { texto: 'text-zinc-500 dark:text-zinc-400', punto: '#6b7280' };
}

export default function MapaGasolina() {
  const mapRef = useRef(null);
  const marcadoresRef = useRef(new Map());
  const interaccionMapaRef = useRef(false);
  
  const [estacionesFull, setEstacionesFull] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [usuarioActual, setUsuarioActual] = useState(null);
  const [cargandoReporte, setCargandoReporte] = useState(false);
  
  const [filtroActivo, setFiltroActivo] = useState('Todas'); 
  const [modoAgregar, setModoAgregar] = useState(false);
  const [busquedaMapa, setBusquedaMapa] = useState('');
  const [anchoVentana, setAnchoVentana] = useState(
    () => (typeof window === 'undefined' ? 1024 : window.innerWidth),
  );
  const [centroActual, setCentroActual] = useState({ lat: defaultCenter[0], lng: defaultCenter[1] });
  const [mostrarFormNuevo, setMostrarFormNuevo] = useState(false);
  const [nuevaBombaNombre, setNuevaBombaNombre] = useState('');
  const [nuevaBombaEstatus, setNuevaBombaEstatus] = useState('Surtiendo');
  const [nuevaBombaTipo, setNuevaBombaTipo] = useState('Dólares'); 
  const [nuevaBombaCola, setNuevaBombaCola] = useState('Sin cola');
  const [colaReporte, setColaReporte] = useState('Sin cola');
  
  // ESTADO PARA MOSTRAR/OCULTAR EL RESUMEN DE LA IA
  const [mostrarBujia, setMostrarBujia] = useState(false);

  // CALCULADORA DE LITROS
  const [mostrarCalculadora, setMostrarCalculadora] = useState(false);
  const [tasaDolar, setTasaDolar] = useState(() => {
    const guardada = Number(localStorage.getItem(TASA_BCV_LOCAL));
    return Number.isFinite(guardada) && guardada > 0 ? guardada : null;
  });
  const [cargandoTasa, setCargandoTasa] = useState(false);
  const [errorTasa, setErrorTasa] = useState('');
  const [litros, setLitros] = useState('5');
  const [precioLitro, setPrecioLitro] = useState('0.50');

  // UBICACIÓN Y BOMBAS CERCANAS
  const [ubicacionPiloto, setUbicacionPiloto] = useState(null);
  const [estadoUbicacion, setEstadoUbicacion] = useState('cargando');
  const [mostrarCercanas, setMostrarCercanas] = useState(true);
  const [zoom, setZoom] = useState(13);

  // PLANIFICADOR DE RUTA
  const [mostrarRuta, setMostrarRuta] = useState(false);
  const [consultaRuta, setConsultaRuta] = useState('');
  const [sugerenciasRuta, setSugerenciasRuta] = useState([]);
  const [buscandoDestino, setBuscandoDestino] = useState(false);
  const [destinoRuta, setDestinoRuta] = useState(null);
  const [rutaCoords, setRutaCoords] = useState([]);
  const [rutaInfo, setRutaInfo] = useState(null);
  const [cargandoRuta, setCargandoRuta] = useState(false);
  const [errorRuta, setErrorRuta] = useState('');

  const litrosNumero = Math.max(0, Number(String(litros).replace(',', '.')) || 0);
  const precioNumero = Math.max(0, Number(String(precioLitro).replace(',', '.')) || 0);
  const totalDolares = litrosNumero * precioNumero;
  const totalBolivares = tasaDolar ? totalDolares * tasaDolar : null;
  const mensajeRuta = errorRuta || (destinoRuta && !ubicacionPiloto
    ? 'Necesitamos tu ubicación para trazar la ruta.'
    : '');
  const busquedaNormalizada = normalizarTexto(busquedaMapa);
  const anchoBuscador = Math.max(140, Math.min(300, anchoVentana - 128));

  useEffect(() => {
    const actualizarAncho = () => setAnchoVentana(window.innerWidth);
    window.addEventListener('resize', actualizarAncho);
    return () => window.removeEventListener('resize', actualizarAncho);
  }, []);

  const verificarUsuario = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    setUsuarioActual(session?.user || null);
  }, []);

  const cargarEstaciones = useCallback(async () => {
    setCargando(true);
    try {
      const cache = await getLocalCache('estaciones_servicio', []);
      if (Array.isArray(cache) && cache.length > 0) {
        const estacionesValidas = cache.filter((estacion) => estacion.latitud != null && estacion.longitud != null);
        setEstacionesFull(estacionesValidas);
        setCargando(false);
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setCargando(false);
        return;
      }

      const { data, error } = await supabase.from('estaciones_servicio').select('*');
      if (error) throw error;

      const estacionesValidas = (data || []).filter((estacion) => estacion.latitud != null && estacion.longitud != null);
      setEstacionesFull(estacionesValidas);
      await saveLocalCache('estaciones_servicio', estacionesValidas);
    } catch (error) {
      console.error('Error Supabase:', error?.message || error);
    } finally {
      setCargando(false);
    }
  }, []);

  const cargarTasaDolar = useCallback(async () => {
    setCargandoTasa(true);
    setErrorTasa('');
    try {
      const respuesta = await fetch('https://ve.dolarapi.com/v1/dolares/oficial');
      if (!respuesta.ok) throw new Error('No se pudo consultar la tasa');
      const datos = await respuesta.json();
      const valor = Number(datos?.promedio ?? datos?.venta ?? datos?.compra);
      if (!Number.isFinite(valor) || valor <= 0) throw new Error('Tasa inválida');
      setTasaDolar(valor);
      localStorage.setItem(TASA_BCV_LOCAL, String(valor));
    } catch (error) {
      if (error.name !== 'AbortError') {
        const respaldo = Number(localStorage.getItem(TASA_BCV_LOCAL));
        setErrorTasa(respaldo > 0 ? 'Sin conexión: usando la última tasa guardada.' : 'No pudimos obtener la tasa oficial.');
      }
    } finally {
      setCargandoTasa(false);
    }
  }, []);

  const solicitarUbicacionPiloto = useCallback(async () => {
    setEstadoUbicacion('cargando');
    const ubicacion = await obtenerUbicacion();
    setUbicacionPiloto(ubicacion);
    setEstadoUbicacion(ubicacion ? 'lista' : 'error');
    return ubicacion;
  }, []);

  useEffect(() => {
    const temporizador = window.setTimeout(() => {
      verificarUsuario();
      cargarEstaciones();
    }, 0);
    const recargar = () => cargarEstaciones();
    window.addEventListener(OFFLINE_SYNC_EVENT, recargar);
    window.addEventListener('online', recargar);
    return () => {
      window.clearTimeout(temporizador);
      window.removeEventListener(OFFLINE_SYNC_EVENT, recargar);
      window.removeEventListener('online', recargar);
    };
  }, [verificarUsuario, cargarEstaciones]);

  useEffect(() => {
    let activo = true;
    obtenerUbicacion().then((ubicacion) => {
      if (!activo) return;
      setUbicacionPiloto(ubicacion);
      setEstadoUbicacion(ubicacion ? 'lista' : 'error');
    });
    return () => {
      activo = false;
    };
  }, []);

  useEffect(() => {
    const temporizador = window.setTimeout(cargarTasaDolar, 0);
    return () => window.clearTimeout(temporizador);
  }, [cargarTasaDolar]);

  const estaciones = useMemo(() => {
    if (filtroActivo === 'Surtiendo') return estacionesFull.filter(b => b.estado_actual === 'Surtiendo');
    if (filtroActivo === 'Dólares') return estacionesFull.filter(b => b.tipo === 'Dólares');
    if (filtroActivo === 'Subsidiada') return estacionesFull.filter(b => b.tipo === 'Subsidiada');
    if (filtroActivo === 'Gasoil') return estacionesFull.filter(b => b.estado_actual === 'Solo Gasoil');
    return estacionesFull;
  }, [filtroActivo, estacionesFull]);

  const estacionesEnRuta = useMemo(() => {
    if (rutaCoords.length < 2) return [];
    return estaciones.filter((estacion) => distanciaMinimaARuta(estacion, rutaCoords) <= RADIO_RUTA_M);
  }, [estaciones, rutaCoords]);

  const idsEnRuta = useMemo(
    () => new Set(estacionesEnRuta.map((estacion) => estacion.id)),
    [estacionesEnRuta],
  );

  const estacionesVisibles = useMemo(() => {
    const base = rutaCoords.length < 2
      ? estaciones
      : estaciones.filter((estacion) => idsEnRuta.has(estacion.id));

    if (!busquedaNormalizada) return base;

    return base.filter((estacion) => normalizarTexto([
      estacion.nombre,
      estacion.zona,
      estacion.direccion,
      estacion.referencia,
    ].join(' ')).includes(busquedaNormalizada));
  }, [estaciones, idsEnRuta, rutaCoords.length, busquedaNormalizada]);

  const resultadosBusqueda = useMemo(
    () => (busquedaNormalizada.length >= 2 ? estacionesVisibles.slice(0, 6) : []),
    [busquedaNormalizada, estacionesVisibles],
  );

  const cercanas = useMemo(() => {
    if (!ubicacionPiloto) return [];
    return estacionesVisibles
      .map((estacion) => ({
        ...estacion,
        distancia: distanciaHaversine(
          ubicacionPiloto.lat,
          ubicacionPiloto.lng,
          Number(estacion.latitud),
          Number(estacion.longitud),
        ),
      }))
      .filter((estacion) => Number.isFinite(estacion.distancia))
      .sort((a, b) => a.distancia - b.distancia)
      .slice(0, 3);
  }, [estacionesVisibles, ubicacionPiloto]);

  const bombasSurtiendoEnRuta = useMemo(
    () => estacionesEnRuta.filter((estacion) => estacion.estado_actual === 'Surtiendo' && !esReporteCaducado(estacion)).length,
    [estacionesEnRuta],
  );

  const elementosMapa = useMemo(
    () => agruparEstaciones(estacionesVisibles, zoom),
    [estacionesVisibles, zoom],
  );

  useEffect(() => {
    if (!mostrarRuta) return undefined;

    const consulta = consultaRuta.trim();
    if (destinoRuta || consulta.length < 3) return undefined;

    const controller = new AbortController();
    const temporizador = window.setTimeout(async () => {
      setBuscandoDestino(true);
      setErrorRuta('');
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=ve&limit=4&q=${encodeURIComponent(consulta)}`;
        const respuesta = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!respuesta.ok) throw new Error('No se pudo buscar el destino');
        const datos = await respuesta.json();
        setSugerenciasRuta(Array.isArray(datos) ? datos.slice(0, 4) : []);
      } catch (error) {
        if (error.name !== 'AbortError') {
          setSugerenciasRuta([]);
          setErrorRuta('No pudimos buscar ese destino. Intenta con otra referencia.');
        }
      } finally {
        if (!controller.signal.aborted) setBuscandoDestino(false);
      }
    }, 450);

    return () => {
      controller.abort();
      window.clearTimeout(temporizador);
    };
  }, [consultaRuta, destinoRuta, mostrarRuta]);

  useEffect(() => {
    if (!destinoRuta || !ubicacionPiloto) return undefined;

    const controller = new AbortController();
    let activo = true;

    const url = `https://router.project-osrm.org/route/v1/driving/${ubicacionPiloto.lng},${ubicacionPiloto.lat};${destinoRuta.lng},${destinoRuta.lat}?overview=full&geometries=geojson`;
    const temporizador = window.setTimeout(async () => {
      setCargandoRuta(true);
      setErrorRuta('');
      try {
        const respuesta = await fetch(url, { signal: controller.signal });
        if (!respuesta.ok) throw new Error('No se pudo trazar la ruta');
        const datos = await respuesta.json();
        const ruta = datos?.routes?.[0];
        if (!ruta?.geometry?.coordinates?.length) throw new Error('Ruta vacía');
        const coordenadas = ruta.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
        if (!activo) return;
        setRutaCoords(coordenadas);
        setRutaInfo({ distancia: ruta.distance, duracion: ruta.duration });
      } catch (error) {
        if (!activo || error.name === 'AbortError') return;
        setRutaCoords([]);
        setRutaInfo(null);
        setErrorRuta('No pudimos trazar la ruta hasta ese destino.');
      } finally {
        if (activo) setCargandoRuta(false);
      }
    }, 0);

    return () => {
      activo = false;
      controller.abort();
      window.clearTimeout(temporizador);
    };
  }, [destinoRuta, ubicacionPiloto]);

  useEffect(() => {
    if (rutaCoords.length > 1 && mapRef.current) {
      mapRef.current.fitBounds(L.latLngBounds(rutaCoords), { padding: [36, 36], maxZoom: 15 });
    }
  }, [rutaCoords]);

  const reportarEstatus = async (estacionId, nuevoEstado) => {
    if (!usuarioActual) return alert('Debes iniciar sesión para reportar');
    setCargandoReporte(true);
    const bomba = estacionesFull.find((item) => item.id === estacionId);
    const ubicacion = await obtenerUbicacion();
    const verificado = verificarProximidad(ubicacion, bomba?.latitud, bomba?.longitud);
    const mismoEstado = bomba?.estado_actual === nuevoEstado;
    const confirmaciones = mismoEstado ? Math.max(1, Number(bomba?.confirmaciones || 1) + 1) : 1;
    const payload = {
      estado_actual: nuevoEstado,
      nivel_cola: colaReporte,
      confirmaciones,
      verificado_gps: verificado,
      ultima_actualizacion: new Date().toISOString(),
    };
    const sinConexion = typeof navigator !== 'undefined' && navigator.onLine === false;
    let error = null;

    if (!sinConexion) {
      const respuesta = await supabase.from('estaciones_servicio')
        .update(payload)
        .eq('id', estacionId);
      error = respuesta.error;
    }

    if (error && !esErrorDeRed(error)) {
      setCargandoReporte(false);
      alert('Error reportando: ' + error.message);
      return;
    }

    if (sinConexion || error) {
      await enqueueOfflineMutation({
        table: 'estaciones_servicio',
        action: 'update',
        payload,
        matchFilter: { id: estacionId },
      });
      const estacionesActualizadas = estacionesFull.map((estacion) => (
        estacion.id === estacionId ? { ...estacion, ...payload } : estacion
      ));
      setEstacionesFull(estacionesActualizadas);
      await saveLocalCache('estaciones_servicio', estacionesActualizadas);
      setCargandoReporte(false);
      alert('Guardado localmente. Se sincronizará al recuperar señal.');
      return;
    }

    setCargandoReporte(false);
    alert(`Reporte exitoso. Marcada como: ${nuevoEstado}`);
    cargarEstaciones();
  };

  const confirmarBomba = async (bomba) => {
    if (!usuarioActual) return alert('Debes iniciar sesión para confirmar');
    setCargandoReporte(true);
    const ubicacion = await obtenerUbicacion();
    const verificado = verificarProximidad(ubicacion, bomba.latitud, bomba.longitud);
    const payload = {
      confirmaciones: Math.max(1, Number(bomba.confirmaciones || 1) + 1),
      verificado_gps: verificado,
      ultima_actualizacion: new Date().toISOString(),
    };
    const sinConexion = typeof navigator !== 'undefined' && navigator.onLine === false;
    let error = null;

    if (!sinConexion) {
      const respuesta = await supabase.from('estaciones_servicio')
        .update(payload)
        .eq('id', bomba.id);
      error = respuesta.error;
    }

    if (error && !esErrorDeRed(error)) {
      setCargandoReporte(false);
      alert('Error confirmando: ' + error.message);
      return;
    }

    if (sinConexion || error) {
      await enqueueOfflineMutation({
        table: 'estaciones_servicio',
        action: 'update',
        payload,
        matchFilter: { id: bomba.id },
      });
      const estacionesActualizadas = estacionesFull.map((estacion) => (
        estacion.id === bomba.id ? { ...estacion, ...payload } : estacion
      ));
      setEstacionesFull(estacionesActualizadas);
      await saveLocalCache('estaciones_servicio', estacionesActualizadas);
      setCargandoReporte(false);
      alert('Guardado localmente. Se sincronizará al recuperar señal.');
      return;
    }

    setCargandoReporte(false);
    alert('Gracias. Confirmaste que la bomba sigue igual.');
    cargarEstaciones();
  };

  const guardarNuevaBomba = async () => {
    if (!usuarioActual) return alert('Debes iniciar sesión para agregar bombas');
    if (!nuevaBombaNombre.trim()) return alert('Ponle un nombre a la bomba');
    setCargandoReporte(true);
    const ubicacion = await obtenerUbicacion();
    const verificado = verificarProximidad(ubicacion, centroActual.lat, centroActual.lng);
    const payload = {
      id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      nombre: nuevaBombaNombre,
      latitud: centroActual.lat,
      longitud: centroActual.lng,
      estado_actual: nuevaBombaEstatus,
      tipo: nuevaBombaTipo,
      nivel_cola: nuevaBombaCola,
      confirmaciones: 1,
      verificado_gps: verificado,
      ultima_actualizacion: new Date().toISOString(),
      reportado_por: usuarioActual.id,
    };
    const sinConexion = typeof navigator !== 'undefined' && navigator.onLine === false;
    let error = null;

    if (!sinConexion) {
      const respuesta = await supabase.from('estaciones_servicio').insert(payload);
      error = respuesta.error;
    }

    if (error && !esErrorDeRed(error)) {
      setCargandoReporte(false);
      alert('Error guardando la bomba: ' + error.message);
      return;
    }

    if (sinConexion || error) {
      await enqueueOfflineMutation({
        table: 'estaciones_servicio',
        action: 'insert',
        payload,
      });
      const estacionesActualizadas = [...estacionesFull, payload];
      setEstacionesFull(estacionesActualizadas);
      await saveLocalCache('estaciones_servicio', estacionesActualizadas);
      setCargandoReporte(false);
      alert('Guardado localmente. Se sincronizará al recuperar señal.');
      setMostrarFormNuevo(false);
      setModoAgregar(false);
      setNuevaBombaNombre('');
      setNuevaBombaCola('Sin cola');
      return;
    }

    setCargandoReporte(false);
    alert('Bomba agregada con éxito al mapa.');
    setMostrarFormNuevo(false);
    setModoAgregar(false);
    setNuevaBombaNombre('');
    setNuevaBombaCola('Sin cola');
    cargarEstaciones();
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

  const crearIconoPorEstado = (estado, { destacada = false, atenuada = false } = {}) => {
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
      <div class="biela-pin relative flex items-center justify-center w-[44px] h-[44px] ${destacada ? 'biela-pin--destacada' : ''} ${atenuada ? 'biela-pin--atenuada' : ''}">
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

  const centrarEnPiloto = async () => {
    const ubicacion = ubicacionPiloto || await solicitarUbicacionPiloto();
    if (!ubicacion || !mapRef.current) return;
    mapRef.current.flyTo(
      [ubicacion.lat, ubicacion.lng],
      Math.max(mapRef.current.getZoom(), 15),
      { duration: 0.8 },
    );
  };

  const enfocarEstacion = (bomba) => {
    if (!mapRef.current) return;
    const lat = Number(bomba.latitud);
    const lng = Number(bomba.longitud);
    mapRef.current.flyTo([lat, lng], Math.max(mapRef.current.getZoom(), 15), { duration: 0.8 });
    window.setTimeout(() => {
      marcadoresRef.current.get(bomba.id)?.openPopup();
    }, 1000);
  };

  const limpiarRuta = () => {
    setDestinoRuta(null);
    setConsultaRuta('');
    setSugerenciasRuta([]);
    setRutaCoords([]);
    setRutaInfo(null);
    setErrorRuta('');
    setBuscandoDestino(false);
    setCargandoRuta(false);
  };

  const seleccionarDestino = (sugerencia) => {
    const lat = Number(sugerencia.lat);
    const lng = Number(sugerencia.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    setConsultaRuta(sugerencia.display_name || 'Destino');
    setDestinoRuta({ lat, lng, nombre: sugerencia.display_name || 'Destino' });
    setSugerenciasRuta([]);
    setErrorRuta('');
    setBuscandoDestino(false);
  };

  const alternarModoAgregar = () => {
    if (!modoAgregar) {
      setMostrarCalculadora(false);
      setMostrarRuta(false);
      setMostrarCercanas(false);
    } else {
      setMostrarCercanas(true);
    }
    setModoAgregar(!modoAgregar);
  };

  return (
    <div
      className="biela-fade-in relative h-[100dvh] min-h-0 w-full overflow-hidden bg-[var(--bg-base)] text-[var(--text-main)]"
      style={{
        '--map-hud-top': 'calc(env(safe-area-inset-top, 0px) + 0.75rem)',
        '--map-hud-row2': 'calc(env(safe-area-inset-top, 0px) + 4.25rem)',
        '--map-hud-panels': 'calc(env(safe-area-inset-top, 0px) + 7rem)',
      }}
    >
      <div className="absolute inset-x-3 top-[var(--map-hud-top)] z-[1000] flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <Search
            value={busquedaMapa}
            onChange={setBusquedaMapa}
            onClear={() => setBusquedaMapa('')}
            width={anchoBuscador}
          />
        </div>

        {!modoAgregar && (
          <button
            type="button"
            onClick={centrarEnPiloto}
            aria-label="Centrar en mi ubicación"
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border shadow-lg backdrop-blur-xl transition-colors ${
              ubicacionPiloto
                ? 'border-lime-500/40 bg-[var(--bg-surface)]/90 text-lime-600 dark:text-lime-300'
                : 'border-[var(--border-color)] bg-[var(--bg-surface)]/85 text-[var(--text-muted)]'
            }`}
          >
            {estadoUbicacion === 'cargando'
              ? <Loader2 size={18} className="animate-spin" />
              : <Crosshair size={18} strokeWidth={1.75} />}
          </button>
        )}

        <button
          type="button"
          onClick={alternarModoAgregar}
          aria-label={modoAgregar ? 'Cancelar agregar bomba' : 'Agregar bomba'}
          className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border shadow-lg backdrop-blur-xl transition-colors ${modoAgregar ? 'border-red-500/40 bg-red-500/10 text-red-500' : 'border-transparent bg-lime-500 text-black'}`}
        >
          {modoAgregar ? <X size={18} strokeWidth={1.75} /> : <Plus size={20} strokeWidth={1.75} />}
        </button>
      </div>

        {!modoAgregar && (
          <div className="absolute inset-x-3 top-[var(--map-hud-row2)] z-[1000] flex items-center gap-2">
            <div className="min-w-0 flex-1 overflow-x-auto pb-1 scrollbar-hide">
              <div className="flex w-max gap-2">
                {[
                  { id: 'Todas', label: 'Todas', Icono: Globe },
                  { id: 'Surtiendo', label: 'Surtiendo', Icono: CheckCircle2 },
                  { id: 'Dólares', label: 'Dólares', Icono: DollarSign },
                  { id: 'Subsidiada', label: 'Subsidiada', Icono: Fuel },
                  { id: 'Gasoil', label: 'Gasoil', Icono: Droplet },
                ].map(({ id, label, Icono }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFiltroActivo(id)}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold whitespace-nowrap transition-colors ${
                      filtroActivo === id
                        ? 'border-transparent bg-lime-500 text-black'
                        : 'border-[var(--border-color)] bg-[var(--bg-surface)]/85 text-[var(--text-muted)]'
                    }`}
                  >
                    <Icono size={13} /> {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMostrarCalculadora((visible) => !visible);
                  setMostrarRuta(false);
                  setBuscandoDestino(false);
                  setSugerenciasRuta([]);
                }}
                aria-label="Abrir calculadora de litros"
                aria-expanded={mostrarCalculadora}
                className={`grid h-9 w-9 place-items-center rounded-full border shadow-lg backdrop-blur-xl transition-colors ${mostrarCalculadora
                  ? 'border-lime-500/40 bg-lime-500/10 text-lime-600 dark:text-lime-300'
                  : 'border-[var(--border-color)] bg-[var(--bg-surface)]/85 text-[var(--text-muted)]'
                }`}
              >
                <Calculator size={16} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setMostrarRuta((visible) => !visible);
                  setMostrarCalculadora(false);
                  setBuscandoDestino(false);
                  setSugerenciasRuta([]);
                }}
                aria-label="Abrir planificador de ruta"
                aria-expanded={mostrarRuta}
                className={`grid h-9 w-9 place-items-center rounded-full border shadow-lg backdrop-blur-xl transition-colors ${mostrarRuta
                  ? 'border-lime-500/40 bg-lime-500/10 text-lime-600 dark:text-lime-300'
                  : 'border-[var(--border-color)] bg-[var(--bg-surface)]/85 text-[var(--text-muted)]'
                }`}
              >
                <Route size={16} strokeWidth={1.75} />
              </button>
            </div>
          </div>
        )}

        {busquedaNormalizada.length >= 2 && (
          <div className="absolute inset-x-3 top-[var(--map-hud-panels)] z-[1200] overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)]/95 shadow-2xl backdrop-blur-xl">
            {resultadosBusqueda.length > 0 ? (
              <div className="max-h-[42dvh] overflow-y-auto">
                {resultadosBusqueda.map((bomba, indice) => {
                  const estado = estadoVisual(bomba);
                  return (
                    <button
                      key={bomba.id}
                      type="button"
                      onClick={() => {
                        enfocarEstacion(bomba);
                        setBusquedaMapa('');
                      }}
                      className={`flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-[var(--bg-base)]/70 ${indice > 0 ? 'border-t border-[var(--border-color)]' : ''}`}
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[var(--border-color)] bg-[var(--bg-base)]/70 text-[var(--text-muted)]">
                        <Fuel size={14} strokeWidth={1.75} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold text-[var(--text-main)]">{bomba.nombre}</span>
                        <span className="mt-0.5 block truncate text-[10px] text-[var(--text-muted)]">
                          {bomba.zona || bomba.direccion || bomba.referencia || 'Sin referencia'}
                        </span>
                      </span>
                      <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${colorEstadoBadge(estado)}`}>
                        {estado === 'Caducado' ? 'Sin reporte' : estado}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)]">
                Sin estaciones que coincidan con "{busquedaMapa.trim()}".
              </p>
            )}
          </div>
        )}

        {mostrarCalculadora && !modoAgregar && (
          <div className="absolute right-3 top-[var(--map-hud-panels)] z-[2100] max-h-[calc(100dvh-8rem)] w-[calc(100vw-1.5rem)] max-w-sm overflow-y-auto rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)]/95 p-4 shadow-2xl backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-full border border-lime-500/30 bg-lime-500/10 text-lime-600 dark:text-lime-300">
                  <Calculator size={15} />
                </span>
                <div>
                  <p className="text-sm font-bold tracking-tight">Calculadora de litros</p>
                  <p className="text-[10px] text-[var(--text-muted)]">USD y bolívares al instante</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMostrarCalculadora(false)}
                aria-label="Cerrar calculadora"
                className="grid h-8 w-8 place-items-center rounded-full border border-[var(--border-color)] text-[var(--text-muted)]"
              >
                <X size={14} />
              </button>
            </div>

            <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-base)]/60 px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Tasa oficial BCV</p>
                <p className="mt-0.5 text-sm font-extrabold tabular-nums">
                  {tasaDolar ? `Bs. ${formatearBolivares(tasaDolar)} / USD` : 'Sin tasa disponible'}
                </p>
              </div>
              <button
                type="button"
                onClick={cargarTasaDolar}
                disabled={cargandoTasa}
                aria-label="Actualizar tasa del dólar"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[var(--border-color)] text-[var(--text-muted)]"
              >
                <RefreshCw size={14} className={cargandoTasa ? 'animate-spin' : ''} />
              </button>
            </div>
            {errorTasa && <p className="mb-3 text-[10px] font-semibold text-amber-600 dark:text-amber-300">{errorTasa}</p>}

            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Litros rápidos</p>
            <div className="mb-3 grid grid-cols-5 gap-1.5">
              {CHIPS_LITROS.map((cantidad) => (
                <button
                  key={cantidad}
                  type="button"
                  onClick={() => setLitros(String(cantidad))}
                  className={`min-h-9 rounded-lg border px-1 text-[11px] font-bold tabular-nums transition-colors ${
                    litrosNumero === cantidad
                      ? 'border-transparent bg-lime-500 text-black'
                      : 'border-[var(--border-color)] text-[var(--text-muted)]'
                  }`}
                >
                  {cantidad} L
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Litros</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.1"
                  value={litros}
                  onChange={(evento) => setLitros(evento.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-base)] px-3 text-base font-bold tabular-nums text-[var(--text-main)] focus:border-lime-500 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Precio /L · Internacional</span>
                <div className="relative">
                  <DollarSign size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={precioLitro}
                    onChange={(evento) => setPrecioLitro(evento.target.value)}
                    className="min-h-11 w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-base)] pl-7 pr-3 text-base font-bold tabular-nums text-[var(--text-main)] focus:border-lime-500 focus:outline-none"
                  />
                </div>
              </label>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-base)]/50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Dólares</p>
                <p className="mt-1 text-lg font-extrabold tabular-nums">${totalDolares.toFixed(2)}</p>
              </div>
              <div className="rounded-xl border border-lime-500/30 bg-lime-500/10 p-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-lime-600 dark:text-lime-300">Bolívares</p>
                <p className="mt-1 text-[15px] font-extrabold tabular-nums">
                  {totalBolivares == null ? '—' : `Bs. ${formatearBolivares(totalBolivares)}`}
                </p>
              </div>
            </div>
            <p className="mt-2 text-[10px] tabular-nums text-[var(--text-muted)]">
              {litrosNumero} L × ${precioNumero.toFixed(2)}/L
            </p>
          </div>
        )}

        {mostrarRuta && !modoAgregar && (
          <div className="absolute right-3 top-[var(--map-hud-panels)] z-[2100] max-h-[calc(100dvh-8rem)] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)]/95 p-4 shadow-2xl backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-full border border-lime-500/30 bg-lime-500/10 text-lime-600 dark:text-lime-300">
                  <Route size={15} />
                </span>
                <div>
                  <p className="text-sm font-bold tracking-tight">Bombas en mi camino</p>
                  <p className="text-[10px] text-[var(--text-muted)]">Traza tu ruta y mira las estaciones cercanas</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMostrarRuta(false);
                  setBuscandoDestino(false);
                  setSugerenciasRuta([]);
                }}
                aria-label="Cerrar planificador de ruta"
                className="grid h-8 w-8 place-items-center rounded-full border border-[var(--border-color)] text-[var(--text-muted)]"
              >
                <X size={14} />
              </button>
            </div>

            <div className="relative">
              <SearchIcon size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={consultaRuta}
                onChange={(evento) => {
                  setConsultaRuta(evento.target.value);
                  setDestinoRuta(null);
                  setSugerenciasRuta([]);
                  setRutaCoords([]);
                  setRutaInfo(null);
                  setCargandoRuta(false);
                  setBuscandoDestino(false);
                  setErrorRuta('');
                }}
                placeholder="Hacia dónde vas... ej. Maracay, Valencia, Terminal"
                className="min-h-11 w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-base)] pl-9 pr-9 text-base text-[var(--text-main)] focus:border-lime-500 focus:outline-none"
              />
              {buscandoDestino && <Loader2 size={15} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-lime-500" />}
            </div>

            {sugerenciasRuta.length > 0 && (
              <div className="mt-2 overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-base)]/70">
                {sugerenciasRuta.map((sugerencia, indice) => (
                  <button
                    key={`${sugerencia.place_id || indice}-${sugerencia.lat}`}
                    type="button"
                    onClick={() => seleccionarDestino(sugerencia)}
                    className={`flex w-full items-start gap-2 px-3 py-2.5 text-left text-[11px] font-semibold text-[var(--text-main)] transition-colors hover:bg-[var(--bg-surface)] ${indice > 0 ? 'border-t border-[var(--border-color)]' : ''}`}
                  >
                    <MapPin size={14} className="mt-0.5 shrink-0 text-lime-600 dark:text-lime-300" />
                    <span className="line-clamp-2">{sugerencia.display_name}</span>
                  </button>
                ))}
              </div>
            )}

            {mensajeRuta && <p className="mt-2 text-[10px] font-semibold text-amber-600 dark:text-amber-300">{mensajeRuta}</p>}

            {cargandoRuta && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--border-color)] px-3 py-2.5 text-[11px] font-semibold text-[var(--text-muted)]">
                <Loader2 size={14} className="animate-spin text-lime-500" />
                Trazando la ruta...
              </div>
            )}

            {rutaInfo && !cargandoRuta && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] px-3 py-2.5 text-[11px] font-semibold text-[var(--text-muted)]">
                <span>{formatearDistancia(rutaInfo.distancia)}</span>
                <span className="tabular-nums">{Math.max(1, Math.round(rutaInfo.duracion / 60))} min aprox.</span>
              </div>
            )}

            {rutaCoords.length > 1 && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-lime-500/30 bg-lime-500/10 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <Fuel size={15} className="shrink-0 text-lime-600 dark:text-lime-300" />
                  <p className="min-w-0 text-[11px] font-bold leading-tight text-[var(--text-main)]">
                    {estacionesEnRuta.length} bomba(s) en tu ruta
                    <span className="block text-[10px] font-semibold text-[var(--text-muted)]">{bombasSurtiendoEnRuta} surtiendo ahora</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={limpiarRuta}
                  className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border border-[var(--border-color)] px-2 text-[10px] font-bold text-[var(--text-muted)]"
                >
                  <X size={12} />
                  Limpiar ruta
                </button>
              </div>
            )}

            {!ubicacionPiloto && (
              <button
                type="button"
                onClick={solicitarUbicacionPiloto}
                disabled={estadoUbicacion === 'cargando'}
                className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-lime-500/30 bg-lime-500/10 text-[11px] font-bold text-lime-600 dark:text-lime-300"
              >
                {estadoUbicacion === 'cargando' ? <Loader2 size={14} className="animate-spin" /> : <Crosshair size={14} />}
                Usar mi ubicación para trazar la ruta
              </button>
            )}
          </div>
        )}

      {modoAgregar && !mostrarFormNuevo && (
        <div className="pointer-events-none absolute top-32 left-0 right-0 z-[2000] flex justify-center animate-fade-in">
          <div className="rounded-full border border-lime-500/40 bg-[var(--bg-surface)]/90 px-4 py-2 text-xs font-bold text-[var(--text-main)] shadow-lg backdrop-blur">
            Mueve el mapa para ubicar la bomba
          </div>
        </div>
      )}

      <div className="absolute inset-0 z-0">
        {modoAgregar && (
          <div className="pointer-events-none absolute top-1/2 left-1/2 z-[1000] -translate-x-1/2 -translate-y-1/2 text-lime-500 drop-shadow-lg">
            <Crosshair size={40} />
          </div>
        )}

        <MapContainer ref={mapRef} center={defaultCenter} zoom={13} zoomControl={false} className="biela-map h-full w-full">
          <MapResizeSync />
          <MapInteraccionTracker interaccionRef={interaccionMapaRef} />
          <MapEncuadreInicial estaciones={estacionesFull} interaccionRef={interaccionMapaRef} />
          <MapViewportTracker onZoomChange={setZoom} />
          {modoAgregar && <MapCenterTracker onCenterChange={setCentroActual} />}
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="" />

          {rutaCoords.length > 1 && (
            <Polyline
              positions={rutaCoords}
              pathOptions={{ color: '#84cc16', weight: 4, opacity: 0.9, lineCap: 'round', lineJoin: 'round' }}
            />
          )}

          {destinoRuta && (
            <Marker position={[destinoRuta.lat, destinoRuta.lng]} icon={iconoDestino} zIndexOffset={500}>
              <Tooltip direction="top" offset={[0, -14]} opacity={1} className="biela-map-tooltip text-[10px] font-bold uppercase tracking-wider">
                Destino
              </Tooltip>
            </Marker>
          )}

          {ubicacionPiloto && (
            <Marker
              position={[ubicacionPiloto.lat, ubicacionPiloto.lng]}
              icon={iconoUsuario}
              interactive={false}
              zIndexOffset={1000}
            />
          )}

          {!modoAgregar && elementosMapa.map((elemento) => {
            if (elemento.tipo === 'cluster') {
              return (
                <Marker
                  key={elemento.key}
                  position={[elemento.lat, elemento.lng]}
                  icon={crearIconoCluster(elemento.total)}
                  eventHandlers={{
                    click: () => mapRef.current?.flyTo(
                      [elemento.lat, elemento.lng],
                      Math.min(zoom + 2, 15),
                      { duration: 0.7 },
                    ),
                  }}
                >
                  <Tooltip direction="top" offset={[0, -14]} opacity={1} className="biela-map-tooltip text-[10px] font-bold uppercase tracking-wider">
                    {elemento.total} bombas
                  </Tooltip>
                </Marker>
              );
            }

            const bomba = elemento.estacion;
            const caducada = esReporteCaducado(bomba);
            const estadoIcono = estadoVisual(bomba);
            const temaEstado = estadoTheme(estadoIcono);
            const nivelCola = bomba.nivel_cola || 'Sin cola';
            const ModalidadIcono = bomba.tipo === 'Dólares' ? DollarSign : Fuel;
            const estaEnRuta = idsEnRuta.has(bomba.id);
            const rutaActiva = rutaCoords.length > 1;
            return (
              <Marker
                key={bomba.id}
                ref={(marcador) => {
                  if (marcador) marcadoresRef.current.set(bomba.id, marcador);
                  else marcadoresRef.current.delete(bomba.id);
                }}
                position={[bomba.latitud, bomba.longitud]}
                icon={crearIconoPorEstado(estadoIcono, {
                  destacada: estaEnRuta,
                  atenuada: rutaActiva && !estaEnRuta,
                })}
              >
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
                        {bomba.fuente_reporte === 'Reporte Verificado' && (
                          <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-lime-500/25 bg-lime-500/10 px-2 py-1 text-[10px] font-bold text-lime-700 dark:text-lime-300">
                            <BadgeCheck size={12} strokeWidth={1.75} />
                            Verificado por Biela
                          </div>
                        )}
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

        {!modoAgregar && (
          <div className="absolute bottom-[84px] inset-x-3 z-[999] overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)]/92 shadow-2xl backdrop-blur-xl">
            <button
              type="button"
              onClick={() => setMostrarCercanas((visible) => !visible)}
              aria-expanded={mostrarCercanas}
              className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-lime-500/30 bg-lime-500/10 text-lime-600 dark:text-lime-300">
                <Navigation size={14} strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-bold uppercase tracking-widest text-[var(--text-main)]">
                  {rutaCoords.length > 1 ? 'Bombas en tu ruta' : 'Bombas cerca de ti'}
                </span>
                <span className="mt-0.5 block truncate text-[10px] font-semibold text-[var(--text-muted)]">
                  {cercanas[0]
                    ? `${cercanas[0].nombre} · ${formatearDistancia(cercanas[0].distancia)}`
                    : 'Activa tu ubicación para ordenar por distancia'}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-bold tabular-nums text-[var(--text-muted)]">
                {estacionesVisibles.length}
                {mostrarCercanas ? <ChevronDown size={14} strokeWidth={1.75} /> : <ChevronUp size={14} strokeWidth={1.75} />}
              </span>
            </button>

            {mostrarCercanas && (
              <>
                {cercanas.length > 0 ? (
                  <div className="max-h-[30dvh] overflow-y-auto border-t border-[var(--border-color)]">
                    {cercanas.map((bomba) => {
                      const estado = estadoVisual(bomba);
                      const estadoEtiqueta = estado === 'Caducado' ? 'Sin reporte' : estado;
                      return (
                        <button
                          key={bomba.id}
                          type="button"
                          onClick={() => enfocarEstacion(bomba)}
                          className="flex w-full items-center gap-2.5 border-b border-[var(--border-color)] px-3 py-2.5 text-left last:border-b-0 hover:bg-[var(--bg-base)]/60"
                        >
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[var(--border-color)] bg-[var(--bg-base)]/70 text-[var(--text-muted)]">
                            <Fuel size={14} strokeWidth={1.75} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[11px] font-bold text-[var(--text-main)]">{bomba.nombre}</span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                              <span className="font-bold tabular-nums">{formatearDistancia(bomba.distancia)}</span>
                              <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${colorCola(bomba.nivel_cola || 'Sin cola')}`}>
                                {bomba.nivel_cola || 'Sin cola'}
                              </span>
                            </span>
                          </span>
                          <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${colorEstadoBadge(estado)}`}>
                            {estadoEtiqueta}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="border-t border-[var(--border-color)] px-3 py-3">
                    <button
                      type="button"
                      onClick={solicitarUbicacionPiloto}
                      disabled={estadoUbicacion === 'cargando'}
                      className="inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-xl border border-lime-500/30 bg-lime-500/10 text-[11px] font-bold text-lime-600 dark:text-lime-300"
                    >
                      {estadoUbicacion === 'cargando'
                        ? <Loader2 size={14} className="animate-spin" />
                        : <Crosshair size={14} strokeWidth={1.75} />}
                      Usar mi ubicación
                    </button>
                  </div>
                )}

                <div className="border-t border-[var(--border-color)] p-2">
                  <button
                    type="button"
                    onClick={() => setMostrarBujia((visible) => !visible)}
                    aria-expanded={mostrarBujia}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-[var(--bg-base)]/60"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-lime-500/40 bg-lime-500/10 text-lime-600 dark:text-lime-300">
                      <Sparkles size={15} strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[10px] font-bold uppercase tracking-widest text-lime-600 dark:text-lime-300">BujIA dice</span>
                      <span className="block truncate text-[10px] font-semibold text-[var(--text-muted)]">Resumen rápido del radar</span>
                    </span>
                    {mostrarBujia
                      ? <ChevronDown size={14} strokeWidth={1.75} className="text-[var(--text-muted)]" />
                      : <ChevronUp size={14} strokeWidth={1.75} className="text-[var(--text-muted)]" />}
                  </button>
                  {mostrarBujia && (
                    <p className="mx-2 mb-1 mt-1 rounded-xl border border-lime-500/20 bg-lime-500/10 px-3 py-2 text-[11px] font-medium leading-snug text-[var(--text-main)]">
                      {mensajeBujia()}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {cargando && <MapSkeleton />}
      </div>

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
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-[var(--text-main)] shadow-lg">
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
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-base)] p-3 text-base text-[var(--text-main)] focus:border-lime-500 focus:outline-none"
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