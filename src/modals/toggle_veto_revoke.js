const {
    ContainerBuilder,
    TextDisplayBuilder,
    EmbedBuilder,
    MessageFlagsBitField,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
} = require('discord.js');
const { getVeto, updateVeto, createVeto } = require('../database/vetos');
const { logAction } = require('../utils/actionLog');
const { checkRole, revokeVeto } = require('../utils/vetoComun');
const { envGuild, rolesDe } = require('../utils/servidores');
const { colorDe, gravedadDe, lineaPrioridad } = require('../utils/vetoGravedad');

module.exports = [
    {
        customId: 'tvrr_',
        execute: async (interaction) => {
            await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });

            if (!(await checkRole(interaction))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'revocar el veto', motivo: 'no tienes permiso' });
                return interaction.editReply({ content: 'No tienes permiso para realizar esta acción.' });
            }

            const claimKey = interaction.customId.replace('tvrr_', '');
            const claims = interaction.client._activeClaims;
            const claim = claims && claims.get(claimKey);
            if (!claim) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'revocar el veto', motivo: 'datos no encontrados' });
                return interaction.editReply({ content: 'Datos no encontrados.' });
            }
            claims.delete(claimKey);

            const { existingVetoId, targetUserId, data } = claim;
            const motivoRetiro = interaction.fields.getTextInputValue('motivo_retiro');

            const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
            const nickname = (member && member.nickname) || interaction.user.username;

            const veto = getVeto(existingVetoId);
            if (veto) {
                updateVeto(existingVetoId, {
                    estado: 'revocado',
                    motivoRevocacion: motivoRetiro,
                    revisadoPor: interaction.user.id,
                    fechaRevision: new Date().toISOString(),
                });
                await revokeVeto(
                    interaction,
                    veto.userId,
                    nickname,
                    motivoRetiro || 'Retiro para aplicar un nuevo veto',
                    false,
                    true
                );
            }

            const vetoId = createVeto({
                userId: targetUserId,
                motivo: data.motivo,
                gravedad: gravedadDe(null, data.motivo),
                duracion: data.duracion,
                creadoPor: interaction.user.id,
                creadoPorTag: interaction.user.tag,
                creadoPorNickname: nickname,
                guildId: interaction.guildId,
            });

            if (data.duracion) {
                const match = data.duracion.match(/(\d+)([wydhm])/i);
                if (match) {
                    const num = parseInt(match[1]);
                    const unit = match[2].toLowerCase();
                    const ms = unit === 'y' ? num * 365 * 24 * 60 * 60 * 1000
                        : unit === 'w' ? num * 7 * 24 * 60 * 60 * 1000
                        : unit === 'd' ? num * 24 * 60 * 60 * 1000
                        : unit === 'h' ? num * 60 * 60 * 1000
                        : num * 60 * 1000;
                    updateVeto(vetoId, { expiresAt: new Date(Date.now() + ms).toISOString() });
                }
            }

            const targetMember = await interaction.guild.members.fetch(targetUserId).catch(() => null);
            const vetoRoles = rolesDe(interaction, 'rolveto_academico');
            if (targetMember && vetoRoles.length) {
                for (const vetoRoleId of vetoRoles) {
                    try {
                        if (!targetMember.roles.cache.has(vetoRoleId)) {
                            await targetMember.roles.add(vetoRoleId);
                        }
                    } catch {}
                }
            }

            let canalVetos = null;
            try {
                const canalId = envGuild(interaction, 'canalregistros_vetos');
                if (canalId) canalVetos = await interaction.client.channels.fetch(canalId);
            } catch {}

            let duracionText = '';
            if (data.duracion) {
                const match = data.duracion.match(/(\d+)([wydhm])/i);
                if (match) {
                    const num = parseInt(match[1]);
                    const unit = match[2].toLowerCase();
                    const unitLabel = unit === 'y' ? (num === 1 ? 'año' : 'años') : unit === 'w' ? (num === 1 ? 'semana' : 'semanas') : unit === 'd' ? (num === 1 ? 'día' : 'días') : unit === 'h' ? (num === 1 ? 'hora' : 'horas') : (num === 1 ? 'minuto' : 'minutos');
                    duracionText = `> **Duración:** ${num} ${unitLabel}\n`;
                }
            } else {
                duracionText = '> **Duración:** Indefinido\n';
            }

            const embed = new EmbedBuilder()
                .setColor(colorDe(null, data.motivo))
                .setTitle(`VETO ACADÉMICO — ${vetoId}`)
                .setDescription(
                    `> **Usuario:** <@${targetUserId}>\n` +
                    `${lineaPrioridad(null, data.motivo)}` +
                    `${duracionText}` +
                    `> **Motivo:** ${data.motivo}\n` +
                    `> **Aplicado por:** <@${interaction.user.id}>`
                );

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`autorizar_${vetoId}`)
                    .setLabel('Autorizar')
                    .setStyle(ButtonStyle.Primary)
                    .setEmoji(process.env.emoji_greentick),
                new ButtonBuilder()
                    .setCustomId(`rechazar_plantilla_${vetoId}`)
                    .setLabel('Denegar')
                    .setStyle(ButtonStyle.Danger)
                    .setEmoji(process.env.emoji_redtick),
            );

            if (canalVetos) {
                await canalVetos.send({
                    embeds: [embed],
                    components: [row],
                    allowedMentions: { parse: [] },
                });
            }

            try {
                if (!targetMember) throw new Error('miembro no encontrado');
                const dm = await targetMember.createDM();
                let dmDuracionText = '';
                if (data.duracion) {
                    const match = data.duracion.match(/(\d+)([wydhm])/i);
                    if (match) {
                        const num = parseInt(match[1]);
                        const unit = match[2].toLowerCase();
                        const unitLabel = unit === 'y' ? (num === 1 ? 'año' : 'años') : unit === 'w' ? (num === 1 ? 'semana' : 'semanas') : unit === 'd' ? (num === 1 ? 'día' : 'días') : unit === 'h' ? (num === 1 ? 'hora' : 'horas') : (num === 1 ? 'minuto' : 'minutos');
                        dmDuracionText = `> **Duración:** ${num} ${unitLabel}\n`;
                    }
                } else {
                    dmDuracionText = '> **Duración:** Indefinido\n';
                }
                const dmEmbed = new EmbedBuilder()
                    .setColor(colorDe(null, data.motivo))
                    .setTitle('VETO ACADÉMICO')
                    .setDescription(
                        `Has sido vetado de la academia del **Cuerpo Nacional de Policía de Andalucía:RP**\n` +
                        `${lineaPrioridad(null, data.motivo)}` +
                        `${dmDuracionText}` +
                        `> **Motivo:** ${data.motivo}`
                    );
                await dm.send({
                    embeds: [dmEmbed],
                    allowedMentions: { parse: [] },
                });
            } catch {}

            const confirmContainer = new ContainerBuilder()
                .setAccentColor(0x81c784)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_greentick}> Veto \`${existingVetoId}\` retirado (motivo: ${motivoRetiro}) y nuevo veto \`${vetoId}\` aplicado a <@${targetUserId}>.`)
                );
            await interaction.editReply({
                components: [confirmContainer],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });
        },
    },
];
