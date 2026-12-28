const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    MessageFlagsBitField,
} = require('discord.js');
const { loadDB, updateOposicion, getOposicion, deleteOposicion } = require('../database/oposiciones');
const { envGuild, guildDeOposicion } = require('./servidores');
const { fechaHoraMadrid, madridLocalAUtc } = require('./tiempoMadrid');
const { enviarRegistroOposicion } = require('./registroOposicion');

const GRACIA_MS = 6 * 60 * 60 * 1000;
const SIN_FECHA_MS = 7 * 24 * 60 * 60 * 1000;
const INTERVALO_MS = 30 * 60 * 1000;
const PRIMERA_REVISION_MS = 60 * 1000;

let intervalo = null;
let barriendo = false;

function fechaProgramada(op) {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(op.fecha || '').trim());
    const h = /^(\d{1,2}):(\d{2})$/.exec(String(op.hora || '').trim());
    if (!m || !h) return null;
    return madridLocalAUtc(+m[3], +m[2], +m[1], +h[1], +h[2], 0);
}

function vencimiento(op, ahora = Date.now()) {
    if (op.estado === 'en_curso') {
        let inicio = Date.parse(op.fechaInicio);
        if (isNaN(inicio)) inicio = Date.parse(op.fechaCreacion);
        if (!isNaN(inicio) && ahora - inicio > GRACIA_MS) {
            return {
                motivoBD: 'Finalizada automáticamente - 6 horas en curso sin finalizar',
                aviso: `La oposición **${op.code}** ha finalizado automáticamente tras superar las 6 horas de duración.`,
            };
        }
        return null;
    }
    if (op.estado === 'pendiente') {
        const programada = fechaProgramada(op);
        if (programada) {
            if (ahora - programada.getTime() > GRACIA_MS) {
                return {
                    motivoBD: 'Finalizada automáticamente - convocatoria no iniciada (fecha/hora pasados)',
                    aviso: `La convocatoria **${op.code}** (prevista para el ${op.fecha} a las ${op.hora}) no se inició y ha finalizado automáticamente.`,
                };
            }
            return null;
        }
        const creada = Date.parse(op.fechaCreacion);
        if (!isNaN(creada) && ahora - creada > SIN_FECHA_MS) {
            return {
                motivoBD: 'Finalizada automáticamente - convocatoria caducada (7 días sin fecha)',
                aviso: `La convocatoria **${op.code}** ha finalizado automáticamente (7 días sin fecha confirmada).`,
            };
        }
        return null;
    }
    return null;
}

async function avisar(client, guildId, titulo, texto, acento) {
    try {
        const canal = await client.channels.fetch(envGuild({ guildId }, 'canaloposicion_pendiente'));
        const container = new ContainerBuilder()
            .setAccentColor(acento)
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`### ${process.env.emoji_oposiciones} ${titulo}`)
            )
            .addSeparatorComponents(
                new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
            )
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(texto));
        await canal.send({ components: [container], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        return true;
    } catch {
        return false;
    }
}

async function limpiarCanal(client, guildId) {
    try {
        const canal = await client.channels.fetch(envGuild({ guildId }, 'canaloposicion_pendiente'));
        let lastId;
        while (true) {
            const options = { limit: 100 };
            if (lastId) options.before = lastId;
            const messages = await canal.messages.fetch(options);
            if (messages.size === 0) break;
            for (const [, msg] of messages) {
                try { await msg.delete(); } catch {}
            }
            lastId = messages.last().id;
            if (messages.size < 100) break;
        }
        return true;
    } catch {
        return false;
    }
}

async function cerrarVencidas(client) {
    if (barriendo) return { cerradas: [], ocupado: true };
    barriendo = true;
    const cerradas = [];
    try {
        const db = loadDB();
        for (const op of Object.values(db)) {
            const v = vencimiento(op);
            if (!v) continue;
            const guildId = guildDeOposicion(op);
            const ahoraFin = new Date();
            const { fecha, hora } = fechaHoraMadrid(ahoraFin);
            updateOposicion(op.code, {
                estado: 'finalizada',
                fecha,
                hora,
                fechaFin: ahoraFin.toISOString(),
                motivoFinalizacion: v.motivoBD,
            });
            try {
                const reg = await enviarRegistroOposicion(client, op.code, getOposicion(op.code));
                if (!reg.ok) console.log(`[Oposiciones] ⚠ Registro de ${op.code} no enviado: ${reg.error}`);
            } catch (e) {
                console.log(`[Oposiciones] ⚠ Error al enviar el registro de ${op.code}: ${e && e.message ? e.message : e}`);
            }
            const enviado = await avisar(
                client,
                guildId,
                'CONVOCATORIA FINALIZADA',
                `${v.aviso}\n-# Fecha de finalización: ${fecha} a las ${hora} (hora de España).`,
                0x2b2d31
            );
            cerradas.push(op.code);
            console.log(`[Oposiciones] 🔒 ${op.code} finalizada automáticamente (${v.motivoBD})${enviado ? '' : ' · aviso al canal no enviado'}.`);
        }
    } finally {
        barriendo = false;
    }
    return { cerradas, ocupado: false };
}

