// Fecha y hora reales en la zona horaria de España peninsular (Europe/Madrid).
const ZONA = 'Europe/Madrid';

function partesMadrid(fecha = new Date()) {
    if (fecha === null || fecha === '') return null;
    const d = fecha instanceof Date ? fecha : new Date(fecha);
    if (Number.isNaN(d.getTime())) return null;
    const formatter = new Intl.DateTimeFormat('es-ES', {
        timeZone: ZONA,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
    });
    const out = {};
    for (const p of formatter.formatToParts(d)) {
        if (p.type !== 'literal') out[p.type] = p.value;
    }
    return out;
}

function fechaHoraMadrid(fecha = new Date()) {
    const p = partesMadrid(fecha);
    if (!p) return { fecha: '—', hora: '—' };
    return {
        fecha: `${p.day}/${p.month}/${p.year}`,
        hora: `${p.hour}:${p.minute}`,
    };
}

function fechaHoraSegundosMadrid(fecha = new Date()) {
    const p = partesMadrid(fecha);
    if (!p) return { fecha: '—', hora: '—' };
    return {
        fecha: `${p.day}/${p.month}/${p.year}`,
        hora: `${p.hour}:${p.minute}:${p.second}`,
    };
}

function formatearFechaHoraMadrid(fecha = new Date()) {
    const { fecha: f, hora: h } = fechaHoraMadrid(fecha);
    return `${f}, ${h}`;
}

function offsetMadridMs(instante) {
    const p = partesMadrid(instante);
    if (!p) return 0;
    const comoUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
    return comoUtc - instante.getTime();
}

// Convierte una fecha/hora local de Madrid (ej. 27/12/2026 18:30) a instante UTC.
function madridLocalAUtc(anio, mes, dia, hora = 0, minuto = 0, segundo = 0) {
    const objetivo = Date.UTC(anio, mes - 1, dia, hora, minuto, segundo);
    let offset = offsetMadridMs(new Date(objetivo));
    let dt = new Date(objetivo - offset);
    const offset2 = offsetMadridMs(dt);
    if (offset2 !== offset) dt = new Date(objetivo - offset2);
    return Number.isNaN(dt.getTime()) ? null : dt;
}

module.exports = { ZONA, fechaHoraMadrid, fechaHoraSegundosMadrid, formatearFechaHoraMadrid, madridLocalAUtc };
