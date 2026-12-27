const path = require('path');
const { createStore } = require('./jsonStore');
const { gravedadDe } = require('../utils/vetoGravedad');

const DB_PATH = path.join(__dirname, 'vetos.json');
const store = createStore(DB_PATH);

function loadDB() {
    return store.leer();
}

function saveDB(data) {
    store.escribir(data);
}

function getVeto(vetoId) {
    const db = loadDB();
    return db[vetoId] || null;
}

function fechaDe(veto) {
    const t = Date.parse(veto && veto.fechaCreacion);
    return Number.isNaN(t) ? 0 : t;
}

// Devuelve el veto vigente más reciente. Antes devolvía el primero que
// apareciera en el archivo, que podía ser cualquiera.
function getVetoByUser(userId, { includeTest = false } = {}) {
    const db = loadDB();
    const ahora = Date.now();
    const id = String(userId);
    const candidatos = Object.entries(db).filter(([, v]) =>
        v && String(v.userId) === id &&
        (v.estado === 'activo' || v.estado === 'confirmado') &&
        (includeTest || v.test !== true) &&
        !(v.expiresAt && Date.parse(v.expiresAt) <= ahora)
    );
    if (!candidatos.length) return null;
    candidatos.sort((a, b) => fechaDe(b[1]) - fechaDe(a[1]));
    return candidatos[0];
}

function getVetosExpirados() {
    const db = loadDB();
    const ahora = Date.now();
    return Object.entries(db).filter(([, v]) =>
        (v.estado === 'activo' || v.estado === 'confirmado') &&
        v.expiresAt &&
        Date.parse(v.expiresAt) <= ahora
    );
}

// ID único aunque se creen dos vetos en el mismo milisegundo.
function nuevoId(db) {
    const base = () => `VETO-${Date.now().toString(36).toUpperCase()}`;
    let id = base();
    let intentos = 0;
    while (db[id] && intentos < 20) {
        id = `${base()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
        intentos++;
    }
    return id;
}

function createVeto(data) {
    const db = loadDB();
    const id = nuevoId(db);
    const gravedad = data.gravedad === 'rojo' || data.gravedad === 'verde'
        ? data.gravedad
        : gravedadDe(null, data.motivo);
    db[id] = {
        id,
        userId: data.userId,
        motivo: data.motivo,
        gravedad,
        estado: 'activo',
        creadoPor: data.creadoPor,
        creadoPorTag: data.creadoPorTag,
        creadoPorNickname: data.creadoPorNickname,
        fechaCreacion: new Date().toISOString(),
        revisadoPor: null,
        fechaRevision: null,
    };
    if (data.guildId) db[id].guildId = data.guildId;
    if (data.test === true) db[id].test = true;
    if (data.duracion) db[id].duracion = data.duracion;
    saveDB(db);
    return id;
}

function updateVeto(vetoId, data) {
    const db = loadDB();
    if (!db[vetoId]) return null;
    Object.assign(db[vetoId], data);
    saveDB(db);
    return db[vetoId];
}

function deleteVeto(vetoId) {
    const db = loadDB();
    if (!db[vetoId]) return false;
    delete db[vetoId];
    saveDB(db);
    return true;
}

function getVetosTest(userId = null) {
    const db = loadDB();
    return Object.entries(db).filter(([, v]) => v.test === true && (!userId || v.userId === userId)).map(([id]) => id);
}

function getVetosByUser(userId) {
    const db = loadDB();
    return Object.entries(db)
        .filter(([, v]) => String(v.userId) === String(userId))
        .map(([id, v]) => ({ id, ...v }));
}

function getTodosVetos() {
    const db = loadDB();
    return Object.entries(db).map(([id, v]) => ({ id, ...v }));
}

function getVetosActivos() {
    const db = loadDB();
    return Object.values(db).filter(v => v.estado === 'activo');
}

// Los vetos revocados se borran 24 h después de la revisión.
const RETENCION_REVOCADOS_MS = 24 * 60 * 60 * 1000;

function cleanRevoked() {
    const db = loadDB();
    const limite = Date.now() - RETENCION_REVOCADOS_MS;
    let changed = false;
    for (const [id, veto] of Object.entries(db)) {
        if (veto.estado === 'revocado' && veto.fechaRevision) {
            if (new Date(veto.fechaRevision).getTime() < limite) {
                delete db[id];
                changed = true;
            }
        }
    }
    if (changed) saveDB(db);
}

const limpieza = setInterval(cleanRevoked, 30 * 60 * 1000);
if (limpieza.unref) limpieza.unref();

module.exports = { getVeto, getVetoByUser, createVeto, updateVeto, getVetosActivos, deleteVeto, getVetosTest, getVetosByUser, getVetosExpirados, getTodosVetos };
