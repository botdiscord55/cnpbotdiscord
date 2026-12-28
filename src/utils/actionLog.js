const { EmbedBuilder, MessageFlagsBitField } = require('discord.js');
const { getPlantilla } = require('../database/plantillas');
const { getVeto, getVetoByUser } = require('../database/vetos');
const { textoMensaje } = require('./limpiarTest');
const { esTestMsg, registrarTestMsg } = require('../database/testmsgs');
const { footerTexto } = require('./fechaHora');

const ESTADO_EMOJI = {
    ok: '✅',
    warning: '⚠️',
    error: '❌',
};

// Avisos y errores de estas acciones usan títulos propios
// («Acción no completada» y «Acción fallida»).
const TITULO_ACCION_REALIZADA = new Set(['retirar', 'reclamar']);

function categoriaDe(nombre) {
    const n = String(nombre || '').toLowerCase();
    if (/veto|evasi|evad|tramitar|\bck\b/.test(n)) return 'vetos';
    if (/plantilla|reclam|retirar|licencia|formulario/.test(n)) return 'plantillas';
    if (/opos|convocatoria|inscripc|sugerencia|resultado|lista/.test(n)) return 'oposiciones';
    return 'comandos';
}

const ACTION_NAMES = {
    'reclamar_': 'reclamar',
    'modal_retirar_': 'retirar',
    'modal_denegar_': 'denegar la plantilla',
    'autorizar_': 'autorizar el veto',
    'rechazar_plantilla_': 'denegar el veto',
    'tvrr_': 'revocar el veto',
    'toggle_veto_cancel_': 'cancelar el cambio de veto',
    'quitar_veto_': 'quitar el veto',
    'modal_quitar_veto_': 'quitar el veto',
    'aceptar_oposicion|': 'aceptar la solicitud de oposición',
    'denegar_oposicion_': 'denegar la solicitud de oposición',
    'iniciar_oposicion_': 'iniciar la convocatoria',
    'finalizar_oposicion_': 'finalizar la convocatoria',
    'modal_cancelar_oposicion_': 'cancelar la oposición',
    'descargar_lista_': 'descargar la lista',
    'desactivar_unirse_': 'desactivar las inscripciones',
    'reactivar_unirse_': 'reactivar las inscripciones',
    'unirse_convocatoria_': 'unirse a la convocatoria',
    'modal_sugerencia_oposicion_': 'enviar una sugerencia',
    'opos_encargado_': 'asignar el encargado de la convocatoria',
    'opos_instructores_': 'editar los instructores asistentes',
    'opos_pdf_': 'adjuntar notas en PDF',
    'opos_adjuntos_': 'ver los adjuntos de la convocatoria',
    'opos_res_sel_': 'editar el resultado de un opositor',
    'opos_exportar_': 'descargar el registro de la convocatoria',
    'opos_reenviar_reg_': 'reenviar el registro de la convocatoria',
    'enviar el registro de la convocatoria': 'enviar el registro de la convocatoria',
    'modal_opos_encargado_': 'asignar el encargado de la convocatoria',
    'modal_opos_instructores_': 'editar los instructores asistentes',
    'modal_opos_pdf_': 'adjuntar notas en PDF',
    'modal_opos_resultado_': 'guardar el resultado de un opositor',
    'plantillas_reg_': 'abrir los registros de plantillas',
    'plantillas_nav_': 'navegar por los registros de plantillas',
    'plantillas_back_': 'volver al resumen de plantillas',
    'plantillas_period_': 'filtrar los registros de plantillas',
    'plantillas_totalcsv_': 'exportar todas las plantillas (CSV)',
    'plantillas_totaljson_': 'exportar todas las plantillas (JSON)',
    'plantillas_instr_': 'ver los instructores',
    'plantillas_instrnav_': 'navegar por los instructores',
    'plantillas_vertotal_': 'volver a las estadísticas totales',
    'evadur_': 'elegir la duración del veto de evasión',
    'evamod_': 'elegir la duración personalizada del veto de evasión',
    'evadenegar_': 'no vetar la evasión',
};

