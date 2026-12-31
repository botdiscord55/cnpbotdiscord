const fs = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');
const { relayBase, relayKey } = require('../proxy');

const ADJUNTOS_DIR = path.join(__dirname, '..', 'database', 'archivos', 'oposiciones');
const PESO_MAXIMO = 15 * 1024 * 1024;

// No se admiten comprimidos ni ejecutables/scripts (aunque se renombren).
const EXTENSIONES_BLOQUEADAS = new Set([
    'zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'tbz2', 'xz', 'zst', 'zz', 'lz', 'lzma',
    'cab', 'iso', 'img', 'dmg', 'vhd', 'vhdx', 'jar', 'war', 'apk', 'ipa', 'xpi', 'deb', 'rpm',
    'exe', 'msi', 'msp', 'bat', 'cmd', 'com', 'scr', 'pif', 'cpl', 'msc', 'lnk', 'reg', 'url',
    'ps1', 'psm1', 'psd1', 'vbs', 'vbe', 'ws', 'wsf', 'wsh', 'hta', 'sh', 'bash', 'zsh', 'command',
    'dll', 'so', 'dylib', 'sys', 'drv', 'class', 'pyc', 'pyo', 'app', 'run',
]);

// Contenedores que son zip por dentro pero son documentos legítimos.
const ZIP_PERMITIDOS = new Set(['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub', 'xlsm', 'docm']);

function carpetaDe(code) {
    const seguro = String(code || '').replace(/[^A-Za-z0-9_-]/g, '_');
    return path.join(ADJUNTOS_DIR, seguro);
}

function nombreSeguro(nombre) {
    let base = path.basename(String(nombre || 'archivo'));
    base = base.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim();
    if (!base) base = 'archivo';
    if (base.length > 90) {
        const ext = path.extname(base).slice(0, 12);
        base = `${base.slice(0, Math.max(1, 90 - ext.length))}${ext}`;
    }
    return base;
}

function extensionesDe(nombre) {
    const partes = String(nombre || '').toLowerCase().split('.');
    return partes.slice(1);
}

function extensionBloqueada(nombre) {
    const partes = extensionesDe(nombre);
    return partes.some(p => EXTENSIONES_BLOQUEADAS.has(p));
}

function esPdf(attachment) {
    const nombre = String((attachment && attachment.name) || '');
    const tipo = String((attachment && attachment.contentType) || '').toLowerCase();
    return tipo === 'application/pdf' || /\.pdf$/i.test(nombre);
}

function validarNombreArchivo(nombre) {
    const base = String(nombre || 'archivo');
    if (extensionBloqueada(base)) {
        throw new Error('No se permiten archivos comprimidos (.zip, .rar, .7z...) ni ejecutables/scripts.');
    }
    const ext = path.extname(base).toLowerCase();
    if (ext && ext.length > 16) throw new Error('Extensión de archivo no permitida.');
    return nombreSeguro(base);
}

function validarContenido(nombre, buffer) {
    const ext = path.extname(String(nombre || '')).toLowerCase().replace('.', '');
    if (!buffer || !buffer.length) throw new Error('El archivo está vacío.');
    const cabecera = buffer.subarray(0, 8);
    // Ejecutables Windows renombrados (MZ)
    if (cabecera.length >= 2 && cabecera[0] === 0x4d && cabecera[1] === 0x5a) {
        throw new Error('No se permiten ejecutables.');
    }
    // Contenedor ZIP renombrado (salvo documentos office/epub)
    if (cabecera.length >= 4 && cabecera[0] === 0x50 && cabecera[1] === 0x4b && (cabecera[2] === 0x03 || cabecera[2] === 0x05 || cabecera[2] === 0x07)) {
        if (!ZIP_PERMITIDOS.has(ext)) {
            throw new Error('No se permiten archivos comprimidos.');
        }
    }
    // Un PDF debe empezar por %PDF
    if (ext === 'pdf' && !(cabecera[0] === 0x25 && cabecera[1] === 0x50 && cabecera[2] === 0x44 && cabecera[3] === 0x46)) {
        throw new Error('El archivo con extensión .pdf no es un PDF válido.');
    }
}

async function descargarAdjunto(url) {
    try {
        const res = await fetch(url);
        if (res.ok) return res;
    } catch (e) {
        if (!relayBase) throw e;
    }
    if (!relayBase) throw new Error('No se pudo descargar el archivo.');
    const u = new URL(url);
    const base = new URL(relayBase);
    const target = `${base.protocol}//${base.host}${u.pathname}${u.search}`;
    const res = await fetch(target, {
        headers: { 'X-Relay-Key': relayKey, 'X-Relay-Host': u.hostname },
    });
    if (!res.ok) throw new Error(`No se pudo descargar el archivo (HTTP ${res.status}).`);
    return res;
}

async function guardarArchivoAdjunto({ code, attachment, userId }) {
    if (!attachment || !attachment.url) throw new Error('No se recibió ningún archivo.');
    const original = validarNombreArchivo(attachment.name);
    if (extensionBloqueada(original)) {
        throw new Error('No se permiten archivos comprimidos (.zip, .rar, .7z...) ni ejecutables/scripts.');
    }
    const tamaño = Number(attachment.size) || 0;
    if (tamaño > PESO_MAXIMO) throw new Error('El archivo supera el tamaño máximo permitido (15 MB).');

    let res;
    try {
        res = await descargarAdjunto(attachment.url);
    } catch (e) {
        const detalle = e && /HTTP/.test(e.message || '') ? ` (${e.message})` : '';
        throw new Error(`No se pudo descargar el archivo${detalle}.`);
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > PESO_MAXIMO) throw new Error('El archivo supera el tamaño máximo permitido (15 MB).');
    validarContenido(original, buffer);

    const dir = carpetaDe(code);
    fs.mkdirSync(dir, { recursive: true });
    const archivo = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${original}`;
    fs.writeFileSync(path.join(dir, archivo), buffer);

    return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        nombre: original,
        archivo,
        tamaño: buffer.length,
        contentType: attachment.contentType || 'application/octet-stream',
        subidoPor: userId || null,
        fecha: new Date().toISOString(),
    };
}

// Compatibilidad con llamadas antiguas: solo PDF.
async function guardarPdfAdjunto({ code, attachment, userId }) {
    if (!attachment || !attachment.url) throw new Error('No se recibió ningún archivo.');
    if (!esPdf(attachment)) throw new Error('El archivo tiene que ser un PDF.');
    return guardarArchivoAdjunto({ code, attachment, userId });
}

function rutaAdjunto(code, adjunto) {
    if (!adjunto || !adjunto.archivo) return null;
    const archivo = path.basename(String(adjunto.archivo));
    return path.join(carpetaDe(code), archivo);
}

function construirAdjuntos(code, adjuntos, maximo = 10) {
    const salida = [];
    for (const adj of Array.isArray(adjuntos) ? adjuntos : []) {
        if (salida.length >= maximo) break;
        const ruta = rutaAdjunto(code, adj);
        if (!ruta || !fs.existsSync(ruta)) continue;
        salida.push(new AttachmentBuilder(ruta, { name: adj.nombre || path.basename(ruta) }));
    }
    return salida;
}

module.exports = {
    ADJUNTOS_DIR,
    PESO_MAXIMO,
    EXTENSIONES_BLOQUEADAS,
    guardarArchivoAdjunto,
    guardarPdfAdjunto,
    rutaAdjunto,
    construirAdjuntos,
    esPdf,
    extensionBloqueada,
    validarNombreArchivo,
    validarContenido,
};
