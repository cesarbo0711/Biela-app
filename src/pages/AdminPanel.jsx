import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BadgeCheck,
  Building2,
  CheckCircle2,
  Cpu,
  FileUp,
  Loader2,
  MapPin,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Store,
  Trash2,
} from 'lucide-react';
import { supabase } from '../supabase';
import './AdminPanel.css';

const ESTADOS = ['Surtiendo', 'Cerrada', 'Solo Gasoil', 'Sin gasolina'];
const COLAS = ['Sin cola', 'Cola corta', 'Cola larga', 'Sin info'];

function crearResultadoVacio() {
  return {
    estaciones: [],
    estaciones_no_encontradas: [],
    precios_motos: [],
    comercios_detectados: [],
  };
}

function listaSegura(valor) {
  return Array.isArray(valor) ? valor : [];
}

function fechaRelativa(valor) {
  const fecha = Date.parse(valor);
  if (!Number.isFinite(fecha)) return 'Sin fecha';

  const diferencia = Math.max(0, Date.now() - fecha);
  const minutos = Math.floor(diferencia / 60000);
  if (minutos < 1) return 'Hace un momento';
  if (minutos < 60) return `Hace ${minutos} min`;

  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `Hace ${horas} h`;

  const dias = Math.floor(horas / 24);
  if (dias < 30) return `Hace ${dias} d`;

  const meses = Math.floor(dias / 30);
  if (meses < 12) return `Hace ${meses} mes${meses === 1 ? '' : 'es'}`;

  return new Intl.DateTimeFormat('es-VE', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(fecha));
}

const API_GEMINI_LOCAL = '/api/gemini';
const API_GEMINI_REMOTA = 'https://biela-app.vercel.app/api/gemini';

function esEntornoLocal() {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

function mensajeErrorIA(rawText, status) {
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText);
      if (parsed?.error) return String(parsed.error);
      if (parsed?.message) return String(parsed.message);
    } catch {
      /* respuesta no JSON */
    }
  }
  return `La IA no respondió correctamente (HTTP ${status}). Verifica que /api/gemini esté disponible y que OPENROUTER_API_KEY esté configurada.`;
}

async function solicitarAnalisisIA(payload) {
  const local = esEntornoLocal();
  const intentos = local ? [API_GEMINI_LOCAL, API_GEMINI_REMOTA] : [API_GEMINI_LOCAL];
  let ultimoError = null;

  for (let indice = 0; indice < intentos.length; indice += 1) {
    const url = intentos[indice];
    const quedanIntentos = indice < intentos.length - 1;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const rawText = await res.text();

      if (!res.ok) {
        throw new Error(mensajeErrorIA(rawText, res.status));
      }
      if (!rawText) {
        throw new Error(`La IA devolvió una respuesta vacía (HTTP ${res.status}). Revisa que /api/gemini esté desplegado y que OPENROUTER_API_KEY esté configurada.`);
      }

      try {
        return JSON.parse(rawText);
      } catch {
        throw new Error('La IA devolvió una respuesta no válida. Intenta analizar el reporte de nuevo.');
      }
    } catch (error) {
      ultimoError = error;
      if (quedanIntentos) continue;
    }
  }

  if (local) {
    const detalle = ultimoError?.message ? ` Detalle: ${ultimoError.message}` : '';
    throw new Error(`No se pudo conectar con la IA en local. Ejecuta "vercel dev" para habilitar /api/gemini o prueba desde producción.${detalle}`);
  }
  throw ultimoError || new Error('No se pudo analizar el reporte.');
}

function leerArchivoTexto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsText(file);
  });
}

function tomarUltimasLineas(texto, maxLineas = 150) {
  const lineas = String(texto || '').replace(/\r\n/g, '\n').split('\n');
  if (lineas.length <= maxLineas) return lineas.join('\n').trim();
  return lineas.slice(-maxLineas).join('\n').trim();
}

