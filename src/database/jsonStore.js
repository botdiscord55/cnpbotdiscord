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

    function leer() {
        let texto;
        try {
            texto = fs.readFileSync(archivo, 'utf8');
        } catch (e) {
            if (e.code === 'ENOENT') {
                if (crearSiFalta) {
                    try { escribirAtomico(archivo, '{}\n'); } catch {}
                }
                return {};
            }
            console.error(`[BD] No se pudo abrir ${path.basename(archivo)}: ${e.message}`);
            return {};
        }
        if (!texto.trim()) return {};
        try {
            const datos = JSON.parse(texto);
            if (!esObjeto(datos)) throw new Error('el contenido no es un objeto');
            return datos;
        } catch (e) {
            apartarCorrupto(archivo, e.message);
            return {};
        }
    }

    function escribir(datos) {
        if (!esObjeto(datos)) {
            console.error(`[BD] Se canceló el guardado de ${path.basename(archivo)}: los datos no son un objeto.`);
            return false;
        }
        guardarCopia(archivo);
        return escribirAtomico(archivo, JSON.stringify(datos, null, 2));
    }

    return { archivo, leer, escribir };
}

module.exports = { createStore, escribirAtomico, apartarCorrupto, esObjeto };
