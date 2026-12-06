import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BadgeDollarSign,
  Bike,
  Bot,
  Briefcase,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Compass,
  Eye,
  EyeOff,
  FileText,
  Fuel,
  Gauge,
  KeyRound,
  LifeBuoy,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Menu,
  Moon,
  Navigation,
  Phone,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  TrendingUp,
  User,
  Wallet,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { supabase } from '../supabase';
import InstallPWAButton from '../components/InstallPWAButton';
import { buildAvatarUrl } from '../utils/avatarStyles';
import './LandingLobby.css';

const BIELA_LOGO = '/favicon.ico';

const NAV_LINKS = [
  { label: 'El Pasaporte Digital', href: '#pasaporte' },
  { label: 'Funciones', href: '#funciones' },
  { label: 'Auxilio 24/7', href: '#auxilio' },
  { label: 'Preguntas', href: '#preguntas' },
];

const AVATARS = [
  'https://api.dicebear.com/9.x/notionists/svg?seed=Andres',
  'https://api.dicebear.com/9.x/micah/svg?seed=Maria',
  'https://api.dicebear.com/9.x/glass/svg?seed=Carlos',
];

const CIUDADES_RAPIDAS = ['San Juan', 'Caracas', 'Valencia', 'Maracay', 'Barquisimeto'];

const MARCAS_RAPIDAS = ['Bera', 'Empire', 'AVA', 'Suzuki', 'Yamaha', 'Toro'];

const AVATAR_STYLES_REGISTRO = [
  { key: 'notionists', label: 'Ilustrado' },
  { key: 'micah', label: 'Urbano' },
  { key: 'glass', label: 'Abstracto' },
];

const OBJETIVOS_BIELA = [
  {
    key: 'mantenimiento',
    title: 'Controlar aceite y evitar fallas',
    detail: 'Alertas preventivas y bitácora sin olvidos',
    icon: Wrench,
  },
  {
    key: 'gasolina',
    title: 'Medir gasto de gasolina y Km/L',
    detail: 'Control real en USD y Bolívares BCV',
    icon: Fuel,
  },
  {
    key: 'reventa',
    title: 'Subir el valor de reventa de mi moto',
    detail: 'Pasaporte QR verificable para traspasos',
    icon: QrCode,
  },
  {
    key: 'asistencia',
    title: 'Ubicar gasolina y auxilio en vía',
    detail: 'Radar comunitario y talleres 24/7',
    icon: Compass,
  },
];

const USOS_MOTO = [
  {
    key: 'trabajo',
    title: 'Trabajo / Delivery / Mototaxi',
    detail: 'Uso intensivo diario',
    resumen: 'Trabajo / Delivery',
    icon: Briefcase,
  },
  {
    key: 'personal',
    title: 'Transporte personal / Diario',
    detail: 'Casa, universidad u oficina',
    resumen: 'Transporte personal',
    icon: Navigation,
  },
  {
    key: 'recreativo',
    title: 'Rutas y fines de semana',
    detail: 'Uso recreativo o paseos',
    resumen: 'Rutas y paseos',
    icon: Gauge,
  },
];

const KM_SEMANALES = [
  { label: 'Menos de 100 km', value: 80 },
  { label: '100 – 300 km', value: 200 },
  { label: 'Más de 300 km', value: 400 },
];

function crearSemilla() {
  return Math.random().toString(36).substring(2, 10);
}

const TESTIMONIALS = [
  {
    kicker: 'COMPRA-VENTA TRANSPARENTE',
    quote: 'Vendí mi Bera en dos días. Le pasé el enlace de mi Biela-Historial por WhatsApp y el comprador vio cada aceite, repuesto y kilómetro. Se acabaron los cuentos y hasta defendí mejor precio.',
    name: 'Andrés R.',
    role: 'Motorizado · Caracas',
    avatar: AVATARS[0],
    variant: 'lime',
  },
  {
    kicker: 'RESCATE EN RUTA',
    quote: 'Se me espichó un caucho de noche. Toqué el Modo Emergencia de BujIA, seguí los 3 pasos y desde Auxilio Vial contacté una cauchera 24/7. No me quedé varada sin rumbo.',
    name: 'María G.',
    role: 'Bera + Empire · Maracay',
    avatar: AVATARS[1],
    variant: 'dark',
  },
  {
    kicker: 'CONTROL DE GASTOS',
    quote: 'Ahora sé exactamente cuánto me cuesta cada kilómetro. Con la tasa BCV integrada veo rendimiento en Km/L y gasto mensual en USD y bolívares sin hacer cuentas a mano.',
    name: 'Carlos M.',
    role: 'Motorizado · Valencia',
    avatar: AVATARS[2],
    variant: 'dark',
  },
];

const FAQS = [
  {
    question: '¿Cómo calcula Biela el valor estimado de mi moto?',
    answer: 'El Libro Azul cruza marca, modelo y año de tu moto con reportes reales de compra-venta en tu zona. Calcula el rango en USD con mínimo, máximo y mediana, y si tienes mantenimientos recientes en Biela agrega la etiqueta "Con historial verificado en Biela".',
  },
  {
    question: '¿Puedo usar Biela sin señal?',
    answer: 'Sí. Biela es Offline-First: puedes consultar tu garaje, guardar documentos en la Guantera y registrar acciones clave sin conexión. La app guarda los cambios en tu dispositivo.',
  },
  {
    question: '¿Qué pasa cuando vuelve internet?',
    answer: 'Biela sincroniza automáticamente la cola pendiente con tu cuenta cuando recuperas conexión. No tienes que repetir los registros ni exportar nada manualmente.',
  },
  {
    question: '¿Cómo exporto la Hoja de Vida PDF?',
    answer: 'Desde el detalle de tu moto toca «Hoja de Vida (PDF)». Biela arma un documento con ficha técnica, odómetro certificado, servicios, repuestos y rendimiento real, listo para compartir al traspasar.',
  },
];

function mapAuthError(message) {
  const value = (message || '').toLowerCase();
  if (value.includes('invalid login credentials') || value.includes('invalid credentials')) return 'Correo o clave incorrectos.';
  if (value.includes('email not confirmed')) return 'Debes confirmar tu correo antes de entrar. Revisa tu bandeja.';
  if (value.includes('user already registered') || value.includes('already registered')) return 'Este correo ya está registrado. Intenta iniciar sesión.';
  if (value.includes('password should be at least')) return 'La contraseña debe tener al menos 6 caracteres.';
  if (value.includes('unable to validate email') || value.includes('invalid email')) return 'Ingresa un correo electrónico válido.';
  if (value.includes('signup requires a valid password')) return 'Ingresa una contraseña válida.';
  if (value.includes('rate limit') || value.includes('too many requests')) return 'Demasiados intentos. Espera un momento y vuelve a intentar.';
  return message || 'Ocurrió un error. Intenta de nuevo.';
}