export default function AdminPanel() {
  const navigate = useNavigate();
  const [cargando, setCargando] = useState(true);
  const [autorizado, setAutorizado] = useState(false);
  const [tab, setTab] = useState('whatsapp');

  const [estaciones, setEstaciones] = useState([]);
  const [comercios, setComercios] = useState([]);
  const [sugerencias, setSugerencias] = useState([]);
  const [cargandoDatos, setCargandoDatos] = useState(false);
  const [sugerenciaActualizando, setSugerenciaActualizando] = useState(null);

  const [textoWhatsapp, setTextoWhatsapp] = useState('');
  const [analizando, setAnalizando] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const [resultado, setResultado] = useState(crearResultadoVacio);
  const [seleccionadas, setSeleccionadas] = useState({});
  const [ediciones, setEdiciones] = useState({});
  const [mensaje, setMensaje] = useState('');

  const [nuevaEstacion, setNuevaEstacion] = useState({
    nombre: '', ciudad: 'San Juan de los Morros', tipo: 'Dólares', direccion: '', latitud: '', longitud: '',
  });
  const [guardandoEstacion, setGuardandoEstacion] = useState(false);

  const cargarDatos = useCallback(async () => {
    setCargandoDatos(true);
    try {
      const [estRes, comRes, sugRes] = await Promise.all([
        supabase.from('estaciones_servicio').select('*').order('nombre', { ascending: true }).limit(200),
        supabase.from('comercios').select('id,nombre,categoria,ciudad,telefono_whatsapp,abierto_24h').order('nombre', { ascending: true }).limit(200),
        supabase.from('sugerencias').select('*').order('created_at', { ascending: false }).limit(300),
      ]);
      if (estRes.error) {
        console.error('Error cargando estaciones:', estRes.error);
        setEstaciones([]);
      } else {
        setEstaciones(listaSegura(estRes.data));
      }
      if (comRes.error) {
        console.error('Error cargando comercios:', comRes.error);
        setComercios([]);
      } else {
        setComercios(listaSegura(comRes.data));
      }
      if (sugRes.error) {
        console.error('Error cargando sugerencias:', sugRes.error);
        setSugerencias([]);
      } else {
        setSugerencias(listaSegura(sugRes.data));
      }
    } catch (error) {
      console.error('Error cargando datos del panel:', error);
      setEstaciones([]);
      setComercios([]);
      setSugerencias([]);
    } finally {
      setCargandoDatos(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { navigate('/dashboard', { replace: true }); return; }
        const { data: perfil } = await supabase.from('perfiles').select('es_admin').eq('id', user.id).maybeSingle();
        if (!mounted) return;
        if (!perfil?.es_admin) { navigate('/dashboard', { replace: true }); return; }
        setAutorizado(true);
        await cargarDatos();
      } finally {
        if (mounted) setCargando(false);
      }
    })();
    return () => { mounted = false; };
  }, [navigate, cargarDatos]);

  const estacionesParaIA = useMemo(
    () => listaSegura(estaciones).map((e) => ({ id: e.id, nombre: e.nombre, ciudad: e.ciudad, tipo_combustible: e.tipo })),
    [estaciones],
  );

  const manejarArchivo = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const contenido = await leerArchivoTexto(file);
      setTextoWhatsapp(tomarUltimasLineas(contenido, 150));
      setMensaje(`Archivo cargado: ${file.name}`);
    } catch (error) {
      setMensaje(error.message || 'No se pudo leer el archivo.');
    }
  };

  const analizar = async () => {
    const texto = textoWhatsapp.trim();
    if (!texto) { setMensaje('Pega mensajes de WhatsApp o sube un .txt.'); return; }
    setAnalizando(true);
    setMensaje('');
    try {
      const data = await solicitarAnalisisIA({
        accion: 'procesar_whatsapp',
        textoWhatsapp: texto,
        estacionesDisponibles: estacionesParaIA,
      });
      const actualizaciones = listaSegura(data?.estaciones);
      const noEncontradas = listaSegura(data?.estaciones_no_encontradas);
      const preciosMotos = listaSegura(data?.precios_motos);
      const comerciosDetectados = listaSegura(data?.comercios_detectados);
      const sel = {};
      const ed = {};
      actualizaciones.forEach((item) => {
        sel[item.estacion_id] = true;
        ed[item.estacion_id] = { estado_actual: item.estado_actual, nivel_cola: item.nivel_cola || 'Sin info' };
      });
      setResultado({
        estaciones: actualizaciones,
        estaciones_no_encontradas: noEncontradas,
        precios_motos: preciosMotos,
        comercios_detectados: comerciosDetectados,
      });
      setSeleccionadas(sel);
      setEdiciones(ed);
      setMensaje(actualizaciones.length ? `Se detectaron ${actualizaciones.length} estación(es). Revisa y publica.` : 'No se detectaron coincidencias claras.');
    } catch (error) {
      setMensaje(error.message || 'Error analizando reportes.');
    } finally {
      setAnalizando(false);
    }
  };

  const toggleSeleccion = (id) => setSeleccionadas((prev) => ({ ...prev, [id]: !prev[id] }));
  const editarCampo = (id, campo, valor) => setEdiciones((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), [campo]: valor } }));

  const publicar = async () => {
    const pendientes = listaSegura(resultado?.estaciones).filter((item) => seleccionadas?.[item.estacion_id]);
    if (!pendientes.length) { setMensaje('Selecciona al menos una estación para publicar.'); return; }
    setPublicando(true);
    setMensaje('');
    let ok = 0;
    const errores = [];
    for (const item of pendientes) {
      const cambios = ediciones?.[item.estacion_id] || {};
      const { error } = await supabase
        .from('estaciones_servicio')
        .update({
          estado_actual: cambios.estado_actual || item.estado_actual,
          nivel_cola: cambios.nivel_cola || item.nivel_cola || 'Sin info',
          fuente_reporte: 'Reporte Verificado',
          ultima_actualizacion: new Date().toISOString(),
        })
        .eq('id', item.estacion_id);
      if (error) errores.push(item.nombre_estacion); else ok += 1;
    }
    setPublicando(false);
    setMensaje(errores.length ? `Publicadas ${ok}. Fallaron: ${errores.join(', ')}` : `Radar actualizado: ${ok} estación(es) publicadas.`);
    await cargarDatos();
  };

  const usarGpsNueva = () => {
    if (!navigator.geolocation) { setMensaje('GPS no disponible en este dispositivo.'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => setNuevaEstacion((prev) => ({ ...prev, latitud: String(pos.coords.latitude), longitud: String(pos.coords.longitude) })),
      () => setMensaje('No se pudo obtener tu ubicación.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const crearEstacion = async (prefill = {}) => {
    const payload = {
      nombre: String(prefill.nombre ?? nuevaEstacion.nombre).trim(),
      ciudad: String(prefill.ciudad ?? nuevaEstacion.ciudad).trim(),
      tipo: prefill.tipo ?? nuevaEstacion.tipo,
      direccion: String(prefill.direccion ?? nuevaEstacion.direccion).trim(),
      latitud: parseFloat(prefill.latitud ?? nuevaEstacion.latitud),
      longitud: parseFloat(prefill.longitud ?? nuevaEstacion.longitud),
      estado_actual: prefill.estado_actual || 'Sin gasolina',
      nivel_cola: 'Sin info',
      fuente_reporte: 'Reporte Verificado',
      ultima_actualizacion: new Date().toISOString(),
    };
    if (!payload.nombre || !payload.ciudad) { setMensaje('Nombre y ciudad son obligatorios.'); return; }
    if (Number.isNaN(payload.latitud) || Number.isNaN(payload.longitud)) { setMensaje('Latitud y longitud deben ser válidas.'); return; }
    setGuardandoEstacion(true);
    const { error } = await supabase.from('estaciones_servicio').insert(payload);
    setGuardandoEstacion(false);
    if (error) { setMensaje(error.message || 'No se pudo crear la estación.'); return; }
    setMensaje(`Estación "${payload.nombre}" agregada.`);
    setNuevaEstacion({ nombre: '', ciudad: payload.ciudad, tipo: payload.tipo, direccion: '', latitud: '', longitud: '' });
    await cargarDatos();
  };

  const guardarComercioDetectado = async (item, idx) => {
    const payload = {
      nombre: String(item.nombre || '').trim(),
      categoria: item.categoria || 'Taller',
      direccion: String(item.direccion || '').trim(),
      ciudad: '',
      telefono_whatsapp: String(item.telefono_whatsapp || '').replace(/[^\d+]/g, ''),
    };
    if (!payload.nombre) return;
    const { error } = await supabase.from('comercios').insert(payload);
    if (error) { setMensaje(`No se pudo guardar comercio: ${error.message}`); return; }
    setResultado((prev) => ({ ...(prev || crearResultadoVacio()), comercios_detectados: listaSegura(prev?.comercios_detectados).filter((_, i) => i !== idx) }));
    setMensaje(`Comercio "${payload.nombre}" guardado.`);
    await cargarDatos();
  };

  const guardarPrecioDetectado = async (item, idx) => {
    const payload = {
      marca: item.marca || null,
      modelo: item.modelo || null,
      year: item.year || null,
      precio_usd: item.precio_usd || null,
      kilometraje: item.kilometraje || null,
      condicion_nota: item.condicion_nota || null,
      fuente: 'WhatsApp',
      created_at: new Date().toISOString(),
    };
    const { error } = await supabase.from('referencias_precios_motos').insert(payload);
    if (error) { setMensaje(`No se pudo guardar precio: ${error.message}`); return; }
    setResultado((prev) => ({ ...(prev || crearResultadoVacio()), precios_motos: listaSegura(prev?.precios_motos).filter((_, i) => i !== idx) }));
    setMensaje(`Referencia de precio guardada: ${[payload.marca, payload.modelo].filter(Boolean).join(' ')}.`);
  };

  const cambiarEstadoRapido = async (estacion, estado_actual) => {
    const { error } = await supabase
      .from('estaciones_servicio')
      .update({ estado_actual, fuente_reporte: 'Reporte Verificado', ultima_actualizacion: new Date().toISOString() })
      .eq('id', estacion.id);
    if (error) { setMensaje('No se pudo actualizar la estación.'); return; }
    setEstaciones((prev) => listaSegura(prev).map((e) => (e.id === estacion.id ? { ...e, estado_actual, fuente_reporte: 'Reporte Verificado' } : e)));
  };

  const marcarSugerenciaRevisada = async (sugerencia) => {
    if (!sugerencia?.id) return;
    setSugerenciaActualizando(sugerencia.id);
    const { error } = await supabase
      .from('sugerencias')
      .update({ estado: 'Revisada' })
      .eq('id', sugerencia.id);
    setSugerenciaActualizando(null);
    if (error) {
      console.error('Error actualizando sugerencia:', error);
      setMensaje('No se pudo marcar la sugerencia como revisada.');
      return;
    }
    setSugerencias((prev) => listaSegura(prev).map((item) => (
      item.id === sugerencia.id ? { ...item, estado: 'Revisada' } : item
    )));
    setMensaje('Sugerencia marcada como revisada.');
  };

  const eliminarSugerencia = async (sugerencia) => {
    if (!sugerencia?.id) return;
    const confirmar = window.confirm('¿Eliminar esta sugerencia? Esta acción no se puede deshacer.');
    if (!confirmar) return;
    setSugerenciaActualizando(sugerencia.id);
    const { error } = await supabase
      .from('sugerencias')
      .delete()
      .eq('id', sugerencia.id);
    setSugerenciaActualizando(null);
    if (error) {
      console.error('Error eliminando sugerencia:', error);
      setMensaje('No se pudo eliminar la sugerencia.');
      return;
    }
    setSugerencias((prev) => listaSegura(prev).filter((item) => item.id !== sugerencia.id));
    setMensaje('Sugerencia eliminada.');
  };

  if (cargando) {
    return <div className="admin-shell"><div className="admin-loading"><Loader2 size={22} className="admin-spin" /> Verificando acceso...</div></div>;
  }
  if (!autorizado) return null;

  const estacionesLista = listaSegura(estaciones);
  const comerciosLista = listaSegura(comercios);
  const sugerenciasLista = listaSegura(sugerencias);
  const sugerenciasPendientes = sugerenciasLista.filter((item) => item?.estado === 'Pendiente').length;
  const actualizacionesPreview = listaSegura(resultado?.estaciones);
  const noEncontradasPreview = listaSegura(resultado?.estaciones_no_encontradas);
  const preciosPreview = listaSegura(resultado?.precios_motos);
  const comerciosPreview = listaSegura(resultado?.comercios_detectados);
  const seleccionCount = actualizacionesPreview.filter((item) => seleccionadas?.[item.estacion_id]).length;

  return (
    <div className="admin-shell">
      <div className="admin-wrap">
        <header className="admin-header">
          <div>
            <span className="admin-kicker"><Shield size={14} strokeWidth={1.75} /> Acceso privado</span>
            <h1 className="admin-title">Panel Admin Biela</h1>
            <p className="admin-sub">Procesa reportes de WhatsApp y actualiza el radar en segundos.</p>
          </div>
          <button type="button" className="admin-btn admin-btn-ghost" onClick={cargarDatos} disabled={cargandoDatos}>
            <RefreshCw size={16} strokeWidth={1.75} className={cargandoDatos ? 'admin-spin' : ''} /> Actualizar
          </button>
        </header>

        <div className="admin-tabs">
          <button type="button" className={`admin-tab ${tab === 'whatsapp' ? 'active' : ''}`} onClick={() => setTab('whatsapp')}><Sparkles size={15} strokeWidth={1.75} /> WhatsApp a Radar</button>
          <button type="button" className={`admin-tab ${tab === 'gestion' ? 'active' : ''}`} onClick={() => setTab('gestion')}><Building2 size={15} strokeWidth={1.75} /> Estaciones y comercios</button>
          <button type="button" className={`admin-tab ${tab === 'sugerencias' ? 'active' : ''}`} onClick={() => setTab('sugerencias')}>
            <MessageSquarePlus size={15} strokeWidth={1.75} /> Sugerencias
            {sugerenciasPendientes > 0 && (
              <span className="admin-tab-badge tabular-nums">{sugerenciasPendientes}</span>
            )}
          </button>
        </div>

        {mensaje && <div className="admin-message">{mensaje}</div>}

        {tab === 'whatsapp' && (
          <motion.section className="admin-grid" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div className="admin-card admin-card-main">
              <div className="admin-card-head">
                <div>
                  <h2><Cpu size={18} strokeWidth={1.75} /> Ingesta de reportes de WhatsApp</h2>
                  <p>Pega mensajes o sube el .txt exportado. La IA detecta estaciones y propone el estado.</p>
                </div>
              </div>

              <textarea
                className="admin-textarea"
                value={textoWhatsapp}
                onChange={(e) => setTextoWhatsapp(e.target.value)}
                placeholder="Pega aquí los mensajes del grupo de WhatsApp..."
                rows={10}
              />

              <div className="admin-actions">
                <label className="admin-btn admin-btn-ghost admin-file-label">
                  <FileUp size={16} strokeWidth={1.75} /> Subir .txt exportado
                  <input type="file" accept=".txt,text/plain" onChange={manejarArchivo} hidden />
                </label>
                <button type="button" className="admin-btn admin-btn-primary" onClick={analizar} disabled={analizando}>
                  {analizando ? <Loader2 size={16} className="admin-spin" /> : <Sparkles size={16} strokeWidth={1.75} />}
                  {analizando ? 'Analizando...' : 'Analizar reportes con IA'}
                </button>
              </div>
            </div>

            <div className="admin-card">
              <div className="admin-card-head">
                <div>
                  <h2><BadgeCheck size={18} strokeWidth={1.75} /> Vista previa</h2>
                  <p>Confirma antes de tocar la base de datos.</p>
                </div>
                <button type="button" className="admin-btn admin-btn-primary" onClick={publicar} disabled={publicando || seleccionCount === 0}>
                  {publicando ? <Loader2 size={16} className="admin-spin" /> : <CheckCircle2 size={16} strokeWidth={1.75} />}
                  {publicando ? 'Publicando...' : `Publicar en el Radar (${seleccionCount})`}
                </button>
              </div>

              <div className="admin-results">
                {actualizacionesPreview.length === 0 && (
                  <div className="admin-empty">Sin resultados aún. Analiza un lote de mensajes para ver coincidencias.</div>
                )}
                {actualizacionesPreview.map((item) => {
                  const ed = ediciones?.[item.estacion_id] || {};
                  const checked = !!seleccionadas?.[item.estacion_id];
                  return (
                    <div key={item.estacion_id} className={`admin-result ${checked ? 'is-selected' : ''}`}>
                      <label className="admin-result-check">
                        <input type="checkbox" checked={checked} onChange={() => toggleSeleccion(item.estacion_id)} />
                        <span />
                      </label>
                      <div className="admin-result-body">
                        <div className="admin-result-top">
                          <strong>{item.nombre_estacion}</strong>
                          <span className="admin-result-time">{item.hora_mensaje || 'Hoy'}</span>
                        </div>
                        <p className="admin-result-evidence">"{item.resumen_evidencia || 'Sin evidencia textual'}"</p>
                        <div className="admin-result-controls">
                          <select value={ed.estado_actual || item.estado_actual} onChange={(e) => editarCampo(item.estacion_id, 'estado_actual', e.target.value)}>
                            {ESTADOS.map((v) => <option key={v} value={v}>{v}</option>)}
                          </select>
                          <select value={ed.nivel_cola || item.nivel_cola || 'Sin info'} onChange={(e) => editarCampo(item.estacion_id, 'nivel_cola', e.target.value)}>
                            {COLAS.map((v) => <option key={v} value={v}>{v}</option>)}
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {noEncontradasPreview.length > 0 && (
                <div className="admin-missing">
                  <div className="admin-missing-title">Mencionadas pero no registradas</div>
                  {noEncontradasPreview.map((item, idx) => (
                    <div key={`${item.nombre_mencionado}-${idx}`} className="admin-missing-item">
                      <div>
                        <strong>{item.nombre_mencionado}</strong>
                        <span>{item.estado_detectado || 'Sin estado'} · {item.nota || 'Sin nota'}</span>
                      </div>
                      <button type="button" className="admin-btn admin-btn-ghost admin-btn-small" onClick={() => setNuevaEstacion((prev) => ({ ...prev, nombre: item.nombre_mencionado }))}>
                        <Plus size={14} strokeWidth={1.75} /> Agregar al mapa
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {preciosPreview.length > 0 && (
                <div className="admin-missing">
                  <div className="admin-missing-title">Precios de motos detectados (referencia)</div>
                  {preciosPreview.map((item, idx) => (
                    <div key={`${item.marca}-${item.modelo}-${idx}`} className="admin-missing-item">
                      <div>
                        <strong>{[item.marca, item.modelo, item.year].filter(Boolean).join(' ') || 'Moto'}</strong>
                        <span>{item.precio_usd ? `USD ${item.precio_usd}` : 'Sin precio'}{item.kilometraje ? ` · ${item.kilometraje} km` : ''}{item.condicion_nota ? ` · ${item.condicion_nota}` : ''}</span>
                      </div>
                      <button type="button" className="admin-btn admin-btn-ghost admin-btn-small" onClick={() => guardarPrecioDetectado(item, idx)}>
                        <Plus size={14} strokeWidth={1.75} /> Guardar referencia
                      </button>
                    </div>
                  ))}
                  <p className="admin-result-evidence">Se guarda en referencias_precios_motos (fuente WhatsApp) cuando confirmas.</p>
                </div>
              )}

              {comerciosPreview.length > 0 && (
                <div className="admin-missing">
                  <div className="admin-missing-title">Caucheras / talleres detectados</div>
                  {comerciosPreview.map((item, idx) => (
                    <div key={`${item.nombre}-${idx}`} className="admin-missing-item">
                      <div>
                        <strong>{item.nombre}</strong>
                        <span>{item.categoria || 'Comercio'}{item.direccion ? ` · ${item.direccion}` : ''}{item.telefono_whatsapp ? ` · ${item.telefono_whatsapp}` : ''}</span>
                      </div>
                      <button type="button" className="admin-btn admin-btn-ghost admin-btn-small" onClick={() => guardarComercioDetectado(item, idx)}>
                        <Plus size={14} strokeWidth={1.75} /> Guardar comercio
                      </button>
                    </div>
                  ))}
                  <p className="admin-result-evidence">Solo comercios/talleres/caucheras. Mensajes de policía/alcabalas ignorados por instrucción.</p>
                </div>
              )}
            </div>
          </motion.section>
        )}

        {tab === 'gestion' && (
          <motion.section className="admin-grid" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div className="admin-card">
              <div className="admin-card-head">
                <div>
                  <h2><Plus size={18} strokeWidth={1.75} /> Agregar estación</h2>
                  <p>Registro rápido para nuevas bombas detectadas en campo.</p>
                </div>
              </div>
              <div className="admin-form-grid">
                <label><span>Nombre</span><input value={nuevaEstacion.nombre} onChange={(e) => setNuevaEstacion((p) => ({ ...p, nombre: e.target.value }))} placeholder="Ej. E/S Las Palmas" /></label>
                <label><span>Ciudad</span><input value={nuevaEstacion.ciudad} onChange={(e) => setNuevaEstacion((p) => ({ ...p, ciudad: e.target.value }))} placeholder="Ciudad" /></label>
                <label><span>Modalidad</span>
                  <select value={nuevaEstacion.tipo} onChange={(e) => setNuevaEstacion((p) => ({ ...p, tipo: e.target.value }))}>
                    <option value="Dólares">Dólares</option>
                    <option value="Subsidiada">Subsidiada</option>
                  </select>
                </label>
                <label><span>Dirección</span><input value={nuevaEstacion.direccion} onChange={(e) => setNuevaEstacion((p) => ({ ...p, direccion: e.target.value }))} placeholder="Referencia / dirección" /></label>
                <label><span>Latitud</span><input value={nuevaEstacion.latitud} onChange={(e) => setNuevaEstacion((p) => ({ ...p, latitud: e.target.value }))} placeholder="9.911" inputMode="decimal" /></label>
                <label><span>Longitud</span><input value={nuevaEstacion.longitud} onChange={(e) => setNuevaEstacion((p) => ({ ...p, longitud: e.target.value }))} placeholder="-67.353" inputMode="decimal" /></label>
              </div>
              <div className="admin-actions">
                <button type="button" className="admin-btn admin-btn-ghost" onClick={usarGpsNueva}><MapPin size={16} strokeWidth={1.75} /> Usar mi GPS actual</button>
                <button type="button" className="admin-btn admin-btn-primary" onClick={() => crearEstacion()} disabled={guardandoEstacion}>
                  {guardandoEstacion ? <Loader2 size={16} className="admin-spin" /> : <Plus size={16} strokeWidth={1.75} />} Guardar estación
                </button>
              </div>
            </div>

            <div className="admin-card">
              <div className="admin-card-head">
                <div>
                  <h2><Building2 size={18} strokeWidth={1.75} /> Estaciones registradas</h2>
                  <p>Cambio rápido de estado (marca como verificado).</p>
                </div>
              </div>
              <div className="admin-list">
                {estacionesLista.map((est) => (
                  <div key={est.id} className="admin-list-item">
                    <div className="admin-list-main">
                      <strong>{est.nombre}</strong>
                      <span>{est.ciudad || 'Sin ciudad'} · {est.tipo || 'Sin tipo'} {est.fuente_reporte === 'Reporte Verificado' ? '· Verificado' : ''}</span>
                    </div>
                    <div className="admin-list-actions">
                      <select value={est.estado_actual || 'Sin gasolina'} onChange={(e) => cambiarEstadoRapido(est, e.target.value)}>
                        {ESTADOS.map((v) => <option key={v} value={v}>{v}</option>)}
                      </select>
                    </div>
                  </div>
                ))}
                {estacionesLista.length === 0 && <div className="admin-empty">No hay estaciones cargadas.</div>}
              </div>

              <div className="admin-card-head admin-card-head-sub">
                <div>
                  <h2><Store size={18} strokeWidth={1.75} /> Comercios / auxilio</h2>
                  <p>Vista rápida (lectura) para validar cobertura.</p>
                </div>
              </div>
              <div className="admin-list admin-list-compact">
                {comerciosLista.map((c) => (
                  <div key={c.id} className="admin-list-item">
                    <div className="admin-list-main">
                      <strong>{c.nombre}</strong>
                      <span>{c.categoria || 'Comercio'} · {c.ciudad || 'Sin ciudad'} {c.abierto_24h ? '· 24h' : ''}</span>
                    </div>
                  </div>
                ))}
                {comerciosLista.length === 0 && <div className="admin-empty">No hay comercios cargados.</div>}
              </div>
            </div>
          </motion.section>
        )}

        {tab === 'sugerencias' && (
          <motion.section className="admin-grid admin-grid-single" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div className="admin-card">
              <div className="admin-card-head">
                <div>
                  <h2><MessageSquarePlus size={18} strokeWidth={1.75} /> Bandeja de Sugerencias</h2>
                  <p>{sugerenciasPendientes > 0 ? `${sugerenciasPendientes} pendiente${sugerenciasPendientes === 1 ? '' : 's'} de revisar.` : 'Todo al día. No hay sugerencias pendientes.'}</p>
                </div>
                <button type="button" className="admin-btn admin-btn-ghost" onClick={cargarDatos} disabled={cargandoDatos}>
                  <RefreshCw size={16} strokeWidth={1.75} className={cargandoDatos ? 'admin-spin' : ''} /> Actualizar
                </button>
              </div>

              <div className="admin-suggestions">
                {sugerenciasLista.length === 0 && (
                  <div className="admin-empty">Aún no hay sugerencias enviadas por los pilotos.</div>
                )}
                {sugerenciasLista.map((sugerencia) => {
                  const pendiente = sugerencia?.estado !== 'Revisada';
                  const actualizando = sugerenciaActualizando === sugerencia.id;
                  return (
                    <article key={sugerencia.id} className={`admin-suggestion${pendiente ? ' is-pending' : ''}`}>
                      <div className="admin-suggestion-top">
                        <span className="admin-suggestion-cat">{sugerencia.categoria || 'General'}</span>
                        <span className={`admin-suggestion-state${pendiente ? ' is-pending' : ' is-done'}`}>
                          {pendiente ? 'Pendiente' : 'Revisada'}
                        </span>
                      </div>
                      <div className="admin-suggestion-meta">
                        <strong>{sugerencia.nombre_usuario || 'Piloto Biela'}</strong>
                        <span>{sugerencia.correo_usuario || 'Sin correo'}</span>
                        <span className="admin-suggestion-date tabular-nums">{fechaRelativa(sugerencia.created_at)}</span>
                      </div>
                      <p className="admin-suggestion-message">{sugerencia.mensaje}</p>
                      <div className="admin-suggestion-actions">
                        {pendiente && (
                          <button
                            type="button"
                            className="admin-btn admin-btn-ghost admin-btn-small"
                            onClick={() => marcarSugerenciaRevisada(sugerencia)}
                            disabled={actualizando}
                          >
                            {actualizando ? <Loader2 size={14} className="admin-spin" /> : <CheckCircle2 size={14} strokeWidth={1.75} />}
                            Marcar revisada
                          </button>
                        )}
                        <button
                          type="button"
                          className="admin-btn admin-btn-ghost admin-btn-small admin-btn-danger"
                          onClick={() => eliminarSugerencia(sugerencia)}
                          disabled={actualizando}
                        >
                          {actualizando ? <Loader2 size={14} className="admin-spin" /> : <Trash2 size={14} strokeWidth={1.75} />}
                          Eliminar
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </motion.section>
        )}
      </div>
    </div>
  );
}
