import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { supabase } from '../supabase';
import {
  OFFLINE_SYNC_EVENT,
  getPendingCount,
  processSyncQueue,
} from '../utils/offlineStore';

export default function OfflineStatusPill() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [pendientes, setPendientes] = useState(0);
  const [sincronizando, setSincronizando] = useState(false);

  const actualizarPendientes = useCallback(async () => {
    setPendientes(await getPendingCount());
  }, []);

  const sincronizar = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if ((await getPendingCount()) === 0) return;

    setSincronizando(true);
    try {
      await processSyncQueue(supabase);
    } finally {
      setSincronizando(false);
      await actualizarPendientes();
    }
  }, [actualizarPendientes]);

  useEffect(() => {
    let activo = true;
    getPendingCount().then((cantidad) => {
      if (activo) setPendientes(cantidad);
    });

    const alVolverOnline = () => {
      setOnline(true);
      sincronizar();
    };
    const alPerderConexion = () => setOnline(false);
    const alSincronizar = () => actualizarPendientes();
    const temporizador = window.setInterval(() => {
      if (navigator.onLine) sincronizar();
    }, 25000);

    window.addEventListener('online', alVolverOnline);
    window.addEventListener('offline', alPerderConexion);
    window.addEventListener(OFFLINE_SYNC_EVENT, alSincronizar);

    return () => {
      activo = false;
      window.clearInterval(temporizador);
      window.removeEventListener('online', alVolverOnline);
      window.removeEventListener('offline', alPerderConexion);
      window.removeEventListener(OFFLINE_SYNC_EVENT, alSincronizar);
    };
  }, [actualizarPendientes, sincronizar]);

  if (online && pendientes === 0 && !sincronizando) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(6.25rem+env(safe-area-inset-bottom))] left-1/2 z-[7000] flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-500/30 bg-neutral-950/95 px-4 py-2 text-[11px] font-bold text-white shadow-xl backdrop-blur-md dark:border-lime-500/30"
    >
      {!online ? (
        <>
          <WifiOff size={14} strokeWidth={2.2} className="text-amber-400" />
          <span>Modo sin conexión • Datos locales activos</span>
        </>
      ) : (
        <>
          <RefreshCw size={14} strokeWidth={2.2} className="animate-spin text-lime-400" />
          <span className="tabular-nums">Sincronizando {pendientes} cambios...</span>
        </>
      )}
    </div>
  );
}
