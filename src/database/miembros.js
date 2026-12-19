const path = require('path');
const { createStore } = require('./jsonStore');

const DB_PATH = path.join(__dirname, 'miembros.json');
const store = createStore(DB_PATH);

function loadDB() {
    return store.leer();
}

function saveDB(data) {
    store.escribir(data);
}

function getMiembro(userId) {
    const db = loadDB();
    return db[String(userId)] || null;
}

function setMiembro(userId, { nick, roles }) {
    const db = loadDB();
    db[String(userId)] = {
        userId: String(userId),
        nick: nick || null,
        roles: Array.isArray(roles) ? roles.map(String) : [],
        fechaSalida: new Date().toISOString(),
    };
    saveDB(db);
    return db[String(userId)];
}

function deleteMiembro(userId) {
    const db = loadDB();
    const key = String(userId);
    if (!db[key]) return false;
    delete db[key];
    saveDB(db);
    return true;
}

function contarMiembros() {
    return Object.keys(loadDB()).length;
}

module.exports = { getMiembro, setMiembro, deleteMiembro, contarMiembros };