// Tercera persona de cada acción (para la frase del log de acciones).
const VERBOS_ACCION = {
    'reclamar': 'ha reclamado la plantilla',
    'retirar': 'ha retirado la plantilla',
    'aceptar la plantilla': 'ha aceptado la plantilla',
    'denegar la plantilla': 'ha rechazado la plantilla',
    'decidir sobre la plantilla': 'ha decidido sobre la plantilla',
    'cancelar la reclamación': 'ha cancelado la reclamación',
    'responder el formulario de licencias': 'ha respondido el formulario de licencias',
    'abrir los registros de plantillas': 'ha abierto los registros de plantillas',
    'navegar por los registros de plantillas': 'ha navegado por los registros de plantillas',
    'volver al resumen de plantillas': 'ha vuelto al resumen de plantillas',
    'filtrar los registros de plantillas': 'ha filtrado los registros de plantillas',
    'exportar todas las plantillas (CSV)': 'ha exportado todas las plantillas (CSV)',
    'exportar todas las plantillas (JSON)': 'ha exportado todas las plantillas (JSON)',
    'ver los instructores': 'ha visto los instructores',
    'navegar por los instructores': 'ha navegado por los instructores',
    'volver a las estadísticas totales': 'ha vuelto a las estadísticas totales',
    'autorizar el veto': 'ha autorizado el veto',
    'denegar el veto': 'ha denegado el veto',
    'revocar el veto': 'ha revocado el veto',
    'quitar el veto': 'ha retirado el veto',
    'cancelar el cambio de veto': 'ha cancelado el cambio de veto',
    'no vetar la evasión': 'ha decidido no vetar la evasión',
    'elegir la duración del veto de evasión': 'ha elegido la duración del veto de evasión',
    'elegir una duración personalizada del veto de evasión': 'ha elegido la duración personalizada del veto de evasión',
    'aceptar la solicitud de oposición': 'ha aceptado la solicitud de oposición',
    'denegar la solicitud de oposición': 'ha denegado la solicitud de oposición',
    'iniciar la convocatoria': 'ha iniciado la convocatoria',
    'finalizar la convocatoria': 'ha finalizado la convocatoria',
    'cancelar la oposición': 'ha cancelado la convocatoria',
    'descargar la lista': 'ha descargado la lista',
    'desactivar las inscripciones': 'ha desactivado las inscripciones',
    'reactivar las inscripciones': 'ha reactivado las inscripciones',
    'unirse a la convocatoria': 'se ha unido a la convocatoria',
    'enviar una sugerencia': 'ha enviado una sugerencia',
    'asignar el encargado de la convocatoria': 'ha asignado el encargado de la convocatoria',
    'editar los instructores asistentes': 'ha editado los instructores asistentes',
    'adjuntar notas en PDF': 'ha adjuntado notas en PDF',
    'ver los adjuntos de la convocatoria': 'ha visto los adjuntos de la convocatoria',
    'editar el resultado de un opositor': 'ha editado el resultado de un opositor',
    'guardar el resultado de un opositor': 'ha guardado el resultado de un opositor',
    'descargar el registro de la convocatoria': 'ha descargado el registro de la convocatoria',
    'reenviar el registro de la convocatoria': 'ha reenviado el registro de la convocatoria',
    'enviar el registro de la convocatoria': 'ha enviado el registro de la convocatoria',
};

const SKIP_SUCCESS = new Set([
    'retirar_',
    'toggle_veto_revoke_',
    'cancelar_oposicion_',
    'quitar_veto_',
]);

// Descripción compacta: solo lo relevante, en líneas cortas (sin la frase larga
// con la fecha escrita a mano; la fecha ahora es el timestamp nativo del embed).
function buildDescription({ extra = '', motivo = '', nota = '' }) {
    const lineas = [];
    if (motivo) lineas.push(`**Motivo:** ${motivo}`);
    if (extra) lineas.push(`**Detalle:** ${extra}`);
    if (nota) lineas.push(nota);
    return lineas.length ? lineas.join('\n') : null;
}

function chatNombre(interaction) {
    let sub = '';
    try {
        sub = interaction.options.getSubcommand(false) || '';
    } catch {}
    return `/${interaction.commandName}${sub ? ' ' + sub : ''}`;
}

function resolveActionNombre(interaction, key) {
    if (key === 'decision_') {
        const v = (interaction.values && interaction.values[0]) || '';
        if (v === 'aceptar') return 'aceptar la plantilla';
        if (v === 'denegar') return 'denegar la plantilla';
        if (v === 'cancelar') return 'cancelar la reclamación';
        return 'decidir sobre la plantilla';
    }
    if (key === 'evadur_') {
        const v = (interaction.values && interaction.values[0]) || '';
        return v === 'custom' ? 'elegir una duración personalizada del veto de evasión' : `vetar la evasión durante ${v}`;
    }
    if (ACTION_NAMES[key]) return ACTION_NAMES[key];
    return key.replace(/[_|]+$/, '');
}

function skipSuccess(key, interaction) {
    if (SKIP_SUCCESS.has(key)) return true;
    if (key === 'decision_' && interaction.values && interaction.values[0] === 'denegar') return true;
    return false;
}

