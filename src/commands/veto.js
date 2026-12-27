const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlagsBitField,
} = require('discord.js');
const { createVeto, getVetoByUser, updateVeto } = require('../database/vetos');
const { logAction } = require('../utils/actionLog');
const { envGuild, rolesDe } = require('../utils/servidores');
const { esSuperior } = require('../utils/permisos');
const { gravedadDe, colorDe, prioridadDe, lineaPrioridad } = require('../utils/vetoGravedad');

const UNIDADES = { y: 'año', w: 'semana', d: 'día', h: 'hora', m: 'minuto' };

function parseDuracion(duracion) {
    const match = /^\s*(\d+)\s*([wydhm])\s*$/i.exec(duracion || '');
    if (!match) return null;
    const num = parseInt(match[1], 10);
    if (!num) return null;
    const unit = match[2].toLowerCase();
    const ms = unit === 'y' ? num * 365 * 24 * 60 * 60 * 1000
        : unit === 'w' ? num * 7 * 24 * 60 * 60 * 1000
        : unit === 'd' ? num * 24 * 60 * 60 * 1000
        : unit === 'h' ? num * 60 * 60 * 1000
        : num * 60 * 1000;
    const label = UNIDADES[unit];
    return { num, unit, ms, texto: `${num} ${num === 1 ? label : label + 's'}` };
}

function textoDuracion(duracion) {
    if (!duracion) return '> **Duración:** Indefinido\n';
    const info = parseDuracion(duracion);
    return info ? `> **Duración:** ${info.texto}\n` : '> **Duración:** Indefinido\n';
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('veto')
        .setDescription('Pon o quita vetos académicos')
        .addSubcommand(sub =>
            sub.setName('academico')
                .setDescription('Pone un veto académico a una persona')
                .addUserOption(opt =>
                    opt.setName('usuario')
                        .setDescription('Persona a la que se le pone el veto')
                        .setRequired(true))
                .addStringOption(opt =>
                    opt.setName('motivo')
                        .setDescription('Por qué se le pone el veto')
                        .setMaxLength(500)
                        .setRequired(false))
                .addStringOption(opt =>
                    opt.setName('duracion')
                        .setDescription('Cuánto dura (ej: 7d, 2h, 30m, 1w, 1y)')
                        .setMaxLength(20)
                        .setRequired(false))),
    execute: async (interaction) => {
        await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });

        if (!(await esSuperior(interaction))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/veto academico', motivo: 'no tienes permiso' });
            const sinPermiso = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para aplicar vetos.`)
                );
            return interaction.editReply({ components: [sinPermiso], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        const targetUser = interaction.options.getUser('usuario');
        const motivo = interaction.options.getString('motivo') || 'Sin motivo especificado';
        const duracion = interaction.options.getString('duracion');

        if (duracion && !parseDuracion(duracion)) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/veto academico', motivo: 'duración inválida' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Duración inválida. Usa un número y una unidad: \`7d\`, \`2h\`, \`30m\`, \`1w\` o \`1y\`.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        const existing = getVetoByUser(targetUser.id);
        if (existing) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/veto academico', motivo: 'ya tiene un veto activo' });
            const existingVetoId = existing[0];
            const toggleEmbed = new EmbedBuilder()
                .setColor(0xfee75c)
                .setDescription(
                    `> <:${process.env.emoji_yellowtick}> <@${targetUser.id}> ya tiene un veto activo (ID: \`${existingVetoId}\`, Prioridad: ${prioridadDe(existing[1])}).\n` +
                    `-# ¿Deseas retirar el veto actual y aplicar uno nuevo?`
                );
            if (!interaction.client._vetoToggleClaims) interaction.client._vetoToggleClaims = new Map();
            const token = require('crypto').randomBytes(8).toString('hex');
            interaction.client._vetoToggleClaims.set(token, {
                existingVetoId,
                targetUserId: targetUser.id,
                data: { motivo, duracion },
            });
            const toggleRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`toggle_veto_revoke_${token}`)
                    .setLabel('Retirar veto')
                    .setStyle(ButtonStyle.Primary)
                    .setEmoji(process.env.emoji_greentick),
                new ButtonBuilder()
                    .setCustomId(`toggle_veto_cancel_${existingVetoId}`)
                    .setLabel('Cancelar')
                    .setStyle(ButtonStyle.Secondary)
                    .setEmoji(process.env.emoji_redtick),
            );
            return interaction.editReply({ embeds: [toggleEmbed], components: [toggleRow] });
        }

        const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
        const nickname = (member && member.nickname) || interaction.user.username;

        const vetoId = createVeto({
            userId: targetUser.id,
            motivo,
            gravedad: gravedadDe(null, motivo),
            duracion,
            creadoPor: interaction.user.id,
            creadoPorTag: interaction.user.tag,
            creadoPorNickname: nickname,
            guildId: interaction.guildId,
        });

        const duracionInfo = parseDuracion(duracion);
        if (duracionInfo) {
            updateVeto(vetoId, { expiresAt: new Date(Date.now() + duracionInfo.ms).toISOString() });
        }

        const targetMember = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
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

        const duracionText = textoDuracion(duracion);

        const vetoEmbed = new EmbedBuilder()
            .setColor(colorDe(null, motivo))
            .setTitle(`VETO ACADÉMICO — ${vetoId}`)
            .setDescription(
                `> **Usuario:** <@${targetUser.id}>\n` +
                `${lineaPrioridad(null, motivo)}` +
                `${duracionText}` +
                `> **Motivo:** ${motivo}\n` +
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
                embeds: [vetoEmbed],
                components: [row],
                allowedMentions: { parse: [] },
            });
        }

        try {
            if (!targetMember) throw new Error('miembro no encontrado');
            const dm = await targetMember.createDM();

            const duracionText = textoDuracion(duracion);

            const dmEmbed = new EmbedBuilder()
                .setColor(colorDe(null, motivo))
                .setTitle('VETO ACADÉMICO')
                .setDescription(
                    `Has sido vetado de la academia del **Cuerpo Nacional de Policía de Andalucía:RP**\n` +
                    `${lineaPrioridad(null, motivo)}` +
                    `${duracionText}` +
                    `> **Motivo:** ${motivo}\n` +
                    `> **Fecha:** <t:${Math.floor(Date.now() / 1000)}:F>`
                );
            await dm.send({ embeds: [dmEmbed], allowedMentions: { parse: [] } });
        } catch {}

        const confirmContainer = new ContainerBuilder()
            .setAccentColor(0x81c784)
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`> <:${process.env.emoji_greentick}> Veto \`${vetoId}\` aplicado a <@${targetUser.id}>.`)
            );
        await interaction.editReply({
            components: [confirmContainer],
            flags: MessageFlagsBitField.Flags.IsComponentsV2,
            allowedMentions: { parse: [] },
        });
    },
};
