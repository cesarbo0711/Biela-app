import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, MessageSquarePlus, Send, X } from 'lucide-react';
import { supabase } from '../supabase';
import './ModalSugerencias.css';

const CATEGORIAS = [
  'Idea / Mejora',
  'Agregar bomba o taller',
  'Modelo de moto',
  'Reportar falla',
];

const MENSAJE_MINIMO = 10;

export default function ModalSugerencias({ isOpen, onClose }) {
  const [categoria, setCategoria] = useState(CATEGORIAS[0]);
  const [mensaje, setMensaje] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return undefined;
    const overflowPrevio = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const alPresionar = (evento) => {
      if (evento.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', alPresionar);
    return () => {
      document.body.style.overflow = overflowPrevio;
      window.removeEventListener('keydown', alPresionar);
    };
  }, [isOpen, onClose]);

  const cerrar = () => {
    if (enviando) return;
    setError('');
    setEnviado(false);
    setMensaje('');
    setCategoria(CATEGORIAS[0]);
    onClose?.();
  };

  const enviarOtra = () => {
    setEnviado(false);
    setError('');
    setMensaje('');
    setCategoria(CATEGORIAS[0]);
  };

  const enviar = async (evento) => {
    evento.preventDefault();
    const texto = mensaje.trim();

    if (texto.length < MENSAJE_MINIMO) {
      setError(`Escribe al menos ${MENSAJE_MINIMO} caracteres.`);
      return;
    }

    setEnviando(true);
    setError('');

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError('Inicia sesión para enviar una sugerencia.');
        return;
      }

      let nombre = user.user_metadata?.nombre
        || user.user_metadata?.full_name
        || user.user_metadata?.name
        || '';

      if (!nombre) {
        const { data: perfil } = await supabase
          .from('perfiles')
          .select('nombre')
          .eq('id', user.id)
          .maybeSingle();
        nombre = perfil?.nombre || '';
      }

      const { error: errorInsercion } = await supabase.from('sugerencias').insert({
        user_id: user.id,
        nombre_usuario: nombre || user.email || 'Piloto Biela',
        correo_usuario: user.email || '',
        categoria,
        mensaje: texto,
        estado: 'Pendiente',
      });

      if (errorInsercion) throw errorInsercion;

      setEnviado(true);
      setMensaje('');
    } catch (fallo) {
      console.error('Error enviando sugerencia:', fallo);
      setError('No se pudo enviar la sugerencia. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] flex items-end justify-center bg-black/80 p-0 backdrop-blur-md sm:items-center sm:p-4"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) cerrar();
      }}
    >
      <div
        className="sugerencias-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sugerencias-titulo"
      >
        <div className="sugerencias-head">
          <div className="sugerencias-head-copy">
            <span className="sugerencias-icon" aria-hidden="true">
              <MessageSquarePlus size={19} strokeWidth={1.8} />
            </span>
            <div>
              <h2 className="sugerencias-title" id="sugerencias-titulo">Sugerencias Biela</h2>
              <p className="sugerencias-sub">Tu reporte llega directo al equipo.</p>
            </div>
          </div>
          <button type="button" className="sugerencias-close" onClick={cerrar} aria-label="Cerrar sugerencias">
            <X size={18} strokeWidth={1.8} />
          </button>
        </div>

        {enviado ? (
          <div className="sugerencias-exito">
            <span className="sugerencias-exito-icon" aria-hidden="true">
              <CheckCircle2 size={30} strokeWidth={1.8} />
            </span>
            <h3>¡Recibido!</h3>
            <p>Gracias por ayudar a mejorar Biela. Revisaremos tu sugerencia muy pronto.</p>
            <div className="sugerencias-exito-actions">
              <button type="button" className="sugerencias-secondary" onClick={enviarOtra}>
                Enviar otra
              </button>
              <button type="button" className="sugerencias-submit" onClick={cerrar}>
                Cerrar
              </button>
            </div>
          </div>
        ) : (
          <form className="sugerencias-form" onSubmit={enviar}>
            <div className="sugerencias-field">
              <span className="sugerencias-label">Categoría</span>
              <div className="sugerencias-pills" role="group" aria-label="Categoría de la sugerencia">
                {CATEGORIAS.map((opcion) => (
                  <button
                    key={opcion}
                    type="button"
                    className={`sugerencias-pill${categoria === opcion ? ' is-active' : ''}`}
                    onClick={() => setCategoria(opcion)}
                    aria-pressed={categoria === opcion}
                  >
                    {opcion}
                  </button>
                ))}
              </div>
            </div>

            <div className="sugerencias-field">
              <label className="sugerencias-label" htmlFor="sugerencias-mensaje">Mensaje</label>
              <textarea
                id="sugerencias-mensaje"
                className="sugerencias-textarea"
                value={mensaje}
                onChange={(evento) => setMensaje(evento.target.value)}
                placeholder="Cuéntanos qué función te gustaría ver, qué bomba falta en tu ciudad o qué podemos mejorar..."
                rows={5}
                maxLength={1200}
              />
              <span className="sugerencias-hint">Mínimo {MENSAJE_MINIMO} caracteres · {mensaje.trim().length}/1200</span>
            </div>

            {error && <p className="sugerencias-error" role="alert">{error}</p>}

            <button type="submit" className="sugerencias-submit" disabled={enviando}>
              <Send size={17} strokeWidth={1.9} />
              {enviando ? 'Enviando...' : 'Enviar sugerencia'}
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
