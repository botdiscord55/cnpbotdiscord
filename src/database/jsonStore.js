// Lectura y escritura segura de las bases JSON del bot.
//
// Objetivos:
//  - Nunca borrar datos en silencio. Si el archivo está corrupto se guarda una
//    copia intacta con extensión ".corrupto-<fecha>" antes de seguir.
//  - Nunca dejar el archivo a medias: se escribe en un temporal único y se
//    renombra (rename es atómico en el mismo disco).
//  - Guardar una copia ".bak" del contenido anterior antes de cada guardado.
//
// No cambia las rutas ni la forma de los datos: solo cómo se leen y escriben.

const fs = require('fs');
const path = require('path');

let secuencia = 0;

function esObjeto(valor) {
    return !!valor && typeof valor === 'object' && !Array.isArray(valor);
}

function marcaTiempo() {
    return new Date().toISOString().replace(/[:.]/g, '-');
}

// Guarda una copia del archivo ilegible y devuelve su nombre.
function apartarCorrupto(archivo, motivo) {
    try {
        const destino = `${archivo}.corrupto-${marcaTiempo()}`;
        fs.copyFileSync(archivo, destino);
        console.error(`[BD] ${path.basename(archivo)} no se pudo leer (${motivo}). Copia intacta en ${path.basename(destino)}.`);
        return destino;
    } catch (e) {
        console.error(`[BD] ${path.basename(archivo)} no se pudo leer (${motivo}) y no se pudo guardar copia: ${e.message}`);
        return null;
    }
}

function guardarCopia(archivo) {
    try {
        if (fs.existsSync(archivo)) fs.copyFileSync(archivo, `${archivo}.bak`);
    } catch (e) {
        console.error(`[BD] No se pudo crear la copia .bak de ${path.basename(archivo)}: ${e.message}`);
    }
}

// Escribe un archivo de forma atómica. Si el rename falla, reintenta y, como
// último recurso, escribe directamente (para no perder el cambio).
function escribirAtomico(archivo, contenido) {
    const tmp = `${archivo}.tmp-${process.pid}-${++secuencia}`;
    fs.writeFileSync(tmp, contenido);
    for (let intento = 0; intento < 3; intento++) {
        try {
            fs.renameSync(tmp, archivo);
            return true;
        } catch (e) {
            if (intento === 2) break;
            try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 * (intento + 1)); } catch {}
        }
    }
    try {
        fs.writeFileSync(archivo, contenido);
        try { fs.unlinkSync(tmp); } catch {}
        return true;
    } catch (e) {
        try { fs.unlinkSync(tmp); } catch {}
        console.error(`[BD] No se pudo guardar ${path.basename(archivo)}: ${e.message}`);
        return false;
    }
}

function createStore(archivo, opciones = {}) {
    const { crearSiFalta = false } = opciones;
    let cache = null;
    let firmaCache = '';

    function firmaActual() {
        try {
            const st = fs.statSync(archivo);
            return `${st.mtimeMs}:${st.size}`;
        } catch {
            return '';
        }
    }

    function clonar(datos) {
        return typeof structuredClone === 'function' ? structuredClone(datos) : JSON.parse(JSON.stringify(datos));
    }

    function leer() {
        const firma = firmaActual();
        if (cache && firma && firma === firmaCache) return clonar(cache);

        let texto;
        try {
            texto = fs.readFileSync(archivo, 'utf8');
        } catch (e) {
            if (e.code === 'ENOENT') {
                if (crearSiFalta) {
                    try { escribirAtomico(archivo, '{}\n'); } catch {}
                }
                cache = {};
                firmaCache = firmaActual();
                return {};
            }
            console.error(`[BD] No se pudo abrir ${path.basename(archivo)}: ${e.message}`);
            return {};
        }
        if (!texto.trim()) {
            cache = {};
            firmaCache = firma;
            return {};
        }
        try {
            const datos = JSON.parse(texto);
            if (!esObjeto(datos)) throw new Error('el contenido no es un objeto');
            cache = datos;
            firmaCache = firma;
            return clonar(datos);
        } catch (e) {
            apartarCorrupto(archivo, e.message);
            cache = {};
            firmaCache = firmaActual();
            return {};
        }
    }

    function escribir(datos) {
        if (!esObjeto(datos)) {
            console.error(`[BD] Se canceló el guardado de ${path.basename(archivo)}: los datos no son un objeto.`);
            return false;
        }
        guardarCopia(archivo);
        const ok = escribirAtomico(archivo, JSON.stringify(datos, null, 2));
        if (ok) {
            cache = clonar(datos);
            firmaCache = firmaActual();
        }
        return ok;
    }

    return { archivo, leer, escribir };
}

module.exports = { createStore, escribirAtomico, apartarCorrupto, esObjeto };
