import { useEffect, useState } from 'react';
import { BadgeCheck, BadgeDollarSign, TrendingUp } from 'lucide-react';
import { supabase } from '../supabase';

function numeroPositivo(valor) {
  const numero = Number(valor);
  return Number.isFinite(numero) && numero > 0 ? numero : null;
}

function formatearUsd(valor) {
  return `$${new Intl.NumberFormat('es-VE', { maximumFractionDigits: 0 }).format(Math.round(Number(valor) || 0))}`;
}

function calcularMediana(valores) {
  if (!valores.length) return 0;
  const ordenados = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 === 0
    ? (ordenados[medio - 1] + ordenados[medio]) / 2
    : ordenados[medio];
}

function ciudadMasComun(registros) {
  const conteo = new Map();
  registros.forEach((registro) => {
    const ciudad = String(registro?.ciudad || '').trim();
    if (ciudad) conteo.set(ciudad, (conteo.get(ciudad) || 0) + 1);
  });
  let ciudad = '';
  let maximo = 0;
  conteo.forEach((total, nombre) => {
    if (total > maximo) {
      maximo = total;
      ciudad = nombre;
    }
  });
  return ciudad;
}

function tieneHistorialReciente(historial) {
  if (!Array.isArray(historial) || historial.length === 0) return false;
  const limite = Date.now() - 365 * 24 * 60 * 60 * 1000;
  return historial.some((registro) => {
    const fecha = Date.parse(registro?.fecha_servicio || '');
    return Number.isFinite(fecha) && fecha >= limite;
  });
}

export default function LibroAzulCard({ moto, historial = [] }) {
  const [estado, setEstado] = useState('cargando');
  const [datos, setDatos] = useState(null);

  const marca = String(moto?.marca || '').trim();
  const modelo = String(moto?.modelo || '').trim();
  const year = Number(moto?.year) || null;
  const historialVerificado = tieneHistorialReciente(historial);
  const sinIdentidad = !marca || !modelo;

  useEffect(() => {
    let activo = true;

    if (sinIdentidad) return () => { activo = false; };

    (async () => {
      try {
        const { data, error } = await supabase
          .from('referencias_precios_motos')
          .select('precio_usd, year, kilometraje, ciudad, created_at')
          .ilike('marca', `%${marca}%`)
          .ilike('modelo', `%${modelo}%`)
          .limit(300);

        if (!activo) return;
        if (error) throw error;

        const registros = (Array.isArray(data) ? data : [])
          .map((registro) => ({
            ...registro,
            precio_usd: numeroPositivo(registro?.precio_usd),
            year: Number(registro?.year) || null,
          }))
          .filter((registro) => registro.precio_usd !== null);

        if (!registros.length) {
          setEstado('vacio');
          return;
        }

        const exactos = year ? registros.filter((registro) => registro.year === year) : [];
        let candidatos = exactos;
        let referenciaGeneral = false;

        if (candidatos.length < 2) {
          referenciaGeneral = true;
          const cercanos = year
            ? registros.filter((registro) => registro.year && Math.abs(registro.year - year) <= 1)
            : [];
          candidatos = cercanos.length ? cercanos : registros;
        }

        if (!candidatos.length) {
          setEstado('vacio');
          return;
        }

        const precios = candidatos.map((registro) => registro.precio_usd);
        setDatos({
          cantidad: precios.length,
          minimo: Math.min(...precios),
          maximo: Math.max(...precios),
          mediana: calcularMediana(precios),
          ciudad: ciudadMasComun(candidatos),
          referenciaGeneral,
        });
        setEstado('listo');
      } catch (error) {
        if (!activo) return;
        console.error('Error cargando Libro Azul:', error);
        setEstado('vacio');
      }
    })();

    return () => { activo = false; };
  }, [marca, modelo, year, sinIdentidad]);

  const rango = datos && (datos.cantidad === 1 || datos.minimo === datos.maximo)
    ? `~${formatearUsd(datos.mediana)}`
    : datos
      ? `${formatearUsd(datos.minimo)} – ${formatearUsd(datos.maximo)}`
      : '';

  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white/80 p-4 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-neutral-900/80">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl border border-lime-500/25 bg-lime-500/10 text-lime-600 dark:text-lime-400">
          <TrendingUp size={18} strokeWidth={1.9} />
        </span>
        <div className="min-w-0">
          <h3 className="text-[13px] font-black leading-tight text-neutral-900 dark:text-white">Referencia de Mercado (Libro Azul)</h3>
          <p className="mt-0.5 text-[11px] leading-tight text-neutral-500 dark:text-neutral-400">Precios reales de compra-venta</p>
        </div>
      </div>

      <div className="mt-4">
        {!sinIdentidad && estado === 'cargando' && (
          <div className="space-y-2">
            <div className="h-7 w-40 animate-pulse rounded-lg bg-neutral-200/70 dark:bg-white/10" />
            <div className="h-3 w-52 animate-pulse rounded bg-neutral-200/60 dark:bg-white/5" />
          </div>
        )}

        {(sinIdentidad || estado === 'vacio') && (
          <p className="text-[12px] leading-relaxed text-neutral-500 dark:text-neutral-400">
            Recolectando referencias de mercado para {marca || 'tu moto'} {modelo} en tu zona.
          </p>
        )}

        {estado === 'listo' && datos && (
          <>
            <div className="flex items-center gap-1.5">
              <BadgeDollarSign size={18} strokeWidth={1.9} className="text-lime-600 dark:text-lime-400" />
              <strong className="text-2xl font-black leading-none tracking-tight text-neutral-900 tabular-nums dark:text-white">
                {rango} USD
              </strong>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
              Basado en {datos.cantidad} reporte{datos.cantidad === 1 ? '' : 's'} real{datos.cantidad === 1 ? '' : 'es'} en {datos.ciudad || 'Venezuela'}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-full border border-neutral-200/80 bg-neutral-100/70 px-2 py-0.5 text-[10px] font-extrabold text-neutral-600 dark:border-white/10 dark:bg-white/5 dark:text-neutral-300">
                {datos.referenciaGeneral ? 'Referencia general del modelo' : `Año ${year}`}
              </span>
              {datos.cantidad > 1 && (
                <span className="inline-flex items-center rounded-full border border-neutral-200/80 bg-neutral-100/70 px-2 py-0.5 text-[10px] font-extrabold text-neutral-600 tabular-nums dark:border-white/10 dark:bg-white/5 dark:text-neutral-300">
                  Mediana {formatearUsd(datos.mediana)}
                </span>
              )}
              {historialVerificado && (
                <span className="inline-flex items-center gap-1 rounded-full border border-lime-500/25 bg-lime-500/10 px-2 py-0.5 text-[10px] font-extrabold text-lime-700 dark:text-lime-300">
                  <BadgeCheck size={12} strokeWidth={2.1} /> Con historial verificado en Biela
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
