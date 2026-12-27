const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    EmbedBuilder,
    MessageFlagsBitField,
    MediaGalleryBuilder,
    MediaGalleryItemBuilder,
    AttachmentBuilder,
} = require('discord.js');
const path = require('path');
const { createOposicion } = require('../database/oposiciones');
const { logAction } = require('../utils/actionLog');
const { envGuild, rolesDe, varianteDeRol } = require('../utils/servidores');
const { esDuenio, tienePermisoRol } = require('../utils/permisos');
const { fechaHoraMadrid } = require('../utils/tiempoMadrid');

async function hasPermission(interaction) {
    if (esDuenio(interaction)) return true;
    return tienePermisoRol(interaction, 'rolaceptar_oposiciones');
}

module.exports = [
    {
        customId: 'aceptar_oposicion|',
        execute: async (interaction) => {
            await interaction.deferUpdate();

            if (!(await hasPermission(interaction))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'aceptar la solicitud de oposición', motivo: 'no tienes permiso' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para realizar esta acción.`)
                    );
                return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            const parts = interaction.customId.replace('aceptar_oposicion|', '').split('|');
            const userId = parts[0];
            const fecha = parts[1];
            const hora = parts[2];

            const now = new Date();
            const { fecha: date, hora: time } = fechaHoraMadrid(now);

            const code = createOposicion({
                guildId: interaction.guildId,
                userId,
                userTag: `<@${userId}>`,
                fecha,
                hora,
                aceptadoPor: `<@${interaction.user.id}>`,
                aceptadoPorTag: `${interaction.member.nickname || interaction.user.username} (<@${interaction.user.id}>)`,
            });

            const acceptedEmbed = new EmbedBuilder()
                .setColor(0x81c784)
                .setDescription(`> <:verificado:1581106239675306115> Solicitud de oposición aceptada por **${interaction.member.nickname || interaction.user.username}** (<@${interaction.user.id}>)`)
                .addFields(
                    { name: 'Solicitante', value: `<@${userId}>`, inline: true },
                    { name: 'Aceptada', value: `${date} a las ${time}`, inline: true }
                );
            await interaction.editReply({
                embeds: [acceptedEmbed],
                components: [],
                allowedMentions: { parse: [] },
            });

            try {
                const canalId = envGuild(interaction, 'canaloposicion_pendiente');
                if (!canalId) throw new Error('canal de oposiciones no configurado');
                const canalOposicion = await interaction.client.channels.fetch(canalId);
                if (!canalOposicion) throw new Error('canal de oposiciones no encontrado');

                try {
                    let lastId;
                    while (true) {
                        const options = { limit: 100 };
                        if (lastId) options.before = lastId;
                        const messages = await canalOposicion.messages.fetch(options);
                        if (messages.size === 0) break;
                        for (const [, msg] of messages) {
                            // Solo se borran mensajes del propio bot en este canal.
                            if (msg.author && msg.author.id !== interaction.client.user.id) continue;
                            if (msg.id === interaction.message?.id) continue;
                            try { await msg.delete(); } catch {}
                        }
                        lastId = messages.last().id;
                        if (messages.size < 100) break;
                    }
                } catch {}

                const imagePath = path.join(__dirname, '..', '..', 'convocatoriasimagen.png');
                const attachment = new AttachmentBuilder(imagePath, { name: 'convocatoria.png' });

                const rolOpositor = varianteDeRol(interaction, 'rolplantilla_aceptada', 0);
                const mencionIds = [];
                if (rolOpositor) mencionIds.push(rolOpositor);
                const rolAgente = envGuild(interaction, 'rolagente_cnp');
                const rolInstructor = envGuild(interaction, 'rolinstructores');
                if (rolAgente) mencionIds.push(rolAgente);
                if (rolInstructor) mencionIds.push(rolInstructor);
                const mentions = mencionIds.map(id => `<@&${id}>`);

                await canalOposicion.send({
                    content: mentions.join(' '),
                    allowedMentions: { parse: [], roles: mencionIds },
                });

                const container = new ContainerBuilder()
                    .setAccentColor(0x2b2d31)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent('**CONVOCATORIA OFICIAL DE OPOSICIONES A LA POLICÍA NACIONAL**\n*Cuerpo Nacional de Policía – Proceso Selectivo*')
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(
                            'Se informa a todos los opositores que las **oposiciones** para el ingreso al **Cuerpo Nacional de Policía** se celebrará el siguiente día:'
                        )
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(
                            `> 🗓️ **Fecha:** ${fecha}\n> 🕕 **Hora:** ${hora}`
                        )
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
                    )
                    .addMediaGalleryComponents(
                        new MediaGalleryBuilder().addItems(
                            new MediaGalleryItemBuilder().setURL('attachment://convocatoria.png')
                        )
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(
                            `- Para obtener una **calificación extraordinaria**, deberá estudiar todo el temario que se encuentra en <#${envGuild(interaction, 'canalmaterial_estudio')}>.`
                        )
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(
                            '**🧰 EQUIPAMIENTO NECESARIO PARA LA PRUEBA:**\n' +
                            'Todos los opositores deberán contar con el siguiente material reglamentario:\n' +
                            '> • **Glock 17** con sus cargadores.\n' +
                            '> • **Táser** X26.\n' +
                            '> • Un par de **grilletes**.\n' +
                            '> • **Porra** reglamentaria.\n' +
                            '> • **Spray de pimienta**.'
                        )
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(
                            '**CONFIRMACIÓN DE ASISTENCIA:**\n' +
                            `> • Los opositores <@&${rolOpositor}> que asistan reaccionen a: 🖐️\n` +
                            `> • Los instructores <@&${envGuild(interaction, 'rolinstructores')}> que asistan reaccionen a: 👮\n` +
                            `> • Los que no sean opositores <@&${envGuild(interaction, 'rolagente_cnp')}> que asistan reaccionen a: 🚓\n` +
                            '-# Quien reaccione como asistente y no asista, perderá su rol de Plantilla Aceptada.'
                        )
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(
                            '¡Mucha suerte a todos! ¡Demuestren su valía y compromiso con el **Cuerpo Nacional de Policía**!'
                        )
                    );

                const sentMsg = await canalOposicion.send({
                    components: [container],
                    files: [attachment],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2,
                    allowedMentions: { parse: [], roles: mencionIds },
                });

                try {
                    await sentMsg.react('🖐️');
                    await sentMsg.react('👮');
                    await sentMsg.react('🚓');
                } catch {}

                try {
                    const user = await interaction.client.users.fetch(userId);
                    const dmContainer = new ContainerBuilder()
                        .setAccentColor(0xfee75c)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`### ${process.env.emoji_oposiciones} OPOSICIÓN ACEPTADA`)
                        )
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(
                                `Tu solicitud de oposición ha sido **aceptada**.\n` +
                                `> 🗓️ **Fecha:** ${fecha}\n` +
                                `> 🕕 **Hora:** ${hora}\n` +
                                `> 🔑 **Codigo:** \`${code}\``
                            )
                        )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
                    )
                    .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(
                                `-# Usa \`/oposicion estado codigo: ${code}\` para iniciar tu oposición.`
                            )
                        );
                    await user.send({
                        components: [dmContainer],
                        flags: MessageFlagsBitField.Flags.IsComponentsV2,
                        allowedMentions: { parse: [] },
                    });
                    console.log(`[DM] Enviado a ${user.tag} (${userId})`);
                } catch (dmError) {
                    console.error(`[DM] Error al enviar a ${userId}:`, dmError.message);
                }
            } catch (error) {
                console.error('Error al procesar aceptación de oposición:', error);
            }
        },
    },
    {
        customId: 'denegar_oposicion_',
        execute: async (interaction) => {
            await interaction.deferUpdate();

            if (!(await hasPermission(interaction))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'denegar la solicitud de oposición', motivo: 'no tienes permiso' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para realizar esta acción.`)
                    );
                return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            const userId = interaction.customId.replace('denegar_oposicion_', '');

            const now = new Date();
            const { fecha: date, hora: time } = fechaHoraMadrid(now);

            const deniedEmbed = new EmbedBuilder()
                .setColor(0xed4245)
                .setDescription(`> <:${process.env.emoji_redtick}> Solicitud de oposición denegada por **${interaction.member.nickname || interaction.user.username}** (<@${interaction.user.id}>).`)
                .addFields(
                    { name: 'Solicitante', value: `<@${userId}>`, inline: true },
                    { name: 'Denegada', value: `${date} a las ${time}`, inline: true }
                );
            await interaction.editReply({
                embeds: [deniedEmbed],
                components: [],
                allowedMentions: { parse: [] },
            });
        },
    },
];
