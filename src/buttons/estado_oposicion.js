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

            if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'iniciar la convocatoria', motivo: 'oposición no encontrada' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Oposición no encontrada.`)
                    );
                return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            if (!(await esGestorOposicion(interaction, oposicion))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'iniciar la convocatoria', motivo: 'este código no te pertenece' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Este código no te pertenece.`)
                    );
                return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            if (oposicion.estado !== 'pendiente') {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'iniciar la convocatoria', motivo: 'esta oposición ya no está pendiente' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Esta oposición ya no está pendiente.`)
                    );
                return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            updateOposicion(code, { estado: 'en_curso', fechaInicio: new Date().toISOString() });
            const updated = getOposicion(code);

            let canalOposicion = null;
            try {
                const canalId = envGuild(interaction, 'canaloposicion_pendiente');
                if (canalId) canalOposicion = await interaction.client.channels.fetch(canalId);
            } catch {}
            if (!canalOposicion) {
                logAction(interaction, { tipo: 'accion', estado: 'error', nombre: 'iniciar la convocatoria', motivo: 'canal de oposiciones no disponible' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se pudo acceder al canal de oposiciones.`)
                    );
                return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            let votos = { opositores: 0, instructores: 0, observadores: 0 };
            let participantes = [];
            try {
                const messages = await canalOposicion.messages.fetch({ limit: 100 });
                for (const [, msg] of messages) {
                    if (msg.author && msg.author.bot && msg.author.id === interaction.client.user.id && msg.reactions.cache.size > 0) {
                        try {
                            const oReact = msg.reactions.cache.get('🖐️');
                            const iReact = msg.reactions.cache.get('👮');
                            const obReact = msg.reactions.cache.get('🚓');

                            if (oReact) {
                                const users = await oReact.users.fetch();
                                users.forEach(u => {
                                    if (!u.bot) participantes.push({ id: u.id, username: u.username, apodo: nombreUsuario(interaction.guild, u), tipo: 'Opositor' });
                                });
                                votos.opositores = users.filter(u => !u.bot).size;
                            }
                            if (iReact) {
                                const users = await iReact.users.fetch();
                                users.forEach(u => {
                                    if (!u.bot) participantes.push({ id: u.id, username: u.username, apodo: nombreUsuario(interaction.guild, u), tipo: 'Instructor' });
                                });
                                votos.instructores = users.filter(u => !u.bot).size;
                            }
                            if (obReact) {
                                const users = await obReact.users.fetch();
                                users.forEach(u => {
                                    if (!u.bot) participantes.push({ id: u.id, username: u.username, apodo: nombreUsuario(interaction.guild, u), tipo: 'Observador' });
                                });
                                votos.observadores = users.filter(u => !u.bot).size;
                            }
                        } catch {}
                    }
                    if (!msg.author || msg.author.id !== interaction.client.user.id) continue;
                    try { await msg.delete(); } catch {}
                }
            } catch {}

            updateOposicion(code, { votos, participantes });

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
            const msgIniciar = await canalOposicion.send({
                components: [iniciarContainer],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });
            updateOposicion(code, { msgUnirseId: msgIniciar.id });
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

            const final = getOposicion(code) || updated;
            await interaction.editReply({
                components: [buildOposicionPanel(code, final, { puedeGestionar: true })],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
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
            try {
                const r = await enviarRegistroOposicion(interaction.client, code, getOposicion(code));
                if (!r.ok) {
                    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'enviar el registro de la convocatoria', motivo: r.error || 'no se pudo enviar el registro' });
                }
            } catch (e) {
                console.error('[Oposiciones] No se pudo enviar el registro:', e && e.message ? e.message : e);
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'enviar el registro de la convocatoria', motivo: 'error al enviar el registro' });
            }
            const updated = getOposicion(code);

            try {
                const messages = await canalOposicion.messages.fetch({ limit: 100 });
                for (const [, msg] of messages) {
                    if (finalMsg && msg.id === finalMsg.id) continue;
                    if (!msg.author || msg.author.id !== interaction.client.user.id) continue;
                    try { await msg.delete(); } catch {}
                }
            } catch {}

            await interaction.editReply({
                components: [buildOposicionPanel(code, updated, { puedeGestionar: true })],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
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
