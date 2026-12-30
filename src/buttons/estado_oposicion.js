const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    MessageFlagsBitField,
    EmbedBuilder,
} = require('discord.js');
const { getOposicion, updateOposicion } = require('../database/oposiciones');
const { logAction } = require('../utils/actionLog');
const { envGuild, guildDeOposicion } = require('../utils/servidores');
const { fechaHoraMadrid, formatearFechaHoraMadrid } = require('../utils/tiempoMadrid');
const { buildOposicionPanel, esGestorOposicion } = require('../utils/oposicionPanel');
const { enviarRegistroOposicion } = require('../utils/registroOposicion');

function tickEmoji(key) {
    const raw = process.env[key];
    if (!raw) return '\u26AA';
    return raw.startsWith('<') ? raw : `<:${raw}>`;
}

function fmtFecha(valor) {
    return formatearFechaHoraMadrid(valor);
}

function nombreUsuario(guild, user) {
    const m = guild && guild.members && guild.members.cache ? guild.members.cache.get(user.id) : null;
    return (m && m.nickname) || user.globalName || user.username || user.id;
}

function buildEstadoCard(code, oposicion) {
    const ESTADO_LABELS = {
        pendiente: 'Pendiente',
        en_curso: 'En curso',
        finalizada: 'Finalizada',
        cancelada: 'Cancelada',
    };

    const ESTADO_EMOJI = {
        pendiente: process.env.emoji_yellowtick,
        en_curso: process.env.emoji_greentick,
        finalizada: process.env.emoji_greytick,
        cancelada: process.env.emoji_redtick,
    };

    const estado = oposicion.estado;
    const estadoEmoji = tickEmoji(ESTADO_EMOJI[estado] || 'emoji_greytick');

    const embed = new EmbedBuilder()
        .setColor(0xfee75c)
        .setTitle(`${process.env.emoji_oposiciones} ${code}`)
                    .setDescription(
                `> ${estadoEmoji} **Estado:** ${ESTADO_LABELS[estado] || estado}\n` +
            `> 🗓️ **Fecha:** ${oposicion.fecha}\n` +
            `> 🕕 **Hora:** ${oposicion.hora}`
        );

    let rows = [];

    if (oposicion.estado === 'en_curso') {
        const votos = oposicion.votos || { opositores: 0, instructores: 0, observadores: 0 };
        embed
            .setDescription(
                `> ${estadoEmoji} **Estado:** ${ESTADO_LABELS[estado] || estado}\n` +
                `> 🗓️ **Fecha:** ${oposicion.fecha}\n` +
                `> 🕕 **Hora:** ${oposicion.hora}\n` +
                `> 🖐️ **Opositores:** ${votos.opositores}\n` +
                `> 👮 **Instructores:** ${votos.instructores}\n` +
                `> 🚓 **Observadores:** ${votos.observadores}`
            )
            .setFooter({ text: `Iniciada el ${fmtFecha(oposicion.fechaInicio)}` });
        rows = [
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`finalizar_oposicion_${code}`)
                    .setLabel('Finalizar')
                    .setStyle(ButtonStyle.Primary)
                    .setEmoji(process.env.emoji_greentick),
                new ButtonBuilder()
                    .setCustomId(`desactivar_unirse_${code}`)
                    .setLabel('Desactivar unirse')
                    .setStyle(ButtonStyle.Danger)
                    .setEmoji('🚫'),
            ),
        ];
    } else if (oposicion.estado === 'finalizada') {
        embed.setFooter({ text: `Iniciada el ${fmtFecha(oposicion.fechaInicio)} — Finalizada el ${fmtFecha(oposicion.fechaFin)}` });
        rows = [
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`descargar_lista_${code}`)
                    .setLabel('Descargar lista')
                    .setStyle(ButtonStyle.Secondary)
                    .setEmoji('📄'),
            ),
        ];
    } else if (oposicion.estado === 'cancelada') {
        embed.setFooter({ text: `Cancelada el ${fmtFecha(oposicion.fechaFin)}` });
    }

    return { embed, rows };
}

