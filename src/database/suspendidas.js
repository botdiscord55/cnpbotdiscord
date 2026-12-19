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

module.exports = { getSuspendidas, addSuspendida, resetSuspendidas };
