// La gravedad de un veto se representa solo con el color del embed.
// En el texto visible se muestra la prioridad equivalente (Alta/Baja).
const COLOR_ROJO = 0xe57373;
const COLOR_VERDE = 0x7fb88a;

const MOTIVO_ROJO_RE = /edad\s*ooc\s*insuficiente|menor\s+de\s+14|evasi[oó]n|evadir|evadiendo|ck\s*2\/2/i;

function gravedadDe(veto, motivo = veto && veto.motivo) {
    if (veto && (veto.gravedad === 'rojo' || veto.gravedad === 'verde')) return veto.gravedad;
    return MOTIVO_ROJO_RE.test(String(motivo || '')) ? 'rojo' : 'verde';
}

function colorDe(veto, motivo) {
    return gravedadDe(veto, motivo) === 'rojo' ? COLOR_ROJO : COLOR_VERDE;
}

function prioridadDe(veto, motivo) {
    return gravedadDe(veto, motivo) === 'rojo' ? 'Alta' : 'Baja';
}

function lineaPrioridad(veto, motivo) {
    return `> **Prioridad:** ${prioridadDe(veto, motivo)}\n`;
}

module.exports = { COLOR_ROJO, COLOR_VERDE, gravedadDe, colorDe, prioridadDe, lineaPrioridad };
