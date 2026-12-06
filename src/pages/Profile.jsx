import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../supabase';
import { ProfileSkeleton } from '../components/BielaSkeletons.jsx';
import InstallPWAButton from '../components/InstallPWAButton';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Camera,
  FileCheck2,
  LogOut,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  User,
  X,
  ChevronDown,
  ChevronRight,
  Route,
  Wallet,
  Bot,
  MapPinned,
  BookOpen,
  Shield,
  MessageSquarePlus,
} from 'lucide-react';
import GuanteraDigital from '../components/GuanteraDigital';
import ModalSugerencias from '../components/ModalSugerencias';
import { obtenerResumenGuantera } from '../utils/guantera';
import {
  AVATAR_STYLE_DEFAULT,
  AVATAR_STYLES_SELECTABLE,
  avatarStyleFromUrl,
  buildAvatarUrl,
} from '../utils/avatarStyles';
import './Profile.css';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const CLAVES_TUTORIAL = [
  'biela_walkthrough_completado',
  'biela_tutorial_visto',
  'biela_tour_completado',
  'biela_tour_visto',
];

function crearSemilla() {
  return Math.random().toString(36).substring(2, 10);
}

function esEstiloValido(estilo) {
  return AVATAR_STYLES_SELECTABLE.some(({ key }) => key === estilo);
}

function esAvatarSubido(url, seed) {
  return seed === 'custom' || (Boolean(url) && !url.includes('api.dicebear.com'));
}

const GUIDE_ITEMS = [
  {
    id: 'ocr',
    icon: Camera,
    title: 'OCR de odómetro',
    text: 'Desde tu moto o al cargar gasolina, toca "Escanear KM con cámara" y apunta al tablero. Biela detecta el número y tú lo confirmas antes de guardar.',
  },
  {
    id: 'radar',
    icon: MapPinned,
    title: 'Radar y calculadora USD/Bs',
    text: 'En el mapa puedes buscar bombas, filtrar por combustible, calcular litros por monto y ver el equivalente en USD o Bs con tasa BCV referencial.',
  },
  {
    id: 'rodada',
    icon: Route,
    title: 'Rodada GPS',
    text: 'Inicia una rodada para medir distancia y tiempo real. Al finalizar, la telemetría se guarda y se suma al odómetro cuando corresponde.',
  },
  {
    id: 'guantera',
    icon: Wallet,
    title: 'Guantera offline',
    text: 'Guarda documentos, fotos y fechas importantes en tu teléfono. Si no hay señal, Biela conserva tus datos y sincroniza al volver la conexión.',
  },
  {
    id: 'bujia',
    icon: Bot,
    title: 'BujIA texto, foto y voz',
    text: 'Pregunta por texto, envía una foto de la pieza o usa voz. BujIA te orienta con el contexto de tu moto y también funciona como apoyo en ruta.',
  },
];

