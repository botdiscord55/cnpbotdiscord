const {
    ContainerBuilder,
    TextDisplayBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    MessageFlagsBitField,
} = require('discord.js');
const { getPlantilla, updatePlantilla } = require('../database/plantillas');
const { resolverReclamacion } = require('../database/reclamaciones');
const { logAction, resolveActionNombre } = require('../utils/actionLog');
const { envGuild, rolesDe } = require('../utils/servidores');
const { esDuenio, tienePermisoRol } = require('../utils/permisos');

const { buildPlantillaCard } = require('../utils/plantillaCard');
const { nuevoCodigoReconocimiento, lineaReconocimiento } = require('../utils/reconocimiento');
const { actualizarPanel } = require('../utils/panelResultados');

module.exports = [
    {
        customId: 'decision_',
        execute: async (interaction) => {
            const plantillaId = interaction.customId.replace('decision_', '');
            const valor = interaction.values[0];
            const plantilla = getPlantilla(plantillaId);

            if (!plantilla) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: resolveActionNombre(interaction, 'decision_'), motivo: 'esta plantilla ya no existe' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Esta plantilla ya no existe.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            if (plantilla.estado !== 'reclamada') {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: resolveActionNombre(interaction, 'decision_'), motivo: 'esta plantilla ya ha sido procesada' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Esta plantilla ya ha sido procesada.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
            if (!member) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: resolveActionNombre(interaction, 'decision_'), motivo: 'no se pudo obtener el miembro' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se pudo comprobar tu membresía en el servidor.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }
            const nickname = member.nickname || interaction.user.username;

            const permitido = esDuenio(interaction) || await tienePermisoRol(interaction, 'rolaceptar_plantillas');
            if (!permitido) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: resolveActionNombre(interaction, 'decision_'), motivo: 'no tienes permiso' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para realizar esta acción.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            if (valor === 'aceptar') {
                const esTest = plantilla.test === true;

                await interaction.deferUpdate();

                const activeClaims = interaction.client._activeClaims || new Map();
                const claimTimeout = activeClaims.get(plantillaId);
                if (claimTimeout) {
                    clearTimeout(claimTimeout);
                    activeClaims.delete(plantillaId);
                }

                if (!esTest) {
                    try {
                        const solicitante = await interaction.guild.members.fetch(plantilla.userId);
                        const idsAceptada = rolesDe(interaction, 'rolplantilla_aceptada');
                        const idsDenegada1 = rolesDe(interaction, 'rolplantilla_denegada1');
                        const idsDenegada2 = rolesDe(interaction, 'rolplantilla_denegada2');

                        // Al aceptar plantilla siempre se da la Escala Básica (EB).
                        if (idsAceptada[0]) await solicitante.roles.add(idsAceptada[0]);
                        for (const id of new Set([...idsDenegada1, ...idsDenegada2])) {
                            if (solicitante.roles.cache.has(id)) await solicitante.roles.remove(id);
                        }

                        const rolSinPlantilla = envGuild(interaction, 'rol_sinplantilla');
                        if (rolSinPlantilla && solicitante.roles.cache.has(rolSinPlantilla)) await solicitante.roles.remove(rolSinPlantilla);

                        const newName = `PA | ${plantilla.nombre}`;
                        try { await solicitante.setNickname(newName); } catch {}
                    } catch (e) {
                        console.error(`[Consola] Aviso: no se pudo actualizar roles/nickname de <@${plantilla.userId}> al aceptar:`, e.message || e);
                    }
                }

                const codigoReconocimiento = plantilla.codigoReconocimiento || nuevoCodigoReconocimiento('aceptada');
                const resuelta = updatePlantilla(plantillaId, {
                    estado: 'aceptada',
                    aceptadaPor: interaction.user.id,
                    aceptadaTag: interaction.user.tag,
                    aceptadaNickname: nickname,
                    fechaAceptacion: new Date().toISOString(),
                    codigoReconocimiento,
                }) || { ...plantilla, estado: 'aceptada', codigoReconocimiento };

                resolverReclamacion(plantillaId, {
                    estado: 'aceptada',
                    resueltaPor: interaction.user.id,
                    resueltaTag: interaction.user.tag,
                    resueltaNickname: nickname,
                });

                const card = buildPlantillaCard(resuelta, {
                    footerText: `<:${process.env.emoji_greentick}> Solicitud Aceptada por ${nickname}`,
                    color: 0x81c784,
                });
                await interaction.editReply({
                    components: [card],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2,
                    allowedMentions: { parse: [] },
                });

                if (!esTest) await actualizarPanel(interaction.client, interaction);

                if (!esTest) {
                    try {
                        const canalResultados = await interaction.client.channels.fetch(envGuild(interaction, 'canalresultados_plantillasenviadas'));
                        const linea = lineaReconocimiento(resuelta);
                        const acceptContainer = new ContainerBuilder()
                            .setAccentColor(0x81c784)
                            .addTextDisplayComponents(
                                new TextDisplayBuilder().setContent(`## <:${process.env.emoji_greentick}> PLANTILLA ACEPTADA\n<@${plantilla.userId}>, su plantilla para el acceso a la **Escala Básica** del **Cuerpo Nacional de Policía** ha sido aceptada.\n-# Le recomendamos revisar el <#${envGuild(interaction, 'canalmaterial_estudio')}> y <#${envGuild(interaction, 'canaloposiciones')}>. ¡Mucha suerte!${linea ? `\n${linea}` : ''}`)
                            );
                        await canalResultados.send({
                            components: [acceptContainer],
                            flags: MessageFlagsBitField.Flags.IsComponentsV2,
                            allowedMentions: { parse: [], users: [plantilla.userId] },
                        });
                    } catch (e) {
                        console.error('[Consola] Aviso: no se pudo enviar el aviso de aceptación al canal de resultados:', e.message || e);
                    }
                }

                const confirmContainer = new ContainerBuilder()
                    .setAccentColor(0x81c784)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> Has aceptado la plantilla de <@${plantilla.userId}>.`)
                    );
                await interaction.followUp({
                    components: [confirmContainer],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            } else if (valor === 'denegar') {
                const modal = new ModalBuilder()
                    .setCustomId(`modal_denegar_${plantillaId}`)
                    .setTitle('Motivo de Denegación');

                const motivoInput = new TextInputBuilder()
                    .setCustomId('motivo')
                    .setLabel('Motivo de la denegación')
                    .setPlaceholder('Escribe el motivo por el cual se deniega la plantilla...')
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(true)
                    .setMaxLength(500);

                const row = new ActionRowBuilder().addComponents(motivoInput);
                modal.addComponents(row);

                await interaction.showModal(modal);
            } else if (valor === 'cancelar') {
                await interaction.deferUpdate();

                const activeClaims = interaction.client._activeClaims || new Map();
                const claimTimeout = activeClaims.get(plantillaId);
                if (claimTimeout) {
                    clearTimeout(claimTimeout);
                    activeClaims.delete(plantillaId);
                }

                updatePlantilla(plantillaId, {
                    estado: 'pendiente',
                    reclamadaPor: null,
                    reclamadaTag: null,
                    reclamadaNickname: null,
                    fechaReclamacion: null,
                });

                resolverReclamacion(plantillaId, {
                    estado: 'cancelada',
                    resueltaPor: interaction.user.id,
                    resueltaTag: interaction.user.tag,
                    resueltaNickname: nickname,
                });

                const cardPendiente = buildPlantillaCard(plantilla);
                const filaPendiente = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`reclamar_${plantillaId}`)
                        .setLabel('Reclamar')
                        .setStyle(ButtonStyle.Primary)
                        .setEmoji(process.env.emoji_reclamar),
                    new ButtonBuilder()
                        .setCustomId(`retirar_${plantillaId}`)
                        .setLabel('Retirar')
                        .setStyle(ButtonStyle.Secondary)
                        .setEmoji(process.env.emoji_yellowtick),
                );

                await interaction.editReply({
                    components: [cardPendiente, filaPendiente],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2,
                    allowedMentions: { parse: [] },
                });

                const cancelContainer = new ContainerBuilder()
                    .setAccentColor(0xfee75c)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_greytick}> Has cancelado la reclamación de la plantilla de <@${plantilla.userId}>.`)
                    );
                await interaction.followUp({
                    components: [cancelContainer],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }
        },
    },
];