function actionExtra(interaction, key, rawId) {
    try {
        if (!rawId) return '';

        if (key === 'reclamar_' || key === 'modal_retirar_' || key === 'decision_') {
            const p = getPlantilla(rawId);
            const owner = (p && p.userId) || rawId.split('_')[0];
            return owner ? `plantilla de <@${owner}>` : '';
        }

        if (key === 'modal_denegar_') {
            const p = getPlantilla(rawId);
            const owner = (p && p.userId) || rawId.split('_')[0];
            if (!owner) return '';
            let motivo = '';
            try { motivo = interaction.fields.getTextInputValue('motivo'); } catch {}
            if (!motivo && p) motivo = p.motivo || '';
            return motivo ? `plantilla de <@${owner}> — motivo: ${motivo}` : `plantilla de <@${owner}>`;
        }

        if (key === 'autorizar_' || key === 'rechazar_plantilla_') {
            if (rawId.startsWith('VETO-')) {
                const v = getVeto(rawId);
                if (v) return v.motivo ? `sobre <@${v.userId}> — motivo: ${v.motivo}` : `sobre <@${v.userId}>`;
            } else {
                const p = getPlantilla(rawId);
                if (p) return `plantilla de <@${p.userId}> — motivo: edad ooc insuficiente`;
            }
            return '';
        }

        if (key === 'quitar_veto_' || key === 'modal_quitar_veto_') {
            const userId = key === 'modal_quitar_veto_' ? rawId.split('_')[0] : rawId;
            const v = getVetoByUser(userId, { includeTest: true });
            const motivo = v && v[1] && v[1].motivo;
            return motivo ? `sobre <@${userId}> — motivo: ${motivo}` : `sobre <@${userId}>`;
        }

        if (key === 'tvrr_') {
            const vetoId = rawId.split('_').slice(1).join('_');
            const v = vetoId ? getVeto(vetoId) : null;
            if (v) return v.motivo ? `sobre <@${v.userId}> — motivo: ${v.motivo}` : `sobre <@${v.userId}>`;
        }

        if (key === 'evadur_' || key === 'evamod_' || key === 'evadenegar_') {
            const userId = String(rawId || '').replace(/^test_/, '');
            return /^\d{15,21}$/.test(userId) ? `sobre <@${userId}>` : '';
        }
        const codeMatch = String(rawId).match(/OPS-[A-Z0-9]{4}/);
        if (codeMatch) return `convocatoria \`${codeMatch[0]}\``;
    } catch {}
    return '';
}

// Frase de una acción correcta: quién la hizo, sobre quién y por qué motivo.
function fraseAccion({ nombre, extra, motivo, userId, familia }) {
    const idObjetivo = ((extra || '').match(/<@(\d{15,21})>/) || [])[1] || null;
    const motivoExtra = ((extra || '').match(/motivo:\s*([^\n]+)$/i) || [])[1] || '';
    const motivoFinal = String(motivo || motivoExtra || '').trim();
    const codigo = ((extra || '').match(/OPS-[A-Z0-9]{4}/) || [])[0] || null;

    const frase = VERBOS_ACCION[nombre]
        || (/^vetar la evasi/i.test(nombre) ? nombre.replace(/^vetar/i, 'ha vetado') : `ha realizado la acción «${nombre}»`);
    let linea = `<@${userId}> (ID: \`${userId}\`) ${frase}`;

    if ((familia === 'vetos' || familia === 'plantillas') && idObjetivo) {
        linea += ` de <@${idObjetivo}> (ID: \`${idObjetivo}\`)`;
    } else if (idObjetivo) {
        linea += ` a <@${idObjetivo}> (ID: \`${idObjetivo}\`)`;
    } else if (codigo) {
        linea += ` \`${codigo}\``;
    }

    return linea + (motivoFinal ? ` por \`${motivoFinal}\`.` : '.');
}

// Frase de un intento que no se completó (aviso): quién lo intentó y sobre qué plantilla.
const INFINITIVOS = {
    'retirar': 'retirar la plantilla',
    'reclamar': 'reclamar la plantilla',
};

function fraseIntento({ nombre, extra, userId }) {
    const idObjetivo = ((extra || '').match(/<@(\d{15,21})>/) || [])[1] || null;
    const verbo = INFINITIVOS[nombre] || `realizar la acción «${nombre}»`;
    let linea = `<@${userId}> (ID: \`${userId}\`) ha intentado ${verbo}`;
    if (idObjetivo) linea += ` de <@${idObjetivo}> (ID: \`${idObjetivo}\`)`;
    return linea + ' pero no se pudo.';
}

