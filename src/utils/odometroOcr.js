const MODELOS_GEMINI = ['gemini-2.5-flash', 'gemini-1.5-flash'];

function limpiarNumero(texto) {
  const digitos = String(texto || '').replace(/\D/g, '');
  if (!digitos) return null;
  const valor = parseInt(digitos, 10);
  if (!Number.isFinite(valor) || valor < 0 || valor > 9999999) return null;
  return valor;
}

function leerArchivoComoBase64(archivo) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => {
      const resultado = String(lector.result || '');
      const base64 = resultado.includes(',') ? resultado.split(',')[1] : resultado;
      if (!base64) reject(new Error('No se pudo leer la imagen.'));
      else resolve(base64);
    };
    lector.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    lector.readAsDataURL(archivo);
  });
}

async function leerConGemini(archivo) {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (!apiKey || typeof navigator === 'undefined' || navigator.onLine === false) return null;

  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  const base64 = await leerArchivoComoBase64(archivo);
  const prompt = 'Extrae únicamente el número entero del kilometraje que marca el odómetro en esta imagen. Responde solo con los dígitos, sin texto ni unidades. Si no es legible, responde INVALIDO';

  for (const model of MODELOS_GEMINI) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: archivo.type || 'image/jpeg', data: base64 } },
              { text: prompt },
            ],
          },
        ],
      });
      const texto = String(response?.text || '').trim();
      if (!texto || texto.toUpperCase().includes('INVALIDO')) continue;
      const valor = limpiarNumero(texto);
      if (valor !== null) return valor;
    } catch {
      // Intenta con el siguiente modelo o fallback local.
    }
  }

  return null;
}

async function leerConTesseract(archivo) {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789',
    });
    const { data } = await worker.recognize(archivo);
    return limpiarNumero(data?.text);
  } finally {
    await worker.terminate();
  }
}

export async function leerKilometrajeDesdeImagen(archivo) {
  if (!archivo) return { valor: null, fuente: null };

  try {
    const valorGemini = await leerConGemini(archivo);
    if (valorGemini !== null) return { valor: valorGemini, fuente: 'gemini' };
  } catch {
    // Fallback local.
  }

  try {
    const valorLocal = await leerConTesseract(archivo);
    if (valorLocal !== null) return { valor: valorLocal, fuente: 'tesseract' };
  } catch {
    // Sin lectura.
  }

  return { valor: null, fuente: null };
}