// Borra del historial las oposiciones finalizadas o canceladas con más de 7 días.
function limpiarHistorial() {
    const db = loadDB();
    const ahora = Date.now();
    let borradas = 0;
    for (const op of Object.values(db)) {
        if (op.estado !== 'finalizada' && op.estado !== 'cancelada') continue;
        const fin = Date.parse(op.fechaFin || op.fechaCreacion || 0);
        if (isNaN(fin) || ahora - fin > SIN_FECHA_MS) {
            deleteOposicion(op.code);
            borradas++;
        }
    }
    if (borradas > 0) console.log(`[Oposiciones] 🧹 ${borradas} oposición(es) antigua(s) borrada(s) del historial.`);
    return borradas;
}

async function cerrarOposicionManual(client, code) {
    const op = getOposicion(code);
    if (!op) return { error: `No existe ninguna oposición con el código ${code}.` };
    if (op.estado === 'finalizada') return { error: `La oposición ${code} ya está finalizada.` };
    if (op.estado === 'cancelada') {
        return { error: `La oposición ${code} ya está cancelada${op.motivoCancelacion ? ` (${op.motivoCancelacion})` : ''}.` };
    }

    const ahora = new Date();
    const { fecha, hora } = fechaHoraMadrid(ahora);
    const guildId = guildDeOposicion(op);

    if (op.estado === 'en_curso') {
        updateOposicion(code, {
            estado: 'finalizada',
            fecha,
            hora,
            fechaFin: ahora.toISOString(),
        });
        try {
            const reg = await enviarRegistroOposicion(client, code, getOposicion(code));
            if (!reg.ok) console.log(`[Oposiciones] ⚠ Registro de ${code} no enviado: ${reg.error}`);
        } catch (e) {
            console.log(`[Oposiciones] ⚠ Error al enviar el registro de ${code}: ${e && e.message ? e.message : e}`);
        }
        await limpiarCanal(client, guildId);
        await avisar(
            client,
            guildId,
            'CONVOCATORIA FINALIZADA',
            `La convocatoria del **${fecha}** ha finalizado a las **${hora}**. (Cerrada desde la consola.)`,
            0x2b2d31
        );
        return { ok: true, estado: 'finalizada' };
    }

    updateOposicion(code, {
        estado: 'cancelada',
        fechaFin: ahora.toISOString(),
        motivoCancelacion: 'Cerrada manualmente desde consola (convocatoria no iniciada)',
    });
    await limpiarCanal(client, guildId);
    await avisar(client, guildId, 'OPOSICIÓN CANCELADA', `La convocatoria **${code}** ha sido cerrada desde la consola (convocatoria no iniciada).`, 0xed4245);
    return { ok: true, estado: 'cancelada' };
}

function iniciarSweepOposiciones(client) {
    if (intervalo) clearInterval(intervalo);
    console.log('[Oposiciones] Cierre automático activo: primera revisión a los 60 s y después cada 30 min (o escribe "cerraroposiciones").');
    const revisar = () => {
        try { limpiarHistorial(); } catch (e) { console.log(`[Oposiciones] ⚠ Error al limpiar historial: ${e.message}`); }
        return cerrarVencidas(client).catch(e => console.log(`[Oposiciones] ⚠ Error al cerrar vencidas: ${e.message}`));
    };
    const primero = setTimeout(revisar, PRIMERA_REVISION_MS);
    if (primero.unref) primero.unref();
    intervalo = setInterval(revisar, INTERVALO_MS);
    if (intervalo.unref) intervalo.unref();
}

module.exports = { cerrarVencidas, cerrarOposicionManual, limpiarHistorial, iniciarSweepOposiciones };