function GuiaPilotoModal({ open, onClose, onRepeatTour }) {
  const [openId, setOpenId] = useState('ocr');

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <AnimatePresence>
      <motion.div
        className="profile-guia-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      >
        <motion.div
          className="profile-guia-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Guía del Piloto Biela"
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          transition={{ type: 'spring', stiffness: 320, damping: 30 }}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="profile-guia-head">
            <div className="profile-guia-head-copy">
              <h3>Guía del Piloto Biela</h3>
              <p className="profile-guia-subtitle">Todo lo nuevo, explicado en claro.</p>
            </div>
            <button
              type="button"
              className="profile-guia-close"
              onClick={onClose}
              aria-label="Cerrar guía"
            >
              <X size={18} strokeWidth={1.75} />
            </button>
          </div>

          <div className="profile-guia-body">
            <button type="button" className="profile-guide-tour-btn" onClick={onRepeatTour}>
              <span className="profile-guide-tour-btn-icon">
                <BookOpen size={18} strokeWidth={1.75} />
              </span>
              <span className="profile-guide-tour-btn-copy">
                <strong>Repetir recorrido visual en el Garaje</strong>
                <small>Abre el tutorial interactivo de 4 pasos</small>
              </span>
              <ChevronRight size={18} strokeWidth={1.75} />
            </button>

            <div className="profile-guia-accordions">
              {GUIDE_ITEMS.map((item) => {
                const Icon = item.icon;
                const isOpen = openId === item.id;
                return (
                  <div key={item.id} className={`profile-guia-item ${isOpen ? 'open' : ''}`}>
                    <button
                      type="button"
                      className="profile-guia-item-head"
                      onClick={() => setOpenId(isOpen ? null : item.id)}
                      aria-expanded={isOpen}
                    >
                      <span className="profile-guia-item-icon">
                        <Icon size={18} strokeWidth={1.75} />
                      </span>
                      <span className="profile-guia-item-title">{item.title}</span>
                      <ChevronDown size={18} strokeWidth={1.75} className="profile-guia-chevron" />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          className="profile-guia-item-body"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.22 }}
                        >
                          <p>{item.text}</p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}

export default function Profile({ usuario, isLightMode, toggleTheme }) {
  const navigate = useNavigate();
  const inputFotoRef = useRef(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [mostrarGuantera, setMostrarGuantera] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [cargandoInicial, setCargandoInicial] = useState(true);
  const [subiendoAvatar, setSubiendoAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [guiaOpen, setGuiaOpen] = useState(false);
  const [modalSugerenciasAbierto, setModalSugerenciasAbierto] = useState(false);

  const semillaInicial = crearSemilla();
  const [perfil, setPerfil] = useState({
    nombre: 'César Borrego',
    telefono: '',
    residencia: 'San Juan de los Morros, Venezuela',
    avatar_seed: semillaInicial,
    avatar_style: AVATAR_STYLE_DEFAULT,
    avatar_url: buildAvatarUrl(AVATAR_STYLE_DEFAULT, semillaInicial),
    es_admin: false,
  });

  useEffect(() => {
    async function cargarPerfil() {
      if (!usuario) {
        setCargandoInicial(false);
        return;
      }

      try {
        const { data } = await supabase
          .from('perfiles')
          .select('*')
          .eq('id', usuario.id)
          .maybeSingle();

        if (data) {
          const avatarUrlGuardada = data.avatar_url || '';
          const personalizado = esAvatarSubido(avatarUrlGuardada, data.avatar_seed);
          const semilla = data.avatar_seed && data.avatar_seed !== 'custom'
            ? data.avatar_seed
            : crearSemilla();
          const estilo = avatarStyleFromUrl(avatarUrlGuardada);

          setPerfil({
            nombre: data.nombre || 'César Borrego',
            telefono: data.telefono || '',
            residencia: data.residencia || 'San Juan de los Morros, Venezuela',
            avatar_seed: personalizado ? 'custom' : semilla,
            avatar_style: personalizado ? 'custom' : estilo,
            avatar_url: avatarUrlGuardada || buildAvatarUrl(estilo, semilla),
            es_admin: data.es_admin === true,
          });
        }
      } catch (error) {
        console.error('Error al cargar el perfil:', error);
      } finally {
        setCargandoInicial(false);
      }
    }
    cargarPerfil();
  }, [usuario]);

  const cerrarSesion = async () => {
    await supabase.auth.signOut();
    navigate('/');
  };

  const manejarCambio = (e) => {
    const { name, value } = e.target;
    setPerfil((prev) => ({ ...prev, [name]: value }));
  };

  const refrescarAvatar = () => {
    setAvatarError('');
    setPerfil((prev) => {
      const estilo = esEstiloValido(prev.avatar_style) ? prev.avatar_style : AVATAR_STYLE_DEFAULT;
      const semilla = crearSemilla();
      return {
        ...prev,
        avatar_seed: semilla,
        avatar_style: estilo,
        avatar_url: buildAvatarUrl(estilo, semilla),
      };
    });
  };

  const seleccionarEstilo = (estilo) => {
    setAvatarError('');
    setPerfil((prev) => {
      const semilla = prev.avatar_seed && prev.avatar_seed !== 'custom'
        ? prev.avatar_seed
        : crearSemilla();
      return {
        ...prev,
        avatar_seed: semilla,
        avatar_style: estilo,
        avatar_url: buildAvatarUrl(estilo, semilla),
      };
    });
  };

  const subirFoto = async (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo || !usuario?.id) return;

    if (!archivo.type.startsWith('image/')) {
      setAvatarError('Selecciona una imagen válida.');
      return;
    }

    if (archivo.size > MAX_AVATAR_BYTES) {
      setAvatarError('La imagen debe pesar menos de 5 MB.');
      return;
    }

    setSubiendoAvatar(true);
    setAvatarError('');

    try {
      const extension = archivo.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const ruta = `${usuario.id}/avatar-${Date.now()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(ruta, archivo, { upsert: true, contentType: archivo.type });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('avatars').getPublicUrl(ruta);
      setPerfil((prev) => ({
        ...prev,
        avatar_seed: 'custom',
        avatar_style: 'custom',
        avatar_url: data.publicUrl,
      }));
    } catch (error) {
      console.error('Error subiendo avatar:', error);
      setAvatarError('No se pudo subir la foto. Intenta de nuevo.');
    } finally {
      setSubiendoAvatar(false);
    }
  };

  const guardarPerfil = async (e) => {
    e.preventDefault();
    setGuardando(true);

    const avatarSeed = perfil.avatar_seed || crearSemilla();
    const avatarUrlFinal = esAvatarSubido(perfil.avatar_url, avatarSeed)
      ? perfil.avatar_url
      : buildAvatarUrl(
        esEstiloValido(perfil.avatar_style) ? perfil.avatar_style : AVATAR_STYLE_DEFAULT,
        avatarSeed,
      );

    const { error } = await supabase
      .from('perfiles')
      .upsert({
        id: usuario.id,
        nombre: perfil.nombre,
        residencia: perfil.residencia,
        telefono: perfil.telefono,
        avatar_seed: avatarSeed,
        avatar_url: avatarUrlFinal,
        updated_at: new Date().toISOString(),
      });

    if (error) {
      console.error('Error guardando perfil:', error);
      alert('Hubo un error al guardar los cambios.');
    } else {
      setIsModalOpen(false);
    }
    setGuardando(false);
  };

  const repetirRecorrido = () => {
    try {
      CLAVES_TUTORIAL.forEach((clave) => localStorage.removeItem(clave));
      if (usuario?.id) localStorage.removeItem(`biela_tour_visto_${usuario.id}`);
      localStorage.setItem('biela_forzar_tutorial', 'true');
    } catch (error) {
      console.error('No se pudo preparar el tutorial:', error);
    }
    setGuiaOpen(false);
    navigate('/dashboard?tutorial=1');
  };

  const resumenGuantera = useMemo(
    () => obtenerResumenGuantera(usuario?.id || 'invitado'),
    [usuario?.id],
  );
  const avatarPersonalizado = esAvatarSubido(perfil.avatar_url, perfil.avatar_seed);
  const avatarUrl = perfil.avatar_url
    || buildAvatarUrl(
      esEstiloValido(perfil.avatar_style) ? perfil.avatar_style : AVATAR_STYLE_DEFAULT,
      perfil.avatar_seed || perfil.nombre || 'piloto',
    );

  if (cargandoInicial) return <ProfileSkeleton />;

  return (
    <div className="biela-fade-in profile-container fade-in">
      <div className="profile-header">
        <div className="avatar-wrapper-main">
          <img src={avatarUrl} alt="Avatar de perfil" className="profile-avatar-img" />
        </div>
        <h2 className="profile-email">{perfil.nombre || usuario?.email}</h2>
        <p className="profile-residencia">{perfil.residencia}</p>
        <span className="profile-badge">
          <User size={12} strokeWidth={2.4} /> Piloto Oficial
        </span>
      </div>

      <div className="profile-actions">
        <button type="button" className="btn-menu-item gpane" onClick={() => setIsModalOpen(true)}>
          <Settings size={18} strokeWidth={1.8} />
          <span>Configuración de cuenta</span>
        </button>
        <button
          type="button"
          className="btn-menu-item gpane profile-guide-menu-btn"
          onClick={() => setGuiaOpen(true)}
        >
          <BookOpen size={18} strokeWidth={1.8} />
          <span>Guía del Piloto Biela</span>
          <ChevronRight size={16} strokeWidth={1.75} className="profile-guide-menu-arrow" />
        </button>
        <button
          type="button"
          className="btn-menu-item gpane"
          onClick={() => setModalSugerenciasAbierto(true)}
        >
          <MessageSquarePlus size={18} strokeWidth={1.8} />
          <span>Enviar sugerencias o reportar</span>
        </button>
        {perfil?.es_admin === true && (
          <button type="button" className="btn-menu-item gpane" onClick={() => navigate('/admin')}>
            <Shield size={18} strokeWidth={1.8} />
            <span>Panel Admin</span>
          </button>
        )}
        <button type="button" className="btn-menu-item gpane" onClick={() => setMostrarGuantera(true)}>
          <FileCheck2 size={18} strokeWidth={1.8} />
          <span className="min-w-0 flex-1">Guantera Digital</span>
          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-extrabold ${
            resumenGuantera.tono === 'ok'
              ? 'border-lime-500/40 bg-lime-500/10 text-lime-700 dark:text-lime-300'
              : resumenGuantera.tono === 'warn'
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : resumenGuantera.tono === 'danger'
                  ? 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300'
                  : 'border-black/10 text-[var(--text-muted)] dark:border-white/10'
          }`}>
            {resumenGuantera.etiqueta}
          </span>
        </button>
        <InstallPWAButton variant="profile" />
        <button type="button" onClick={toggleTheme} className="btn-theme gpane">
          {isLightMode ? <Moon size={17} strokeWidth={1.8} /> : <Sun size={17} strokeWidth={1.8} />}
          <span>{isLightMode ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}</span>
        </button>
        <button type="button" onClick={cerrarSesion} className="btn-logout-large gpane">
          <LogOut size={18} strokeWidth={1.8} />
          <span>Cerrar sesión</span>
        </button>
      </div>

      {isModalOpen && (
        <div className="modal-overlay" role="presentation" onMouseDown={(e) => {
          if (e.target === e.currentTarget) setIsModalOpen(false);
        }}>
          <div className="modal-content gpane" role="dialog" aria-modal="true" aria-label="Editar perfil">
            <button type="button" className="btn-close-modal" onClick={() => setIsModalOpen(false)} aria-label="Cerrar">
              <X size={17} />
            </button>
            <h3>Editar Perfil</h3>

            <form onSubmit={guardarPerfil} className="profile-form">
              <div className="avatar-edit-container">
                <div className="avatar-preview-wrap">
                  <img src={avatarUrl} alt="Vista previa del avatar" className="avatar-preview-small" />
                  {!avatarPersonalizado && (
                    <button type="button" onClick={refrescarAvatar} className="btn-refresh-avatar" aria-label="Generar nuevo avatar" title="Generar nuevo avatar">
                      <RefreshCw size={15} strokeWidth={2} />
                    </button>
                  )}
                </div>

                <div className="avatar-style-picker" role="group" aria-label="Tipo de avatar">
                  {AVATAR_STYLES_SELECTABLE.map(({ key, label }) => (
                    <button
                      key={key}
                      type="button"
                      className={`avatar-style-option${!avatarPersonalizado && perfil.avatar_style === key ? ' is-active' : ''}`}
                      onClick={() => seleccionarEstilo(key)}
                      aria-pressed={!avatarPersonalizado && perfil.avatar_style === key}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <input
                  ref={inputFotoRef}
                  type="file"
                  accept="image/*"
                  className="avatar-file-input"
                  onChange={subirFoto}
                />
                <button
                  type="button"
                  className={`btn-upload-avatar${avatarPersonalizado ? ' is-active' : ''}`}
                  onClick={() => inputFotoRef.current?.click()}
                  disabled={subiendoAvatar}
                  aria-pressed={avatarPersonalizado}
                >
                  <Camera size={15} strokeWidth={1.8} />
                  <span>{subiendoAvatar ? 'Subiendo...' : 'Foto propia'}</span>
                </button>
                {avatarError && <p className="avatar-error">{avatarError}</p>}
              </div>

              <div className="form-group">
                <label htmlFor="perfil-nombre">Nombre Completo</label>
                <input
                  id="perfil-nombre"
                  type="text"
                  name="nombre"
                  value={perfil.nombre}
                  onChange={manejarCambio}
                  placeholder="Ej: Carlos Pérez"
                />
              </div>

              <div className="form-group">
                <label htmlFor="perfil-residencia">Lugar de Residencia</label>
                <input
                  id="perfil-residencia"
                  type="text"
                  name="residencia"
                  value={perfil.residencia}
                  onChange={manejarCambio}
                  placeholder="Ej: Caracas"
                />
              </div>

              <div className="form-group">
                <label htmlFor="perfil-telefono">Número de Teléfono</label>
                <input
                  id="perfil-telefono"
                  type="tel"
                  name="telefono"
                  value={perfil.telefono}
                  onChange={manejarCambio}
                  placeholder="Ej: 0414-1234567"
                />
              </div>

              <button type="submit" className="btn-save-profile" disabled={guardando}>
                {guardando ? 'Guardando...' : 'Guardar Cambios'}
              </button>
            </form>
          </div>
        </div>
      )}

      <GuiaPilotoModal
        open={guiaOpen}
        onClose={() => setGuiaOpen(false)}
        onRepeatTour={repetirRecorrido}
      />

      <ModalSugerencias
        isOpen={modalSugerenciasAbierto}
        onClose={() => setModalSugerenciasAbierto(false)}
      />

      {mostrarGuantera && (
        <div className="modal-overlay" role="presentation" onMouseDown={(evento) => {
          if (evento.target === evento.currentTarget) setMostrarGuantera(false);
        }}>
          <div className="modal-content gpane" role="dialog" aria-modal="true" aria-label="Guantera Digital">
            <button type="button" className="btn-close-modal" onClick={() => setMostrarGuantera(false)} aria-label="Cerrar">
              <X size={17} />
            </button>
            <h3>Guantera Digital</h3>
            <GuanteraDigital key={usuario?.id || 'invitado'} usuario={usuario} enModal />
          </div>
        </div>
      )}
    </div>
  );
}
