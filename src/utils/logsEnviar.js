const { logAction } = require('./actionLog');

// Canal por defecto para los logs de prueba (se puede cambiar con logsenviar <id>).
// Nunca debe caer en el canal real de logs (canallogs) salvo que se indique a mano.
const CANAL_LOGS_TEST_DEFECTO = '1581426861806846063';
const CANAL_LOGS_TEST = process.env.canal_logs_test || CANAL_LOGS_TEST_DEFECTO;

// Todos los tipos de log del bot, con datos de ejemplo, para revisarlos en un canal.
function ejemplos() {
    const duenio = process.env.duenio_delbot;
    return [
        { tipo: 'comando', estado: 'ok', nombre: '/enviar plantilla' },
        { tipo: 'comando', estado: 'ok', nombre: '/veto academico', nota: 'Con motivo: insultos graves.' },
        { tipo: 'comando', estado: 'warning', nombre: '/enviar plantilla', nota: 'Denegado por tener una plantilla pendiente.' },
        { tipo: 'comando', estado: 'error', nombre: '/tramitar' },
        { tipo: 'accion', estado: 'ok', nombre: 'reclamar', extra: `plantilla de <@${duenio}>` },
        { tipo: 'accion', estado: 'ok', nombre: 'denegar la plantilla', extra: `plantilla de <@${duenio}> — motivo: edad ooc insuficiente` },
        { tipo: 'accion', estado: 'ok', nombre: 'retirar', extra: `plantilla de <@${duenio}>` },
        { tipo: 'accion', estado: 'ok', nombre: 'autorizar el veto', extra: `sobre <@${duenio}> — motivo: evasión de la academia` },
        { tipo: 'accion', estado: 'ok', nombre: 'revocar el veto', extra: `sobre <@${duenio}>` },
        { tipo: 'accion', estado: 'ok', nombre: 'aceptar la solicitud de oposición', extra: 'convocatoria `OPS-1K8N`' },
        { tipo: 'accion', estado: 'ok', nombre: 'iniciar la convocatoria', extra: 'convocatoria `OPS-1K8N`' },
        { tipo: 'accion', estado: 'ok', nombre: 'abrir los registros de plantillas' },
        { tipo: 'accion', estado: 'warning', nombre: 'retirar', extra: `plantilla de <@${duenio}>` },
        { tipo: 'accion', estado: 'error', nombre: 'reclamar', extra: `plantilla de <@${duenio}>` },
    ];
}

// Manda un log de ejemplo de cada tipo al canal indicado. Sin pings.
async function enviarLogsTest(client, canalId = CANAL_LOGS_TEST) {
    const userId = process.env.duenio_delbot;
    const ctx = { client, user: { id: userId, tag: 'Consola' }, channelId: canalId, test: true };
    const lista = ejemplos();
    let enviados = 0;
    const fallidos = [];
    for (const ejemplo of lista) {
        const ok = await logAction(ctx, { ...ejemplo, userId, canalId });
        if (ok) enviados++;
        else fallidos.push(ejemplo.nombre || ejemplo.tipo || '?');
    }
    return { total: lista.length, enviados, fallidos };
}

module.exports = { enviarLogsTest, CANAL_LOGS_TEST, CANAL_LOGS_TEST_DEFECTO };