module.exports = [
    {
        customId: 'iniciar_oposicion_',
        execute: async (interaction) => {
            await interaction.deferUpdate();
            const code = interaction.customId.replace('iniciar_oposicion_', '');
            const oposicion = getOposicion(code);

            const aviso = (texto, motivo = '') => {
                if (motivo) logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'iniciar la convocatoria', motivo });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(texto)
                    );
                return interaction.followUp({
                    components: [errorContainer],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            };

            if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
                return aviso('Oposición no encontrada.', 'oposición no encontrada');
            }

            if (!(await esGestorOposicion(interaction, oposicion))) {
                return aviso('Este código no te pertenece.', 'este código no te pertenece');
            }

            if (oposicion.estado !== 'pendiente') {
                return aviso('Esta oposición ya no está pendiente.', 'esta oposición ya no está pendiente');
            }

            let canalOposicion = null;
            try {
                const canalId = envGuild(interaction, 'canaloposicion_pendiente');
                if (canalId) canalOposicion = await interaction.client.channels.fetch(canalId);
            } catch {}
            if (!canalOposicion || typeof canalOposicion.send !== 'function') {
                return aviso('No se pudo acceder al canal de oposiciones.', 'canal de oposiciones no disponible');
            }

            const iniciarContainer = new ContainerBuilder()
                .setAccentColor(0xfee75c)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`### ${process.env.emoji_oposiciones} CONVOCATORIA INICIADA`)
                )
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(
                        'Se informa a todos los opositores que la convocatoria ha iniciado. Entrad al canal de voz correspondiente junto al servidor de ERLC con el código **OPOSARP**. Preparaos con el uniforme Z sentados en la sala de reuniones.'
                    )
                )
                .addActionRowComponents(
                    new ActionRowBuilder().addComponents(
                        new ButtonBuilder()
                            .setCustomId(`unirse_convocatoria_${code}`)
                            .setLabel('Unirse a la convocatoria')
                            .setStyle(ButtonStyle.Success)
                            .setEmoji(process.env.emoji_greentick),
                    )
                );

            let msgIniciar = null;
            try {
                msgIniciar = await canalOposicion.send({
                    components: [iniciarContainer],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2,
                    allowedMentions: { parse: [] },
                });
            } catch (e) {
                console.error('[Oposiciones] No se pudo publicar el inicio:', e && e.message ? e.message : e);
                return aviso('No se pudo publicar el aviso de inicio. La oposición sigue pendiente.', 'no se pudo publicar el aviso de inicio');
            }

            updateOposicion(code, {
                estado: 'en_curso',
                fechaInicio: new Date().toISOString(),
                msgUnirseId: msgIniciar.id,
            });
            const updated = getOposicion(code) || oposicion;

            // Responder al instante: el panel cambia a "En curso" sin esperar a leer reacciones.
            await interaction.editReply({
                ...buildOposicionPanel(code, updated, { puedeGestionar: true }),
                allowedMentions: { parse: [] },
            }).catch(() => {});

            setTimeout(() => { msgIniciar.delete().catch(() => {}); }, 5 * 60 * 1000);

            setTimeout(async () => {
                const current = getOposicion(code);
                if (!current || current.estado !== 'en_curso') return;

                const ahoraFin = new Date();
                const { fecha: fechaFin, hora: horaFin } = fechaHoraMadrid(ahoraFin);
                updateOposicion(code, {
                    estado: 'finalizada',
                    fecha: fechaFin,
                    hora: horaFin,
                    fechaFin: ahoraFin.toISOString(),
                    motivoFinalizacion: 'Finalizada automáticamente - 6 horas sin finalizar',
                });

                try {
                    await enviarRegistroOposicion(interaction.client, code, getOposicion(code));
                } catch (e) {
                    console.error('[Oposiciones] No se pudo enviar el registro automático:', e && e.message ? e.message : e);
                }

                try {
                    const finContainer = new ContainerBuilder()
                        .setAccentColor(0x2b2d31)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`### ${process.env.emoji_oposiciones} CONVOCATORIA FINALIZADA`)
                        )
                        .addSeparatorComponents(
                            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
                        )
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`La oposición del **${fechaFin}** ha finalizado automáticamente a las **${horaFin}** por superar las 6 horas de duración.`)
                        );
                    await canalOposicion.send({
                        components: [finContainer],
                        flags: MessageFlagsBitField.Flags.IsComponentsV2,
                        allowedMentions: { parse: [] },
                    });
                } catch {}

                try { await interaction.message.edit({ embeds: [], components: [] }); } catch {}
            }, 6 * 60 * 60 * 1000);

            // Leer reacciones y borrar avisos antiguos en segundo plano (no bloquea el inicio).
            const recolectar = async () => {
                const tiposReaccion = [
                    { emoji: '🖐️', tipo: 'Opositor' },
                    { emoji: '👮', tipo: 'Instructor' },
                    { emoji: '🚓', tipo: 'Observador' },
                ];
                const porTipo = { Opositor: new Map(), Instructor: new Map(), Observador: new Map() };
                let mensajesViejos = [];
                try {
                    const messages = await canalOposicion.messages.fetch({ limit: 100 });
                    mensajesViejos = [...messages.values()].filter(m => m && m.author && m.author.id === interaction.client.user.id);
                    await Promise.all(mensajesViejos.map(async (msg) => {
                        if (!msg.reactions || !msg.reactions.cache || !msg.reactions.cache.size) return;
                        await Promise.all(tiposReaccion.map(async (t) => {
                            const react = msg.reactions.cache.get(t.emoji);
                            if (!react) return;
                            try {
                                const users = await react.users.fetch();
                                for (const u of users.values()) {
                                    if (!u || u.bot) continue;
                                    if (!porTipo[t.tipo].has(u.id)) {
                                        porTipo[t.tipo].set(u.id, {
                                            id: u.id,
                                            username: u.username,
                                            apodo: nombreUsuario(interaction.guild, u),
                                            tipo: t.tipo,
                                        });
                                    }
                                }
                            } catch {}
                        }));
                    }));
                } catch {}
                return {
                    participantes: [
                        ...porTipo.Opositor.values(),
                        ...porTipo.Instructor.values(),
                        ...porTipo.Observador.values(),
                    ],
                    votos: {
                        opositores: porTipo.Opositor.size,
                        instructores: porTipo.Instructor.size,
                        observadores: porTipo.Observador.size,
                    },
                    mensajesViejos,
                };
            };

            recolectar().then(async ({ participantes, votos, mensajesViejos }) => {
                const actual = getOposicion(code) || updated;
                const porId = new Map();
                for (const p of (Array.isArray(actual.participantes) ? actual.participantes : [])) {
                    if (p && p.id) porId.set(String(p.id), p);
                }
                for (const p of participantes) {
                    if (!p || !p.id) continue;
                    const id = String(p.id);
                    const previo = porId.get(id);
                    if (previo) {
                        porId.set(id, {
                            ...p,
                            ...previo,
                            tipo: previo.tipo || p.tipo,
                            apodo: previo.apodo || p.apodo,
                            username: previo.username || p.username,
                        });
                    } else {
                        porId.set(id, p);
                    }
                }
                const after = updateOposicion(code, {
                    participantes: [...porId.values()],
                    votos,
                }) || actual;
                if (after.estado === 'en_curso') {
                    await interaction.editReply({
                        ...buildOposicionPanel(code, after, { puedeGestionar: true }),
                        allowedMentions: { parse: [] },
                    }).catch(() => {});
                }
                for (const msg of mensajesViejos) {
                    if (!msg || msg.id === msgIniciar.id) continue;
                    msg.delete().catch(() => {});
                }
            }).catch(e => {
                console.error('[Oposiciones] Error al leer reacciones de la convocatoria:', e && e.message ? e.message : e);
            });
        },
    },
    {
        customId: 'finalizar_oposicion_',
        execute: async (interaction) => {
            const replyError = (contenido) => {
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> ${contenido}`)
                    );
                return interaction.followUp({
                    components: [errorContainer],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                });
            };

            // ACK inmediato: publicar el cierre y limpiar el canal puede superar los 3 s.
            await interaction.deferUpdate();

            const code = interaction.customId.replace('finalizar_oposicion_', '');
            const oposicion = getOposicion(code);

            if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'finalizar la convocatoria', motivo: 'oposición no encontrada' });
                return replyError('Oposición no encontrada.');
            }

            if (!(await esGestorOposicion(interaction, oposicion))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'finalizar la convocatoria', motivo: 'este código no te pertenece' });
                return replyError('Este código no te pertenece.');
            }

            if (oposicion.estado !== 'en_curso') {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'finalizar la convocatoria', motivo: 'esta oposición no está en curso' });
                return replyError('Esta oposición no está en curso.');
            }

            let canalOposicion = null;
            try {
                const canalId = envGuild(interaction, 'canaloposicion_pendiente');
                if (canalId) canalOposicion = await interaction.client.channels.fetch(canalId);
            } catch {}
            if (!canalOposicion) {
                logAction(interaction, { tipo: 'accion', estado: 'error', nombre: 'finalizar la convocatoria', motivo: 'canal de oposiciones no disponible' });
                return replyError('No se pudo acceder al canal de oposiciones.');
            }

            const now = new Date();
            const { fecha: fechaFinal, hora: horaFinal } = fechaHoraMadrid(now);

            const finalContainer = new ContainerBuilder()
                .setAccentColor(0x2b2d31)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`### ${process.env.emoji_oposiciones} CONVOCATORIA FINALIZADA`)
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(
                        `La convocatoria del **${fechaFinal}** ha finalizado a las **${horaFinal}**. ¡Le invitamos a opositar en la siguiente!`
                    )
                );

            let finalMsg = null;
            try {
                finalMsg = await canalOposicion.send({
                    components: [finalContainer],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2,
                    allowedMentions: { parse: [] },
                });
            } catch (e) {
                console.error('[Oposiciones] No se pudo publicar el cierre:', e && e.message ? e.message : e);
                logAction(interaction, { tipo: 'accion', estado: 'error', nombre: 'finalizar la convocatoria', motivo: 'no se pudo publicar el cierre en el canal' });
                return replyError('No se pudo publicar el aviso de finalización. La oposición sigue en curso.');
            }

            updateOposicion(code, { estado: 'finalizada', fecha: fechaFinal, hora: horaFinal, fechaFin: now.toISOString() });
            const updated = getOposicion(code);

            // Responder el panel al instante; el registro y la limpieza van en segundo plano.
            await interaction.editReply({
                ...buildOposicionPanel(code, updated, { puedeGestionar: true }),
                allowedMentions: { parse: [] },
            });

            (async () => {
                try {
                    const r = await enviarRegistroOposicion(interaction.client, code, getOposicion(code));
                    if (!r.ok) {
                        logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'enviar el registro de la convocatoria', motivo: r.error || 'no se pudo enviar el registro' });
                    }
                } catch (e) {
                    console.error('[Oposiciones] No se pudo enviar el registro:', e && e.message ? e.message : e);
                    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'enviar el registro de la convocatoria', motivo: 'error al enviar el registro' });
                }

                const finalOp = getOposicion(code);
                if (finalOp && finalOp.registroEnviado) {
                    await interaction.editReply({
                        ...buildOposicionPanel(code, finalOp, { puedeGestionar: true }),
                        allowedMentions: { parse: [] },
                    }).catch(() => {});
                }

                try {
                    const messages = await canalOposicion.messages.fetch({ limit: 100 });
                    const aBorrar = [...messages.values()].filter(msg =>
                        msg && msg.author && msg.author.id === interaction.client.user.id && (!finalMsg || msg.id !== finalMsg.id)
                    );
                    await Promise.allSettled(aBorrar.map(msg => msg.delete().catch(() => {})));
                } catch {}
            })().catch(e => {
                console.error('[Oposiciones] Error al cerrar la convocatoria:', e && e.message ? e.message : e);
            });
        },
    },
    {
        customId: 'cancelar_oposicion_',
        execute: async (interaction) => {
            const code = interaction.customId.replace('cancelar_oposicion_', '');
            const oposicion = getOposicion(code);

            if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'cancelar la oposición', motivo: 'oposición no encontrada' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Oposición no encontrada.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            if (!(await esGestorOposicion(interaction, oposicion))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'cancelar la oposición', motivo: 'este código no te pertenece' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Este código no te pertenece.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            if (oposicion.estado !== 'pendiente') {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'cancelar la oposición', motivo: 'esta oposición ya no está pendiente' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Esta oposición ya no está pendiente.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            const modal = new ModalBuilder()
                .setCustomId(`modal_cancelar_oposicion_${code}`)
                .setTitle('Cancelar convocatoria')
                .addComponents(
                    new ActionRowBuilder().addComponents(
                        new TextInputBuilder()
                            .setCustomId('motivo')
                            .setLabel('Motivo de cancelación')
                            .setStyle(TextInputStyle.Paragraph)
                            .setMaxLength(500)
                            .setRequired(true)
                            .setPlaceholder('Escribe el motivo...')
                    )
                );

            await interaction.showModal(modal);
        },
    },
    {
        customId: 'descargar_lista_',
        execute: async (interaction) => {
            await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });
            const code = interaction.customId.replace('descargar_lista_', '');
            const oposicion = getOposicion(code);

            if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'descargar la lista', motivo: 'oposición no encontrada' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Oposición no encontrada.`)
                    );
                return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
            }

            const participantes = oposicion.participantes || [];
            if (participantes.length === 0) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'descargar la lista', motivo: 'no hay participantes registrados' });
                const emptyContainer = new ContainerBuilder()
                    .setAccentColor(0xfee75c)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_yellowtick}> No hay participantes registrados.`)
                    );
                return interaction.editReply({ components: [emptyContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
            }

            let txt = `Lista de participantes - ${code}\n`;
            txt += `Fecha: ${oposicion.fecha} | Hora: ${oposicion.hora}\n`;
            txt += `Total: ${participantes.length} participantes\n`;
            txt += '─'.repeat(50) + '\n\n';

            const unidos = oposicion.unidos || [];
            const opositores = participantes.filter(p => p.tipo === 'Opositor');
            const instructores = participantes.filter(p => p.tipo === 'Instructor');
            const observadores = participantes.filter(p => p.tipo === 'Observador');

            if (opositores.length > 0) {
                txt += `🖐️ OPOSITORES (${opositores.length})\n`;
                opositores.forEach(p => {
                    const seUnio = unidos.includes(p.id);
                    txt += `  • ${p.apodo} (${p.username}) - ${p.id} → ${seUnio ? '✅ Se unió' : '❌ No se unió'}\n`;
                });
                txt += '\n';
            }
            if (instructores.length > 0) {
                txt += `👮 INSTRUCTORES (${instructores.length})\n`;
                instructores.forEach(p => {
                    const seUnio = unidos.includes(p.id);
                    txt += `  • ${p.apodo} (${p.username}) - ${p.id} → ${seUnio ? '✅ Se unió' : '❌ No se unió'}\n`;
                });
                txt += '\n';
            }
            if (observadores.length > 0) {
                txt += `🚓 OBSERVADORES (${observadores.length})\n`;
                observadores.forEach(p => {
                    const seUnio = unidos.includes(p.id);
                    txt += `  • ${p.apodo} (${p.username}) - ${p.id} → ${seUnio ? '✅ Se unió' : '❌ No se unió'}\n`;
                });
            }

            const { AttachmentBuilder } = require('discord.js');
            const file = new AttachmentBuilder(Buffer.from(txt, 'utf-8'), { name: `participantes_${code}.txt` });

            const successContainer = new ContainerBuilder()
                .setAccentColor(0x81c784)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_greentick}> Lista de ${participantes.length} participantes descargada.`)
                );
            await interaction.editReply({
                components: [successContainer],
                files: [file],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });
        },
    },
    {
        customId: 'desactivar_unirse_',
        execute: async (interaction) => {
            await interaction.deferUpdate();
            const code = interaction.customId.replace('desactivar_unirse_', '');
            const oposicion = getOposicion(code);

            if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'desactivar las inscripciones', motivo: 'oposición no encontrada' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Oposición no encontrada.`)
                    );
                return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            if (!(await esGestorOposicion(interaction, oposicion))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'desactivar las inscripciones', motivo: 'este código no te pertenece' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Este código no te pertenece.`)
                    );
                return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            updateOposicion(code, { unirseDesactivado: true });

            if (oposicion.msgUnirseId) {
                try {
                    const canal = await interaction.client.channels.fetch(envGuild(interaction, 'canaloposicion_pendiente'));
                    const msg = await canal.messages.fetch(oposicion.msgUnirseId);
                    const cerradoContainer = new ContainerBuilder()
                        .setAccentColor(0xed4245)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`### ${process.env.emoji_oposiciones} CONVOCATORIA INICIADA`)
                        )
                        .addSeparatorComponents(
                            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
                        )
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(
                                'A partir de ahora nadie se podrá unir a las convocatorias bajo ningún concepto.'
                            )
                        );
                    await msg.edit({
                        components: [cerradoContainer],
                        flags: MessageFlagsBitField.Flags.IsComponentsV2,
                        allowedMentions: { parse: [] },
                    });
                } catch {}
            }

            const confirmContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Botón de unirse desactivado.`)
                );
            await interaction.followUp({ components: [confirmContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
        },
    },
    {
        customId: 'reactivar_unirse_',
        execute: async (interaction) => {
            await interaction.deferUpdate();
            const code = interaction.customId.replace('reactivar_unirse_', '');
            const oposicion = getOposicion(code);

            if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'reactivar las inscripciones', motivo: 'oposición no encontrada' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Oposición no encontrada.`)
                    );
                return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            if (!(await esGestorOposicion(interaction, oposicion))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'reactivar las inscripciones', motivo: 'este código no te pertenece' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Este código no te pertenece.`)
                    );
                return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            updateOposicion(code, { unirseDesactivado: false });

            const confirmContainer = new ContainerBuilder()
                .setAccentColor(0x81c784)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_greentick}> Botón de unirse reactivado.`)
                );
            await interaction.followUp({ components: [confirmContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
        },
    },
];
