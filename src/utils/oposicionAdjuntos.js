const fs = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');
const { relayBase, relayKey } = require('../proxy');

const ADJUNTOS_DIR = path.join(__dirname, '..', 'database', 'archivos', 'oposiciones');
const PESO_MAXIMO = 15 * 1024 * 1024;

function carpetaDe(code) {
    const seguro = String(code || '').replace(/[^A-Za-z0-9_-]/g, '_');
    return path.join(ADJUNTOS_DIR, seguro);
}

function nombreSeguro(nombre) {
    let base = path.basename(String(nombre || 'notas.pdf'));
    base = base.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim();
    if (!base) base = 'notas.pdf';
    if (!/\.pdf$/i.test(base)) base = `${base}.pdf`;
    return base.slice(0, 90);
}

function esPdf(attachment) {
    const nombre = String((attachment && attachment.name) || '');
    const tipo = String((attachment && attachment.contentType) || '').toLowerCase();
    return tipo === 'application/pdf' || /\.pdf$/i.test(nombre);
}

async function descargarAdjunto(url) {
    try {
        const res = await fetch(url);
        if (res.ok) return res;
    } catch (e) {
        if (!relayBase) throw e;
    }
    if (!relayBase) throw new Error('No se pudo descargar el PDF.');
    const u = new URL(url);
    const base = new URL(relayBase);
    const target = `${base.protocol}//${base.host}${u.pathname}${u.search}`;
    const res = await fetch(target, {
        headers: { 'X-Relay-Key': relayKey, 'X-Relay-Host': u.hostname },
    });
    if (!res.ok) throw new Error(`No se pudo descargar el PDF (HTTP ${res.status}).`);
    return res;
}

async function guardarPdfAdjunto({ code, attachment, userId }) {
    if (!attachment || !attachment.url) throw new Error('No se recibió ningún archivo.');
    if (!esPdf(attachment)) throw new Error('El archivo tiene que ser un PDF.');
    const tamaño = Number(attachment.size) || 0;
    if (tamaño > PESO_MAXIMO) throw new Error('El PDF supera el tamaño máximo permitido (15 MB).');

    let res;
    try {
        res = await descargarAdjunto(attachment.url);
    } catch (e) {
        const detalle = e && /HTTP/.test(e.message || '') ? ` (${e.message})` : '';
        throw new Error(`No se pudo descargar el PDF${detalle}.`);
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > PESO_MAXIMO) throw new Error('El PDF supera el tamaño máximo permitido (15 MB).');

    const dir = carpetaDe(code);
    fs.mkdirSync(dir, { recursive: true });
    const original = nombreSeguro(attachment.name);
    const archivo = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${original}`;
    fs.writeFileSync(path.join(dir, archivo), buffer);

    return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        nombre: original,
        archivo,
        tamaño: buffer.length,
        contentType: 'application/pdf',
        subidoPor: userId || null,
        fecha: new Date().toISOString(),
    };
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
    guardarPdfAdjunto,
    rutaAdjunto,
    construirAdjuntos,
    esPdf,
};
