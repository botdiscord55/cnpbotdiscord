require('dotenv').config();

const AI_KEY = process.env.AI_API_KEY;
const AI_BASE_URL = (process.env.AI_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
const AI_MODEL = process.env.AI_MODEL || 'llama-3.3-70b-versatile';
const TIMEOUT_MS = 25000;
const INTENTOS_IA = 3;

let avisoSinClaveEmitido = false;
let avisoErrorEmitido = false;
const cache = new Map();

const VEREDICTOS = ['bien', 'dudoso', 'mal'];
const CLAVES_CONC = ['pg', 'mg', 'bd', 'vdm'];
const NOMBRES_CONC = { pg: 'power gaming', mg: 'meta gaming', bd: 'bad driving', vdm: 'vehicle death match' };

const DEFS = {
  pg: 'PG (Power Gaming): forzar acciones imposibles o muy poco realistas en la vida real, hacerse invencible, romper el realismo del roleplay o abusar de las ventajas y mecanicas del juego para beneficiarse (por ejemplo saltar repetidamente para esquivar balas).',
  mg: 'MG (Meta Gaming): usar informacion que se conoce fuera del rol (OOC) dentro del rol (IC) para sacar beneficio o ventaja propia.',
  bd: 'BD (Bad Driving): conducir de forma irreal, peligrosa o antinatural (exceso de velocidad, chocar, ignorar las normas).',
  vdm: 'VDM (Vehicle Death Match): utilizar un vehiculo como arma para atropellar o matar a otro jugador sin una razon de roleplay valida.',
};

function normalizarTexto(t) {
  if (t === undefined || t === null) return '';
  return String(t)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[,;.!?¡¿]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function esBasura(t) {
  const n = normalizarTexto(t);
  if (!n) return true;
  if (n.length < 2) return true;
  const cortas = ['w', 'si', 'no', 'no se', 'nose', 'nse', 'nada', 'nda', 'hola', 'h', 'npi', 's.n', 'sin.n', 'xD', 'xdd', 'okk', 'ok', 'x', 'q', 'k', 'bno', 'bn', 'a'];
  if (cortas.includes(n)) return true;
  const soloLetra = n.replace(/\s/g, '');
  if (soloLetra.length >= 3 && /^(.)\1+$/.test(soloLetra)) return true;
  return false;
}

// Como se identifica cada concepto en la respuesta del alumno:
// nombre completo o sigla, con o sin parentesis ("Power Gaming:", "PG =", "(PG):", "PowerGaming", "Metagaming"...).
const IDENT = {
  pg: /power\s*gam\w*|powe\s*gam\w*|puwer\s*gam\w*|pover\s*gam\w*|power\s*garm\w*|\bpg\b/,
  mg: /\bmg\b|meta\s*gam\w*|metagam\w*|meta\s*gei\w*|meta\s*garm\w*/,
  bd: /\bbd\b|bad\s*driv\w*|baddriv\w*|bad\s*drai\w*/,
  vdm: /\bvdm\b|vehic\w*\s*death?\s*mat\w*|vehic\w*\s*dea\w*\s*ma\w*/,
};

// Ideas que demuestran que la definicion capta el concepto (texto ya normalizado).
const IDEA = {
  pg: [
    /imposibl/,
    /irreal/,
    /realidad|\breal\b/,
    /invencibl/,
    /forzar|forzando|forzada|forzad/,
    /antirrol|antirol/,
    /exagerad/,
    /sobrehumano|superpoder/,
    /no\s*(es|se\s*puede|pueden|puedes|se\s*pueden)\s*(hacer|realizar|ser)/,
    /no\s+es\s+posible/,
    /hacer.*imposibl|imposibl.*hacer/,
    /acciones?\s*(imposibl|irreal)/,
    /mecanic\w*\s+del\s+juego/,
    /ventaja\w*.*(juego|mecanic|rol)|(juego|mecanic|rol).*ventaja/,
    /benefici\w*.*(juego|mecanic)/,
    /abuso\s+de\s+(las\s+)?mecanicas/,
  ],
  mg: [
    /\booc\b/,
    /informac/,
    /\binfo\b/,
    /fuera\s*(del?\s*)?(rol|juego|personaje)/,
    /extern[oa]/,
    /ventaja/,
    /benefici/,
    /privilegi/,
    /intercambia.*informac|informac.*fuera|informac.*intercambi/,
    /saber.*fuera|fuera.*saber/,
    /conocer.*rol.*fuera|fuera.*rol.*conocer/,
    /personaje\s+no\s+(sabe|conoce)/,
  ],
  bd: [
    /conduc/,
    /irrealista|irrealist/,
    /antinatural/,
    /antirrol|antirol/,
    /aceler/,
    /\b180\b/,
    /choc/,
    /semaf/,
    /farol/,
    /acera/,
    /indestructibl/,
    /alta\s*velocidad|velocidad/,
    /mala\s*conduccion|conduccion\s*irreal/,
    /conducir\s*(mal|irreal|peligro|imposibl|temerari|imprudent)/,
    /velocidad\s*(imposibl|irreal|excesiv)/,
    /temerari/,
    /imprudente|imprudencia/,
    /negligente|negligencia/,
    /irresponsable/,
  ],
  vdm: [
    /atropell|atropel|arroll/,
    /vehicul.*arma|arma.*vehicul|coche.*(arma|matar|dan)|vehicul.*(arma|matar|dan)/,
    /matar|mata\b/,
    /pegar|golpear|empujar/,
    /dan[oa]ndo|dano\b/,
    /usar.*vehiculo.*matar|matar.*vehiculo|coche.*atropell|atropell.*coche/,
  ],
};

function analizarConcepto(key, texto) {
  const n = normalizarTexto(texto ?? '');
  return {
    n,
    basura: esBasura(texto),
    ident: IDENT[key].test(n),
    idea: IDEA[key].some((re) => re.test(n)),
    palabras: n.split(' ').filter(Boolean).length,
  };
}

// Evaluacion local (se usa si la IA no esta disponible).
function evaluarConceptoLocal(key, texto) {
  const a = analizarConcepto(key, texto);
  if (a.basura) return 'mal';
  if (a.ident && a.idea) return 'bien';
  if (a.idea) return 'dudoso';
  if (a.ident) return a.palabras <= 2 ? 'mal' : 'dudoso';
  for (const k of CLAVES_CONC) {
    if (k !== key && IDENT[k].test(a.n)) return 'mal';
  }
  return 'mal';
}

function evaluarLocal(data) {
  const r = {
    pg: evaluarConceptoLocal('pg', data?.pg),
    mg: evaluarConceptoLocal('mg', data?.mg),
    bd: evaluarConceptoLocal('bd', data?.bd),
    vdm: evaluarConceptoLocal('vdm', data?.vdm),
  };
  r.razones = {};
  for (const k of CLAVES_CONC) {
    const a = analizarConcepto(k, data?.[k]);
    if (a.basura) {
      r.razones[k] = 'Respuesta vacía o insuficiente.';
    } else if (r[k] === 'bien') {
      r.razones[k] = 'Correcto, define bien el concepto.';
    } else if (r[k] === 'dudoso') {
      r.razones[k] = !a.ident && a.idea
        ? 'Define bien pero le falta la sigla o el nombre del concepto.'
        : 'Parcialmente correcto, le falta profundidad.';
    } else if (a.ident && CLAVES_CONC.some(k2 => k2 !== k && IDENT[k2].test(a.n))) {
      r.razones[k] = 'Incorrecto, describe otro concepto.';
    } else {
      r.razones[k] = 'Incorrecto o no relacionado con el concepto.';
    }
  }
  return r;
}

function extraerJSON(content) {
  if (!content) return null;
  const c = String(content).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const inicio = c.indexOf('{');
  const fin = c.lastIndexOf('}');
  if (inicio === -1 || fin === -1 || fin <= inicio) return null;
  try { return JSON.parse(c.slice(inicio, fin + 1)); } catch (e) { return null; }
}

function textoPlano(s, max = 160) {
  if (s === undefined || s === null) return '';
  return String(s)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, max);
}

function verificarVeredictos(json) {
  if (!json || typeof json !== 'object') return null;
  const out = {};
  for (const k of CLAVES_CONC) {
    const v = String(json[k] ?? '').toLowerCase().trim();
    if (VEREDICTOS.includes(v)) out[k] = v;
  }
  if (!Object.keys(out).length) return null;
  out.razones = json.razones && typeof json.razones === 'object' ? json.razones : {};
  return out;
}

function promptSistema() {
  return [
    'Eres un instructor de la Escuela Nacional de Policia. Evalua las definiciones de roleplay que escribe un alumno que aplica a la CNP.',
    'Conceptos y definiciones de referencia:',
    ...CLAVES_CONC.map(k => `- ${DEFS[k]}`),
    'CRITERIOS (el mismo para los 4 conceptos):',
    '- "bien": la respuesta IDENTIFICA el concepto (nombre completo o sigla, con o sin parentesis: "Power Gaming:", "PowerGaming:", "PG =", "(PG):", "PG:") Y la definicion capta la idea principal, aunque sea breve o tenga faltas de ortografia.',
    '- "dudoso": capta la idea principal pero NO identifica el concepto (no escribe su nombre ni su sigla), o la definicion es tan vaga que no explica en que consiste.',
    '- "mal": respuesta vacia o basura (ej: "a", "no se", "xdxd"), solo escribe el nombre o la sigla sin definir nada, describe OTRO concepto, o la idea esta claramente equivocada.',
    'Reglas:',
    '- Las faltas de ortografia, la ausencia de tildes, las mayusculas y las abreviaturas ("xq", "k", "q") NO cambian la nota.',
    '- Si en un campo aparecen varios conceptos mezclados, evalua el concepto que corresponde a ese campo; no penalices una palabra mal escrita suelta ("haser" en vez de "hacer") si la idea es clara.',
    '- Si define bien la idea pero con un nombre equivocado o inventado (ej: "BD Bunny Driving: conducir de forma irreal"), pon "dudoso".',
    '- Evalua cada campo de forma independiente: que un concepto este mal no afecta a los demas.',
    '- "faltas": true SOLO si hay 3 o mas palabras realmente mal escritas (ej: "gamig", "velocidat", "conucir"); si no, false.',
    'EJEMPLOS:',
    '- PG: "Power Gaming: forzar acciones imposibles o poco realistas en el rol" -> bien.',
    '- PG: "PG: hacer cosas imposibles" -> bien (identifica con la sigla y da la idea).',
    '- PG: "Power gaming: utilizar ventajas que da el juego para un beneficio (ej: saltar para esquivar balas)" -> bien (abusar de mecanicas o ventajas del juego tambien es Power Gaming).',
    '- PG: "PowerGaming: hacer acciones que en la vida real no se pueden hacer" -> bien.',
    '- PG: "usar info OOC dentro del rol" -> mal (describe Meta Gaming, otro concepto).',
    '- PG: "Realizar acciones irreales dentro del rol" -> dudoso (le falta la sigla o el nombre).',
    '- PG: "PG" -> mal (solo repite la sigla sin definir).',
    '- MG: "Meta Gaming: usar informacion OOC dentro del rol para sacar ventaja" -> bien.',
    '- MG: "Metagaming: usar informacion que no sabes en el rol" -> bien (frase breve pero correcta).',
    '- MG: "Meta geiming: uso de informacion exterior al juego para obtener ventaja" -> bien (una errata leve en el nombre no penaliza).',
    '- MG: "usar informacion de fuera del juego para beneficiarse" -> dudoso (le falta la sigla o el nombre).',
    '- BD: "Bad Driving: conducir de forma irresponsable y antinatural" -> bien.',
    '- BD: "Bad Driving" -> mal (no define).',
    '- BD: "Bad Driving: conducir de forma realista" -> mal (dice lo contrario).',
    '- BD: "BD Bunny Driving: conducir de forma irreal o antirrol" -> dudoso (nombre incorrecto).',
    '- VDM: "Vehicle Death Match: atropellar a un jugador con un vehiculo sin motivo de rol valido" -> bien.',
    '- VDM: "matar a un jugador por diversion" -> mal (no identifica el concepto y no habla del vehiculo).',
    'Responde EXCLUSIVAMENTE con un objeto JSON valido en UNA sola linea, sin markdown ni comentarios, con exactamente estas claves:',
    '{"pg":"bien","mg":"dudoso","bd":"mal","vdm":"bien","faltas":false,"razones":{"pg":"razon","mg":"razon","bd":"razon","vdm":"razon"},"razon_general":"resumen"}',
    'En caso de duda entre "bien" y "dudoso": si la respuesta identifica el concepto (aunque tenga una errata leve) y la idea principal es correcta, elige "bien".',
    'Cada razon individual: UNA frase breve (max 12 palabras), sin saltos de linea. Usa estos textos tipicos: "Correcto, define bien el concepto.", "Define bien pero le falta la sigla o el nombre del concepto.", "Parcialmente correcto, le falta profundidad.", "Solo menciona el concepto sin definirlo.", "Respuesta vacia o insuficiente.", "Incorrecto, describe otro concepto.".',
    'razon_general: resumen directo de 1-2 frases (max 30 palabras), coherente con los veredictos: si un concepto es "bien", NO digas que le falta algo; menciona solo los "dudoso" o "mal". Ejemplos: "Entiende Power Gaming y Meta Gaming pero a Bad Driving y Vehicle Death Match les falta la sigla o el nombre."; "No demuestra conocimiento de los conceptos basicos de roleplay."; "Buen dominio de todos los conceptos, se recomienda avanzar.".',
  ].join('\n');
}

async function llamarIA(system, user) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${AI_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AI_KEY}` },
      body: JSON.stringify({
        model: AI_MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0,
        max_tokens: 1500,
        response_format: { type: 'json_object' },
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const texto = await res.text().catch(() => '');
      const err = new Error(`HTTP ${res.status}: ${texto.slice(0, 200)}`);
      if (res.status === 429) {
        const ra = Number(res.headers.get('retry-after'));
        err.esperaMs = Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 20000) : 4000;
      }
      throw err;
    }
    const j = await res.json();
    return j?.choices?.[0]?.message?.content;
  } finally {
    clearTimeout(timer);
  }
}

async function evaluarConIA(data) {
  if (!AI_KEY) return null;
  const system = promptSistema();
  const user = [
    'Alumno:',
    `PG: ${data.pg ?? ''}`,
    `MG: ${data.mg ?? ''}`,
    `BD: ${data.bd ?? ''}`,
    `VDM: ${data.vdm ?? ''}`,
  ].join('\n');
  let ultimoError = null;
  for (let intento = 0; intento < INTENTOS_IA; intento++) {
    try {
      const content = await llamarIA(system, user);
      const json = extraerJSON(content);
      const veredictos = verificarVeredictos(json);
      if (veredictos) {
        veredictos.faltas = json?.faltas === true || json?.faltas === 'true';
        veredictos.razon_general = textoPlano(json?.razon_general, 400);
        return veredictos;
      }
      ultimoError = new Error('respuesta JSON no válida');
    } catch (e) {
      ultimoError = e;
      // Limite de peticiones: espera lo que indique Discord/Groq y reintenta.
      if (e.esperaMs && intento < INTENTOS_IA - 1) {
        await new Promise(r => setTimeout(r, e.esperaMs));
        continue;
      }
      break;
    }
  }
  if (ultimoError && !avisoErrorEmitido) {
    avisoErrorEmitido = true;
    console.log(`Evaluador IA: usando modo local (${ultimoError.message})`);
  }
  return null;
}

const PATRONES_FALTA = [
  /\bconducion\b/,
  /\bconducccion\b/,
  /\bexesiv/,
  /\butilisa/,
  /\bhaser\b/,
  /\bhasia\b/,
  /\bdesir\b/,
  /\bdesiendo\b/,
  /\bimpossib/,
  /\bireal\b/,
  /\binformasiu?on\b|\binformasi/,
  /\bdrivig\b|\bdrivingg\b/,
  /\bgamig\b|\bgarmin\b/,
  /\bdeat\b/,
  /\bmetagamig\b/,
  /\bvehicuar\b/,
  /\bantinaturak\b/,
  /\binvensibl\b/,
  /\bsupohumano\b/,
  /\bporwer\b|\bpover\b|\bpuwer\b/,
  /\bmetagamin\b/,
  /\bbaddrivig\b/,
  /\bvehicull\b/,
  /\bconduccir\b/,
  /\bconucir\b/,
  /\bvelocidat\b/,
];

function detectarFaltasLocal(data) {
  const textos = CLAVES_CONC.map(k => data?.[k]).filter(Boolean);
  if (textos.length === 0) return false;
  const texto = normalizarTexto(textos.join(' | '));
  if (!texto) return false;
  let fallos = 0;
  for (const re of PATRONES_FALTA) {
    if (re.test(texto)) fallos++;
    if (fallos >= 2) return true;
  }
  const palabras = texto.split(/\s+/);
  let palabrasRaras = 0;
  for (const pal of palabras) {
    if (pal.length > 4) {
      if (/[aeiou]{3,}/.test(pal)) continue;
      if (/[^aeiou]{5,}/.test(pal)) palabrasRaras++;
    }
  }
  if (palabrasRaras >= 3) return true;
  return false;
}

function razonGeneralCoherente(rg, r) {
  if (!rg) return false;
  if (CLAVES_CONC.every(k => r[k] === 'bien')) return false;
  const n = normalizarTexto(rg);
  const noBien = CLAVES_CONC.filter(k => r[k] !== 'bien');
  const negativo = /(falta|incorrect|equivocad|parcial|incomplet|reforzar|debe|dudoso|no (define|demuestra|identifica|coloca|menciona|sabe|entiende)|sin (la )?(sigla|nombre)|deficienc|carec|omite)/;
  const mencionaNoBien = noBien.some(k => n.includes(NOMBRES_CONC[k]) || new RegExp(`\\b${k}\\b`).test(n));
  if (noBien.length && !mencionaNoBien && !negativo.test(n)) return false;
  const queja = /(falta|carec|omite|no define|no ha colocado|no menciona|no apto|incorrecto|equivocad|sin (parentesis|sigla|definir)|no usa|no lleva|vacia|insuficiente)/;
  if (!queja.test(n)) return true;
  const frases = String(rg).split(/[.,;]|\bpero\b|\baunque\b|\bmientras\b/i);
  for (const f of frases) {
    const nf = normalizarTexto(f);
    if (!queja.test(nf)) continue;
    for (const k of CLAVES_CONC) {
      if (r[k] !== 'bien') continue;
      if (nf.includes(NOMBRES_CONC[k]) || new RegExp(`\\b${k}\\b`).test(nf)) return false;
    }
  }
  return true;
}

const RAZON_FALTA_ID = 'Define bien pero le falta la sigla o el nombre del concepto.';

async function evaluarPlantilla(data) {
  if (!AI_KEY && !avisoSinClaveEmitido) {
    avisoSinClaveEmitido = true;
    console.log('Evaluador IA: sin AI_API_KEY, modo local.');
  }
  const claveCache = normalizarTexto(CLAVES_CONC.map(k => data?.[k]).join(' | '));
  if (cache.has(claveCache)) return cache.get(claveCache);

  const analisis = {};
  let hayTextoReal = false;
  for (const k of CLAVES_CONC) {
    analisis[k] = analizarConcepto(k, data?.[k]);
    if (!analisis[k].basura) hayTextoReal = true;
  }

  const local = evaluarLocal(data);
  let resultado = null;
  if (AI_KEY && hayTextoReal) {
    const ia = await evaluarConIA(data);
    if (ia) {
      resultado = { ...local, fuente: 'ia', razones: { ...local.razones }, razon_general: ia.razon_general || '', faltas: ia.faltas === true };
      for (const k of CLAVES_CONC) {
        if (ia[k]) resultado[k] = ia[k];
        const r = textoPlano(ia.razones?.[k]);
        if (r) resultado.razones[k] = r;
      }
    }
  }
  if (!resultado) resultado = { ...local, fuente: 'local' };

  // Revisión determinista: coherencia entre veredicto, nombre/sigla e idea.
  for (const k of CLAVES_CONC) {
    const a = analisis[k];
    if (a.basura) {
      resultado[k] = 'mal';
      resultado.razones[k] = 'Respuesta vacía o insuficiente.';
      continue;
    }
    if (resultado[k] === 'bien' && !a.ident) {
      resultado[k] = 'dudoso';
      resultado.razones[k] = RAZON_FALTA_ID;
    } else if (resultado[k] === 'dudoso') {
      const razonDiceFalta = /falta (la sigla|el nombre)/.test(normalizarTexto(resultado.razones[k] || ''));
      if ((a.ident && razonDiceFalta) || (!a.ident && !a.idea)) {
        resultado.razones[k] = 'Parcialmente correcto, le falta profundidad.';
      }
    }
  }

  if (!resultado.faltas) resultado.faltas = detectarFaltasLocal(data);

  if (resultado.razon_general && !razonGeneralCoherente(resultado.razon_general, resultado)) {
    resultado.razon_general = '';
  }

  cache.set(claveCache, resultado);
  if (!resultado.razon_general) {
    const bien = CLAVES_CONC.filter(k => resultado[k] === 'bien').length;
    const mal = CLAVES_CONC.filter(k => resultado[k] === 'mal').length;
    const faltaSigla = CLAVES_CONC.filter(k => {
      const r = normalizarTexto(resultado.razones[k] || '');
      return resultado[k] === 'dudoso' && /falta (la sigla|el nombre)|le falta.*(sigla|nombre)|no ha colocado las siglas/.test(r);
    });
    const nombresMap = { pg: 'Power Gaming', mg: 'Meta Gaming', bd: 'Bad Driving', vdm: 'Vehicle Death Match' };

    let base = '';
    if (mal >= 3) base = 'No se demuestra conocimiento de los conceptos básicos de roleplay. Se recomienda estudiar el material de la academia antes de reintentar.';
    else if (mal >= 2) base = 'Se observan deficiencias en varios conceptos. Debe reforzar su conocimiento antes de continuar con el proceso.';
    else if (bien >= 3) {
      const flojos = CLAVES_CONC.filter(k => resultado[k] !== 'bien').map(k => nombresMap[k]);
      base = flojos.length > 0
        ? `Buen dominio general, aunque debe reforzar ${flojos.join(' y ')}. Se recomienda revisar ese concepto antes de avanzar.`
        : 'Buen dominio de los conceptos de roleplay. Se recomienda avanzar en el proceso de selección. Esta plantilla la veo apta para ser aceptada.';
    } else base = 'Se observa un conocimiento parcial. Se recomienda revisar los conceptos marcados como incorrectos o dudosos.';

    if (faltaSigla.length > 0 && mal < 2) {
      const faltan = faltaSigla.map(k => nombresMap[k]).join(', ');
      const entiende = CLAVES_CONC.filter(k => resultado[k] === 'bien').map(k => nombresMap[k]);
      if (entiende.length > 0) {
        base = `Entiende ${entiende.join(', ')} pero no ha colocado las siglas de ${faltan} junto a sus definiciones.`;
      } else {
        base = `No ha colocado las siglas completas de ${faltan} junto a sus definiciones.`;
      }
    }

    if (resultado.faltas) {
      base += ' Además, se observa que tiene mala ortografía.';
    }

    resultado.razon_general = base;
  }
  return resultado;
}

module.exports = { evaluarPlantilla };
