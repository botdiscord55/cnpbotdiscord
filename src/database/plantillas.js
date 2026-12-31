const path = require('path');
const { createStore } = require('./jsonStore');

const DB_PATH = path.join(__dirname, 'plantillas.json');
const store = createStore(DB_PATH, { crearSiFalta: true });

function loadDB() {
    return store.leer();
}

function saveDB(data) {
    store.escribir(data);
}

function savePlantilla(id, plantilla) {
    const db = loadDB();
    db[id] = {
        ...plantilla,
        id,
        estado: plantilla.estado || 'pendiente',
        fechaCreacion: plantilla.fechaCreacion || new Date().toISOString(),
    };
    saveDB(db);
    return db[id];
}

function getPlantilla(id) {
    const db = loadDB();
    return db[id] ? { ...db[id], id } : null;
}

function updatePlantilla(id, updates) {
    const db = loadDB();
    if (!db[id]) return null;
    db[id] = { ...db[id], ...updates };
    saveDB(db);
    return db[id];
}

function deletePlantilla(id) {
    const db = loadDB();
    delete db[id];
    saveDB(db);
}

function getPlantillasPendientes() {
    const db = loadDB();
    return Object.entries(db)
        .filter(([_, p]) => p.estado === 'pendiente')
        .map(([id, p]) => ({ id, ...p }));
}

function hasPlantillaPendiente(userId) {
    const db = loadDB();
    return Object.values(db).some(p => p.userId === userId && p.estado === 'pendiente' && p.test !== true);
}

function getPlantillasByUser(userId) {
    const db = loadDB();
    return Object.entries(db)
        .filter(([_, p]) => String(p.userId) === String(userId))
        .map(([id, p]) => ({ id, ...p }))
        .sort((a, b) => new Date(b.fechaCreacion || 0) - new Date(a.fechaCreacion || 0));
}

function fechaResolucion(p) {
    return p.fechaAceptacion || p.fechaDenegacion || p.fechaRetirada || p.fechaReclamacion || p.fechaCreacion;
}

function getPlantillasProcesadasPor(userId) {
    const db = loadDB();
    const id = String(userId);
    const coincide = (v) => v != null && String(v) === id;
    return Object.entries(db)
        .filter(([_, p]) => (
            (p.estado === 'aceptada' && coincide(p.aceptadaPor)) ||
            (p.estado === 'denegada' && coincide(p.denegadaPor)) ||
            (p.estado === 'retirada' && coincide(p.retiradaPor)) ||
            (p.estado === 'reclamada' && coincide(p.reclamadaPor))
        ))
        .map(([pid, p]) => ({ id: pid, ...p }))
        .sort((a, b) => new Date(fechaResolucion(b) || 0) - new Date(fechaResolucion(a) || 0));
}

function getAllPlantillas() {
    const db = loadDB();
    return Object.entries(db)
        .map(([id, p]) => ({ id, ...p }))
        .sort((a, b) => new Date(a.fechaCreacion || 0) - new Date(b.fechaCreacion || 0));
}

// Elimina de la base de datos los códigos de reconocimiento antiguos (ACE/DEN/RET).
function limpiarCodigosReconocimiento() {
    const db = loadDB();
    let eliminados = 0;
    for (const plantilla of Object.values(db)) {
        if (!plantilla || typeof plantilla !== 'object') continue;
        if (Object.prototype.hasOwnProperty.call(plantilla, 'codigoReconocimiento')) {
            delete plantilla.codigoReconocimiento;
            eliminados++;
        }
    }
    if (eliminados) saveDB(db);
    return eliminados;
}

module.exports = {
    savePlantilla,
    getPlantilla,
    updatePlantilla,
    deletePlantilla,
    getPlantillasPendientes,
    hasPlantillaPendiente,
    getPlantillasByUser,
    getPlantillasProcesadasPor,
    getAllPlantillas,
    limpiarCodigosReconocimiento,
};
