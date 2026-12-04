import { useEffect, useState } from 'react';
import { CalendarDays, ImagePlus, ShieldCheck, Trash2 } from 'lucide-react';
import {
  DOCUMENTOS_GUANTERA,
  guardarDocumentosGuanteraOffline,
  leerDocumentosGuantera,
  leerDocumentosGuanteraOffline,
  obtenerEstadoDocumento,
} from '../utils/guantera';

function leerArchivoComoDataUrl(archivo) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(String(lector.result || ''));
    lector.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    lector.readAsDataURL(archivo);
  });
}

export default function GuanteraDigital({ usuario, enModal = false }) {
  const userId = usuario?.id || 'invitado';
  const [documentos, setDocumentos] = useState(() => leerDocumentosGuantera(userId));
  const [guardado, setGuardado] = useState(false);

  useEffect(() => {
    let activo = true;
    leerDocumentosGuanteraOffline(userId).then((datos) => {
      if (activo) setDocumentos(datos);
    });
    return () => {
      activo = false;
    };
  }, [userId]);

  const guardar = async () => {
    try {
      await guardarDocumentosGuanteraOffline(userId, documentos);
      setGuardado(true);
      window.setTimeout(() => setGuardado(false), 2200);
    } catch {
      setGuardado(false);
    }
  };

  const manejarImagen = async (clave, archivo) => {
    if (!archivo) return;
    try {
      const dataUrl = await leerArchivoComoDataUrl(archivo);
      setDocumentos((prev) => ({ ...prev, [`${clave}_img`]: dataUrl }));
    } catch {
      // Si la lectura falla, se mantiene el documento actual.
    }
  };

  return (
    <section className={enModal ? '' : 'mt-6 rounded-[2rem] border border-black/5 bg-[var(--bg-surface)] p-5 shadow-sm dark:border-white/10'}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-lime-700 dark:text-lime-300">Disponible sin conexión</p>
          <h2 className="mt-1 text-base font-black">Guantera Digital</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
            Guarda tus vencimientos y fotos para mostrarlos en una alcabala, incluso sin señal.
          </p>
        </div>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-lime-500/40 bg-lime-500/10 text-lime-700 dark:text-lime-300">
          <ShieldCheck size={19} strokeWidth={2} />
        </span>
      </div>

      <div className="mt-5 space-y-3">
        {DOCUMENTOS_GUANTERA.map((documento) => {
          const estado = obtenerEstadoDocumento(documentos[documento.clave]);
          const Icono = estado.Icono;
          const imagen = documentos[`${documento.clave}_img`];
          return (
            <div key={documento.clave} className="rounded-2xl border border-black/5 bg-black/[0.02] p-4 dark:border-white/10 dark:bg-white/5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-black">{documento.etiqueta}</p>
                  <span className={`mt-2 inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-extrabold ${
                    estado.tono === 'ok'
                      ? 'border-lime-500/40 bg-lime-500/10 text-lime-700 dark:text-lime-300'
                      : estado.tono === 'warn'
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        : estado.tono === 'danger'
                          ? 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300'
                          : 'border-black/10 text-[var(--text-muted)] dark:border-white/10'
                  }`}>
                    <Icono size={12} strokeWidth={2.2} /> {estado.etiqueta}
                  </span>
                </div>
                <input
                  type="date"
                  value={documentos[documento.clave]}
                  onChange={(evento) => setDocumentos((prev) => ({ ...prev, [documento.clave]: evento.target.value }))}
                  aria-label={`Fecha de vencimiento de ${documento.etiqueta}`}
                  className="min-h-12 w-full rounded-xl border border-black/10 bg-[var(--bg-base)] px-2 text-base text-[var(--text-main)] focus:border-lime-500 focus:outline-none dark:border-white/10 sm:w-[148px]"
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-black/10 px-3 text-[11px] font-bold text-[var(--text-main)] transition-colors hover:border-lime-500 dark:border-white/10">
                  <ImagePlus size={14} strokeWidth={2} />
                  {imagen ? 'Cambiar foto' : 'Agregar foto'}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(evento) => {
                      manejarImagen(documento.clave, evento.target.files?.[0]);
                      evento.target.value = '';
                    }}
                  />
                </label>
                {imagen && (
                  <button
                    type="button"
                    onClick={() => setDocumentos((prev) => ({ ...prev, [`${documento.clave}_img`]: '' }))}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-red-500/30 px-3 text-[11px] font-bold text-red-600 dark:text-red-300"
                  >
                    <Trash2 size={14} strokeWidth={2} />
                    Quitar foto
                  </button>
                )}
              </div>

              {imagen && (
                <img
                  src={imagen}
                  alt={`Documento ${documento.etiqueta}`}
                  loading="lazy"
                  className="mt-3 max-h-44 w-full rounded-xl border border-black/10 object-cover dark:border-white/10"
                />
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={guardar}
        className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#FF9B71] bg-[#FF9B71] text-xs font-extrabold text-[#17181a] transition-colors hover:brightness-105 dark:border-[#84cc16] dark:bg-[#84cc16] dark:text-[#050505]"
      >
        {guardado ? <ShieldCheck size={15} strokeWidth={2.2} /> : <CalendarDays size={15} strokeWidth={2.2} />}
        {guardado ? 'Guardado en este teléfono' : 'Guardar guantera'}
      </button>
    </section>
  );
}
