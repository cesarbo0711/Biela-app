import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Camera, Check, Copy, Download, Fuel, Navigation, Pencil, Route, Share2, Trash2, Wrench, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { supabase } from '../supabase';
import './MotoDetail.css';
import ModalSurtirGasolina from "./ModalSurtirGasolina.jsx";
import MotoHealthDiagram from '../components/MotoHealthDiagram.jsx';
import LibroAzulCard from '../components/LibroAzulCard.jsx';
import { MotoDetailSkeleton } from '../components/BielaSkeletons.jsx';
import TarjetaRodadaShare from '../components/TarjetaRodadaShare';
import ModalEmergenciaRuta from '../components/ModalEmergenciaRuta';
import {
  OFFLINE_SYNC_EVENT,
  enqueueOfflineMutation,
  esErrorDeRed,
  getLocalCache,
  getPendingRodadas,
  processSyncQueue,
  saveLocalCache,
} from '../utils/offlineStore';
import { leerKilometrajeDesdeImagen } from '../utils/odometroOcr';
import { TIPOS_MOTO, TIPO_MOTO_DEFAULT, normalizarTipoMoto } from '../utils/tipoMoto';

const TASA_BCV_URL = 'https://ve.dolarapi.com/v1/dolares/oficial';
const TASA_BCV_FALLBACK = 36;
const TASA_BCV_CACHE_KEY = 'biela:tasa-bcv';

function leerTasaCacheada() {
  const valor = Number(localStorage.getItem(TASA_BCV_CACHE_KEY));
  return Number.isFinite(valor) && valor > 0 ? valor : null;
}

function formatearUsd(valor) {
  return `$${Number(valor || 0).toFixed(2)}`;
}

function formatearBs(usd, tasa) {
  const valor = Number(usd || 0) * Number(tasa || 0);
  return new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(valor);
}

function formatearDuracionRodada(segundos) {
  const total = Math.max(0, Math.round(Number(segundos) || 0));
  return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
    .map((valor) => String(valor).padStart(2, '0'))
    .join(':');
}

function fechaHoyLocal() {
  const ahora = new Date();
  const offset = ahora.getTimezoneOffset() * 60000;
  return new Date(ahora.getTime() - offset).toISOString().split('T')[0];
}

function fechaHaceDiasLocal(dias) {
  const ahora = new Date();
  ahora.setDate(ahora.getDate() - dias);
  const offset = ahora.getTimezoneOffset() * 60000;
  return new Date(ahora.getTime() - offset).toISOString().split('T')[0];
}

async function rodadasPendientesVisibles(motoId) {
  const pendientes = await getPendingRodadas(motoId);
  return pendientes.filter((rodada) => rodada.sumado_al_odometro !== false);
}

function calcularFinanzas(registros) {
  const validos = [...registros]
    .filter((registro) => /^\d{4}-\d{2}-\d{2}/.test(String(registro.fecha)) && Number.isFinite(Date.parse(registro.fecha)))
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));

  let kilometrosRecorridos = 0;
  let litrosConsumidos = 0;
  let paresValidos = 0;

  for (let indice = 1; indice < validos.length; indice += 1) {
    const anterior = validos[indice - 1];
    const actual = validos[indice];
    const deltaKm = Number(actual.kilometraje) - Number(anterior.kilometraje);
    const litrosAnteriores = Number(anterior.litros);

    if (Number.isFinite(deltaKm) && deltaKm > 0 && Number.isFinite(litrosAnteriores) && litrosAnteriores > 0) {
      kilometrosRecorridos += deltaKm;
      litrosConsumidos += litrosAnteriores;
      paresValidos += 1;
    }
  }

  const rendimiento = paresValidos > 0 && litrosConsumidos > 0 ? kilometrosRecorridos / litrosConsumidos : null;
  const gastoHistorico = validos.reduce((total, registro) => total + (Number(registro.precio_dolares) || 0), 0);
  const ahora = new Date();
  const gastoMes = validos
    .filter((registro) => {
      const [anio, mes] = String(registro.fecha).split('-').map(Number);
      return mes === ahora.getMonth() + 1 && anio === ahora.getFullYear();
    })
    .reduce((total, registro) => total + (Number(registro.precio_dolares) || 0), 0);

  const ultimoTanqueo = validos[validos.length - 1];
  const litrosUltimoTanqueo = Number(ultimoTanqueo?.litros) || 0;
  const autonomia = rendimiento !== null && litrosUltimoTanqueo > 0 ? rendimiento * litrosUltimoTanqueo : null;
  const costoPorKm = kilometrosRecorridos > 0 ? gastoHistorico / kilometrosRecorridos : null;

  return {
    rendimiento,
    rendimientoListo: rendimiento !== null,
    estadoRendimiento: rendimiento !== null && rendimiento >= 30 ? 'Óptimo' : 'Normal',
    gastoHistorico,
    gastoMes,
    autonomia,
    costoPorKm,
  };
}

