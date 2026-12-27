const path = require('path');
const { createStore } = require('./jsonStore');

const DB_PATH = path.join(__dirname, 'suspendidas.json');
const store = createStore(DB_PATH);

function loadDB() {
    return store.leer();
}

function saveDB(data) {
    store.escribir(data);
}

function getSuspendidas(userId) {
    const db = loadDB();
    return db[userId] || { count: 0 };
}

function addSuspendida(userId) {
    const db = loadDB();
    if (!db[userId]) db[userId] = { count: 0, fechas: [] };
    db[userId].count++;
    db[userId].fechas.push(new Date().toISOString());
    saveDB(db);
    return db[userId];
}

function resetSuspendidas(userId) {
    const db = loadDB();
    delete db[userId];
    saveDB(db);
}

function setSuspendidas(userId, count) {
    const db = loadDB();
    const n = Math.max(0, Math.min(2, parseInt(count, 10) || 0));
    if (n === 0) {
        delete db[userId];
        saveDB(db);
        return { count: 0, fechas: [] };
    }
    const prev = db[userId] || { count: 0, fechas: [] };
    const fechas = Array.isArray(prev.fechas) ? prev.fechas.slice(0, n) : [];
    while (fechas.length < n) fechas.push(new Date().toISOString());
    db[userId] = { count: n, fechas };
    saveDB(db);
    return db[userId];
}

module.exports = { getSuspendidas, addSuspendida, resetSuspendidas, setSuspendidas };
