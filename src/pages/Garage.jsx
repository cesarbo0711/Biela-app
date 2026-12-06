import { useState } from 'react';
import { supabase } from '../supabase';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Gauge, Pencil, Plus, Trash2, X } from 'lucide-react';
import { UploadDropzone } from '../components/UploadDropzone.jsx';
import { Carousel } from '../components/Carousel.jsx';
import MotoSiluetaSVG from '../components/MotoSiluetaSVG.jsx';
import { enqueueOfflineMutation, esErrorDeRed, getLocalCache, saveLocalCache } from '../utils/offlineStore';
import { TIPOS_MOTO, TIPO_MOTO_DEFAULT } from '../utils/tipoMoto';
import './Garage.css';

function formatearKm(valor) {
  return Number(valor || 0).toLocaleString('es-VE');
}

function estadoAceite(moto, servicios) {
  const registros = servicios.filter((servicio) => servicio.moto_id === moto.id);
  if (!registros.length) {
    return { label: 'Aceite por registrar', tone: 'neutral' };
  }

  const ultimo = [...registros].sort((a, b) =>
    String(b.fecha_servicio || '').localeCompare(String(a.fecha_servicio || ''))
  )[0];
  const intervalo = Number(ultimo?.catalogo_servicios?.intervalo_km) || 0;
  const restante = Number(ultimo?.km_al_momento || 0) + intervalo - Number(moto.kilometraje || 0);
  const km = Math.abs(Math.round(restante));

  if (restante <= 0) return { label: `Cambio vencido · ${km} km`, tone: 'danger' };
  if (restante <= 300) return { label: `Cambio próximo · ${km} km`, tone: 'warn' };
  return { label: `Aceite al día · ${km} km`, tone: 'ok' };
}

