const crypto = require('crypto');
const { getAllPlantillas } = require('../database/plantillas');

// Prefijo por estado: permite buscar con Ctrl+F "ACE-" o "DEN-" para ver
// todas las aceptadas o denegadas, o el código completo para una concreta.
const PREFIJOS = {
    aceptada: 'ACE',
    denegada: 'DEN',
    retirada: 'RET',
};

const ETIQUETAS = {
    aceptada: 'ACEPTADA',
    denegada: 'DENEGADA',
    retirada: 'RETIRADA',
    pendiente: 'PENDIENTE',
    reclamada: 'RECLAMADA',
};

// Sin caracteres que se confunden al leerlos o buscarlos (0/O, 1/I/L).
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function etiquetaEstado(estado) {
    return ETIQUETAS[estado] || String(estado || '').toUpperCase();
}

function generarBase() {
    let base = '';
    for (let i = 0; i < 6; i++) {
        base += ALFABETO[crypto.randomInt(ALFABETO.length)];
    }
    return base;
}

function nuevoCodigoReconocimiento(estado) {
    const prefijo = PREFIJOS[estado] || 'PLA';
    const usados = new Set(
        getAllPlantillas().map(p => p.codigoReconocimiento).filter(Boolean)
    );
    for (let intento = 0; intento < 25; intento++) {
        const codigo = `${prefijo}-${generarBase()}`;
        if (!usados.has(codigo)) return codigo;
    }
    return `${prefijo}-${Date.now().toString(36).toUpperCase()}`;
}

function lineaReconocimiento(plantilla) {
    if (!plantilla || !plantilla.codigoReconocimiento) return '';
    return `-# Estado: **${etiquetaEstado(plantilla.estado)}** · ID de reconocimiento: ||\`${plantilla.codigoReconocimiento}\`||`;
}

module.exports = {
    PREFIJOS,
    ETIQUETAS,
    etiquetaEstado,
    nuevoCodigoReconocimiento,
    lineaReconocimiento,
};
