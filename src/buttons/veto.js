const {
    ContainerBuilder,
    TextDisplayBuilder,
    EmbedBuilder,
    MessageFlagsBitField,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
} = require('discord.js');
const { getPlantilla, updatePlantilla } = require('../database/plantillas');
const { getVeto, updateVeto, getVetoByUser } = require('../database/vetos');
const { logAction } = require('../utils/actionLog');
const { registrarTestMsg } = require('../database/testmsgs');
const { checkRole, revokeVeto } = require('../utils/vetoComun');
const { envGuild, rolesDe } = require('../utils/servidores');
const { colorDe, prioridadDe, lineaPrioridad } = require('../utils/vetoGravedad');

const { buildPlantillaCard } = require('../utils/plantillaCard');

async function fetchMember(interaction, userId) {
    return interaction.guild.members.fetch(userId).catch(() => null);
}

async function maintainVeto(interaction, targetUserId, nickname, motivoVeto, vetoIdParam = null, editFn = null) {
    let veto = null;
    let vetoId = vetoIdParam || null;

    if (vetoId) {
        veto = getVeto(vetoId);
    } else {
        const entry = getVetoByUser(targetUserId) || getVetoByUser(targetUserId, { includeTest: true });
        if (entry) {
            vetoId = entry[0];
            veto = entry[1];
        }
    }

    const esTest = !!(veto && veto.test === true);

    if (!esTest) {
        // Un solo rol de veto en todo el bot: el mismo que usan /veto y la evasión.
        const vetoRoles = rolesDe(interaction, 'rolveto_academico');
        if (vetoRoles.length) {
            const solicitante = await fetchMember(interaction, targetUserId);
            if (solicitante) {
                for (const vetoRoleId of vetoRoles) {
                    if (!solicitante.roles.cache.has(vetoRoleId)) {
                        await solicitante.roles.add(vetoRoleId).catch(() => {});
                    }
                }
            }
        }
    }

    let codigoRetiro = null;
    if (vetoId) {
        codigoRetiro = String(Math.floor(100000 + Math.random() * 900000));
        updateVeto(vetoId, { codigoRetiro });
    }

    let canalVetos = null;
    try {
        const canalId = envGuild(interaction, 'canalregistros_vetos');
        if (canalId) canalVetos = await interaction.client.channels.fetch(canalId);
    } catch {}

    let duracionText = '';
    if (veto && veto.expiresAt) {
        const expiresAt = new Date(veto.expiresAt);
        const now = new Date();
        const diff = expiresAt.getTime() - now.getTime();
        if (diff > 0) {
            const days = Math.floor(diff / (1000 * 60 * 60 * 24));
            const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
            const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
            if (days > 0) duracionText = `${days}d ${hours}h`;
            else if (hours > 0) duracionText = `${hours}h ${minutes}m`;
            else duracionText = `${minutes}m`;
        } else {
            duracionText = 'Expirado';
        }
    } else {
        duracionText = 'Indefinido';
    }

    const embed = new EmbedBuilder()
        .setColor(colorDe(veto, motivoVeto))
        .setTitle(`VETO CONFIRMADO — ${vetoId}`)
        .setDescription(
            `> **Usuario:** <@${targetUserId}>\n` +
            `${lineaPrioridad(veto, motivoVeto)}` +
            `> **Duración restante:** ${duracionText}\n` +
            `> **Motivo:** ${motivoVeto}\n` +
            `> **Confirmado por:** <@${interaction.user.id}>\n` +
            `> **Fecha:** <t:${Math.floor(Date.now() / 1000)}:F>`
        );

    if (codigoRetiro) {
        embed.setFooter({ text: `🔑 Código de retirada: ${codigoRetiro}` });
    }

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`quitar_veto_${targetUserId}`)
            .setLabel('Quitar veto')
            .setStyle(ButtonStyle.Danger)
            .setEmoji(process.env.emoji_redtick),
    );

    const payload = { embeds: [embed], components: [row], allowedMentions: { parse: [] } };
    if (editFn) {
        await editFn(payload);
    } else if (canalVetos) {
        const enviado = await canalVetos.send({
            ...payload,
            ...(esTest ? { allowedMentions: { parse: [] } } : {}),
        });
        if (esTest) registrarTestMsg(enviado && enviado.id, canalVetos.id, 'veto');
    }
}

