export const TIPOS_MOTO = [
  'Baja cilindrada / Trabajo',
  'Scooter / Automática',
  'Enduro / Doble propósito',
  'Naked / Deportiva',
  'Alta cilindrada / Touring',
];

export const TIPO_MOTO_DEFAULT = TIPOS_MOTO[0];

export function normalizarTipoMoto(valor) {
  const texto = String(valor || '').trim();
  return TIPOS_MOTO.includes(texto) ? texto : TIPO_MOTO_DEFAULT;
}