function esTestDeCustomId(customId) {
    try {
        if (!customId || typeof customId !== 'string') return false;

        const EVASION_PREFIXES = ['evadur_', 'evamod_', 'evadenegar_'];
        for (const pref of EVASION_PREFIXES) {
            if (customId.startsWith(pref)) return customId.slice(pref.length).startsWith('test_');
        }

        if (customId.startsWith('quitar_veto_') || customId.startsWith('modal_quitar_veto_')) {
            const rest = customId.startsWith('modal_quitar_veto_')
                ? customId.slice('modal_quitar_veto_'.length)
                : customId.slice('quitar_veto_'.length);
            const userId = rest.split('_')[0];
            const v = getVetoByUser(userId, { includeTest: true });
            return !!(v && v[1] && v[1].test === true);
        }

        const vetoMatch = customId.match(/VETO-[A-Z0-9]+/);
        if (vetoMatch) {
            const v = getVeto(vetoMatch[0]);
            if (v) return v.test === true;
        }

        const PLANTILLA_PREFIXES = [
            'decision_', 'modal_denegar_', 'reclamar_', 'retirar_', 'modal_retirar_',
            'rechazar_plantilla_', 'autorizar_', 'tvrr_',
        ];
        for (const pref of PLANTILLA_PREFIXES) {
            if (customId.startsWith(pref)) {
                const raw = customId.slice(pref.length);
                const p = raw ? getPlantilla(raw) : null;
                return !!(p && p.test === true);
            }
        }

        const plantillaMatch = customId.match(/(\d{15,21}_\d{10,})/);
        if (plantillaMatch) {
            const p = getPlantilla(plantillaMatch[1]);
            if (p) return p.test === true;
        }
        return false;
    } catch {
        return false;
    }
}

function esTestDeCtx(ctx) {
    if (ctx && ctx.test === true) return true;
    if (esTestDeCustomId(ctx && ctx.customId)) return true;
    try {
        const msg = ctx && ctx.message;
        if (msg) {
            if (esTestMsg(msg.id)) return true;
            const t = textoMensaje(msg);
            if (t.includes('🧪') || t.includes('(TEST)')) return true;
        }
    } catch {}
    return false;
}