module.exports = [
    {
        customId: 'autorizar_',
        execute: async (interaction) => {
            await interaction.deferUpdate();
            const id = interaction.customId.replace('autorizar_', '');

            const member = (await fetchMember(interaction, interaction.user.id)) || { id: interaction.user.id, nickname: null, roles: { cache: new Map() } };
            if (!(await checkRole(interaction))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'autorizar el veto', motivo: 'no tienes permiso' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para realizar esta acción.`)
                    );
                return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            const nickname = member.nickname || interaction.user.username;

            if (id.startsWith('VETO-')) {
                const veto = getVeto(id);
                if (!veto) {
                    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'autorizar el veto', motivo: 'este veto ya no existe' });
                    const errorContainer = new ContainerBuilder()
                        .setAccentColor(0xed4245)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Este veto ya no existe.`)
                        );
                    return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
                }

                updateVeto(id, {
                    estado: 'confirmado',
                    revisadoPor: interaction.user.id,
                    fechaRevision: new Date().toISOString(),
                });

                await maintainVeto(interaction, veto.userId, nickname, veto.motivo, id, (payload) => interaction.editReply(payload));
            } else {
                const plantilla = getPlantilla(id);
                if (!plantilla) {
                    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'autorizar el veto', motivo: 'esta plantilla ya no existe' });
                    const errorContainer = new ContainerBuilder()
                        .setAccentColor(0xed4245)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Esta plantilla ya no existe.`)
                        );
                    return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
                }

                updatePlantilla(id, {
                    denegadaPor: interaction.user.id,
                    denegadaTag: interaction.user.tag,
                    denegadaNickname: nickname,
                    fechaDenegacion: new Date().toISOString(),
                    motivo: `Veto aceptado por ${nickname} - Edad ooc insuficiente`,
                });

                await maintainVeto(interaction, plantilla.userId, nickname, 'edad ooc insuficiente', null, (payload) => interaction.editReply(payload));

                const confirmContainer = new ContainerBuilder()
                    .setAccentColor(0x81c784)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> Has aceptado el veto de <@${plantilla.userId}>.`)
                    );
                await interaction.followUp({ components: [confirmContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }
        },
    },
    {
        customId: 'rechazar_plantilla_',
        execute: async (interaction) => {
            await interaction.deferUpdate();
            const id = interaction.customId.replace('rechazar_plantilla_', '');

            const member = (await fetchMember(interaction, interaction.user.id)) || { id: interaction.user.id, nickname: null, roles: { cache: new Map() } };
            if (!(await checkRole(interaction))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'denegar el veto', motivo: 'no tienes permiso' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para realizar esta acción.`)
                    );
                return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            const nickname = member.nickname || interaction.user.username;

            if (id.startsWith('VETO-')) {
                const veto = getVeto(id);
                if (!veto) {
                    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'denegar el veto', motivo: 'este veto ya no existe' });
                    const errorContainer = new ContainerBuilder()
                        .setAccentColor(0xed4245)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Este veto ya no existe.`)
                        );
                    return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
                }

                updateVeto(id, {
                    estado: 'revocado',
                    revisadoPor: interaction.user.id,
                    fechaRevision: new Date().toISOString(),
                });

                await revokeVeto(interaction, veto.userId, nickname, veto.motivo, veto.test === true, false);

                const embed = new EmbedBuilder()
                    .setColor(0xed4245)
                    .setDescription(`> <:${process.env.emoji_redtick}> El veto \`${id}\` de <@${veto.userId}> (Prioridad: ${prioridadDe(veto)}) ha sido denegado por **${nickname}**.`);
                await interaction.editReply({ embeds: [embed] });

                const confirmContainer = new ContainerBuilder()
                    .setAccentColor(0x81c784)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> Has denegado el veto \`${id}\` de <@${veto.userId}>.`)
                    );
                await interaction.followUp({ components: [confirmContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            } else {
                const plantilla = getPlantilla(id);
                if (!plantilla) {
                    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'denegar el veto', motivo: 'esta plantilla ya no existe' });
                    const errorContainer = new ContainerBuilder()
                        .setAccentColor(0xed4245)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Esta plantilla ya no existe.`)
                        );
                    return interaction.followUp({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
                }

                await revokeVeto(interaction, plantilla.userId, nickname, 'edad ooc insuficiente', plantilla.test === true, false);

                updatePlantilla(id, {
                    estado: 'aceptada',
                    aceptadaPor: interaction.user.id,
                    aceptadaTag: interaction.user.tag,
                    aceptadaNickname: nickname,
                    fechaAceptacion: new Date().toISOString(),
                });

                const card = buildPlantillaCard(plantilla, {
                    footerText: `<:${process.env.emoji_redtick}> El veto de <@${plantilla.userId}> (Prioridad: Alta) ha sido denegado por **${nickname}**. El motivo del veto era: **edad ooc insuficiente**.`,
                    color: 0xed4245,
                });
                await interaction.editReply({ components: [card], flags: MessageFlagsBitField.Flags.IsComponentsV2 });

                const confirmContainer = new ContainerBuilder()
                    .setAccentColor(0x81c784)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> Has denegado el veto de <@${plantilla.userId}>.`)
                    );
                await interaction.followUp({ components: [confirmContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }
        },
    },
    {
        customId: 'toggle_veto_revoke_',
        execute: async (interaction) => {
            const token = interaction.customId.replace('toggle_veto_revoke_', '');
            if (!(await checkRole(interaction))) {
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para realizar esta acción.`)
                    );
                return interaction.reply({
                    components: [errorContainer],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                });
            }

            const claims = interaction.client._vetoToggleClaims;
            const saved = claims && claims.get(token);
            if (!saved) {
                return interaction.reply({
                    content: 'Esta solicitud ha caducado. Vuelve a ejecutar `/veto academico`.',
                    flags: MessageFlagsBitField.Flags.Ephemeral,
                });
            }
            claims.delete(token);

            const { existingVetoId, targetUserId, data } = saved;
            if (!interaction.client._activeClaims) interaction.client._activeClaims = new Map();
            const claimKey = `${interaction.user.id}_${existingVetoId}`;
            interaction.client._activeClaims.set(claimKey, { existingVetoId, targetUserId, data });

            const modal = new ModalBuilder()
                .setCustomId(`tvrr_${claimKey}`)
                .setTitle('Retirar veto y aplicar nuevo')
                .addComponents(
                    new ActionRowBuilder().addComponents(
                        new TextInputBuilder()
                            .setCustomId('motivo_retiro')
                            .setLabel('Motivo del retiro del veto actual')
                            .setStyle(TextInputStyle.Paragraph)
                            .setRequired(false)
                            .setMaxLength(500)
                            .setPlaceholder('Opcional - Escribe el motivo si lo deseas...')
                    )
                );
            await interaction.showModal(modal);
        },
    },
    {
        customId: 'toggle_veto_cancel_',
        execute: async (interaction) => {
            if (!(await checkRole(interaction))) {
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para realizar esta acción.`)
                    );
                return interaction.reply({
                    components: [errorContainer],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                });
            }
            await interaction.deferUpdate();
            const cancelEmbed = new EmbedBuilder()
                .setColor(0x2b2d31)
                .setDescription(`> <:${process.env.emoji_greytick}> Operación cancelada.`);
            await interaction.editReply({ embeds: [cancelEmbed], components: [] });
        },
    },
    {
        customId: 'quitar_veto_',
        execute: async (interaction) => {
            const targetUserId = interaction.customId.replace('quitar_veto_', '');

            const member = (await fetchMember(interaction, interaction.user.id)) || { id: interaction.user.id, nickname: null, roles: { cache: new Map() } };
            if (!(await checkRole(interaction))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'quitar el veto', motivo: 'no tienes permiso' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para realizar esta acción.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            const channelId = interaction.channelId || (interaction.message && interaction.message.channelId) || '';
            const messageId = (interaction.message && interaction.message.id) || '';

            const modal = new ModalBuilder()
                .setCustomId(`modal_quitar_veto_${targetUserId}_${channelId}_${messageId}`)
                .setTitle('Confirmar retiro de veto')
                .addComponents(
                    new ActionRowBuilder().addComponents(
                        new TextInputBuilder()
                            .setCustomId('codigo')
                            .setLabel('Código de retirada')
                            .setStyle(TextInputStyle.Short)
                            .setRequired(true)
                            .setMaxLength(6)
                            .setMinLength(6)
                            .setPlaceholder('6 dígitos del embed')
                    )
                );
            await interaction.showModal(modal);
        },
    },
];

module.exports.revokeVeto = revokeVeto;
module.exports.checkRole = checkRole;
