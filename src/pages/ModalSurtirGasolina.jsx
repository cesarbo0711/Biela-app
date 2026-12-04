import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { supabase } from '../supabase';
import { enqueueOfflineMutation, esErrorDeRed, getLocalCache, saveLocalCache } from '../utils/offlineStore';
import { leerKilometrajeDesdeImagen } from '../utils/odometroOcr';

const NIVELES_COLA = ['Sin cola', 'Cola corta', 'Cola larga'];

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

export default function ModalSurtirGasolina({ motoId, userId, kilometrajeMoto = 0, onClose, onAnotado }) {
  const [litros, setLitros] = useState('');
  const [precioDolares, setPrecioDolares] = useState('');
  const [kilometrajeActual, setKilometrajeActual] = useState('');
  const [fechaCarga, setFechaCarga] = useState(() => fechaHoyLocal());
  const [notas, setNotas] = useState('');
  const [estaciones, setEstaciones] = useState([]);
  const [modoLugar, setModoLugar] = useState('no');
  const [estacionId, setEstacionId] = useState('');
  const [lugarTexto, setLugarTexto] = useState('');
  const [actualizarRadar, setActualizarRadar] = useState(true);
  const [colaBomba, setColaBomba] = useState('Sin cola');
  const [cargando, setCargando] = useState(false);
  const [leyendoOdometro, setLeyendoOdometro] = useState(false);
  const [avisoOdometro, setAvisoOdometro] = useState('');
  const [error, setError] = useState(null);
  const inputFotoOdometroRef = useRef(null);
  const fechaMin = fechaHaceDiasLocal(3);
  const fechaMax = fechaHoyLocal();

  useEffect(() => {
    let activo = true;
    supabase
      .from('estaciones_servicio')
      .select('id, nombre, confirmaciones')
      .order('nombre', { ascending: true })
      .then(({ data, error: cargaError }) => {
        if (!activo) return;
        if (!cargaError && data) setEstaciones(data);
      });
    return () => { activo = false; };
  }, []);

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
      setKilometrajeActual(String(valor));
      setAvisoOdometro(`Odómetro leído: ${valor.toLocaleString('es-VE')} km`);
    } catch {
      setAvisoOdometro('No se pudo leer claro, ingrésalo manual.');
    } finally {
      setLeyendoOdometro(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setCargando(true);
    setError(null);

    if (!litros || !precioDolares || !kilometrajeActual) {
      setError('Pana, llena todos los números obligatorios.');
      setCargando(false);
      return;
    }

    try {
      const litrosNumerico = parseFloat(litros);
      const precioNumerico = parseFloat(precioDolares);
      const kmNumerico = parseInt(kilometrajeActual, 10);
      const kmMinimo = Number(kilometrajeMoto) || 0;
      const sinConexion = typeof navigator !== 'undefined' && navigator.onLine === false;
      const fechaMinima = fechaHaceDiasLocal(3);
      const fechaHoy = fechaHoyLocal();
      const fecha = fechaCarga || fechaHoy;

      if (!Number.isFinite(kmNumerico) || kmNumerico < 0) {
        setError('Ingresa un kilometraje válido.');
        setCargando(false);
        return;
      }
      if (kmNumerico < kmMinimo) {
        setError(`El odómetro no puede ser menor al actual (${kmMinimo.toLocaleString('es-VE')} km).`);
        setCargando(false);
        return;
      }
      if (fecha < fechaMinima || fecha > fechaHoy) {
        setError('Solo puedes registrar datos de hoy o hasta un máximo de 3 días atrás para mantener la bitácora verificable.');
        setCargando(false);
        return;
      }
      if (!userId) {
        setError('No se pudo identificar tu sesión. Cierra e intenta de nuevo.');
        setCargando(false);
        return;
      }

      const { data: motoActual } = sinConexion
        ? { data: null }
        : await supabase.from('motos').select('kilometraje').eq('id', motoId).maybeSingle();

      const kmGuardado = Number(motoActual?.kilometraje ?? kmMinimo) || 0;
      const estacionSeleccionada = modoLugar === 'bomba'
        ? estaciones.find((item) => item.id === estacionId)
        : null;
      const lugarGuardado = modoLugar === 'otro'
        ? lugarTexto.trim()
        : estacionSeleccionada?.nombre || null;

      const payloadGasolina = {
        user_id: userId,
        moto_id: motoId,
        litros: litrosNumerico,
        precio_dolares: precioNumerico,
        kilometraje: kmNumerico,
        fecha,
        notas: notas || 'Tanque full',
        estacion_id: estacionSeleccionada?.id || null,
        lugar_texto: lugarGuardado,
      };

      let errorGasolina = null;
      if (!sinConexion) {
        const { error: dbError } = await supabase.from('registro_gasolina').insert(payloadGasolina);
        errorGasolina = dbError;
      }

      if (sinConexion || esErrorDeRed(errorGasolina)) {
        await enqueueOfflineMutation({
          table: 'registro_gasolina',
          action: 'insert',
          payload: payloadGasolina,
        });

        const cacheGasolina = await getLocalCache(`gasolina_${motoId}`, []);
        await saveLocalCache(`gasolina_${motoId}`, [...(Array.isArray(cacheGasolina) ? cacheGasolina : []), {
          ...payloadGasolina,
          id: `offline-${Date.now()}`,
          pendiente: true,
        }]);

        if (Number.isFinite(kmNumerico) && kmNumerico > kmGuardado) {
          await enqueueOfflineMutation({
            table: 'motos',
            action: 'update',
            payload: { kilometraje: kmNumerico },
            matchFilter: { id: motoId },
          });
          if (userId) {
            const cacheMotos = await getLocalCache(`motos_${userId}`, []);
            const motosActualizadas = Array.isArray(cacheMotos)
              ? cacheMotos.map((moto) => (moto.id === motoId ? { ...moto, kilometraje: kmNumerico } : moto))
              : cacheMotos;
            await saveLocalCache(`motos_${userId}`, motosActualizadas);
          }
        }

        if (estacionSeleccionada && actualizarRadar) {
          await enqueueOfflineMutation({
            table: 'estaciones_servicio',
            action: 'update',
            payload: {
              estado_actual: 'Surtiendo',
              nivel_cola: colaBomba,
              ultima_actualizacion: new Date().toISOString(),
              confirmaciones: (estacionSeleccionada.confirmaciones || 0) + 1,
            },
            matchFilter: { id: estacionSeleccionada.id },
          });
        }

        onAnotado?.({ pendiente: true, mensaje: 'Guardado localmente. Se sincronizará al recuperar señal.' });
        onClose();
        return;
      }

      if (errorGasolina) throw errorGasolina;

      if (Number.isFinite(kmNumerico) && kmNumerico > kmGuardado) {
        const { error: odometroError } = await supabase
          .from('motos')
          .update({ kilometraje: kmNumerico })
          .eq('id', motoId);
        if (odometroError) throw odometroError;
      }

      let avisoRadar = '';
      if (estacionSeleccionada && actualizarRadar) {
        const { error: radarError } = await supabase
          .from('estaciones_servicio')
          .update({
            estado_actual: 'Surtiendo',
            nivel_cola: colaBomba,
            ultima_actualizacion: new Date().toISOString(),
            confirmaciones: (estacionSeleccionada.confirmaciones || 0) + 1,
          })
          .eq('id', estacionSeleccionada.id);

        if (radarError) avisoRadar = 'El tanqueo se guardó, pero no se pudo actualizar el Radar.';
      }

      if (avisoRadar) {
        setError(avisoRadar);
        onAnotado?.();
        return;
      }

      onAnotado?.();
      onClose();
    } catch (err) {
      console.error('Error guardando gasolina:', err);
      setError('Epa, hubo un pelón guardando el registro. Intenta de nuevo.');
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-lg dark:border-[#2a2a2a] dark:bg-[#1a1a1a]">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full border border-neutral-200 text-neutral-500 transition-colors hover:text-neutral-900 dark:border-white/10 dark:text-gray-400 dark:hover:text-white"
          aria-label="Cerrar"
        >
          <X size={16} strokeWidth={2} />
        </button>

        <div className="mb-6 flex items-center gap-3 pr-10">
          <div className="rounded-full bg-[#84cc16] p-2 text-black">
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="3" y1="22" x2="21" y2="22"></line>
              <line x1="4" y1="9" x2="20" y2="9"></line>
              <path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"></path>
              <path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"></path>
            </svg>
          </div>
          <h3 className="text-xl font-bold text-neutral-900 dark:text-white">Surtir Gasolina</h3>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-300 bg-red-100 p-3 text-sm text-red-700 dark:border-red-500 dark:bg-red-900/50 dark:text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-gray-400">Litros</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={litros}
                onChange={(e) => setLitros(e.target.value)}
                placeholder="Ej: 5.5"
                className="min-h-12 rounded-xl border border-neutral-300 bg-neutral-50 p-3 text-base text-neutral-900 focus:border-[#84cc16] focus:outline-none dark:border-gray-700 dark:bg-[#2a2a2a] dark:text-white"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-gray-400">Costo ($)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={precioDolares}
                onChange={(e) => setPrecioDolares(e.target.value)}
                placeholder="Ej: 2.75"
                className="min-h-12 rounded-xl border border-neutral-300 bg-neutral-50 p-3 text-base text-neutral-900 focus:border-[#84cc16] focus:outline-none dark:border-gray-700 dark:bg-[#2a2a2a] dark:text-white"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-gray-400">Kilometraje Actual</label>
            <div className="flex gap-2">
              <input
                type="number"
                min={Number(kilometrajeMoto) || 0}
                value={kilometrajeActual}
                onChange={(e) => setKilometrajeActual(e.target.value)}
                placeholder="¿Qué dice el tablero?"
                className="min-h-12 w-full min-w-0 rounded-xl border border-neutral-300 bg-neutral-50 p-3 text-base text-neutral-900 focus:border-[#84cc16] focus:outline-none dark:border-gray-700 dark:bg-[#2a2a2a] dark:text-white"
              />
              <button
                type="button"
                onClick={() => inputFotoOdometroRef.current?.click()}
                disabled={leyendoOdometro}
                aria-label="Leer odómetro desde foto"
                title="Leer odómetro desde foto"
                className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-lime-500/40 bg-lime-500/10 text-lime-700 disabled:opacity-60 dark:text-lime-300"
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
            <p className="text-[10px] text-neutral-500 dark:text-gray-400">
              {leyendoOdometro ? 'Leyendo odómetro...' : (avisoOdometro || 'Puedes escribirlo o leerlo con foto.')}
            </p>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-gray-400">Fecha</label>
            <input
              type="date"
              min={fechaMin}
              max={fechaMax}
              value={fechaCarga}
              onChange={(e) => setFechaCarga(e.target.value)}
              className="min-h-12 rounded-xl border border-neutral-300 bg-neutral-50 p-3 text-base text-neutral-900 focus:border-[#84cc16] focus:outline-none dark:border-gray-700 dark:bg-[#2a2a2a] dark:text-white"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-gray-400">Notas (Opcional)</label>
            <textarea
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Bomba Los Alpes, sin cola..."
              rows="2"
              className="resize-none rounded-xl border border-neutral-300 bg-neutral-50 p-3 text-base text-neutral-900 focus:border-[#84cc16] focus:outline-none dark:border-gray-700 dark:bg-[#2a2a2a] dark:text-white"
            />
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-3 dark:border-gray-700">
            <label className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-gray-400">¿Dónde surtiste? (Opcional)</label>
            <div className="flex gap-2">
              {[
                { id: 'no', label: 'No especificar' },
                { id: 'bomba', label: 'Bomba registrada' },
                { id: 'otro', label: 'Otro sitio' },
              ].map((modo) => (
                <button
                  key={modo.id}
                  type="button"
                  onClick={() => setModoLugar(modo.id)}
                  className={`min-h-10 flex-1 rounded-lg px-2 py-2 text-[10px] font-bold transition-colors ${modoLugar === modo.id ? 'bg-[#84cc16] text-black' : 'bg-neutral-100 text-neutral-600 dark:bg-[#2a2a2a] dark:text-gray-300'}`}
                >
                  {modo.label}
                </button>
              ))}
            </div>

            {modoLugar === 'bomba' && (
              <>
                <select
                  value={estacionId}
                  onChange={(e) => setEstacionId(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-neutral-300 bg-neutral-50 p-3 text-sm text-neutral-900 focus:border-[#84cc16] focus:outline-none dark:border-gray-700 dark:bg-[#2a2a2a] dark:text-white"
                >
                  <option value="">Selecciona una bomba</option>
                  {estaciones.map((estacion) => (
                    <option key={estacion.id} value={estacion.id}>{estacion.nombre}</option>
                  ))}
                </select>

                {estacionId && (
                  <div className="rounded-lg border border-[#84cc16]/30 bg-[#84cc16]/5 p-3">
                    <label className="flex min-h-10 items-center gap-2 text-xs font-bold text-neutral-800 dark:text-neutral-100">
                      <input
                        type="checkbox"
                        checked={actualizarRadar}
                        onChange={(e) => setActualizarRadar(e.target.checked)}
                        className="h-4 w-4 accent-[#84cc16]"
                      />
                      Actualizar estado de esta bomba en el Radar
                    </label>
                    {actualizarRadar && (
                      <div className="mt-2 flex gap-2">
                        {NIVELES_COLA.map((nivel) => (
                          <button
                            key={nivel}
                            type="button"
                            onClick={() => setColaBomba(nivel)}
                            className={`min-h-10 flex-1 rounded-lg border px-1 py-2 text-[10px] font-bold transition-colors ${colaBomba === nivel ? 'border-[#84cc16]/50 bg-[#84cc16]/15 text-lime-700 dark:text-lime-300' : 'border-neutral-300 text-neutral-600 dark:border-gray-600 dark:text-gray-300'}`}
                          >
                            {nivel}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {modoLugar === 'otro' && (
              <input
                type="text"
                value={lugarTexto}
                onChange={(e) => setLugarTexto(e.target.value)}
                placeholder="Ej. Pimpina, Bomba en carretera"
                maxLength={80}
                className="min-h-11 w-full rounded-xl border border-neutral-300 bg-neutral-50 p-3 text-sm text-neutral-900 focus:border-[#84cc16] focus:outline-none dark:border-gray-700 dark:bg-[#2a2a2a] dark:text-white"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={cargando || leyendoOdometro}
            className={`mt-2 min-h-12 w-full rounded-xl p-4 font-bold text-black transition-colors ${
              cargando || leyendoOdometro
                ? 'cursor-not-allowed bg-gray-400 dark:bg-gray-500'
                : 'bg-[#84cc16] hover:bg-[#65a30d] active:scale-95'
            }`}
          >
            {cargando ? 'Anotando...' : 'Guardar Recarga'}
          </button>
        </form>
      </div>
    </div>
  );
}
