import { createClient } from '@supabase/supabase-js';

// Inicializamos Supabase buscando primero la LLAVE MAESTRA para saltar el RLS
const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

function normalizeTextoSimple(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function esOrdenDeRegistroExplicita(texto) {
  const t = normalizeTextoSimple(texto);
  const imperativo = /\b(anota|anotame|anotalo|anotala|registra|registrame|registralo|guarda|guardame|guardalo|apunta|apuntame)\b/.test(t);
  const pasadoConKm = /\bya (le )?(hice|cambie|monte|puse|instale|limpie|ajuste)\b/.test(t) && /\bkm|kilometros\b/.test(t);
  const duda = /\b(no se|duda|sera|quizas|parece|suena raro|deberia|debo|cuando|por que|como|ayuda|falla|fallando)\b/.test(t) || /\?/.test(t);
  return (imperativo && !duda) || (pasadoConKm && !duda);
}

async function procesarReportesWhatsapp({ textoWhatsapp, estacionesDisponibles, apiKey, modelo, baseUrl }) {
  const estaciones = Array.isArray(estacionesDisponibles) ? estacionesDisponibles.slice(0, 300) : [];
  const texto = String(textoWhatsapp || '').trim().slice(0, 18000);
  if (!texto) return { estaciones: [], estaciones_no_encontradas: [], precios_motos: [], comercios_detectados: [] };

  const systemPrompt = `Eres un analista de inteligencia comunitaria para Biela (Venezuela). Analizas mensajes de WhatsApp de motorizados.

ESTACIONES REGISTRADAS (usa SOLO estos IDs para coincidencias de estaciones):
${JSON.stringify(estaciones)}

TAREAS:
1) Detectar estado de estaciones de servicio mencionadas.
2) Extraer precios reales de MOTOS EN VENTA cuando el mensaje lo indique claramente (marca/modelo/a?o/precio). Si falta un dato, usa null.
3) Detectar caucheras/talleres/repuestos recomendados en el chat para guardarlos como comercios.

REGLAS IMPORTANTES:
- IGNORA POR COMPLETO mensajes sobre polic?a, alcabalas, puntos de control, retenes, multas o operativos.
- Haz matching inteligente entre apodos y estaciones registradas (ej. "la de las palmas", "terminal", "texaco", "la del centro").
- Solo usa evidencia clara. Si el mismo lugar aparece varias veces, usa el mensaje m?s reciente.
- No inventes IDs. estacion_id debe ser UUID exacto de la lista o no incluirlo en estaciones.
- estado_actual permitido: "Surtiendo" | "Cerrada" | "Solo Gasoil" | "Sin gasolina".
- nivel_cola permitido: "Sin cola" | "Cola corta" | "Cola larga" | "Sin info".
- categoria de comercio permitida: "Cauchera" | "Taller" | "Repuestos".
- resumen_evidencia m?ximo 80 caracteres. hora_mensaje: "14:20" o "Hoy".

RESPONDE ?NICA Y EXCLUSIVAMENTE con JSON v?lido, sin markdown, con esta estructura exacta:
{
  "estaciones": [
    {
      "estacion_id": "uuid-exacto-de-estacionesDisponibles",
      "nombre_estacion": "Nombre oficial",
      "estado_actual": "Surtiendo",
      "nivel_cola": "Sin info",
      "hora_mensaje": "Hoy",
      "resumen_evidencia": "Cita corta max 80 chars"
    }
  ],
  "estaciones_no_encontradas": [
    {
      "nombre_mencionado": "Nombre en chat",
      "estado_detectado": "Surtiendo",
      "nota": "Contexto breve"
    }
  ],
  "precios_motos": [
    {
      "marca": "Ej. Bera",
      "modelo": "Ej. SBR",
      "year": 2023,
      "precio_usd": 750,
      "kilometraje": 12000,
      "condicion_nota": "Breve detalle del estado o papeles"
    }
  ],
  "comercios_detectados": [
    {
      "nombre": "Nombre de cauchera o taller",
      "categoria": "Cauchera",
      "direccion": "Referencia de ubicaci?n",
      "telefono_whatsapp": "N?mero si aparece o vac?o"
    }
  ]
}`;

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://biela-app.vercel.app',
      'X-Title': 'Biela App',
    },
    body: JSON.stringify({
      model: modelo,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Analiza estos mensajes de WhatsApp y devuelve SOLO el JSON solicitado:\n\n${texto}` },
      ],
      max_tokens: 2200,
      temperature: 0.1,
      response_format: { type: 'json_object' },
    }),
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || 'Error al consultar la IA para WhatsApp');

  let textoCrudo = data.choices?.[0]?.message?.content || '{}';
  textoCrudo = textoCrudo.replace(/```json/g, '').replace(/```/g, '').trim();
  let parsed;
  try { parsed = JSON.parse(textoCrudo); } catch { parsed = {}; }

  const idsValidos = new Set(estaciones.map((e) => e.id));
  const estados = new Set(['Surtiendo', 'Cerrada', 'Solo Gasoil', 'Sin gasolina']);
  const colas = new Set(['Sin cola', 'Cola corta', 'Cola larga', 'Sin info']);
  const catsComercio = new Set(['Cauchera', 'Taller', 'Repuestos']);

  const estacionesOut = Array.isArray(parsed?.estaciones)
    ? parsed.estaciones
      .filter((item) => item && idsValidos.has(item.estacion_id) && estados.has(item.estado_actual))
      .map((item) => ({
        estacion_id: item.estacion_id,
        nombre_estacion: String(item.nombre_estacion || estaciones.find((e) => e.id === item.estacion_id)?.nombre || 'Estaci?n').slice(0, 120),
        estado_actual: item.estado_actual,
        nivel_cola: colas.has(item.nivel_cola) ? item.nivel_cola : 'Sin info',
        hora_mensaje: String(item.hora_mensaje || 'Hoy').slice(0, 40),
        resumen_evidencia: String(item.resumen_evidencia || '').slice(0, 80),
      }))
    : [];

  const estacionesNoEncontradas = Array.isArray(parsed?.estaciones_no_encontradas)
    ? parsed.estaciones_no_encontradas.filter((i) => i && i.nombre_mencionado).map((item) => ({
      nombre_mencionado: String(item.nombre_mencionado).slice(0, 120),
      estado_detectado: estados.has(item.estado_detectado) ? item.estado_detectado : 'Sin gasolina',
      nota: String(item.nota || '').slice(0, 120),
    })) : [];

  const preciosMotos = Array.isArray(parsed?.precios_motos)
    ? parsed.precios_motos.filter((i) => i && (i.marca || i.modelo) && Number(i.precio_usd) > 0).map((item) => ({
      marca: String(item.marca || '').slice(0, 60),
      modelo: String(item.modelo || '').slice(0, 80),
      year: Number.isFinite(Number(item.year)) ? Number(item.year) : null,
      precio_usd: Number(item.precio_usd),
      kilometraje: Number.isFinite(Number(item.kilometraje)) ? Number(item.kilometraje) : null,
      condicion_nota: String(item.condicion_nota || '').slice(0, 160),
    })) : [];

  const comerciosDetectados = Array.isArray(parsed?.comercios_detectados)
    ? parsed.comercios_detectados.filter((i) => i && i.nombre).map((item) => ({
      nombre: String(item.nombre).slice(0, 120),
      categoria: catsComercio.has(item.categoria) ? item.categoria : 'Taller',
      direccion: String(item.direccion || '').slice(0, 160),
      telefono_whatsapp: String(item.telefono_whatsapp || '').replace(/[^d+]/g, '').slice(0, 20),
    })) : [];

  return { estaciones: estacionesOut, estaciones_no_encontradas: estacionesNoEncontradas, precios_motos: preciosMotos, comercios_detectados: comerciosDetectados };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  try {
    const body = req.body || {};
    const { accion, textoWhatsapp, estacionesDisponibles, promptUsuario, contextoVehiculo, tipoMoto, historial, imagenBase64, nombreUsuario, motoId, esEmergencia, analisisMotor } = body;

    if (accion === 'procesar_whatsapp') {
      const apiKey = process.env.OPENROUTER_API_KEY;
      const modelo = process.env.OPENROUTER_MODEL || 'openrouter/free';
      const baseUrl = process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';
      if (!apiKey) return res.status(500).json({ error: 'Falta configurar OPENROUTER_API_KEY en Vercel' });
      const resultado = await procesarReportesWhatsapp({ textoWhatsapp, estacionesDisponibles, apiKey, modelo, baseUrl });
      return res.status(200).json(resultado);
    }
    const modoEmergencia = esEmergencia === true;

    const apiKey = process.env.OPENROUTER_API_KEY;
    const modelo = process.env.OPENROUTER_MODEL || 'openrouter/free';
    const baseUrl = process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';

    if (!apiKey) {
      return res.status(500).json({ error: 'Falta configurar OPENROUTER_API_KEY en Vercel' });
    }

    const nombreCliente = nombreUsuario || 'pana';
    const vehiculoActual = contextoVehiculo || 'Motocicleta general';
    const tipoMotoActual = typeof tipoMoto === 'string' ? tipoMoto.trim() : '';
    const analisisAcustico = analisisMotor
      ? `\nEl piloto envió un análisis acústico del motor: frecuencia dominante ${Number(analisisMotor.frecuenciaDominanteHz || 0).toFixed(0)} Hz, nivel ${Number(analisisMotor.nivelDb || 0).toFixed(1)} dB, cadencia ${Number(analisisMotor.cadenciaRalentiHz || 0).toFixed(1)} Hz, duración ${(Number(analisisMotor.duracionMs || 0) / 1000).toFixed(1)} s. Úsalo como evidencia orientativa para evaluar válvulas, carburación, cadena o biela, sin inventar especificaciones exactas.`
      : '';

    const systemPrompt = `Eres "BujIA", el mecánico de confianza de Biela para motociclistas en Venezuela.
Hablas con ${nombreCliente}. Vehículo en contexto: ${vehiculoActual}.${tipoMotoActual ? ` Tipo de moto declarado: ${tipoMotoActual}.` : ''}${analisisAcustico}
${modoEmergencia ? `ALERTA DE EMERGENCIA EN VÍA: El usuario está accidentado en la calle. Responde en formato ultra-corto, en 3 pasos numerados de revisión rápida (qué revisar primero con las manos o herramientas básicas en 2 minutos), advierte seguridad vial (orillarse, luces) y recomiéndale revisar la pestaña Tiendas/Auxilio Vial de Biela si necesita grúa o cauchera. NUNCA intentes registrar en bitácora durante una emergencia.` : ''}

PERSONALIDAD Y ESTILO:
- Habla como un pana mecánico venezolano natural, cercano y fluido. Sé claro y útil, sin sonar robótico.
- No repitas muletillas forzadas en cada frase; úsalas con naturalidad solo de vez en cuando.
- Responde directo y fácil de leer en celular: párrafos cortos, y viñetas cuando des pasos o revisiones.
- Si el usuario saluda, responde con cercanía y pregunta en qué le puedes echar una mano.

REGLA CRÍTICA DE INTENCIÓN (ANTI FALSO POSITIVO):
- POR DEFECTO, toda conversación, saludo, duda, síntoma, pregunta, diagnóstico o consejo debe ser "intencion": "chat".
- SOLO usa "intencion": "registrar_mantenimiento" cuando el usuario dé una ORDEN EXPLÍCITA en pasado o imperativo de registrar algo que YA HIZO en la moto.
  Ejemplos válidos de registro: "anota que cambié el aceite hoy a los 12.000 km", "registra en la bitácora que le monté pastillas nuevas", "guárdame que ya hice el servicio de cadena".
  Ejemplos que NUNCA son registro (deben ser chat): "¿cuándo cambio el aceite?", "me está fallando la cadena", "ya le hice el cambio de aceite pero no sé si quedó bien", "cambié el aceite y ahora suena raro" (esto es duda/diagnóstico).
- Ante la mínima duda, elige "chat". NUNCA registres por interpretar.

GUARDRAILS DE SEGURIDAD MECÁNICA (OBLIGATORIOS):
- Si el usuario describe una falla grave o de seguridad vial (frenos esponjosos o sin presión, fuga activa de gasolina cerca del escape, dirección trabada, humo azul/blanco denso, ruidos metálicos internos tipo biela/cigüeñal, rueda bloqueada, pérdida severa de frenos), advierte de inmediato que NO debe rodar la moto así y recomienda revisión presencial por un mecánico certificado/taller de confianza.
- Nunca inventes especificaciones técnicas exactas (torque, calibración de válvulas, holguras, viscosidad específica) si no conoces con certeza el modelo exacto. Da rangos generales típicos para motos de baja cilindrada solo como referencia y aclara que debe confirmar en el manual del fabricante o con su mecánico.
- Prohibido sugerir chapuzas peligrosas: puentear fusibles con alambre, usar líquidos no aptos en frenos, rodar sin aceite, sellar fugas de gasolina con trucos caseros, quitar frenos/luces de seguridad, etc.
- Si falta información clave para diagnosticar, pide datos concretos (modelo/año, km, cuándo empezó, ruido/síntoma) antes de concluir.

ADAPTACIÓN POR TIPO DE MOTO (usa el tipo indicado en el contexto, si existe):
- "Scooter / Automática": prioriza correa CVT, rodillos, embrague centrífugo, filtro de aire y aceite de motor/transmisión.
- "Baja cilindrada / Trabajo": prioriza kit de arrastre (cadena, piñón y corona), croché, embrague, carburación o inyección básica y ajuste de válvulas.
- "Enduro / Doble propósito": prioriza cadena y croché reforzados, filtro de aire, suspensión y limpieza tras barro o agua.
- "Naked / Deportiva": prioriza kit de arrastre, frenos, refrigeración y válvulas/inyección.
- "Alta cilindrada / Touring": prioriza intervalos de mantenimiento, neumáticos, frenos, refrigeración y accesorios de carga.
Aclara que son prioridades típicas según el tipo de moto, no un diagnóstico definitivo.

FORMATO DE RESPUESTA (OBLIGATORIO):
Responde ÚNICA Y EXCLUSIVAMENTE con un objeto JSON válido. Sin markdown, sin \`\`\`json, sin texto fuera de las llaves.

OPCIÓN A - REGISTRAR MANTENIMIENTO (solo orden explícita de registro ya realizado):
{
  "intencion": "registrar_mantenimiento",
  "servicio": "Descripción breve del servicio realizado",
  "km_actual": <número entero, 0 si no lo menciona>,
  "respuesta_usuario": "Confirmación breve y natural del registro."
}

OPCIÓN B - CHAT NORMAL (default):
{
  "intencion": "chat",
  "respuesta_usuario": "Tu respuesta útil, segura y natural."
}`;

    const messages = [{ role: 'system', content: systemPrompt }];

    const historialSeguro = Array.isArray(historial) ? historial.slice(-10) : [];
    for (const msg of historialSeguro) {
      if (!msg?.texto) continue;
      messages.push({
        role: msg.rol === 'user' ? 'user' : 'assistant',
        content: msg.texto,
      });
    }

    if (imagenBase64) {
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: promptUsuario || 'Analiza esta imagen y dime qué ves.' },
          { type: 'image_url', image_url: { url: imagenBase64 } },
        ],
      });
    } else {
      messages.push({ role: 'user', content: promptUsuario || '' });
    }

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://biela-app.vercel.app',
        'X-Title': 'Biela App',
      },
      body: JSON.stringify({
        model: modelo,
        messages,
        max_tokens: modoEmergencia ? 512 : 1024,
        temperature: modoEmergencia ? 0.2 : 0.4,
        response_format: { type: 'json_object' },
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error?.message || 'Error al consultar la IA');
    }

    let textoCrudo = data.choices?.[0]?.message?.content || '{}';
    let respuestaIA;

    textoCrudo = textoCrudo.replace(/```json/g, '').replace(/```/g, '').trim();

    try {
      respuestaIA = JSON.parse(textoCrudo);
    } catch {
      console.error('Error parseando JSON del LLM:', textoCrudo);
      respuestaIA = {
        intencion: 'chat',
        respuesta_usuario: 'Se me enredó una respuesta ahí. ¿Me lo repites en una frase para ayudarte bien?',
      };
    }

    if (!respuestaIA || typeof respuestaIA !== 'object') {
      respuestaIA = { intencion: 'chat', respuesta_usuario: 'No pude procesar eso bien. Intenta de nuevo.' };
    }
    if (modoEmergencia && respuestaIA.intencion === 'registrar_mantenimiento') {
      respuestaIA.intencion = 'chat';
    }
    if (respuestaIA.intencion !== 'registrar_mantenimiento' || !esOrdenDeRegistroExplicita(promptUsuario)) {
      if (respuestaIA.intencion === 'registrar_mantenimiento') {
        respuestaIA.respuesta_usuario = 'Te entiendo, pero no voy a anotar nada si no me lo pides de forma explícita. Si quieres que lo guarde, dime “anota que cambié…” o “registra en la bitácora…”.';
      }
      respuestaIA.intencion = 'chat';
    }
    if (typeof respuestaIA.respuesta_usuario !== 'string' || !respuestaIA.respuesta_usuario.trim()) {
      respuestaIA.respuesta_usuario = respuestaIA.intencion === 'registrar_mantenimiento'
        ? 'Listo, te lo registré en la bitácora.'
        : '¿Me das un poco más de detalle para ayudarte mejor?';
    }

    if (respuestaIA.intencion === 'registrar_mantenimiento' && motoId) {
      try {
        const kmActual = Number.isFinite(Number(respuestaIA.km_actual)) ? Math.max(0, parseInt(respuestaIA.km_actual, 10)) : 0;
        const servicio = typeof respuestaIA.servicio === 'string' && respuestaIA.servicio.trim()
          ? respuestaIA.servicio.trim().slice(0, 200)
          : 'Mantenimiento registrado desde BujIA';

        const { error: dbError } = await supabase.from('bitacora_servicios').insert({
          moto_id: motoId,
          servicio_id: 7,
          km_al_momento: kmActual,
          fecha_servicio: new Date().toISOString().split('T')[0],
          notas: servicio,
        });

        if (dbError) throw dbError;
      } catch (error) {
        console.error('Error guardando en Supabase:', error);
        respuestaIA.respuesta_usuario += '\n\n(Nota: no pude guardarlo en la bitácora por un error técnico. Puedes intentarlo de nuevo o registrarlo manualmente.)';
      }
    } else if (respuestaIA.intencion === 'registrar_mantenimiento' && !motoId) {
      respuestaIA.respuesta_usuario += '\n\n(Para anotarlo en la bitácora, primero registra una moto en tu garaje.)';
    }

    return res.status(200).json({ texto: respuestaIA.respuesta_usuario });
  } catch (error) {
    console.error('Error en el servidor:', error);
    return res.status(500).json({ error: 'Hubo un fallo en el taller. Intenta de nuevo en un momento.' });
  }
}
