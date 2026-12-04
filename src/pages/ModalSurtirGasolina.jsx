import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { enqueueOfflineMutation, esErrorDeRed, getLocalCache, saveLocalCache } from '../utils/offlineStore';

const NIVELES_COLA = ['Sin cola', 'Cola corta', 'Cola larga'];

export default function ModalSurtirGasolina({ motoId, userId, kilometrajeMoto = 0, onClose, onAnotado }) {
  const [litros, setLitros] = useState('');
  const [precioDolares, setPrecioDolares] = useState('');
  const [kilometrajeActual, setKilometrajeActual] = useState('');
  const [notas, setNotas] = useState('');
  const [estaciones, setEstaciones] = useState([]);
  const [modoLugar, setModoLugar] = useState('no');
  const [estacionId, setEstacionId] = useState('');
  const [lugarTexto, setLugarTexto] = useState('');
  const [actualizarRadar, setActualizarRadar] = useState(true);
  const [colaBomba, setColaBomba] = useState('Sin cola');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);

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
      const kmNumerico = parseFloat(kilometrajeActual);
      const sinConexion = typeof navigator !== 'undefined' && navigator.onLine === false;
      const fecha = new Date().toISOString().split('T')[0];

      const { data: motoActual } = sinConexion
        ? { data: null }
        : await supabase.from('motos').select('kilometraje').eq('id', motoId).maybeSingle();

      const kmGuardado = Number(motoActual?.kilometraje ?? kilometrajeMoto) || 0;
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

      if (avisoRadar) setError(avisoRadar);
      onAnotado?.();
      setTimeout(() => onClose(), 500);
    } catch (err) {
      console.error('Error guardando gasolina:', err);
      setError('Epa, hubo un pelón guardando el registro. Intenta de nuevo.');
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/70 backdrop-blur-sm animate-fade-in">
      <div className="bg-white dark:bg-[#1a1a1a] w-11/12 max-w-md rounded-2xl p-6 border border-neutral-200 dark:border-[#2a2a2a] shadow-lg relative animate-slide-up">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-neutral-500 hover:text-neutral-900 dark:text-gray-400 dark:hover:text-white transition-colors"
          aria-label="Cerrar"
        >
          X
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="bg-[#84cc16] p-2 rounded-full text-black">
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
          <div className="mb-4 p-3 rounded-lg bg-red-100 dark:bg-red-900/50 border border-red-300 dark:border-red-500 text-red-700 dark:text-red-200 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-neutral-500 dark:text-gray-400 uppercase tracking-wider">Litros</label>
              <input
                type="number"
                step="0.01"
                value={litros}
                onChange={(e) => setLitros(e.target.value)}
                placeholder="Ej: 5.5"
                className="p-3 rounded-xl border border-neutral-300 dark:border-gray-700 bg-neutral-50 dark:bg-[#2a2a2a] text-neutral-900 dark:text-white focus:outline-none focus:border-[#84cc16]"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-neutral-500 dark:text-gray-400 uppercase tracking-wider">Costo ($)</label>
              <input
                type="number"
                step="0.01"
                value={precioDolares}
                onChange={(e) => setPrecioDolares(e.target.value)}
                placeholder="Ej: 2.75"
                className="p-3 rounded-xl border border-neutral-300 dark:border-gray-700 bg-neutral-50 dark:bg-[#2a2a2a] text-neutral-900 dark:text-white focus:outline-none focus:border-[#84cc16]"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-neutral-500 dark:text-gray-400 uppercase tracking-wider">Kilometraje Actual</label>
            <input
              type="number"
              value={kilometrajeActual}
              onChange={(e) => setKilometrajeActual(e.target.value)}
              placeholder="¿Qué dice el tablero ahorita?"
              className="p-3 rounded-xl border border-neutral-300 dark:border-gray-700 bg-neutral-50 dark:bg-[#2a2a2a] text-neutral-900 dark:text-white focus:outline-none focus:border-[#84cc16]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-neutral-500 dark:text-gray-400 uppercase tracking-wider">Notas (Opcional)</label>
            <textarea
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Bomba Los Alpes, sin cola..."
              rows="2"
              className="p-3 rounded-xl border border-neutral-300 dark:border-gray-700 bg-neutral-50 dark:bg-[#2a2a2a] text-neutral-900 dark:text-white focus:outline-none focus:border-[#84cc16] resize-none"
            />
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-neutral-200 dark:border-gray-700 p-3">
            <label className="text-xs font-semibold text-neutral-500 dark:text-gray-400 uppercase tracking-wider">¿Dónde surtiste? (Opcional)</label>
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
                  className={`flex-1 min-h-10 rounded-lg px-2 py-2 text-[10px] font-bold transition-colors ${modoLugar === modo.id ? 'bg-[#84cc16] text-black' : 'bg-neutral-100 text-neutral-600 dark:bg-[#2a2a2a] dark:text-gray-300'}`}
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
                  className="w-full min-h-11 rounded-xl border border-neutral-300 dark:border-gray-700 bg-neutral-50 dark:bg-[#2a2a2a] p-3 text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#84cc16]"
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
                            className={`flex-1 min-h-10 rounded-lg border px-1 py-2 text-[10px] font-bold transition-colors ${colaBomba === nivel ? 'border-[#84cc16]/50 bg-[#84cc16]/15 text-lime-700 dark:text-lime-300' : 'border-neutral-300 text-neutral-600 dark:border-gray-600 dark:text-gray-300'}`}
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
                className="w-full min-h-11 rounded-xl border border-neutral-300 dark:border-gray-700 bg-neutral-50 dark:bg-[#2a2a2a] p-3 text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#84cc16]"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={cargando}
            className={`mt-2 w-full p-4 rounded-xl font-bold text-black transition-colors ${
              cargando
                ? 'bg-gray-400 dark:bg-gray-500 cursor-not-allowed'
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
