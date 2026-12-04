import Dexie from 'dexie';

export const OFFLINE_SYNC_EVENT = 'biela-sync-completed';

export const BielaOfflineDB = new Dexie('BielaOfflineDB');

BielaOfflineDB.version(1).stores({
  cacheKv: 'key',
  syncQueue: '++id, table, status, createdAt',
});

let sincronizando = false;

export function esErrorDeRed(error) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;

  const mensaje = String(error?.message ?? error?.error?.message ?? error ?? '').toLowerCase();
  return [
    'failed to fetch',
    'networkerror',
    'network request failed',
    'network error',
    'fetch failed',
    'load failed',
    'timeout',
  ].some((fragmento) => mensaje.includes(fragmento));
}

export async function saveLocalCache(key, data) {
  try {
    await BielaOfflineDB.cacheKv.put({
      key,
      data,
      updatedAt: Date.now(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function getLocalCache(key, fallback = null) {
  try {
    const registro = await BielaOfflineDB.cacheKv.get(key);
    return registro?.data ?? fallback;
  } catch {
    return fallback;
  }
}

export async function removeLocalCache(key) {
  try {
    await BielaOfflineDB.cacheKv.delete(key);
    return true;
  } catch {
    return false;
  }
}

export async function enqueueOfflineMutation({
  table,
  action,
  payload,
  matchFilter = null,
  onConflict = null,
}) {
  try {
    const id = await BielaOfflineDB.syncQueue.add({
      table,
      action,
      payload,
      matchFilter,
      onConflict,
      createdAt: new Date().toISOString(),
      status: 'pending',
    });
    return id;
  } catch {
    return null;
  }
}

export async function getPendingMutations(table = null) {
  try {
    const registros = table
      ? await BielaOfflineDB.syncQueue.where('table').equals(table).toArray()
      : await BielaOfflineDB.syncQueue.orderBy('id').toArray();
    return registros.filter((registro) => registro.status !== 'synced');
  } catch {
    return [];
  }
}

export async function getPendingCount() {
  const pendientes = await getPendingMutations();
  return pendientes.length;
}

export async function getPendingRodadas(motoId) {
  const pendientes = await getPendingMutations('rodadas_telemetria');

  return pendientes
    .filter((mutacion) => (
      mutacion.action === 'upsert'
      && (!motoId || mutacion.payload?.moto_id === motoId)
    ))
    .map((mutacion) => ({
      ...(mutacion.payload || {}),
      id: mutacion.payload?.id || `pendiente-${mutacion.id}`,
      localId: mutacion.payload?.id,
      pendiente: true,
      fecha_inicio: mutacion.payload?.fecha_inicio || mutacion.createdAt,
      sumado_al_odometro: mutacion.payload?.sumado_al_odometro !== false,
    }));
}

async function aplicarMutacion(supabase, mutacion) {
  const payload = { ...(mutacion.payload || {}) };
  const metaRodada = payload._biela_rodada_meta;
  if (metaRodada) delete payload._biela_rodada_meta;

  if (mutacion.table === 'rodadas_telemetria' && mutacion.action === 'upsert' && metaRodada) {
    const opciones = mutacion.onConflict ? { onConflict: mutacion.onConflict } : undefined;
    const { error: errorInsert } = await supabase.from(mutacion.table).upsert(payload, opciones);
    if (errorInsert) throw errorInsert;

    if (metaRodada.sumarOdometro && !metaRodada.odometroAplicado) {
      const { data: motoActual, error: errorMoto } = await supabase
        .from('motos')
        .select('kilometraje')
        .eq('id', metaRodada.motoId)
        .single();
      if (errorMoto) throw errorMoto;

      const kilometraje = Math.max(0, Number(motoActual?.kilometraje) || 0)
        + Math.max(0, Math.round(Number(metaRodada.kmASumar) || 0));
      const { error: errorUpdate } = await supabase
        .from('motos')
        .update({ kilometraje })
        .eq('id', metaRodada.motoId);
      if (errorUpdate) throw errorUpdate;
    }
    return;
  }

  let consulta = supabase.from(mutacion.table);

  if (mutacion.action === 'insert') {
    const { error } = await consulta.insert(payload);
    if (error) throw error;
    return;
  }

  if (mutacion.action === 'upsert') {
    const opciones = mutacion.onConflict ? { onConflict: mutacion.onConflict } : undefined;
    const { error } = await consulta.upsert(payload, opciones);
    if (error) throw error;
    return;
  }

  if (mutacion.action === 'update') {
    consulta = consulta.update(payload);
    const filtros = Object.entries(mutacion.matchFilter || {});
    if (filtros.length === 0) throw new Error('La mutación offline no tiene filtros de actualización.');
    filtros.forEach(([columna, valor]) => {
      consulta = consulta.eq(columna, valor);
    });
    const { error } = await consulta;
    if (error) throw error;
    return;
  }

  throw new Error(`Acción offline no soportada: ${mutacion.action}`);
}

export async function processSyncQueue(supabase) {
  if (!supabase) return { sincronizadas: 0, fallidas: 0, pendientes: 0 };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { sincronizadas: 0, fallidas: 0, pendientes: await getPendingCount() };
  }
  if (sincronizando) return { sincronizadas: 0, fallidas: 0, pendientes: await getPendingCount() };

  sincronizando = true;
  let sincronizadas = 0;
  let fallidas = 0;

  try {
    const pendientes = await getPendingMutations();

    for (const mutacion of pendientes) {
      try {
        await aplicarMutacion(supabase, mutacion);
        await BielaOfflineDB.syncQueue.delete(mutacion.id);
        sincronizadas += 1;
      } catch (error) {
        fallidas += 1;
        await BielaOfflineDB.syncQueue.update(mutacion.id, {
          status: 'error',
          lastError: String(error?.message || error || 'Error desconocido'),
          lastAttempt: Date.now(),
        });
        if (esErrorDeRed(error)) break;
        break;
      }
    }
  } finally {
    sincronizando = false;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(OFFLINE_SYNC_EVENT, {
        detail: {
          sincronizadas,
          fallidas,
          pendientes: await getPendingCount(),
        },
      }));
    }
  }

  return {
    sincronizadas,
    fallidas,
    pendientes: await getPendingCount(),
  };
}