function HeroVisual() {
  return (
    <motion.div
      className="landing-hero-visual"
      initial={{ opacity: 0, y: 34, rotate: -1.5 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={{ duration: 0.7, delay: 0.08 }}
    >
      <div className="landing-visual-orbit" aria-hidden="true" />

      <motion.div
        className="landing-float-widget landing-float-doc"
        initial={{ opacity: 0, x: -18 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.5, delay: 0.35 }}
        whileHover={{ y: -4 }}
      >
        <span className="landing-float-icon landing-float-icon-doc"><FileText size={18} /></span>
        <span>
          <strong>Biela-Historial PDF</strong>
          <small>Verificado</small>
        </span>
        <span className="landing-float-check"><Check size={14} strokeWidth={3} /></span>
      </motion.div>

      <motion.div
        className="landing-float-widget landing-float-fuel"
        initial={{ opacity: 0, x: 18 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.5, delay: 0.45 }}
        whileHover={{ y: -4 }}
      >
        <span className="landing-float-icon landing-float-icon-fuel"><Fuel size={18} /></span>
        <span>
          <strong>Rendimiento: 38.4 Km/L</strong>
          <small>$0.013/km</small>
        </span>
      </motion.div>

      <div className="landing-app-frame">
        <div className="landing-app-top">
          <span className="landing-app-brand">
            <span className="landing-app-brand-logo-wrap rounded-lg overflow-hidden border border-black/10 dark:border-white/10 shadow-sm">
              <img src={BIELA_LOGO} alt="" className="landing-app-brand-logo object-cover" />
            </span>
            BIELA
          </span>
          <span className="landing-app-status"><span /> En vivo</span>
        </div>

        <div className="landing-moto-card">
          <div className="landing-moto-card-glow" aria-hidden="true" />
          <div className="landing-moto-card-head">
            <div>
              <span>MI GARAJE</span>
              <strong>Bera 150</strong>
            </div>
            <span className="landing-moto-card-badge">OK</span>
          </div>
          <div className="landing-moto-odometer">
            <Gauge size={18} />
            <strong>8.420</strong>
            <span>KM</span>
          </div>
          <div className="landing-moto-traffic">Aceite óptimo • Faltan 1,240 km</div>
          <div className="landing-moto-meter"><span /></div>
          <div className="landing-moto-meta">
            <span>Aceite 20W-50</span>
            <strong>72%</strong>
          </div>
          <div className="landing-moto-meta">
            <span>Rendimiento</span>
            <strong>38.4 Km/L</strong>
          </div>
        </div>

        <div className="landing-app-bars" aria-hidden="true">
          <span style={{ height: '38%' }} />
          <span style={{ height: '62%' }} />
          <span style={{ height: '48%' }} />
          <span style={{ height: '84%' }} />
          <span style={{ height: '56%' }} />
          <span style={{ height: '94%' }} />
          <span style={{ height: '70%' }} />
        </div>

        <div className="landing-app-bottom">
          <span><FileText size={15} /> Hoja de Vida</span>
          <span><LifeBuoy size={15} /> Auxilio 24/7</span>
          <span><Bot size={15} /> BujIA</span>
        </div>
      </div>

      <motion.div
        className="landing-phone-mini"
        initial={{ opacity: 0, y: 22, rotate: 5 }}
        animate={{ opacity: 1, y: 0, rotate: 0 }}
        transition={{ duration: 0.6, delay: 0.28 }}
        whileHover={{ y: -5 }}
      >
        <div className="landing-phone-mini-top">
          <span className="landing-phone-mini-avatar"><Bot size={15} /></span>
          <span>BujIA</span>
          <span className="landing-phone-mini-live">EN VÍA</span>
        </div>
        <p>Modo Emergencia activo. Te conecto con una cauchera cerca de ti.</p>
        <div className="landing-phone-mini-chips">
          <span>Sin chispa</span>
          <span>Caucho espichado</span>
        </div>
      </motion.div>
    </motion.div>
  );
}

function CertificatePreview() {
  return (
    <motion.div
      className="landing-certificate"
      initial={{ opacity: 0, y: 28, rotate: 2 }}
      whileInView={{ opacity: 1, y: 0, rotate: 1 }}
      viewport={{ once: true, amount: 0.25 }}
      whileHover={{ rotate: 0, y: -6 }}
      transition={{ duration: 0.5, type: 'spring', stiffness: 160, damping: 20 }}
    >
      <div className="landing-certificate-head">
        <div>
          <span className="landing-certificate-mark">BIELA</span>
          <strong>BIELA — HOJA DE VIDA VEHICULAR</strong>
        </div>
        <span className="landing-certificate-code"><ShieldCheck size={13} /> #BIE-894A</span>
      </div>

      <div className="landing-certificate-hero">
        <div>
          <span>VEHÍCULO</span>
          <strong>Bera 150 · 2022</strong>
        </div>
        <div>
          <span>ODÓMETRO CERTIFICADO</span>
          <strong>8.420 km</strong>
        </div>
      </div>

      <div className="landing-certificate-table">
        <div className="landing-certificate-row landing-certificate-row-head">
          <span>SERVICIO</span>
          <span>KM</span>
          <span>ESTADO</span>
        </div>
        <div className="landing-certificate-row">
          <span>Cambio de Aceite 20W-50</span>
          <span>7.180</span>
          <span><Check size={12} /> Verificado</span>
        </div>
        <div className="landing-certificate-row">
          <span>Kit de Arrastre</span>
          <span>6.940</span>
          <span><Check size={12} /> Verificado</span>
        </div>
        <div className="landing-certificate-row">
          <span>Bujía NGK</span>
          <span>6.120</span>
          <span><Check size={12} /> Verificado</span>
        </div>
      </div>

      <div className="landing-certificate-stamp">LISTO PARA TRASPASO</div>
      <p className="landing-certificate-note">Emitido por Biela · Historial verificable por enlace</p>
    </motion.div>
  );
}

function AuthModal({ initialMode, onClose }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [recoverMode, setRecoverMode] = useState(false);
  const [recoverEmail, setRecoverEmail] = useState('');
  const [recoverLoading, setRecoverLoading] = useState(false);
  const [recoverError, setRecoverError] = useState('');
  const [recoverInfo, setRecoverInfo] = useState('');
  const [wizardStep, setWizardStep] = useState(1);
  const [objetivos, setObjetivos] = useState([]);
  const [usoPrincipal, setUsoPrincipal] = useState('');
  const [kmSemanales, setKmSemanales] = useState(0);
  const [nombre, setNombre] = useState('');
  const [residencia, setResidencia] = useState('');
  const [telefono, setTelefono] = useState('');
  const [avatarSeed, setAvatarSeed] = useState('');
  const [avatarStyle, setAvatarStyle] = useState('notionists');
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState('');
  const [motoMarca, setMotoMarca] = useState('');
  const [motoModelo, setMotoModelo] = useState('');
  const [motoYear, setMotoYear] = useState('');
  const [motoKilometraje, setMotoKilometraje] = useState('');
  const [confirmacion, setConfirmacion] = useState(null);
  const avatarInputRef = useRef(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const cambiarTab = (nuevoTab) => {
    setTab(nuevoTab);
    setError('');
    setInfo('');
    if (nuevoTab === 'register') {
      setWizardStep(1);
      setConfirmacion(null);
    }
  };

  const avatarGenerado = buildAvatarUrl(avatarStyle, avatarSeed || nombre || 'biela');
  const avatarUrl = avatarPreviewUrl || avatarGenerado;
  const fortaleza = password.length >= 10 ? 3 : password.length >= 6 ? 2 : password.length > 0 ? 1 : 0;
  const tieneMoto = Boolean(motoMarca.trim() && motoModelo.trim());
  const kilometrajeMoto = Number.parseInt(motoKilometraje, 10) || 0;
  const usoSeleccionado = USOS_MOTO.find((uso) => uso.key === usoPrincipal);
  const kmSeleccionado = KM_SEMANALES.find((opcion) => opcion.value === kmSemanales);
  const IconoUso = usoSeleccionado?.icon;

  useEffect(() => () => {
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
  }, [avatarPreviewUrl]);

  const manejarFotoAvatar = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Selecciona una imagen válida para tu foto de perfil.');
      return;
    }
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setError('');
    setAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
  };

  const quitarFotoAvatar = () => {
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(null);
    setAvatarPreviewUrl('');
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    setError('');
    setInfo('');
    const cleanEmail = email.trim();

    if (!cleanEmail || !password) {
      setError('Completa tu correo y contraseña.');
      return;
    }
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setLoading(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      if (authError) throw authError;
      onClose();
    } catch (authError) {
      setError(mapAuthError(authError?.message));
    } finally {
      setLoading(false);
    }
  };

  const volverPaso = () => {
    setError('');
    setWizardStep((paso) => Math.max(1, paso - 1));
  };

  const alternarObjetivo = (objetivo) => {
    setError('');
    setObjetivos((actuales) => (
      actuales.includes(objetivo)
        ? actuales.filter((item) => item !== objetivo)
        : [...actuales, objetivo]
    ));
  };

  const avanzarIntencion = (event) => {
    event.preventDefault();
    setError('');
    if (!objetivos.length) {
      setError('Elige al menos una prioridad para personalizar tu experiencia.');
      return;
    }
    setWizardStep(2);
  };

  const avanzarRutina = (event) => {
    event.preventDefault();
    setError('');
    if (!usoPrincipal || !kmSemanales) {
      setError('Completa tu uso principal y kilometraje semanal para continuar.');
      return;
    }
    setWizardStep(3);
  };

  const avanzarIdentidad = (event) => {
    event.preventDefault();
    setError('');
    if (!nombre.trim()) {
      setError('Escribe tu nombre o apodo para continuar.');
      return;
    }
    setWizardStep(4);
  };

  const avanzarMoto = (event) => {
    event.preventDefault();
    setError('');
    const hayDatos = [motoMarca, motoModelo, motoYear, motoKilometraje].some((valor) => String(valor).trim());
    if (hayDatos && (!motoMarca.trim() || !motoModelo.trim())) {
      setError('Completa marca y modelo, o toca Omitir este paso.');
      return;
    }
    setWizardStep(5);
  };

  const omitirMoto = () => {
    setError('');
    setMotoMarca('');
    setMotoModelo('');
    setMotoYear('');
    setMotoKilometraje('');
    setWizardStep(5);
  };

  const handleRegister = async (event) => {
    event.preventDefault();
    setError('');
    setInfo('');

    const cleanNombre = nombre.trim();
    const cleanResidencia = residencia.trim();
    const cleanTelefono = telefono.trim();
    const cleanEmail = email.trim();
    const cleanMarca = motoMarca.trim();
    const cleanModelo = motoModelo.trim();
    const objetivoPrincipal = objetivos.join(',');
    const yearMoto = Number.parseInt(motoYear, 10) || null;
    const kmMoto = Number.parseInt(motoKilometraje, 10) || 0;

    if (!objetivos.length) {
      setWizardStep(1);
      setError('Elige al menos una prioridad para personalizar tu experiencia.');
      return;
    }
    if (!usoPrincipal || !kmSemanales) {
      setWizardStep(2);
      setError('Completa tu uso principal y kilometraje semanal para continuar.');
      return;
    }
    if (!cleanNombre) {
      setWizardStep(3);
      setError('Escribe tu nombre o apodo para continuar.');
      return;
    }
    if (!cleanEmail || !password) {
      setError('Completa tu correo y contraseña.');
      return;
    }
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setLoading(true);
    try {
      const { data, error: authError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            nombre: cleanNombre,
            residencia: cleanResidencia,
            telefono: cleanTelefono,
            avatar_seed: avatarFile ? 'custom' : (avatarSeed || cleanNombre),
            avatar_url: avatarGenerado,
            objetivo_principal: objetivoPrincipal,
            tipo_uso: usoPrincipal,
            km_semanales_estimados: kmSemanales,
            onboarding_completado: true,
          },
        },
      });

      if (authError) throw authError;

      if (data?.user && data.session) {
        let avatarUrlFinal = avatarGenerado;

        if (avatarFile) {
          const ext = (avatarFile.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
          const rutaAvatar = `${data.user.id}/avatar-${Date.now()}.${ext}`;
          const { error: uploadError } = await supabase.storage
            .from('avatars')
            .upload(rutaAvatar, avatarFile, { upsert: true });

          if (uploadError) {
            console.error('No se pudo subir la foto de perfil:', uploadError.message);
          } else {
            const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(rutaAvatar);
            avatarUrlFinal = urlData?.publicUrl || avatarGenerado;
          }
        }

        const { error: perfilError } = await supabase.from('perfiles').upsert({
          id: data.user.id,
          nombre: cleanNombre,
          residencia: cleanResidencia,
          telefono: cleanTelefono,
          avatar_seed: avatarFile ? 'custom' : (avatarSeed || cleanNombre),
          avatar_url: avatarUrlFinal,
          objetivo_principal: objetivoPrincipal,
          tipo_uso: usoPrincipal,
          km_semanales_estimados: kmSemanales,
          onboarding_completado: true,
        });
        if (perfilError) console.error('No se pudo guardar el perfil:', perfilError.message);

        if (cleanMarca && cleanModelo) {
          const { error: motoError } = await supabase.from('motos').insert({
            user_id: data.user.id,
            marca: cleanMarca,
            modelo: cleanModelo,
            year: yearMoto,
            kilometraje: kmMoto,
          });
          if (motoError) console.error('No se pudo guardar la moto inicial:', motoError.message);
        }

        try {
          localStorage.setItem(`biela_bienvenida_nueva_${data.user.id}`, JSON.stringify({
            nombre: cleanNombre,
            objetivo_principal: objetivoPrincipal,
            tipo_uso: usoPrincipal,
            km_semanales_estimados: kmSemanales,
            creadoEn: Date.now(),
          }));
        } catch (storageError) {
          console.error('No se pudo guardar la bienvenida local:', storageError);
        }

        navigate('/dashboard', { replace: true });
        onClose();
      } else {
        setConfirmacion({ email: cleanEmail });
      }
    } catch (authError) {
      setError(mapAuthError(authError?.message));
    } finally {
      setLoading(false);
    }
  };

  const handleRecover = async (event) => {
    event.preventDefault();
    setRecoverError('');
    setRecoverInfo('');
    const cleanEmail = recoverEmail.trim();

    if (!cleanEmail) {
      setRecoverError('Ingresa tu correo electrónico.');
      return;
    }

    setRecoverLoading(true);
    try {
      const { error: authError } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: window.location.origin,
      });
      if (authError) throw authError;
      setRecoverInfo('Si el correo existe, te enviamos un enlace para restablecer tu contraseña.');
    } catch (authError) {
      setRecoverError(mapAuthError(authError?.message));
    } finally {
      setRecoverLoading(false);
    }
  };

  return (
    <motion.div
      className="auth-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.div
        className="auth-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Acceso a Biela"
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 280, damping: 26 }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button type="button" className="auth-close" onClick={onClose} aria-label="Cerrar acceso">
          <X size={20} />
        </button>

        <div className="auth-head">
          <div className="auth-logo">
            <span className="landing-logo-badge landing-logo-badge-auth rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 shadow-sm">
              <img src={BIELA_LOGO} alt="" className="landing-logo-img auth-logo-img object-cover" />
            </span>
            BIELA
          </div>
          <h2>{tab === 'login' ? 'Entra a tu Garaje' : 'Crea tu cuenta'}</h2>
          <p>{tab === 'login' ? 'Tu bitácora y tu radar están a un clic.' : 'Empieza a cuidar tu moto hoy mismo.'}</p>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Modo de acceso">
          <button type="button" role="tab" aria-selected={tab === 'login'} className={tab === 'login' ? 'active' : ''} onClick={() => cambiarTab('login')}>
            Iniciar Sesión
          </button>
          <button type="button" role="tab" aria-selected={tab === 'register'} className={tab === 'register' ? 'active' : ''} onClick={() => cambiarTab('register')}>
            Crear Cuenta
          </button>
        </div>

        {error && <div className="auth-alert auth-alert-error">{error}</div>}
        {info && <div className="auth-alert auth-alert-info">{info}</div>}

        {tab === 'login' ? (
          <>
            <form className="auth-form" onSubmit={handleLogin}>
              <label className="auth-label" htmlFor="auth-email">Correo electrónico</label>
              <div className="auth-input-wrap">
                <Mail size={18} className="auth-input-icon" />
                <input
                  id="auth-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="piloto@correo.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="auth-input"
                />
              </div>

              <label className="auth-label" htmlFor="auth-password">Contraseña</label>
              <div className="auth-input-wrap">
                <Lock size={18} className="auth-input-icon" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Mínimo 6 caracteres"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="auth-input auth-input-password"
                />
                <button
                  type="button"
                  className="auth-eye"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>

              <button type="submit" className="auth-submit" disabled={loading}>
                {loading ? <Loader2 size={18} className="auth-spin" /> : <ArrowRight size={18} />}
                {loading ? 'Procesando...' : 'Entrar al Garaje'}
              </button>
            </form>

            <button
              type="button"
              className="auth-recover-toggle"
              onClick={() => {
                setRecoverMode((value) => !value);
                setRecoverEmail(email);
                setRecoverError('');
                setRecoverInfo('');
              }}
            >
              <KeyRound size={15} />
              ¿Olvidaste tu contraseña?
            </button>

            <AnimatePresence initial={false}>
              {recoverMode && (
                <motion.form
                  className="auth-recover"
                  onSubmit={handleRecover}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                >
                  <label className="auth-label" htmlFor="auth-recover-email">Recuperar acceso</label>
                  <div className="auth-input-wrap">
                    <Mail size={18} className="auth-input-icon" />
                    <input
                      id="auth-recover-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="Tu correo registrado"
                      value={recoverEmail}
                      onChange={(event) => setRecoverEmail(event.target.value)}
                      className="auth-input"
                    />
                  </div>
                  {recoverError && <div className="auth-alert auth-alert-error">{recoverError}</div>}
                  {recoverInfo && <div className="auth-alert auth-alert-info">{recoverInfo}</div>}
                  <button type="submit" className="auth-submit auth-submit-secondary" disabled={recoverLoading}>
                    {recoverLoading ? <Loader2 size={18} className="auth-spin" /> : <Mail size={18} />}
                    {recoverLoading ? 'Enviando...' : 'Enviar enlace'}
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
          </>
        ) : confirmacion ? (
          <div className="auth-confirm">
            <span className="auth-confirm-icon"><CheckCircle2 size={26} /></span>
            <h3>Revisa tu correo</h3>
            <p>Enviamos un enlace de confirmación a <strong>{confirmacion.email}</strong>. Ábrelo para activar tu Garaje.</p>
            <button type="button" className="auth-submit" onClick={onClose}>
              Entendido <Check size={18} />
            </button>
          </div>
        ) : (
          <>
            <div className="auth-wizard-head">
              {wizardStep > 1 ? (
                <button type="button" className="auth-wizard-back" onClick={volverPaso} aria-label="Volver al paso anterior">
                  <ArrowLeft size={16} />
                </button>
              ) : (
                <span className="auth-wizard-back-spacer" aria-hidden="true" />
              )}
              <div className="auth-wizard-progress">
                <span className="auth-wizard-label tabular-nums">
                  {String(wizardStep).padStart(2, '0')} / 05
                </span>
                <div
                  className="auth-wizard-track"
                  role="progressbar"
                  aria-valuemin="1"
                  aria-valuemax="5"
                  aria-valuenow={wizardStep}
                  aria-label={`Paso ${wizardStep} de 5`}
                >
                  {[1, 2, 3, 4, 5].map((paso) => (
                    <span key={paso} className={`auth-wizard-segment${wizardStep >= paso ? ' is-active' : ''}`} />
                  ))}
                </div>
              </div>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              {wizardStep === 1 ? (
                <motion.form
                  key="registro-intencion"
                  className="auth-form auth-wizard-step"
                  onSubmit={avanzarIntencion}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <div className="auth-step-header">
                    <h3>¿Qué buscas lograr con Biela?</h3>
                    <p>Personalizamos tus alertas y consejos según tu prioridad.</p>
                  </div>

                  <div className="auth-choice-list">
                    {OBJETIVOS_BIELA.map(({ key, title, detail, icon: Icon }) => {
                      const activo = objetivos.includes(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`auth-choice-card${activo ? ' is-selected' : ''}`}
                          onClick={() => alternarObjetivo(key)}
                          aria-pressed={activo}
                        >
                          <span className="auth-choice-icon">
                            <Icon size={18} strokeWidth={1.75} />
                          </span>
                          <span className="auth-choice-copy">
                            <strong>{title}</strong>
                            <small>{detail}</small>
                          </span>
                          <span className="auth-choice-mark" aria-hidden="true">
                            {activo && <Check size={13} strokeWidth={1.75} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button type="submit" className="auth-submit" disabled={!objetivos.length}>
                    Continuar <ArrowRight size={18} strokeWidth={1.75} />
                  </button>
                </motion.form>
              ) : wizardStep === 2 ? (
                <motion.form
                  key="registro-rutina"
                  className="auth-form auth-wizard-step"
                  onSubmit={avanzarRutina}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <div className="auth-step-header">
                    <h3>¿Cómo ruedas normalmente?</h3>
                    <p>Ajustamos el desgaste y los consejos a tu rutina real.</p>
                  </div>

                  <div className="auth-block">
                    <span className="auth-block-label">Uso principal de la moto</span>
                    <div className="auth-choice-list auth-choice-list-compact">
                      {USOS_MOTO.map(({ key, title, detail, icon: Icon }) => {
                        const activo = usoPrincipal === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            className={`auth-choice-card${activo ? ' is-selected' : ''}`}
                            onClick={() => setUsoPrincipal(key)}
                            aria-pressed={activo}
                          >
                            <span className="auth-choice-icon">
                              <Icon size={18} strokeWidth={1.75} />
                            </span>
                            <span className="auth-choice-copy">
                              <strong>{title}</strong>
                              <small>{detail}</small>
                            </span>
                            <span className="auth-choice-mark" aria-hidden="true">
                              {activo && <Check size={13} strokeWidth={1.75} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="auth-block">
                    <span className="auth-block-label">Kilometraje semanal aproximado</span>
                    <div className="auth-pill-row" aria-label="Kilometraje semanal aproximado">
                      {KM_SEMANALES.map(({ label, value }) => (
                        <button
                          key={value}
                          type="button"
                          className={`auth-pill${kmSemanales === value ? ' is-selected' : ''}`}
                          onClick={() => setKmSemanales(value)}
                          aria-pressed={kmSemanales === value}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button type="submit" className="auth-submit" disabled={!usoPrincipal || !kmSemanales}>
                    Continuar <ArrowRight size={18} strokeWidth={1.75} />
                  </button>
                </motion.form>
              ) : wizardStep === 3 ? (
                <motion.form
                  key="registro-identidad"
                  className="auth-form auth-wizard-step"
                  onSubmit={avanzarIdentidad}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <div className="auth-step-header">
                    <h3>Tu Identidad de Piloto</h3>
                    <p>Así te verán en tu Garaje y en el radar comunitario.</p>
                  </div>

                  <div className="auth-avatar-selector">
                    <div className="auth-avatar-preview">
                      <img src={avatarUrl} alt="Vista previa del piloto" />
                    </div>
                    <div className="auth-avatar-options">
                      <span className="auth-avatar-caption">Elige tu estilo</span>
                      <div className="auth-style-tabs" aria-label="Estilos de avatar">
                        {AVATAR_STYLES_REGISTRO.map(({ key, label }) => (
                          <button
                            key={key}
                            type="button"
                            className={`auth-style-tab${avatarStyle === key ? ' is-active' : ''}`}
                            onClick={() => setAvatarStyle(key)}
                            aria-pressed={avatarStyle === key}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="auth-avatar-actions">
                        <button
                          type="button"
                          className="auth-avatar-refresh"
                          onClick={() => setAvatarSeed(crearSemilla())}
                        >
                          <RefreshCw size={15} strokeWidth={1.75} /> Cambiar avatar
                        </button>
                        <button
                          type="button"
                          className="auth-avatar-upload"
                          onClick={() => avatarInputRef.current?.click()}
                        >
                          <Camera size={15} strokeWidth={1.75} /> Subir foto
                        </button>
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/*"
                          hidden
                          onChange={manejarFotoAvatar}
                        />
                      </div>
                      {avatarFile && (
                        <button type="button" className="auth-avatar-reset" onClick={quitarFotoAvatar}>
                          <RotateCcw size={14} strokeWidth={1.75} /> Usar avatar ilustrado
                        </button>
                      )}
                    </div>
                  </div>

                  <label className="auth-label" htmlFor="auth-nombre">Nombre o Apodo</label>
                  <div className="auth-input-wrap">
                    <User size={18} className="auth-input-icon" />
                    <input
                      id="auth-nombre"
                      type="text"
                      autoComplete="nickname"
                      placeholder="Ej. César Borrego"
                      value={nombre}
                      onChange={(event) => setNombre(event.target.value)}
                      className="auth-input"
                      required
                    />
                  </div>

                  <label className="auth-label" htmlFor="auth-residencia">Ciudad / Zona</label>
                  <div className="auth-input-wrap">
                    <MapPin size={18} className="auth-input-icon" />
                    <input
                      id="auth-residencia"
                      type="text"
                      autoComplete="address-level2"
                      placeholder="Ej. San Juan de los Morros"
                      value={residencia}
                      onChange={(event) => setResidencia(event.target.value)}
                      className="auth-input"
                    />
                  </div>
                  <div className="auth-chips" aria-label="Ciudades rápidas">
                    {CIUDADES_RAPIDAS.map((ciudad) => (
                      <button
                        key={ciudad}
                        type="button"
                        className={`auth-chip${residencia === ciudad ? ' is-active' : ''}`}
                        onClick={() => setResidencia(ciudad)}
                        aria-pressed={residencia === ciudad}
                      >
                        {ciudad}
                      </button>
                    ))}
                  </div>

                  <label className="auth-label" htmlFor="auth-telefono">WhatsApp</label>
                  <div className="auth-input-wrap">
                    <Phone size={18} className="auth-input-icon" />
                    <input
                      id="auth-telefono"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="Ej. 0414-1234567"
                      value={telefono}
                      onChange={(event) => setTelefono(event.target.value)}
                      className="auth-input"
                    />
                  </div>

                  <button type="submit" className="auth-submit" disabled={!nombre.trim()}>
                    Continuar <ArrowRight size={18} strokeWidth={1.75} />
                  </button>
                </motion.form>
              ) : wizardStep === 4 ? (
                <motion.form
                  key="registro-moto"
                  className="auth-form auth-wizard-step"
                  onSubmit={avanzarMoto}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <div className="auth-step-header">
                    <h3>Tu Primera Moto</h3>
                    <p>Opcional. La usamos para calcular mantenimiento y consumo.</p>
                  </div>

                  <label className="auth-label" htmlFor="auth-moto-marca">Marca</label>
                  <div className="auth-input-wrap">
                    <Bike size={18} className="auth-input-icon" />
                    <input
                      id="auth-moto-marca"
                      type="text"
                      autoComplete="off"
                      placeholder="Ej. Bera"
                      value={motoMarca}
                      onChange={(event) => setMotoMarca(event.target.value)}
                      className="auth-input"
                    />
                  </div>
                  <div className="auth-chips auth-chips-compact" aria-label="Marcas rápidas">
                    {MARCAS_RAPIDAS.map((marca) => (
                      <button
                        key={marca}
                        type="button"
                        className={`auth-chip${motoMarca === marca ? ' is-active' : ''}`}
                        onClick={() => setMotoMarca(marca)}
                        aria-pressed={motoMarca === marca}
                      >
                        {marca}
                      </button>
                    ))}
                  </div>

                  <div className="auth-moto-grid">
                    <div className="auth-field">
                      <label className="auth-label" htmlFor="auth-moto-modelo">Modelo</label>
                      <div className="auth-input-wrap">
                        <input
                          id="auth-moto-modelo"
                          type="text"
                          autoComplete="off"
                          placeholder="Ej. SBR / BWS"
                          value={motoModelo}
                          onChange={(event) => setMotoModelo(event.target.value)}
                          className="auth-input auth-input-plain"
                        />
                      </div>
                    </div>
                    <div className="auth-field">
                      <label className="auth-label" htmlFor="auth-moto-year">Año</label>
                      <div className="auth-input-wrap">
                        <input
                          id="auth-moto-year"
                          type="number"
                          inputMode="numeric"
                          min="1950"
                          max="2100"
                          placeholder="2025"
                          value={motoYear}
                          onChange={(event) => setMotoYear(event.target.value)}
                          className="auth-input auth-input-plain auth-input-numeric"
                        />
                      </div>
                    </div>
                  </div>

                  <label className="auth-label" htmlFor="auth-moto-km">Odómetro actual (KM)</label>
                  <div className="auth-input-wrap">
                    <Gauge size={18} className="auth-input-icon" />
                    <input
                      id="auth-moto-km"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      placeholder="Ej. 1200"
                      value={motoKilometraje}
                      onChange={(event) => setMotoKilometraje(event.target.value)}
                      className="auth-input auth-input-numeric"
                    />
                  </div>

                  <div className="auth-wizard-actions">
                    <button type="button" className="auth-submit auth-submit-secondary" onClick={omitirMoto}>
                      Omitir
                    </button>
                    <button type="submit" className="auth-submit">
                      Continuar <ArrowRight size={18} strokeWidth={1.75} />
                    </button>
                  </div>
                </motion.form>
              ) : (
                <motion.form
                  key="registro-credenciales"
                  className="auth-form auth-wizard-step"
                  onSubmit={handleRegister}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <div className="auth-step-header">
                    <h3>Activa tu Taller Digital</h3>
                    <p>Crea tus credenciales y guarda tu Pase de Piloto.</p>
                  </div>

                  <div className="auth-pass">
                    <div className="auth-pass-main">
                      <img src={avatarUrl} alt="Avatar del piloto" className="auth-pass-avatar" />
                      <div className="auth-pass-copy">
                        <span className="auth-pass-kicker">Pase de Piloto</span>
                        <strong>{nombre.trim()}</strong>
                        {residencia.trim() && (
                          <small>
                            <MapPin size={12} strokeWidth={1.75} />
                            {residencia.trim()}
                          </small>
                        )}
                      </div>
                      <button type="button" className="auth-summary-edit" onClick={() => setWizardStep(3)}>
                        <ArrowLeft size={14} strokeWidth={1.75} /> Editar
                      </button>
                    </div>
                    <div className="auth-pass-meta">
                      {usoSeleccionado && IconoUso && (
                        <span>
                          <IconoUso size={12} strokeWidth={1.75} />
                          {usoSeleccionado.resumen}
                        </span>
                      )}
                      {kmSeleccionado && (
                        <span>
                          <Gauge size={12} strokeWidth={1.75} />
                          {kmSeleccionado.label}
                        </span>
                      )}
                      {tieneMoto && (
                        <span>
                          <Bike size={12} strokeWidth={1.75} />
                          {motoMarca.trim()} {motoModelo.trim()} · <span className="tabular-nums">{kilometrajeMoto} km</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <label className="auth-label" htmlFor="auth-register-email">Correo electrónico</label>
                  <div className="auth-input-wrap">
                    <Mail size={18} className="auth-input-icon" />
                    <input
                      id="auth-register-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="piloto@correo.com"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      className="auth-input"
                      required
                    />
                  </div>

                  <label className="auth-label" htmlFor="auth-register-password">Contraseña</label>
                  <div className="auth-input-wrap">
                    <Lock size={18} className="auth-input-icon" />
                    <input
                      id="auth-register-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Mínimo 6 caracteres"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className="auth-input auth-input-password"
                      required
                    />
                    <button
                      type="button"
                      className="auth-eye"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>

                  <div className="auth-strength" aria-live="polite">
                    <div className="auth-strength-bars">
                      {[1, 2, 3].map((nivel) => (
                        <span
                          key={nivel}
                          className={`auth-strength-bar${fortaleza >= nivel ? ' is-on' : ''}`}
                          data-level={fortaleza}
                        />
                      ))}
                    </div>
                    <span className="auth-strength-text">
                      {fortaleza >= 2 ? 'Contraseña lista' : 'Mínimo 6 caracteres'}
                    </span>
                  </div>

                  <button type="submit" className="auth-submit" disabled={loading}>
                    {loading ? <Loader2 size={18} className="auth-spin" /> : <ShieldCheck size={18} strokeWidth={1.75} />}
                    {loading ? 'Creando cuenta...' : 'Crear cuenta y entrar al Garaje'}
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}

export default function LandingLobby({ session, isLightMode, toggleTheme }) {
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);

  const openAuth = useCallback((mode = 'login') => {
    setAuthMode(mode);
    setMenuOpen(false);
    setAuthOpen(true);
  }, []);

  const closeAuth = useCallback(() => setAuthOpen(false), []);

  if (session) return <Navigate to="/dashboard" replace />;

  const scrollTo = (href) => {
    const id = href.startsWith('#') ? href.slice(1) : href;
    const target = document.getElementById(id);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setMenuOpen(false);
  };

  const handleAnchorClick = (event, href) => {
    event.preventDefault();
    scrollTo(href);
    window.history.replaceState(null, '', href);
  };

  return (
    <div className="landing-container landing-root">
      <div className="landing-dot-grid" aria-hidden="true" />
      <div className="landing-ambient landing-ambient-one" aria-hidden="true" />
      <div className="landing-ambient landing-ambient-two" aria-hidden="true" />
      <div className="landing-ambient landing-ambient-three" aria-hidden="true" />

      <div className="landing-shell">
        <header className="landing-nav-wrap">
          <motion.nav
            className="landing-nav"
            initial={{ opacity: 0, y: -18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
              <button type="button" className="landing-logo" onClick={() => scrollTo('#top')} aria-label="Biela, volver arriba">
                <span className="landing-logo-badge rounded-xl overflow-hidden border border-black/10 dark:border-white/10 shadow-sm">
                  <img src={BIELA_LOGO} alt="" className="landing-logo-img object-cover" />
                </span>
                <span>BIELA</span>
                <span className="landing-logo-country">VZLA</span>
              </button>

            <div className="landing-nav-links">
              {NAV_LINKS.map((link) => (
                <a key={link.href} href={link.href} onClick={(event) => handleAnchorClick(event, link.href)}>{link.label}</a>
              ))}
            </div>

            <div className="landing-nav-actions">
              <InstallPWAButton variant="navbar" />
              <button
                type="button"
                className="landing-theme-toggle"
                onClick={toggleTheme}
                aria-label={isLightMode ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
                title={isLightMode ? 'Modo oscuro' : 'Modo claro'}
              >
                {isLightMode ? <Moon size={17} strokeWidth={1.9} /> : <Sun size={17} strokeWidth={1.9} />}
              </button>
              <button type="button" className="landing-btn landing-btn-ghost" onClick={() => openAuth('login')}>
                Iniciar sesión
              </button>
              <button type="button" className="landing-btn landing-btn-primary" onClick={() => openAuth('register')}>
                Abrir mi Garaje <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="landing-menu-btn"
                onClick={() => setMenuOpen((value) => !value)}
                aria-expanded={menuOpen}
                aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'}
              >
                {menuOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
          </motion.nav>

          <AnimatePresence>
            {menuOpen && (
              <motion.div
                className="landing-mobile-menu"
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
              >
                {NAV_LINKS.map((link) => (
                  <a key={link.href} href={link.href} onClick={(event) => handleAnchorClick(event, link.href)}>{link.label}</a>
                ))}
                <button type="button" onClick={toggleTheme}>
                  {isLightMode ? 'Modo oscuro' : 'Modo claro'}
                </button>
                <button type="button" onClick={() => openAuth('login')}>Iniciar sesión</button>
                <button type="button" className="landing-mobile-menu-primary" onClick={() => openAuth('register')}>Abrir mi Garaje</button>
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        <main>
          <section className="landing-hero" id="top">
            <motion.div
              className="landing-hero-copy"
              initial={{ opacity: 0, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55 }}
            >
              <div className="landing-pill">
                <span className="landing-pill-dot" />
                 NUEVO • LIBRO AZUL + PASAPORTE DIGITAL PARA TU MOTO
              </div>

              <h1 className="landing-title">
                El historial inteligente que cuida tu moto y <span>multiplica su valor.</span>
              </h1>

              <p className="landing-subtitle">
                Consulta el valor de mercado de tu moto con el Libro Azul, registra mantenimientos y gasolina en una bitácora verificable, y comparte tu pasaporte digital con código QR listo para vender con confianza.
              </p>

              <div className="landing-hero-actions">
                <button type="button" className="landing-btn landing-btn-primary landing-btn-xl" onClick={() => openAuth('register')}>
                  Crear mi Garaje Gratis <ArrowRight size={18} />
                </button>
                <button type="button" className="landing-btn landing-btn-outline landing-btn-xl" onClick={() => scrollTo('#pasaporte')}>
                  Ver cómo funciona la bitácora verificable
                </button>
              </div>

              <div className="landing-trust-row">
                <span><Check size={15} /> Libro Azul local</span>
                <span><Check size={15} /> Pasaporte QR verificable</span>
                <span><Check size={15} /> Radar de gasolina en vivo</span>
                <span><Check size={15} /> Offline-First</span>
              </div>
            </motion.div>

            <HeroVisual />
          </section>

          <section className="landing-passport" id="pasaporte">
            <motion.div
              className="landing-passport-copy"
              initial={{ opacity: 0, y: 22 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.55 }}
            >
              <span className="landing-section-label">PASAPORTE DIGITAL ANTI-TRAMPA</span>
              <h2>Tu historial real, <em>sin inflar kilómetros.</em></h2>
              <p>
                Biela combina <strong>OCR de odómetro</strong> con una <strong>regla de 3 días</strong> para registros verificables: solo puedes cargar datos de hoy o hasta 3 días atrás, y el kilometraje no puede retroceder. El resultado es un pasaporte digital creíble, con enlace público y QR, para ti y para el próximo comprador.
              </p>
              <div className="landing-passport-points">
                <span><Camera size={17} /> OCR de odómetro por cámara</span>
                <span><QrCode size={17} /> Enlace público y QR en /historial</span>
                <span><ShieldCheck size={17} /> Regla anti-trampa de 3 días</span>
                <span><FileText size={17} /> Hoja de Vida PDF verificable</span>
              </div>
              <button type="button" className="landing-btn landing-btn-primary landing-btn-lg" onClick={() => openAuth('register')}>
                Crear mi Biela-Historial <ArrowRight size={18} />
              </button>
            </motion.div>

            <CertificatePreview />
          </section>

          <section className="landing-ecosystem" id="funciones">
            <div className="landing-section-heading">
              <span className="landing-section-label">ECOSISTEMA BIELA</span>
              <h2>Todo lo que tu moto necesita, en una sola app.</h2>
              <p>Desde el Libro Azul y el Pasaporte QR hasta el Radar en vivo y BujIA: cada módulo resuelve un problema real del motorizado venezolano.</p>
            </div>

            <div className="landing-bento">
              <motion.article
                className="landing-bento-card landing-bento-emergency"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45 }}
                whileHover={{ y: -5 }}
              >
                <div className="landing-bento-top">
                  <span className="landing-bento-icon"><Bot size={21} /></span>
                  <span className="landing-bento-tag">BITÁCORA + IA</span>
                </div>
                <h3>Bitácora Preventiva + BujIA</h3>
                <p>Controla el desgaste por componente, sigue tu rendimiento real Km/L en USD y Bs, y resuelve dudas con diagnóstico mecánico asistido por IA.</p>
                <div className="landing-emergency-chips">
                  <span>Desgaste</span>
                  <span>Km/L USD/Bs</span>
                  <span>Diagnóstico IA</span>
                </div>
                <div className="landing-emergency-reply">
                  <span><Bot size={15} /> BujIA</span>
                  <p>Envíame una foto o dime qué pasó. Te respondo con diagnóstico y próximos pasos.</p>
                </div>
              </motion.article>

              <motion.article
                className="landing-bento-card landing-bento-store"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: 0.05 }}
                whileHover={{ y: -5 }}
              >
                <div className="landing-bento-top">
                  <span className="landing-bento-icon"><Fuel size={21} /></span>
                  <span className="landing-bento-tag">EN VIVO</span>
                </div>
                <h3>Radar de Gasolina en Vivo</h3>
                <p>Estaciones activas con tipo de surtido (Dólares / Subsidiada), nivel de cola y reportes verificados en tiempo real.</p>
                <div className="landing-store-list">
                  <span><MapPin size={14} /> Estaciones activas y tipo de surtido</span>
                  <span><Wallet size={14} /> Nivel de cola y reportes verificados</span>
                  <span><Navigation size={14} /> Cálculo USD / Bs con tasa BCV</span>
                </div>
                <button type="button" className="landing-bento-link" onClick={() => openAuth('register')}>
                  Ver radar <ArrowRight size={15} />
                </button>
              </motion.article>

              <motion.article
                className="landing-bento-card landing-bento-finance"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: 0.1 }}
                whileHover={{ y: -5 }}
              >
                <div className="landing-bento-top">
                  <span className="landing-bento-icon"><QrCode size={21} /></span>
                  <span className="landing-bento-tag">PASAPORTE /HISTORIAL</span>
                </div>
                <h3>Pasaporte Vehicular Verificable</h3>
                <p>Enlace público y código QR con tu historial real de aceite y kilometraje para vender o comprar motos usadas sin engaños.</p>
                <div className="landing-finance-values">
                  <div><span>Enlace</span><strong>QR público</strong></div>
                  <div><span>Historial</span><strong>Verificable</strong></div>
                </div>
              </motion.article>

              <motion.article
                className="landing-bento-card landing-bento-radar"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: 0.15 }}
                whileHover={{ y: -5 }}
              >
                <div className="landing-bento-top">
                  <span className="landing-bento-icon"><WifiOff size={21} /></span>
                  <span className="landing-bento-tag">OFFLINE-FIRST</span>
                </div>
                <h3>Guantera y Operación Offline</h3>
                <p>Guarda documentos, fotos y registros aunque no tengas señal. Biela sincroniza automáticamente cuando vuelve la conexión.</p>
                <div className="landing-radar-content">
                  <div className="landing-health-mini">
                    <span><FileText size={15} /> Documentos <strong>Listos</strong></span>
                    <span><Camera size={15} /> Fotos <strong>Guardadas</strong></span>
                    <span><RefreshCw size={15} /> Sync <strong>Auto</strong></span>
                  </div>
                  <div className="landing-radar-mini">
                    <div className="landing-radar-mini-head"><WifiOff size={15} /> Sin señal <span /></div>
                    <p>Tu garaje sigue funcionando y se pone al día al reconectar.</p>
                  </div>
                </div>
              </motion.article>

              <motion.article
                className="landing-bento-card landing-bento-gps"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: 0.2 }}
                whileHover={{ y: -5 }}
              >
                <div className="landing-bento-top">
                  <span className="landing-bento-icon"><Navigation size={21} /></span>
                  <span className="landing-bento-tag">GPS</span>
                </div>
                <h3>Telemetría y Rodadas GPS</h3>
                <p>Mide distancia y tiempo real de tus rodadas y convierte ese recorrido en datos útiles para tu bitácora.</p>
                <div className="landing-store-list">
                  <span><Activity size={14} /> Distancia y duración en vivo</span>
                  <span><Gauge size={14} /> Impacto real en el odómetro</span>
                  <span><ShieldCheck size={14} /> Historial listo para auditoría</span>
                </div>
              </motion.article>

              <motion.article
                className="landing-bento-card landing-bento-libro"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: 0.25 }}
                whileHover={{ y: -5 }}
              >
                <div className="landing-bento-top">
                  <span className="landing-bento-icon"><BadgeDollarSign size={21} /></span>
                  <span className="landing-bento-tag">LIBRO AZUL</span>
                </div>
                <h3>Libro Azul Local</h3>
                <p>Referencia de precios de compra-venta basada en reportes reales del mercado venezolano.</p>
                <div className="landing-store-list">
                  <span><TrendingUp size={14} /> Rango estimado en USD</span>
                  <span><MapPin size={14} /> Precios reales de tu zona</span>
                  <span><ShieldCheck size={14} /> Con historial verificado</span>
                </div>
                <button type="button" className="landing-bento-link" onClick={() => openAuth('register')}>
                  Ver mi valor <ArrowRight size={15} />
                </button>
              </motion.article>
            </div>
          </section>

          <section className="landing-impact" id="auxilio">
            <span className="landing-impact-watermark" aria-hidden="true">RUEDA SEGURO</span>
            <motion.div
              className="landing-impact-inner"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.5 }}
            >
              <div className="landing-impact-title">
                <Sparkles size={19} />
                <span>UNA SOLA APP PARA CADA RUTA</span>
              </div>
              <div className="landing-impact-metrics">
                <div><strong>Libro Azul</strong><span>Precios reales</span></div>
                <div><strong>QR</strong><span>Pasaporte vehicular</span></div>
                <div><strong>En vivo</strong><span>Radar de gasolina</span></div>
                <div><strong>BujIA</strong><span>Bitácora + IA</span></div>
              </div>
            </motion.div>
          </section>

          <section className="landing-testimonials">
            <div className="landing-section-heading">
              <span className="landing-section-label">HISTORIAS REALES</span>
              <h2>Motorizados que ya ruedan con Biela.</h2>
            </div>
            <div className="landing-testimonial-grid">
              {TESTIMONIALS.map((item, index) => (
                <motion.article
                  key={item.name}
                  className={`landing-review landing-review-${item.variant}`}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.45, delay: index * 0.07 }}
                >
                  <div className="landing-review-head">
                    <span className="landing-review-kicker">{item.kicker}</span>
                    <div className="landing-stars" aria-label="5 estrellas">
                      {[0, 1, 2, 3, 4].map((star) => <Star key={star} size={14} fill="currentColor" />)}
                    </div>
                  </div>
                  <blockquote>«{item.quote}»</blockquote>
                  <div className="landing-review-author">
                    <img src={item.avatar} alt={`Avatar de ${item.name}`} />
                    <div>
                      <strong>{item.name}</strong>
                      <span>{item.role}</span>
                    </div>
                  </div>
                </motion.article>
              ))}
            </div>
          </section>

          <section className="landing-faq" id="preguntas">
            <div className="landing-section-heading">
              <span className="landing-section-label">PREGUNTAS FRECUENTES</span>
              <h2>Todo lo que necesitas saber.</h2>
              <p>Si aún tienes dudas, BujIA también puede ayudarte desde el chat.</p>
            </div>

            <div className="landing-faq-list">
              {FAQS.map((faq, index) => {
                const isOpen = openFaq === index;
                return (
                  <div className={`landing-faq-item ${isOpen ? 'open' : ''}`} key={faq.question}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq((current) => (current === index ? null : index))}
                      aria-expanded={isOpen}
                    >
                      <span>{faq.question}</span>
                      <ChevronDown size={20} className="landing-faq-chevron" />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          className="landing-faq-answer"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.24 }}
                        >
                          <p>{faq.answer}</p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="landing-final-cta">
            <motion.div
              className="landing-final-card"
              initial={{ opacity: 0, y: 22 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
            >
              <span className="landing-final-kicker"><Sparkles size={16} /> TU BITÁCORA, TU VALOR</span>
              <h2>Tu moto merece una bitácora profesional.</h2>
              <p>Regístrala hoy, cuida cada kilómetro y entrega un historial que hable por ti al momento de vender.</p>
              <button type="button" className="landing-btn landing-btn-primary landing-btn-xl" onClick={() => openAuth('register')}>
                Entrar a Biela Ahora <ArrowRight size={20} />
              </button>
            </motion.div>
          </section>
        </main>

        <footer className="landing-footer">
          <div className="landing-footer-brand">
            <div className="landing-logo">
              <span className="landing-logo-badge rounded-xl overflow-hidden border border-black/10 dark:border-white/10 shadow-sm">
                <img src={BIELA_LOGO} alt="" className="landing-logo-img object-cover" />
              </span>
              <span>BIELA</span>
              <span className="landing-logo-country">VZLA</span>
            </div>
            <p>La app venezolana que convierte el mantenimiento de tu moto en valor, confianza y seguridad en la ruta.</p>
            <span className="landing-footer-location">Hecho en Venezuela</span>
          </div>

          <div className="landing-footer-column">
            <strong>Funciones</strong>
            <button type="button" onClick={() => scrollTo('#pasaporte')}>Hoja de Vida PDF</button>
            <button type="button" onClick={() => scrollTo('#funciones')}>BujIA Emergencia</button>
            <button type="button" onClick={() => scrollTo('#funciones')}>Auxilio Vial</button>
            <button type="button" onClick={() => scrollTo('#funciones')}>Finanzas USD/Bs</button>
          </div>

          <div className="landing-footer-column">
            <strong>Comunidad / Soporte</strong>
            <button type="button" onClick={() => scrollTo('#funciones')}>Radar de Gasolina</button>
            <button type="button" onClick={() => scrollTo('#auxilio')}>Rescate 24/7</button>
            <button type="button" onClick={() => scrollTo('#preguntas')}>Preguntas frecuentes</button>
            <button type="button" onClick={() => openAuth('login')}>Acceder al Garaje</button>
          </div>

          <div className="landing-footer-column">
            <strong>Legal / Versión</strong>
            <span>Privacidad de datos</span>
            <span>Términos de uso</span>
            <span>Biela PWA · v1.0</span>
            <span>© {new Date().getFullYear()} Biela</span>
          </div>
        </footer>
      </div>

      <AnimatePresence>
        {authOpen && <AuthModal key={authMode} initialMode={authMode} onClose={closeAuth} />}
      </AnimatePresence>
    </div>
  );
}