export default function MotoDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  
  const [moto, setMoto] = useState(null);
  const [historial, setHistorial] = useState([]);
  const [catalogoServicios, setCatalogoServicios] = useState([]);
  const [usuarioActual, setUsuarioActual] = useState(null);
  const [historialGasolina, setHistorialGasolina] = useState([]); 
  const [rodadas, setRodadas] = useState([]);
  const [rodadaSeleccionada, setRodadaSeleccionada] = useState(null);
  
  // Modales
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [mostrarModalGasolina, setMostrarModalGasolina] = useState(false);
  const [mostrarModalQr, setMostrarModalQr] = useState(false);
  const [mostrarEmergencia, setMostrarEmergencia] = useState(false);
  const [mostrarEdicionMoto, setMostrarEdicionMoto] = useState(false);
  const [tipoMotoEdit, setTipoMotoEdit] = useState(TIPO_MOTO_DEFAULT);
  const [guardandoEdicionMoto, setGuardandoEdicionMoto] = useState(false);
  const [errorEdicionMoto, setErrorEdicionMoto] = useState('');
  const [enlaceCopiado, setEnlaceCopiado] = useState(false);
  const qrRef = useRef(null);
  const [servicioAEliminar, setServicioAEliminar] = useState(null);
  const [gasolinaAEliminar, setGasolinaAEliminar] = useState(null);
  
  // Formulario
  const [servicioIdSeleccionado, setServicioIdSeleccionado] = useState('');
  const [kmAlMomento, setKmAlMomento] = useState('');
  const [fechaServicio, setFechaServicio] = useState(() => fechaHoyLocal());
  const [notas, setNotas] = useState('');
  const [cargando, setCargando] = useState(false);
  const [cargandoInicial, setCargandoInicial] = useState(true);
  const [leyendoOdometro, setLeyendoOdometro] = useState(false);
  const [avisoOdometro, setAvisoOdometro] = useState('');
  const [errorServicio, setErrorServicio] = useState('');
  const [tasaBcv, setTasaBcv] = useState(() => leerTasaCacheada() ?? TASA_BCV_FALLBACK);
  const [tasaBcvEsFallback, setTasaBcvEsFallback] = useState(() => !leerTasaCacheada());
  const inputFotoOdometroRef = useRef(null);
  const fechaMinServicio = fechaHaceDiasLocal(3);
  const fechaMaxServicio = fechaHoyLocal();

  useEffect(() => {
    let activo = true;

    fetch(TASA_BCV_URL, { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error('No se pudo obtener la tasa BCV');
        return response.json();
      })
      .then((data) => {
        const valor = Number(data?.promedio ?? data?.venta ?? data?.compra);
        if (!activo || !Number.isFinite(valor) || valor <= 0) throw new Error('Tasa BCV inválida');
        setTasaBcv(valor);
        setTasaBcvEsFallback(false);
        localStorage.setItem(TASA_BCV_CACHE_KEY, String(valor));
      })
      .catch(() => {
        if (!activo) return;
        const tasaCacheada = leerTasaCacheada();
        setTasaBcv(tasaCacheada ?? TASA_BCV_FALLBACK);
        setTasaBcvEsFallback(true);
      });

    return () => {
      activo = false;
    };
  }, []);

  const cargarDatos = useCallback(async () => {
    try {
      const cacheMoto = await getLocalCache(`moto_${id}`, null);
      const cacheHistorial = await getLocalCache(`bitacora_${id}`, []);
      const cacheGasolina = await getLocalCache(`gasolina_${id}`, []);
      const cacheRodadas = await getLocalCache(`rodadas_${id}`, []);
      const cacheCatalogo = await getLocalCache('catalogo_servicios', []);
      const pendientesRodadas = await rodadasPendientesVisibles(id);

      if (cacheMoto) {
        setMoto(cacheMoto);
        setKmAlMomento(cacheMoto.kilometraje);
      }
      if (Array.isArray(cacheCatalogo) && cacheCatalogo.length > 0) {
        setCatalogoServicios(cacheCatalogo);
      }
      if (Array.isArray(cacheHistorial)) setHistorial(cacheHistorial);
      if (Array.isArray(cacheGasolina)) setHistorialGasolina(cacheGasolina);
      if (Array.isArray(cacheRodadas)) {
        const visiblesCache = cacheRodadas
          .filter((rodada) => rodada.sumado_al_odometro !== false)
          .concat(pendientesRodadas);
        setRodadas(visiblesCache);
      }
      if (cacheMoto || (cacheHistorial || []).length > 0 || (cacheGasolina || []).length > 0) {
        setCargandoInicial(false);
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setCargandoInicial(false);
        return;
      }

      const { data: motoData } = await supabase.from('motos').select('*').eq('id', id).single();
      if (motoData) {
        setMoto(motoData);
        setKmAlMomento(motoData.kilometraje);
        await saveLocalCache(`moto_${id}`, motoData);
      }

      const { data: catalogoData } = await supabase.from('catalogo_servicios').select('*');
      if (catalogoData) {
        const catalogoOrdenado = [...catalogoData].sort((a, b) =>
          (Number(a.intervalo_km) || 0) - (Number(b.intervalo_km) || 0)
          || (Number(a.id) || 0) - (Number(b.id) || 0)
        );
        setCatalogoServicios(catalogoOrdenado);
        await saveLocalCache('catalogo_servicios', catalogoOrdenado);
      }

      const { data: historialData } = await supabase
        .from('bitacora_servicios')
        .select(`id, km_al_momento, fecha_servicio, notas, catalogo_servicios (nombre, intervalo_km)`)
        .eq('moto_id', id)
        .order('fecha_servicio', { ascending: false });

      if (historialData) {
        setHistorial(historialData);
        await saveLocalCache(`bitacora_${id}`, historialData);
      }

      const { data: gasolinaData } = await supabase
        .from('registro_gasolina')
        .select('*')
        .eq('moto_id', id)
        .order('fecha', { ascending: true });

      if (gasolinaData) {
        setHistorialGasolina(gasolinaData);
        await saveLocalCache(`gasolina_${id}`, gasolinaData);
      }

      const { data: rodadasData } = await supabase
        .from('rodadas_telemetria')
        .select('*')
        .eq('moto_id', id);

      const rodadasRemotas = (rodadasData || []).filter((rodada) => rodada.sumado_al_odometro !== false);
      const visibles = rodadasRemotas.concat(await rodadasPendientesVisibles(id));
      setRodadas(visibles);
      await saveLocalCache(`rodadas_${id}`, rodadasRemotas);
    } catch (error) {
      console.error("Error al cargar la bitácora:", error);
    } finally {
      setCargandoInicial(false);
    }
  }, [id]);

  useEffect(() => {
    const obtenerUsuario = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      setUsuarioActual(user);
    };
    const sincronizar = async () => {
      await processSyncQueue(supabase);
      cargarDatos();
    };
    const recargar = () => cargarDatos();

    obtenerUsuario();
    sincronizar();
    window.addEventListener(OFFLINE_SYNC_EVENT, recargar);
    window.addEventListener('online', sincronizar);

    return () => {
      window.removeEventListener(OFFLINE_SYNC_EVENT, recargar);
      window.removeEventListener('online', sincronizar);
    };
  }, [id, cargarDatos]);

  const registrarMantenimiento = async (e) => {
    e.preventDefault();
    if (!servicioIdSeleccionado) {
      setErrorServicio('Selecciona un servicio del catálogo.');
      return;
    }

    const kmActualMoto = Number(moto?.kilometraje) || 0;
    const kmNumerico = parseInt(kmAlMomento, 10);
    const fechaMin = fechaHaceDiasLocal(3);
    const fechaMax = fechaHoyLocal();

    if (!Number.isFinite(kmNumerico) || kmNumerico < 0) {
      setErrorServicio('Ingresa un kilometraje válido.');
      return;
    }
    if (kmNumerico < kmActualMoto) {
      setErrorServicio(`El odómetro no puede ser menor al actual (${kmActualMoto.toLocaleString('es-VE')} km).`);
      return;
    }
    if (!fechaServicio || fechaServicio < fechaMin || fechaServicio > fechaMax) {
      setErrorServicio('Solo puedes registrar datos de hoy o hasta un máximo de 3 días atrás para mantener la bitácora verificable.');
      return;
    }

    setCargando(true);
    setErrorServicio('');

    const payload = {
      moto_id: id,
      servicio_id: parseInt(servicioIdSeleccionado),
      km_al_momento: kmNumerico,
      fecha_servicio: fechaServicio,
      notas: notas,
    };

    try {
      const sinConexion = typeof navigator !== 'undefined' && navigator.onLine === false;
      let error = null;
      if (!sinConexion) {
        const resultado = await supabase.from('bitacora_servicios').insert([payload]);
        error = resultado.error;
      }

      const servicio = catalogoServicios.find((cat) => String(cat.id) === String(servicioIdSeleccionado));
      const registroLocal = {
        ...payload,
        id: `offline-${Date.now()}`,
        pendiente: true,
        catalogo_servicios: servicio ? { nombre: servicio.nombre, intervalo_km: servicio.intervalo_km } : null,
      };

      if (sinConexion || esErrorDeRed(error)) {
        await enqueueOfflineMutation({ table: 'bitacora_servicios', action: 'insert', payload });
        const cache = await getLocalCache(`bitacora_${id}`, []);
        await saveLocalCache(`bitacora_${id}`, [registroLocal, ...(Array.isArray(cache) ? cache : [])]);

        if (kmNumerico > (Number(moto?.kilometraje) || 0)) {
          await enqueueOfflineMutation({
            table: 'motos',
            action: 'update',
            payload: { kilometraje: kmNumerico },
            matchFilter: { id },
          });
          const motoActualizada = { ...moto, kilometraje: kmNumerico };
          setMoto(motoActualizada);
          setKmAlMomento(kmNumerico);
          await saveLocalCache(`moto_${id}`, motoActualizada);
        }

        setHistorial((prev) => [registroLocal, ...prev]);
      setServicioIdSeleccionado('');
      setNotas('');
      setErrorServicio('');
      setAvisoOdometro('Guardado localmente. Se sincronizará al recuperar señal.');
      setIsModalOpen(false);
      alert('Guardado localmente. Se sincronizará al recuperar señal.');
      return;
    }

      if (error) throw error;

      if (kmNumerico > (Number(moto?.kilometraje) || 0)) {
        await supabase.from('motos').update({ kilometraje: kmNumerico }).eq('id', id);
      }
      setServicioIdSeleccionado('');
      setNotas('');
      setErrorServicio('');
      setAvisoOdometro('');
      setIsModalOpen(false);
      cargarDatos();
    } catch (err) {
      setErrorServicio(err?.message || 'No se pudo guardar el servicio.');
    } finally {
      setCargando(false);
    }
  };

  const borrarMantenimiento = async () => {
    if (!servicioAEliminar) return;
    setCargando(true);
    const { error } = await supabase.from('bitacora_servicios').delete().eq('id', servicioAEliminar.id);
    if (!error) {
      setIsDeleteModalOpen(false);
      setServicioAEliminar(null);
      cargarDatos();
    }
    setCargando(false);
  };

  const borrarGasolina = async () => {
    if (!gasolinaAEliminar) return;
    setCargando(true);
    const { error } = await supabase.from('registro_gasolina').delete().eq('id', gasolinaAEliminar.id);
    if (!error) {
      setIsDeleteModalOpen(false);
      setGasolinaAEliminar(null);
      cargarDatos();
    }
    setCargando(false);
  };

  const manejarGasolinaAnotada = (info) => {
    if (info?.mensaje) alert(info.mensaje);
    cargarDatos();
  };

  const manejarFotoOdometro = async (evento) => {
    const archivo = evento.target.files?.[0];
    evento.target.value = '';
    if (!archivo) return;

    setLeyendoOdometro(true);
    setAvisoOdometro('Leyendo odómetro desde la foto...');
    try {
      const { valor } = await leerKilometrajeDesdeImagen(archivo);
      if (valor === null) {
        setAvisoOdometro('No se pudo leer claro, ingrésalo manual.');
        return;
      }
      setKmAlMomento(String(valor));
      setAvisoOdometro(`Odómetro leído: ${valor.toLocaleString('es-VE')} km`);
    } catch {
      setAvisoOdometro('No se pudo leer claro, ingrésalo manual.');
    } finally {
      setLeyendoOdometro(false);
    }
  };

  const abrirRegistroServicio = (servicioId = null) => {
    if (moto) setKmAlMomento(moto.kilometraje);
    setServicioIdSeleccionado(servicioId ? String(servicioId) : '');
    setFechaServicio(fechaHoyLocal());
    setNotas('');
    setErrorServicio('');
    setAvisoOdometro('');
    setIsModalOpen(true);
  };

  const exportarHojaDeVida = () => {
    const tituloAnterior = document.title;
    document.title = `Hoja_de_Vida_${moto.marca}_${moto.modelo}`;
    const restaurarTitulo = () => {
      document.title = tituloAnterior;
      window.removeEventListener('afterprint', restaurarTitulo);
    };
    window.addEventListener('afterprint', restaurarTitulo);
    window.print();
  };

  const enlacePublico = `${window.location.origin}/historial/${moto?.id || id}`;

  const copiarEnlace = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(enlacePublico);
      } else {
        const area = document.createElement('textarea');
        area.value = enlacePublico;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      setEnlaceCopiado(true);
      window.setTimeout(() => setEnlaceCopiado(false), 2200);
    } catch (error) {
      console.error('No se pudo copiar el enlace:', error);
    }
  };

  const compartirEnlace = async () => {
    if (!navigator.share) {
      await copiarEnlace();
      return;
    }

    try {
      await navigator.share({
        title: `Pasaporte Biela — ${moto.marca} ${moto.modelo}`,
        text: 'Historial verificado de mantenimiento en Biela',
        url: enlacePublico,
      });
    } catch (error) {
      if (error?.name !== 'AbortError') await copiarEnlace();
    }
  };

  const descargarQr = () => {
    const nodo = qrRef.current?.querySelector('svg');
    if (!nodo) return;

    const clon = nodo.cloneNode(true);
    clon.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const contenido = new XMLSerializer().serializeToString(clon);
    const blob = new Blob([contenido], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = `pasaporte-qr-${id}.svg`;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const abrirEdicionMoto = () => {
    setTipoMotoEdit(normalizarTipoMoto(moto?.tipo_moto));
    setErrorEdicionMoto('');
    setMostrarEdicionMoto(true);
  };

  const guardarEdicionMoto = async (evento) => {
    evento.preventDefault();
    if (!moto?.id || guardandoEdicionMoto) return;

    const tipoMoto = normalizarTipoMoto(tipoMotoEdit);
    const motoActualizada = { ...moto, tipo_moto: tipoMoto };
    const aplicarLocal = async () => {
      setMoto(motoActualizada);
      await saveLocalCache(`moto_${id}`, motoActualizada);
    };

    setGuardandoEdicionMoto(true);
    setErrorEdicionMoto('');

    try {
      const sinConexion = typeof navigator !== 'undefined' && navigator.onLine === false;

      if (sinConexion) {
        await enqueueOfflineMutation({
          table: 'motos',
          action: 'update',
          payload: { tipo_moto: tipoMoto },
          matchFilter: { id: moto.id },
        });
        await aplicarLocal();
        setMostrarEdicionMoto(false);
        return;
      }

      const { error } = await supabase
        .from('motos')
        .update({ tipo_moto: tipoMoto })
        .eq('id', moto.id);

      if (esErrorDeRed(error)) {
        await enqueueOfflineMutation({
          table: 'motos',
          action: 'update',
          payload: { tipo_moto: tipoMoto },
          matchFilter: { id: moto.id },
        });
        await aplicarLocal();
        setMostrarEdicionMoto(false);
        return;
      }

      if (error) throw error;
      await aplicarLocal();
      setMostrarEdicionMoto(false);
    } catch (error) {
      console.error('No se pudo actualizar el tipo de moto:', error);
      setErrorEdicionMoto(error?.message || 'No se pudo actualizar el tipo de moto. Intenta de nuevo.');
    } finally {
      setGuardandoEdicionMoto(false);
    }
  };

  const finanzas = calcularFinanzas(historialGasolina);
  const mantenimientosReporte = [...historial].sort((a, b) => String(a.fecha_servicio).localeCompare(String(b.fecha_servicio)));
  const totalLitrosReporte = historialGasolina.reduce((total, registro) => total + (Number(registro.litros) || 0), 0);
  const codigoVerificacion = String(moto?.id ?? '').slice(0, 8).toUpperCase();
  const fechaEmision = new Date().toLocaleDateString('es-VE', { day: '2-digit', month: 'long', year: 'numeric' });
  const servicioSeleccionado = catalogoServicios.find((cat) => String(cat.id) === String(servicioIdSeleccionado));
  const kmProximoServicio = servicioSeleccionado
    ? (Number(kmAlMomento || 0) + (Number(servicioSeleccionado.intervalo_km) || 0)).toLocaleString('es-VE')
    : null;

  if (cargandoInicial) return <MotoDetailSkeleton />;
if (!moto) return <div className="min-h-screen flex items-center justify-center text-[var(--text-main)]">No encontramos esta moto.</div>;

  return (
    <>
      <div className="biela-fade-in no-print min-h-screen pb-32 fade-in bg-transparent">
        
        {/* HEADER PREMIUM (ADAPTATIVO) */}
        <header className="sticky top-0 z-50 border-b border-black/5 bg-white/70 backdrop-blur-xl dark:border-white/5 dark:bg-[#111111]/80 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-black/10 text-neutral-600 transition-colors hover:border-lime-500 hover:text-lime-700 dark:border-white/10 dark:text-neutral-300 sm:w-auto sm:px-3"
              aria-label="Volver al garaje"
            >
              <ArrowLeft size={18} strokeWidth={2.5} />
              <span className="hidden text-xs font-bold sm:inline">Garaje</span>
            </button>
            <h1 className="min-w-0 flex-1 truncate text-center text-sm font-black tracking-tight uppercase text-neutral-900 dark:text-white">
              {moto.marca} <span className="opacity-50">/</span> {moto.modelo}
            </h1>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => navigate(`/rodada/${moto.id}`)}
                title="Iniciar telemetría de rodada"
                className="flex h-10 items-center gap-1.5 rounded-xl border border-[#FF9B71] bg-[#FF9B71] px-2.5 text-[10px] font-extrabold text-[#17181a] transition-colors hover:brightness-105 dark:border-[#84cc16] dark:bg-[#84cc16] dark:text-[#050505] sm:px-3 sm:text-xs"
              >
                <Navigation size={14} strokeWidth={2.2} /> Iniciar Rodada
              </button>
              <button
                type="button"
                onClick={() => setMostrarEmergencia(true)}
                title="Auxilio / Emergencia"
                aria-label="Auxilio / Emergencia"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 transition-colors hover:border-amber-500 dark:text-amber-300"
              >
                <AlertTriangle size={16} strokeWidth={2.2} />
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-8 text-neutral-900 dark:text-white">
          
          {/* RESUMEN DEL VEHÍCULO */}
          <div className="moto-summary-card">
            {moto.imagen_url ? (
               <img src={moto.imagen_url} alt="Moto" className="summary-img" />
            ) : (
               <div className="w-28 h-28 bg-neutral-200 dark:bg-[#1a1a1a] rounded-full flex items-center justify-center border-4 border-neutral-300 dark:border-[#2a2a2a] text-neutral-500 font-black shadow-lg">NO IMG</div>
            )}
            
            <div className="flex-1 w-full flex flex-col gap-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center rounded-full border border-neutral-200 bg-white/70 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-wider text-neutral-600 dark:border-white/10 dark:bg-white/5 dark:text-neutral-300">
                      {moto.year || 'Año —'}
                    </span>
                    <span className="inline-flex items-center rounded-full border border-lime-500/35 bg-lime-500/10 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-wider text-lime-700 dark:border-lime-400/30 dark:bg-lime-400/10 dark:text-lime-300">
                      {moto.tipo_moto || TIPO_MOTO_DEFAULT}
                    </span>
                    <button
                      type="button"
                      onClick={abrirEdicionMoto}
                      className="inline-flex min-h-7 items-center gap-1 rounded-full border border-transparent px-1.5 text-[9px] font-extrabold uppercase tracking-wider text-neutral-400 transition-colors hover:text-lime-700 dark:text-neutral-500 dark:hover:text-lime-300"
                      aria-label="Editar tipo de moto"
                    >
                      <Pencil size={10} strokeWidth={2.2} /> Editar
                    </button>
                  </div>
                  <h2 className="text-[10px] font-extrabold text-neutral-500 uppercase tracking-widest mb-1">Odómetro</h2>
                  <p className="text-4xl font-black leading-none tabular-nums">{moto.kilometraje.toLocaleString('en-US')} <span className="text-sm text-lime-600 dark:text-lime-500">KM</span></p>
                </div>
                <span
                  title={tasaBcvEsFallback ? 'Tasa de referencia usada porque no se pudo consultar la API' : 'Tasa de cambio de referencia consultada automáticamente'}
                  className="shrink-0 rounded-full border border-neutral-200 bg-neutral-100/80 px-2.5 py-1 text-[9px] font-bold text-neutral-500 dark:border-white/10 dark:bg-white/5 dark:text-neutral-400"
                >
                  Tasa ref: Bs. {formatearBs(1, tasaBcv)}{tasaBcvEsFallback ? ' · local' : ''}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                <div className="rounded-xl border border-neutral-200/80 bg-white/80 p-3 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-neutral-900/80">
                  <span className="flex items-center justify-between gap-1 text-[9px] font-extrabold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Rendimiento
                    <span className="rounded-full bg-orange-100 px-1.5 py-0.5 text-[8px] font-black text-orange-700 dark:bg-lime-500/15 dark:text-lime-300">
                      {finanzas.rendimientoListo ? finanzas.estadoRendimiento : '—'}
                    </span>
                  </span>
                  <strong
                    title={finanzas.rendimientoListo ? 'Promedio real calculado entre tanqueos' : 'Registra al menos dos tanqueos con kilometraje ascendente'}
                    className="mt-1.5 block text-lg font-black leading-tight text-neutral-900 dark:text-white tabular-nums"
                  >
                    {finanzas.rendimientoListo ? `${finanzas.rendimiento.toFixed(1)} Km/L` : 'Calculando...'}
                  </strong>
                  <span className="mt-1 block text-[9px] leading-tight text-neutral-500 dark:text-neutral-500">
                    {finanzas.rendimientoListo ? 'Promedio real entre tanqueos' : 'Faltan tanqueos con KM ascendente'}
                  </span>
                </div>

                <div className="rounded-xl border border-neutral-200/80 bg-white/80 p-3 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-neutral-900/80">
                  <span className="block text-[9px] font-extrabold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Gasto Mes Actual</span>
                  <strong className="mt-1.5 block text-lg font-black leading-tight text-orange-600 tabular-nums dark:text-lime-400">{formatearUsd(finanzas.gastoMes)}</strong>
                  <span className="mt-1 block text-[9px] leading-tight text-neutral-500 dark:text-neutral-500">Bs. {formatearBs(finanzas.gastoMes, tasaBcv)}</span>
                </div>

                <div className="rounded-xl border border-neutral-200/80 bg-white/80 p-3 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-neutral-900/80">
                  <span className="block text-[9px] font-extrabold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Gasto Histórico Gasolina</span>
                  <strong className="mt-1.5 block text-lg font-black leading-tight text-neutral-900 tabular-nums dark:text-white">{formatearUsd(finanzas.gastoHistorico)}</strong>
                  <span className="mt-1 block text-[9px] leading-tight text-neutral-500 dark:text-neutral-500">Acumulado</span>
                </div>

                <div className="rounded-xl border border-neutral-200/80 bg-white/80 p-3 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-neutral-900/80">
                  <span className="block text-[9px] font-extrabold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Costo por Km</span>
                  <strong className="mt-1.5 block text-lg font-black leading-tight text-neutral-900 tabular-nums dark:text-white">
                    {finanzas.costoPorKm !== null ? `$${finanzas.costoPorKm.toFixed(3)} / km` : '— / km'}
                  </strong>
                  <span className="mt-1 block text-[9px] leading-tight text-neutral-500 dark:text-neutral-500">
                    Autonomía: {finanzas.autonomia !== null ? `${Math.round(finanzas.autonomia)} km` : '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6">
            <div className="history-header">
              <h2 className="text-base font-black">Traspaso y Respaldo</h2>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setEnlaceCopiado(false);
                  setMostrarModalQr(true);
                }}
                className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl border border-black/10 bg-white/80 px-2 text-center text-[11px] font-extrabold text-neutral-800 shadow-sm transition-colors hover:border-lime-500 hover:text-lime-700 dark:border-white/10 dark:bg-neutral-900/80 dark:text-neutral-100 dark:hover:text-lime-300"
              >
                <Share2 size={16} strokeWidth={2.1} /> Historial Público
              </button>
              <button
                type="button"
                onClick={exportarHojaDeVida}
                className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl border border-black/10 bg-white/80 px-2 text-center text-[11px] font-extrabold text-neutral-800 shadow-sm transition-colors hover:border-lime-500 hover:text-lime-700 dark:border-white/10 dark:bg-neutral-900/80 dark:text-neutral-100 dark:hover:text-lime-300"
              >
                <Download size={16} strokeWidth={2.1} /> Hoja de Vida
              </button>
            </div>
            <div className="mt-3">
              <LibroAzulCard moto={moto} historial={historial} />
            </div>
          </div>

          {/* RADIOGRAFÍA / SALUD DE LA MOTO */}
          <div className="mt-10 mb-12">
            <div className="history-header">
              <h2 className="text-xl font-black flex items-center gap-2">
                Radiografía
              </h2>
            </div>
            <MotoHealthDiagram
              kilometrajeActual={moto.kilometraje}
              historialMantenimientos={historial}
              catalogoServicios={catalogoServicios}
              onRegistrarServicio={abrirRegistroServicio}
              tipoMoto={moto.tipo_moto}
            />
          </div>

          {/* HISTORIAL DE COMBUSTIBLE */}
          <div className="mt-10 mb-12">
            <div className="history-header">
              <h2 className="text-xl font-black flex items-center gap-2">
                Combustible
              </h2>
            </div>
            
            {historialGasolina.length === 0 ? (
              <div className="text-center p-8 bg-neutral-100/50 dark:bg-white/5 border border-black/5 dark:border-white/5 rounded-3xl text-neutral-500 font-bold text-sm">
                No has anotado gasolina todavía.
              </div>
            ) : (
              <div className="flex overflow-x-auto gap-4 pb-4 scrollbar-hide snap-x">
                {[...historialGasolina].reverse().map((gas) => (
                  <div key={gas.id} className="min-w-[220px] bg-white dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/5 rounded-2xl p-4 shadow-sm dark:shadow-md snap-start relative group">
                    <div className="flex justify-between items-end mb-3 pr-6 border-b border-black/5 dark:border-white/5 pb-3">
                       <span className="font-black text-2xl tabular-nums">{gas.litros} <span className="text-xs text-neutral-500">L</span></span>
                       <span className="text-lime-600 dark:text-lime-400 font-black text-lg tabular-nums">${gas.precio_dolares}</span>
                    </div>
                    
                    <button 
                      className="absolute top-3 right-3 text-neutral-400 hover:text-red-500 bg-neutral-100 dark:bg-black/40 hover:bg-red-50 dark:hover:bg-red-500/20 p-2 rounded-full transition-colors"
                      onClick={() => { setGasolinaAEliminar(gas); setIsDeleteModalOpen(true); }}
                      aria-label="Eliminar registro de gasolina"
                    >
                      <Trash2 size={14} strokeWidth={2.2} />
                    </button>

                    <div className="text-xs text-neutral-600 dark:text-neutral-400 font-semibold flex flex-col gap-1.5">
                       <span className="flex justify-between"><span>Fecha:</span> <span className="text-neutral-900 dark:text-white">{new Date(gas.fecha).toLocaleDateString()}</span></span>
                       <span className="flex justify-between"><span>Odómetro:</span> <span className="text-neutral-900 dark:text-white">{gas.kilometraje.toLocaleString()} km</span></span>
                       {gas.notas && <span className="italic mt-2 text-neutral-500 border-t border-black/5 dark:border-white/5 pt-2">"{gas.notas}"</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-12">
            <div className="history-header">
              <h2 className="text-xl font-black flex items-center gap-2">
                <span className="text-lime-500"><Route size={18} strokeWidth={2.4} /></span> Historial de Rodadas
              </h2>
            </div>

            {rodadas.length === 0 ? (
              <div className="text-center p-8 bg-neutral-100/50 dark:bg-white/5 border border-black/5 dark:border-white/5 rounded-3xl text-neutral-500 font-bold text-sm">
                Aún no hay rodadas guardadas. Inicia una para ver tu tarjeta compartible.
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {[...rodadas].reverse().map((rodada) => (
                  <button
                    key={rodada.id}
                    type="button"
                    onClick={() => setRodadaSeleccionada(rodada)}
                    className="rounded-2xl border border-neutral-200 bg-white/80 p-4 text-left shadow-sm backdrop-blur-md transition-colors hover:border-lime-500 dark:border-white/10 dark:bg-neutral-900/80"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-mono text-2xl font-black text-neutral-900 dark:text-white">
                        {Number(rodada.distancia_km || 0).toFixed(1)} <span className="text-[10px] font-bold text-neutral-500">km</span>
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-widest ${
                        rodada.pendiente
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          : 'border-lime-500/40 bg-lime-500/10 text-lime-700 dark:text-lime-300'
                      }`}>
                        {rodada.pendiente ? 'Por sincronizar' : 'Odómetro +'}
                      </span>
                    </span>
                    <span className="mt-2 grid grid-cols-3 gap-2 text-[10px] font-bold text-neutral-500 dark:text-neutral-400">
                      <span>Tiempo<br /><strong className="font-mono text-xs text-neutral-800 dark:text-white">{formatearDuracionRodada(rodada.duracion_segundos)}</strong></span>
                      <span>Vel. máx.<br /><strong className="font-mono text-xs text-neutral-800 dark:text-white">{Number(rodada.velocidad_max_kmh || 0).toFixed(0)} km/h</strong></span>
                      <span>Promedio<br /><strong className="font-mono text-xs text-neutral-800 dark:text-white">{Number(rodada.velocidad_promedio_kmh || 0).toFixed(0)} km/h</strong></span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* BITÁCORA DE MANTENIMIENTOS */}
          <div className="mt-12">
            <div className="history-header">
              <h2 className="text-xl font-black flex items-center gap-2">
                Servicios
              </h2>
              <button 
                className="bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 border border-neutral-300 dark:border-neutral-700 font-bold px-4 py-2 rounded-xl text-sm transition-colors flex items-center gap-2"
                onClick={() => setIsModalOpen(true)}
              >
                + Nuevo
              </button>
            </div>

            {historial.length === 0 ? (
              <div className="text-center p-10 bg-neutral-100/50 dark:bg-white/5 border border-black/5 dark:border-white/5 rounded-3xl text-neutral-500 font-bold text-sm">
                Tu bitácora está limpia. Registra mantenimientos para cuidarla.
              </div>
            ) : (
              <div className="history-list">
                {historial.map((item) => {
                  const intervalo = item.catalogo_servicios?.intervalo_km || 0;
                  const kmProximo = item.km_al_momento + intervalo;

                  return (
                    <div key={item.id} className="history-card">
                      <div className="history-icon"><Wrench size={18} strokeWidth={2.2} /></div>
                      
                      <div className="history-info">
                        <h3>{item.catalogo_servicios?.nombre || 'Mantenimiento General'}</h3>
                        <span className="history-date">{item.fecha_servicio}</span>
                        {item.notas && <p className="history-notes">"{item.notas}"</p>}
                      </div>
                      
                      <div className="history-kms">
                        <div className="km-block">
                          <span className="km-label">Realizado</span>
                          <span className="km-value">{item.km_al_momento.toLocaleString()} <span className="text-xs">km</span></span>
                        </div>
                        <div className="km-block next">
                          <span className="km-label">Toca a los</span>
                          <span className="km-value">{kmProximo.toLocaleString()} <span className="text-xs text-lime-600">km</span></span>
                        </div>
                      </div>

                      <button 
                        className="btn-delete-service"
                        onClick={() => { setServicioAEliminar(item); setIsDeleteModalOpen(true); }}
                        title="Eliminar registro"
                      >
                        <Trash2 size={16} strokeWidth={2.2} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      </div>

      {/* =========================================================
          BOTONES Y MODALES FLOTANTES (FUERA DEL CONTENEDOR ANIMADO)
          ========================================================= */}
      
      {/* BOTÓN FLOTANTE SURTIR GASOLINA */}
      <button 
        onClick={() => setMostrarModalGasolina(true)}
        className="no-print fixed bottom-24 right-6 bg-lime-500 p-4 rounded-full shadow-md hover:scale-105 active:scale-95 z-[6000] flex items-center justify-center text-black"
        title="Surtir Gasolina"
      >
        <Fuel size={26} strokeWidth={2.2} />
      </button>

      {/* MODAL: GASOLINA */}
      {mostrarModalGasolina && (
        <ModalSurtirGasolina 
          userId={usuarioActual?.id} 
          motoId={id} 
          kilometrajeMoto={moto.kilometraje}
          onClose={() => setMostrarModalGasolina(false)}
          onAnotado={manejarGasolinaAnotada}
        />
      )}

      {/* MODAL: NUEVO SERVICIO */}
      {isModalOpen && (
        <div className="no-print fixed inset-0 z-[99999] bg-black/60 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111] border border-neutral-200 dark:border-white/10 w-full max-w-sm rounded-[2rem] p-8 shadow-lg">
            <div className="text-center mb-6">
              <h2 className="text-2xl font-black text-neutral-900 dark:text-white">Servicio</h2>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">Registra un nuevo mantenimiento.</p>
            </div>
            
            <form onSubmit={registrarMantenimiento} className="flex flex-col gap-4">
              <div>
                <label className="text-[10px] font-extrabold text-neutral-500 uppercase tracking-widest block mb-2">Tipo de Servicio</label>
                <select 
                  value={servicioIdSeleccionado} 
                  onChange={(e) => setServicioIdSeleccionado(e.target.value)} 
                  required 
                  className="w-full bg-neutral-100 dark:bg-black/50 border border-neutral-200 dark:border-white/10 text-neutral-900 dark:text-white rounded-xl p-3.5 text-sm focus:border-lime-500 focus:outline-none appearance-none"
                >
                  <option value="" disabled>-- Seleccionar --</option>
                  {catalogoServicios.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.nombre} · cada {(Number(cat.intervalo_km) || 0).toLocaleString('es-VE')} km
                    </option>
                  ))}
                </select>
                {servicioSeleccionado && (
                  <p className="mt-2 rounded-xl border border-lime-500/30 bg-lime-500/10 px-3 py-2 text-[11px] font-bold text-lime-800 dark:text-lime-300">
                    Próximo servicio recomendado a los {kmProximoServicio} km
                  </p>
                )}
              </div>

              <div className="flex gap-4">
                <div className="flex-1">
                  <label className="text-[10px] font-extrabold text-neutral-500 uppercase tracking-widest block mb-2">Odómetro (KM)</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={Number(moto?.kilometraje) || 0}
                      value={kmAlMomento}
                      onChange={(e) => setKmAlMomento(e.target.value)}
                      required
                      className="w-full min-w-0 bg-neutral-100 dark:bg-black/50 border border-neutral-200 dark:border-white/10 text-neutral-900 dark:text-white rounded-xl p-3.5 text-sm focus:border-lime-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => inputFotoOdometroRef.current?.click()}
                      disabled={leyendoOdometro}
                      aria-label="Leer odómetro desde foto"
                      title="Leer odómetro desde foto"
                      className="grid h-[50px] w-[50px] shrink-0 place-items-center rounded-xl border border-lime-500/40 bg-lime-500/10 text-lime-700 dark:text-lime-300 disabled:opacity-60"
                    >
                      <Camera size={18} strokeWidth={2} />
                    </button>
                    <input
                      ref={inputFotoOdometroRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={manejarFotoOdometro}
                    />
                  </div>
                  <p className="mt-2 text-[10px] text-neutral-500 dark:text-neutral-400">
                    {leyendoOdometro ? 'Leyendo odómetro...' : (avisoOdometro || 'Puedes escribirlo o leerlo con foto.')}
                  </p>
                </div>
                <div className="flex-1">
                  <label className="text-[10px] font-extrabold text-neutral-500 uppercase tracking-widest block mb-2">Fecha</label>
                  <input
                    type="date"
                    min={fechaMinServicio}
                    max={fechaMaxServicio}
                    value={fechaServicio}
                    onChange={(e) => setFechaServicio(e.target.value)}
                    required
                    className="w-full bg-neutral-100 dark:bg-black/50 border border-neutral-200 dark:border-white/10 text-neutral-900 dark:text-white rounded-xl p-3.5 text-sm focus:border-lime-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-extrabold text-neutral-500 uppercase tracking-widest block mb-2">Notas (Opcional)</label>
                <textarea 
                  placeholder="Detalles del repuesto..." 
                  value={notas} 
                  onChange={(e) => setNotas(e.target.value)} 
                  className="w-full bg-neutral-100 dark:bg-black/50 border border-neutral-200 dark:border-white/10 text-neutral-900 dark:text-white rounded-xl p-3.5 text-sm focus:border-lime-500 focus:outline-none"
                  rows="2"
                />
              </div>

              {errorServicio && (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  {errorServicio}
                </p>
              )}

              <div className="flex gap-3 mt-4">
                <button type="button" className="flex-1 bg-neutral-200 dark:bg-white/5 hover:bg-neutral-300 dark:hover:bg-white/10 text-neutral-800 dark:text-white font-bold py-3.5 rounded-xl transition-colors" onClick={() => setIsModalOpen(false)}>Cancelar</button>
                <button type="submit" className="flex-1 bg-lime-500 hover:bg-lime-400 text-black font-extrabold py-3.5 rounded-xl transition-colors" disabled={cargando || leyendoOdometro}>{cargando ? 'Guardando...' : 'Registrar'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRMAR ELIMINACIÓN */}
      {isDeleteModalOpen && (
        <div className="no-print fixed inset-0 z-[99999] bg-black/60 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111] border border-red-500/20 w-full max-w-xs rounded-3xl p-6 shadow-lg text-center">
            <div className="w-16 h-16 bg-red-50 dark:bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-4 border border-red-100 dark:border-red-500/20 text-red-500">
              <Trash2 size={28} strokeWidth={2.2} />
            </div>
            <h2 className="text-xl font-black text-neutral-900 dark:text-white mb-2">¿Borrar registro?</h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-6">Esta acción es irreversible.</p>
            <div className="flex gap-3">
              <button 
                type="button" 
                className="flex-1 bg-neutral-200 dark:bg-neutral-800 text-neutral-800 dark:text-white font-bold py-3 rounded-xl hover:bg-neutral-300 dark:hover:bg-neutral-700 transition-colors" 
                onClick={() => { setIsDeleteModalOpen(false); setServicioAEliminar(null); setGasolinaAEliminar(null); }}
              >
                Cancelar
              </button>
              <button 
                type="button" 
                className="flex-1 bg-red-600 text-white font-extrabold py-3 rounded-xl hover:bg-red-500 transition-colors" 
                onClick={() => { if (servicioAEliminar) borrarMantenimiento(); if (gasolinaAEliminar) borrarGasolina(); }} 
                disabled={cargando}
              >
                {cargando ? '...' : 'Sí, borrar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {mostrarModalQr && (
        <div
          className="no-print fixed inset-0 z-[99999] bg-black/65 backdrop-blur-md flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMostrarModalQr(false);
          }}
        >
          <div className="relative w-full max-w-sm rounded-[2rem] border border-neutral-200 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-[#121212]">
            <button
              type="button"
              onClick={() => setMostrarModalQr(false)}
              className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-neutral-200 text-neutral-500 transition-colors hover:border-lime-500 hover:text-lime-600 dark:border-white/10 dark:text-neutral-400 dark:hover:text-lime-300"
              aria-label="Cerrar pasaporte QR"
            >
              <X size={17} />
            </button>

            <div className="text-center">
              <span className="inline-flex min-h-7 items-center rounded-full border border-lime-500/40 bg-lime-500/10 px-3 text-[10px] font-extrabold uppercase tracking-widest text-lime-700 dark:text-lime-300">
                Pasaporte QR
              </span>
              <h2 className="mt-3 text-xl font-black text-neutral-900 dark:text-white">Historial verificable</h2>
              <p className="mx-auto mt-2 max-w-xs text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                Muéstrale este QR a un comprador para demostrar el historial real de mantenimiento de tu moto.
              </p>
            </div>

            <div className="mt-5 flex justify-center">
              <div
                ref={qrRef}
                className="rounded-2xl border border-neutral-200 bg-white p-3 dark:border-white/10"
              >
                <QRCodeSVG
                  value={enlacePublico}
                  size={176}
                  level="M"
                  includeMargin
                  bgColor="#ffffff"
                  fgColor="#050505"
                />
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-neutral-200 bg-neutral-100/70 p-3 dark:border-white/10 dark:bg-white/5">
              <span className="block text-[9px] font-extrabold uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                Enlace público
              </span>
              <p className="mt-1 break-all font-mono text-[11px] text-neutral-700 dark:text-neutral-200">
                {enlacePublico}
              </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={copiarEnlace}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-neutral-300 text-xs font-bold text-neutral-700 transition-colors hover:border-lime-500 hover:text-lime-700 dark:border-white/10 dark:text-neutral-200 dark:hover:text-lime-300"
              >
                {enlaceCopiado ? <Check size={15} /> : <Copy size={15} />}
                {enlaceCopiado ? 'Enlace copiado' : 'Copiar enlace'}
              </button>
              <button
                type="button"
                onClick={compartirEnlace}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-lime-500 bg-lime-500 text-xs font-extrabold text-black transition-colors hover:bg-lime-400"
              >
                <Share2 size={15} /> Compartir
              </button>
            </div>

            <button
              type="button"
              onClick={descargarQr}
              className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-neutral-200 text-xs font-bold text-neutral-500 transition-colors hover:border-lime-500 hover:text-lime-700 dark:border-white/10 dark:text-neutral-400 dark:hover:text-lime-300"
            >
              <Download size={15} /> Descargar QR
            </button>
          </div>
        </div>
      )}

      {mostrarEdicionMoto && (
        <div
          className="no-print fixed inset-0 z-[99999] bg-black/65 backdrop-blur-md flex items-center justify-center p-4"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget && !guardandoEdicionMoto) setMostrarEdicionMoto(false);
          }}
        >
          <form
            onSubmit={guardarEdicionMoto}
            className="relative w-full max-w-md rounded-[2rem] border border-neutral-200 bg-[var(--bg-base)] p-6 shadow-lg dark:border-white/10"
          >
            <button
              type="button"
              onClick={() => setMostrarEdicionMoto(false)}
              disabled={guardandoEdicionMoto}
              className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-black/10 text-[var(--text-muted)] transition-colors hover:border-lime-500 hover:text-lime-700 disabled:opacity-50 dark:border-white/10 dark:hover:text-lime-300"
              aria-label="Cerrar edición de la moto"
            >
              <X size={17} />
            </button>

            <span className="inline-flex min-h-7 items-center rounded-full border border-lime-500/40 bg-lime-500/10 px-3 text-[10px] font-extrabold uppercase tracking-widest text-lime-700 dark:text-lime-300">
              Ficha técnica
            </span>
            <h2 className="mt-3 text-xl font-black text-neutral-900 dark:text-white">Tipo de moto</h2>
            <p className="mt-1 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
              {moto.marca} {moto.modelo}{moto.year ? ` · ${moto.year}` : ''}. BujIA usa este dato para ajustar sus diagnósticos.
            </p>

            <div className="mt-5 grid gap-2">
              {TIPOS_MOTO.map((tipo) => {
                const activo = tipoMotoEdit === tipo;
                return (
                  <button
                    key={tipo}
                    type="button"
                    onClick={() => setTipoMotoEdit(tipo)}
                    aria-pressed={activo}
                    className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border px-4 text-left text-xs font-bold transition-colors ${
                      activo
                        ? 'border-lime-500 bg-lime-500/15 text-lime-800 dark:border-lime-400 dark:bg-lime-400/15 dark:text-lime-200'
                        : 'border-neutral-200 text-neutral-600 hover:border-lime-500/60 dark:border-white/10 dark:text-neutral-300'
                    }`}
                  >
                    <span>{tipo}</span>
                    {activo && <Check size={15} strokeWidth={2.4} />}
                  </button>
                );
              })}
            </div>

            {errorEdicionMoto && (
              <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-300">
                {errorEdicionMoto}
              </p>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMostrarEdicionMoto(false)}
                disabled={guardandoEdicionMoto}
                className="min-h-11 rounded-xl border border-neutral-300 text-xs font-bold text-neutral-700 transition-colors hover:border-lime-500 disabled:opacity-50 dark:border-white/10 dark:text-neutral-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardandoEdicionMoto}
                className="min-h-11 rounded-xl border border-lime-500 bg-lime-500 text-xs font-extrabold text-black transition-colors hover:bg-lime-400 disabled:opacity-60"
              >
                {guardandoEdicionMoto ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {mostrarEmergencia && (
        <ModalEmergenciaRuta moto={moto} onCerrar={() => setMostrarEmergencia(false)} />
      )}

      {rodadaSeleccionada && (
        <div
          className="no-print fixed inset-0 z-[99999] bg-black/65 backdrop-blur-md flex items-center justify-center p-4"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget) setRodadaSeleccionada(null);
          }}
        >
          <div className="relative w-full max-w-lg rounded-[2rem] border border-neutral-200 bg-[var(--bg-base)] p-5 shadow-lg dark:border-white/10">
            <button
              type="button"
              onClick={() => setRodadaSeleccionada(null)}
              className="absolute right-4 top-4 z-10 grid h-10 w-10 place-items-center rounded-full border border-black/10 text-[var(--text-muted)] transition-colors hover:border-lime-500 hover:text-lime-700 dark:border-white/10 dark:hover:text-lime-300"
              aria-label="Cerrar tarjeta de rodada"
            >
              <X size={17} />
            </button>
            <div className="max-h-[90dvh] overflow-y-auto pt-8">
              <TarjetaRodadaShare
                rodada={rodadaSeleccionada}
                moto={moto}
                modoHistorial
                onClose={() => setRodadaSeleccionada(null)}
              />
            </div>
          </div>
        </div>
      )}

      <section className="print-only-report hidden print:block">
        <div className="print-report-sheet">
          <header className="print-report-header">
            <h1 className="print-report-title">BIELA — HOJA DE VIDA VEHICULAR</h1>
            <div className="print-report-meta">
              <p><span>Fecha de emisión</span><strong>{fechaEmision}</strong></p>
              <p><span>Código de verificación</span><strong>{codigoVerificacion}</strong></p>
            </div>
          </header>

          <section className="print-report-block">
            <h2>Ficha Técnica del Vehículo</h2>
            <div className="print-report-grid">
              <div className="print-report-field"><span>Marca</span><strong>{moto.marca}</strong></div>
              <div className="print-report-field"><span>Modelo</span><strong>{moto.modelo}</strong></div>
              <div className="print-report-field"><span>Año</span><strong>{moto.year}</strong></div>
              <div className="print-report-field"><span>Odómetro Verificado</span><strong>{Number(moto.kilometraje).toLocaleString('en-US')} KM</strong></div>
              <div className="print-report-field"><span>Aceite recomendado</span><strong>{moto.tipo_aceite || 'No registrado'}</strong></div>
              <div className="print-report-field">
                <span>Rendimiento Promedio</span>
                <strong>{finanzas.rendimientoListo ? `${finanzas.rendimiento.toFixed(1)} Km/L` : 'Sin datos suficientes'}</strong>
              </div>
            </div>
          </section>

          <section className="print-report-block">
            <h2>Tabla Cronológica de Mantenimientos Realizados</h2>
            <table className="print-report-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Servicio Realizado</th>
                  <th>Kilometraje</th>
                  <th>Próximo Cambio</th>
                  <th>Notas / Observaciones</th>
                </tr>
              </thead>
              <tbody>
                {mantenimientosReporte.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="print-report-empty">No hay mantenimientos registrados hasta la fecha.</td>
                  </tr>
                ) : (
                  mantenimientosReporte.map((item) => {
                    const intervalo = Number(item.catalogo_servicios?.intervalo_km) || 0;
                    const kmProximo = Number(item.km_al_momento) + intervalo;

                    return (
                      <tr key={item.id}>
                        <td>{item.fecha_servicio}</td>
                        <td>{item.catalogo_servicios?.nombre || 'Mantenimiento General'}</td>
                        <td>{Number(item.km_al_momento).toLocaleString('en-US')} KM</td>
                        <td>{intervalo > 0 ? `${kmProximo.toLocaleString('en-US')} KM` : '—'}</td>
                        <td>{item.notas || '—'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </section>

          <section className="print-report-block">
            <h2>Resumen de Consumo de Combustible</h2>
            <div className="print-report-stats">
              <div><span>Total de recargas</span><strong>{historialGasolina.length}</strong></div>
              <div><span>Total de litros consumidos</span><strong>{totalLitrosReporte.toFixed(2)} L</strong></div>
              <div><span>Inversión acumulada</span><strong>{formatearUsd(finanzas.gastoHistorico)}</strong></div>
            </div>
          </section>

          <footer className="print-report-footer">
            Documento generado digitalmente por Biela App (biela-app.vercel.app) — Historial de mantenimiento preventivo.
          </footer>
        </div>
      </section>
    </>
  );
}