function MotoCarouselCard({ moto, servicios, onVer, onEditarKm, onEliminar, isFront }) {
  const estado = estadoAceite(moto, servicios);

  return (
    <div className="car-moto" data-front={isFront}>
      <div className="car-moto-visual">
        {moto.imagen_url ? (
          <img src={moto.imagen_url} alt={`${moto.marca} ${moto.modelo}`} className="car-moto-image" />
        ) : (
          <span className="car-moto-placeholder">
            <MotoSiluetaSVG tipoMoto={moto.tipo_moto} modoPreview />
          </span>
        )}
        <span className="car-moto-year tabular-nums">{moto.year || '—'}</span>
        <button
          type="button"
          className="car-moto-delete"
          onClick={onEliminar}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label="Eliminar vehículo"
          title="Eliminar vehículo"
        >
          <Trash2 size={14} strokeWidth={1.75} />
        </button>
      </div>

      <div className="car-moto-body">
        <h3>{moto.marca} {moto.modelo}</h3>

        <div className={`car-moto-status tone-${estado.tone}`}>
          <span className="car-moto-dot" aria-hidden="true" />
          <span>{estado.label}</span>
        </div>

        <div className="car-moto-odo">
          <span className="car-moto-odo-label"><Gauge size={13} strokeWidth={1.75} /> Odómetro</span>
          <span className="car-moto-odo-value tabular-nums">
            {formatearKm(moto.kilometraje)} <small>km</small>
          </span>
          <button
            type="button"
            className="car-moto-edit"
            onClick={onEditarKm}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="Ajustar kilometraje"
            title="Ajustar kilometraje"
          >
            <Pencil size={13} strokeWidth={1.75} />
          </button>
        </div>

        <button
          type="button"
          className="car-moto-open"
          onClick={onVer}
          onPointerDown={(e) => e.stopPropagation()}
        >
          Ver bitácora <ArrowUpRight size={15} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}

function AddVehicleCard({ onAdd, isFront }) {
  return (
    <button
      type="button"
      className="car-add"
      data-front={isFront}
      onClick={onAdd}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <span className="car-add-icon">
        <Plus size={24} strokeWidth={1.75} />
      </span>
      <strong>Añadir vehículo</strong>
      <span>Suma otra moto a tu garaje</span>
    </button>
  );
}

export default function Garage({
  usuario,
  motos = [],
  servicios = [],
  recargar,
  abrirModalAdd = false,
  setAbrirModalAdd,
  onMotoActivaChange,
}) {
  const navigate = useNavigate();
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isKmModalOpen, setIsKmModalOpen] = useState(false);
  const [marca, setMarca] = useState('');
  const [modelo, setModelo] = useState('');
  const [year, setYear] = useState('');
  const [tipoMoto, setTipoMoto] = useState(TIPO_MOTO_DEFAULT);
  const [kilometraje, setKilometraje] = useState('');
  const [tipoAceite, setTipoAceite] = useState('');
  const [imagenArchivo, setImagenArchivo] = useState(null);
  const [motoActiva, setMotoActiva] = useState(null);
  const [nuevoKm, setNuevoKm] = useState('');
  const [cargando, setCargando] = useState(false);

  const carouselItems = [
    ...motos.map((moto) => ({ id: `moto-${moto.id}`, tipo: 'moto', moto })),
    { id: 'add-vehiculo', tipo: 'add' },
  ];

  const abrirEdicionKm = (moto) => {
    setMotoActiva(moto);
    setNuevoKm(moto.kilometraje);
    setIsKmModalOpen(true);
  };

  const abrirEliminacion = (moto) => {
    setMotoActiva(moto);
    setIsDeleteModalOpen(true);
  };

  const registrarMoto = async (e) => {
    e.preventDefault();
    setCargando(true);
    let urlImagen = null;

    if (imagenArchivo) {
      const fileExt = imagenArchivo.name.split('.').pop();
      const fileName = `${Date.now()}-${Math.random()}.${fileExt}`;
      const filePath = `${usuario.id}/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('vehiculos')
        .upload(filePath, imagenArchivo);

      if (uploadError) {
        alert('Error al subir la imagen: ' + uploadError.message);
        setCargando(false);
        return;
      }

      const { data: { publicUrl } } = supabase.storage
        .from('vehiculos')
        .getPublicUrl(filePath);

      urlImagen = publicUrl;
    }

    const { error } = await supabase.from('motos').insert([{
      user_id: usuario.id,
      marca,
      modelo,
      year,
      tipo_moto: tipoMoto,
      kilometraje: parseInt(kilometraje) || 0,
      tipo_aceite: tipoAceite,
      imagen_url: urlImagen,
    }]);

    if (error) {
      alert('Error al guardar: ' + error.message);
    } else {
      setMarca('');
      setModelo('');
      setYear('');
      setTipoMoto(TIPO_MOTO_DEFAULT);
      setKilometraje('');
      setTipoAceite('');
      setImagenArchivo(null);
      setAbrirModalAdd(false);
      await recargar();
    }
    setCargando(false);
  };

  const actualizarKm = async (e) => {
    e.preventDefault();
    setCargando(true);
    const kilometrajeActualizado = parseInt(nuevoKm) || 0;

    try {
      const sinConexion = typeof navigator !== 'undefined' && navigator.onLine === false;
      let error = null;

      if (!sinConexion) {
        const resultado = await supabase
          .from('motos')
          .update({ kilometraje: kilometrajeActualizado })
          .eq('id', motoActiva.id);
        error = resultado.error;
      }

      if (sinConexion || esErrorDeRed(error)) {
        await enqueueOfflineMutation({
          table: 'motos',
          action: 'update',
          payload: { kilometraje: kilometrajeActualizado },
          matchFilter: { id: motoActiva.id },
        });

        if (usuario?.id) {
          const cacheMotos = await getLocalCache(`motos_${usuario.id}`, []);
          const motosActualizadas = Array.isArray(cacheMotos)
            ? cacheMotos.map((moto) => (
              moto.id === motoActiva.id ? { ...moto, kilometraje: kilometrajeActualizado } : moto
            ))
            : cacheMotos;
          await saveLocalCache(`motos_${usuario.id}`, motosActualizadas);
        }

        setIsKmModalOpen(false);
        alert('Guardado localmente. Se sincronizará al recuperar señal.');
        await recargar();
        return;
      }

      if (error) throw error;

      if (usuario?.id) {
        const cacheMotos = await getLocalCache(`motos_${usuario.id}`, []);
        const motosActualizadas = Array.isArray(cacheMotos)
          ? cacheMotos.map((moto) => (
            moto.id === motoActiva.id ? { ...moto, kilometraje: kilometrajeActualizado } : moto
          ))
          : cacheMotos;
        await saveLocalCache(`motos_${usuario.id}`, motosActualizadas);
      }

      setIsKmModalOpen(false);
      await recargar();
    } catch (err) {
      alert('Error: ' + (err?.message || 'No se pudo actualizar el kilometraje.'));
    } finally {
      setCargando(false);
    }
  };

  const confirmarEliminacion = async () => {
    if (!motoActiva) return;
    setCargando(true);
    const { error } = await supabase.from('motos').delete().eq('id', motoActiva.id);
    if (error) alert('Error: ' + error.message);
    else {
      setIsDeleteModalOpen(false);
      setMotoActiva(null);
      await recargar();
    }
    setCargando(false);
  };

  const manejarCambioActivo = (index) => {
    const item = carouselItems[index];
    if (item?.tipo === 'moto') onMotoActivaChange?.(item.moto.id);
  };

  return (
    <section className="garage-root">
      <Carousel
        key={carouselItems.map((item) => item.id).join('|')}
        items={carouselItems}
        onActiveChange={manejarCambioActivo}
        renderCard={(item, { isFront }) => (
          item.tipo === 'add' ? (
            <AddVehicleCard isFront={isFront} onAdd={() => setAbrirModalAdd(true)} />
          ) : (
            <MotoCarouselCard
              moto={item.moto}
              servicios={servicios}
              isFront={isFront}
              onVer={() => navigate(`/moto/${item.moto.id}`)}
              onEditarKm={() => abrirEdicionKm(item.moto)}
              onEliminar={() => abrirEliminacion(item.moto)}
            />
          )
        )}
      />

      {abrirModalAdd && (
        <div className="biela-modal-overlay" role="presentation" onMouseDown={(e) => {
          if (e.target === e.currentTarget) setAbrirModalAdd(false);
        }}>
          <div className="gpane biela-modal-panel">
            <button type="button" className="biela-modal-close" onClick={() => setAbrirModalAdd(false)} aria-label="Cerrar">
              <X size={16} />
            </button>
            <div className="biela-modal-head">
              <span className="biela-modal-badge">Nueva moto</span>
              <h2>Añadir al garaje</h2>
              <p>Registra los datos esenciales de tu vehículo.</p>
            </div>
            <form onSubmit={registrarMoto} className="biela-modal-form">
              <div className="biela-modal-upload">
                <UploadDropzone onFileSelect={(imagen_url) => setImagenArchivo(imagen_url)} />
                <label>Foto de la moto</label>
              </div>
              <div className="biela-modal-field">
                <label htmlFor="garage-marca">Marca</label>
                <input id="garage-marca" type="text" placeholder="Ej. Bera" value={marca} onChange={(e) => setMarca(e.target.value)} required />
              </div>
              <div className="biela-modal-row">
                <div className="biela-modal-field">
                  <label htmlFor="garage-modelo">Modelo</label>
                  <input id="garage-modelo" type="text" placeholder="Ej. BR" value={modelo} onChange={(e) => setModelo(e.target.value)} required />
                </div>
                <div className="biela-modal-field biela-modal-year">
                  <label htmlFor="garage-year">Año</label>
                  <input id="garage-year" type="text" placeholder="2026" value={year} onChange={(e) => setYear(e.target.value)} required />
                </div>
              </div>
              <div className="biela-modal-field">
                <span className="biela-tipo-label">Tipo de moto</span>
                <div className="biela-tipo-moto" role="group" aria-label="Tipo de moto">
                  {TIPOS_MOTO.map((tipo) => (
                    <button
                      key={tipo}
                      type="button"
                      className={`biela-tipo-pill${tipoMoto === tipo ? ' is-active' : ''}`}
                      aria-pressed={tipoMoto === tipo}
                      onClick={() => setTipoMoto(tipo)}
                    >
                      {tipo}
                    </button>
                  ))}
                </div>
              </div>
              <div className="biela-modal-row">
                <div className="biela-modal-field">
                  <label htmlFor="garage-km">Kilometraje</label>
                  <input id="garage-km" type="number" min="0" placeholder="Ej. 820" value={kilometraje} onChange={(e) => setKilometraje(e.target.value)} required />
                </div>
                <div className="biela-modal-field">
                  <label htmlFor="garage-aceite">Aceite</label>
                  <input id="garage-aceite" type="text" placeholder="Ej. 20W-50" value={tipoAceite} onChange={(e) => setTipoAceite(e.target.value)} />
                </div>
              </div>
              <div className="biela-modal-actions">
                <button type="button" className="biela-modal-secondary" onClick={() => setAbrirModalAdd(false)}>Cancelar</button>
                <button type="submit" className="biela-modal-primary" disabled={cargando}>{cargando ? 'Guardando...' : 'Guardar moto'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isKmModalOpen && (
        <div className="biela-modal-overlay" role="presentation" onMouseDown={(e) => {
          if (e.target === e.currentTarget) setIsKmModalOpen(false);
        }}>
          <div className="gpane biela-modal-panel biela-modal-panel-mini">
            <button type="button" className="biela-modal-close" onClick={() => setIsKmModalOpen(false)} aria-label="Cerrar">
              <X size={16} />
            </button>
            <div className="biela-modal-head">
              <span className="biela-modal-badge">Odómetro</span>
              <h2>Ajustar kilometraje</h2>
              <p>{motoActiva?.marca} {motoActiva?.modelo}</p>
            </div>
            <form onSubmit={actualizarKm} className="biela-modal-form">
              <input
                type="number"
                min="0"
                autoFocus
                value={nuevoKm}
                onChange={(e) => setNuevoKm(e.target.value)}
                required
                className="biela-modal-km-input"
                aria-label="Nuevo kilometraje"
              />
              <div className="biela-modal-actions">
                <button type="button" className="biela-modal-secondary" onClick={() => setIsKmModalOpen(false)}>Cancelar</button>
                <button type="submit" className="biela-modal-primary" disabled={cargando}>{cargando ? '...' : 'Actualizar'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isDeleteModalOpen && (
        <div className="biela-modal-overlay" role="presentation" onMouseDown={(e) => {
          if (e.target === e.currentTarget) {
            setIsDeleteModalOpen(false);
            setMotoActiva(null);
          }
        }}>
          <div className="gpane biela-modal-panel biela-modal-panel-mini">
            <button type="button" className="biela-modal-close" onClick={() => { setIsDeleteModalOpen(false); setMotoActiva(null); }} aria-label="Cerrar">
              <X size={16} />
            </button>
            <span className="biela-modal-danger-icon"><Trash2 size={22} strokeWidth={1.7} /></span>
            <h2 className="biela-modal-danger-title">Eliminar vehículo</h2>
            <p className="biela-modal-danger-copy">Se borrará toda la bitácora de forma permanente.</p>
            <div className="biela-modal-actions">
              <button type="button" className="biela-modal-secondary" onClick={() => { setIsDeleteModalOpen(false); setMotoActiva(null); }}>Cancelar</button>
              <button type="button" className="biela-modal-danger" onClick={confirmarEliminacion} disabled={cargando}>{cargando ? 'Borrando...' : 'Eliminar'}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