async function logAction(ctx, opts = {}) {
    try {
        const {
            tipo = 'comando',
            estado = 'ok',
            nombre = '',
            extra = '',
            motivo = '',
            nota = '',
            userId: optUserId,
            canalId: optCanalId,
            objetivoId = '',
            campos = null,
        } = opts;

        if (ctx && typeof ctx === 'object') ctx.__logged = true;

        const user = (ctx && ctx.user) || (ctx && ctx.author) || null;
        const userId = optUserId || (user && user.id);
        const client = ctx && ctx.client;

        if (!client || !userId || !process.env.canallogs) return false;

        const emoji = ESTADO_EMOJI[estado] || ESTADO_EMOJI.ok;
        const esComando = tipo !== 'accion';
        // La nota va en la misma frase del comando, tal como se muestra en #logs-bot.
        // Los fallos llevan su propia frase, sin el detalle genérico.
        const esFallo = estado === 'error';
        // Comando que no se completó (aviso o error): el motivo va en la misma frase.
        const esComandoFallido = esComando && estado !== 'ok';
        const esErrorReclamar = !esComando && esFallo && nombre === 'reclamar';
        // Aviso de retirar/reclamar: el detalle de la plantilla ya va en la frase.
        const esAvisoPlantilla = !esComando && estado === 'warning' && TITULO_ACCION_REALIZADA.has(nombre);
        const descripcion = esFallo || (esComando && esComandoFallido)
            ? null
            : buildDescription({ extra: esAvisoPlantilla ? '' : extra, motivo, nota: esComando ? '' : nota });

        const destino = optCanalId || process.env.canallogs;
        const destinoTexto = destino === process.env.canallogs ? '#logs-bot' : `canal ${destino}`;
        console.log(`[LOG:${estado}] ${esComando ? 'comando' : 'accion'} «${nombre}» → ${destinoTexto}`);
        const canalId = (ctx && ctx.channelId) || (ctx && ctx.channel && ctx.channel.id) || null;
        const familia = categoriaDe(nombre);
        const accionOk = !esComando && estado === 'ok';

        // Comando: título fijo y quién lo usó, dónde y cuál. Acción: emoji de estado + acción.
        let titulo;
        if (esComando) {
            titulo = `<:${process.env.emoji_editar}> ${esFallo ? 'Comando fallido' : 'Comando utilizado'}`;
        } else if (esFallo) {
            titulo = `<:${process.env.emoji_editar}> Acción fallida`;
        } else if (!accionOk && TITULO_ACCION_REALIZADA.has(nombre)) {
            titulo = `<:${process.env.emoji_editar}> Acción no completada`;
        } else if (!accionOk) {
            titulo = `${emoji} ${nombre || 'Acción'}`;
        } else if (familia === 'vetos') {
            titulo = `<:${process.env.emoji_editar}> Veto academico`;
        } else if (familia === 'oposiciones') {
            titulo = `<:${process.env.emoji_editar}> Acción realizada (convocatoria)`;
        } else {
            titulo = `<:${process.env.emoji_editar}> Acción realizada`;
        }

        const admin = process.env.duenio_delbot;
        // La mención va fuera del embed para que Discord avise de verdad al dueño.
        const avisoAdmin = admin ? `<@${admin}>, revisa la consola del bot para conocer el error.` : '';
        const lineas = [];
        if (esComando) {
            if (esComandoFallido) {
                const razon = [motivo, extra].map(t => String(t || '').trim()).filter(Boolean).join(' — ').replace(/\.$/, '');
                const hacia = objetivoId ? ` hacia <@${objetivoId}> (ID: \`${objetivoId}\`)` : '';
                lineas.push(
                    `<@${userId}> (ID: \`${userId}\`) ha utilizado \`${nombre || '/comando'}\`${canalId ? ` en <#${canalId}>` : ''}${hacia} pero ha fallado${razon ? ` porque ${razon}` : ''}.`
                );
            } else {
                const hacia = objetivoId ? ` hacia <@${objetivoId}> (ID: \`${objetivoId}\`)` : '';
                const notaTexto = nota ? (`${nota.startsWith('\n') ? '' : ' '}${nota}`) : '';
                lineas.push(
                    `<@${userId}> (ID: \`${userId}\`) ha utilizado \`${nombre || '/comando'}\`${canalId ? ` en <#${canalId}>` : ''}${hacia}.${notaTexto}`
                );
            }
        } else if (esFallo && !esErrorReclamar) {
            const detalle = extra ? ` (${extra})` : '';
            lineas.push(
                `<@${userId}> (ID: \`${userId}\`) ha intentado «${nombre || 'la acción'}»${detalle} pero ha fallado.`
            );
        } else if (esErrorReclamar) {
            const idObjetivo = ((extra || '').match(/<@(\d{15,21})>/) || [])[1] || null;
            let linea = `<@${userId}> (ID: \`${userId}\`) ha intentado reclamar la plantilla`;
            if (idObjetivo) linea += ` de <@${idObjetivo}> (ID: \`${idObjetivo}\`)`;
            linea += ', pero ha fallado.';
            lineas.push(linea);
        } else if (esAvisoPlantilla) {
            lineas.push(fraseIntento({ nombre, extra, userId }));
        } else if (accionOk) {
            lineas.push(fraseAccion({ nombre, extra, motivo, userId, familia }));
        }
        if (descripcion && !accionOk) lineas.push(descripcion);

        // Color: naranja pastel para las acciones, verde pastel para los comandos,
        // rojo para avisos y errores.
        const NARANJA_PASTEL = 0xe8954d;
        const color = estado !== 'ok' ? 0xed4245 : (esComando ? 0x81c784 : NARANJA_PASTEL);

        // El footer lleva la fecha, la hora y el código de referencia.
        const embed = new EmbedBuilder()
            .setColor(color)
            .setTitle(titulo)
            .setFooter({ text: footerTexto() });

        if (lineas.length) embed.setDescription(lineas.join('\n\n'));
        if (Array.isArray(campos) && campos.length) {
            embed.addFields(campos.map(c => ({ name: c.name, value: c.value, inline: false })));
        }

        const channel = await client.channels.fetch(destino);
        const silencioso = esTestDeCtx(ctx);
        const enviado = await channel.send({
            ...(esFallo && avisoAdmin && !silencioso ? { content: avisoAdmin } : {}),
            embeds: [embed],
            ...(silencioso ? { flags: MessageFlagsBitField.Flags.SuppressNotifications } : {}),
            allowedMentions: {
                parse: [],
                ...(esFallo && avisoAdmin && !silencioso && admin ? { users: [admin] } : {}),
            },
        });
        if (silencioso && enviado && enviado.id) registrarTestMsg(enviado.id, destino, 'log');
        return true;
    } catch (e) {
        console.error('[actionLog]', e.message);
        return false;
    }
}

module.exports = {
    logAction,
    chatNombre,
    resolveActionNombre,
    skipSuccess,
    actionExtra,
    ACTION_NAMES,
};
