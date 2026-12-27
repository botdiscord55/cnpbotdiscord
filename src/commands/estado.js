const {
    SlashCommandSubcommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlagsBitField,
} = require('discord.js');
const { getOposicion } = require('../database/oposiciones');
const { logAction } = require('../utils/actionLog');
const { esInstructor } = require('../utils/plantillasCard');
const { guildDeOposicion } = require('../utils/servidores');
const { formatearFechaHoraMadrid } = require('../utils/tiempoMadrid');

function tickEmoji(raw) {
    if (!raw) return '\u26AA';
    return raw.startsWith('<') ? raw : `<:${raw}>`;
}

function fmtFecha(valor) {
    return formatearFechaHoraMadrid(valor);
}

module.exports = {
    subcommand: 'estado',
    data: new SlashCommandSubcommandBuilder()
        .setName('estado')
        .setDescription('Mira cómo va una oposición')
        .addStringOption(opt =>
            opt.setName('codigo')
                .setDescription('Código de la oposición, tipo OPS-1234')
                .setRequired(true)),

    async execute(interaction) {
        const code = interaction.options.getString('codigo').toUpperCase().trim();
        const oposicion = getOposicion(code);

        if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion estado', motivo: 'código de oposición no encontrado' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se encontró ninguna oposición con el código \`${code}\`.`)
                );
            return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
        }

        if (oposicion.userId !== interaction.user.id && !(await esInstructor(interaction))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion estado', motivo: 'este código no te pertenece y no eres instructor' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Este código no te pertenece.`)
                );
            return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
        }

        const ESTADO_LABELS = {
            pendiente: 'Pendiente',
            en_curso: 'En curso',
            finalizada: 'Finalizada',
            cancelada: 'Cancelada',
        };

        const estado = oposicion.estado;

        const ESTADO_EMOJI = {
            pendiente: process.env.emoji_yellowtick,
            en_curso: process.env.emoji_greentick,
            finalizada: process.env.emoji_greytick,
            cancelada: process.env.emoji_redtick,
        };

        const estadoEmoji = tickEmoji(ESTADO_EMOJI[estado] || process.env.emoji_greytick);

        const embed = new EmbedBuilder()
            .setColor(0xfee75c)
            .setTitle(`${process.env.emoji_oposiciones} ${code}`)
            .setDescription(
                `> ${estadoEmoji} **Estado:** ${ESTADO_LABELS[estado] || estado}\n` +
                `> 🗓️ **Fecha:** ${oposicion.fecha}\n` +
                `> 🕕 **Hora:** ${oposicion.hora}`
            );

        let rows = [];

        if (estado === 'pendiente') {
            embed.setFooter({ text: `Aceptado por ${oposicion.aceptadoPorTag}` });
            rows = [
                new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`iniciar_oposicion_${code}`)
                        .setLabel('Iniciar')
                        .setStyle(ButtonStyle.Success)
                        .setEmoji(process.env.emoji_greentick),
                    new ButtonBuilder()
                        .setCustomId(`cancelar_oposicion_${code}`)
                        .setLabel('Cancelar')
                        .setStyle(ButtonStyle.Danger)
                        .setEmoji(process.env.emoji_redtick),
                ),
            ];
        } else if (estado === 'en_curso') {
            embed.setFooter({ text: `Iniciada el ${fmtFecha(oposicion.fechaInicio)}` });
            rows = [
                new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`finalizar_oposicion_${code}`)
                        .setLabel('Finalizar')
                        .setStyle(ButtonStyle.Primary)
                        .setEmoji(process.env.emoji_greentick),
                ),
            ];
        } else if (estado === 'finalizada') {
            embed.setFooter({ text: `Iniciada el ${fmtFecha(oposicion.fechaInicio)} — Finalizada el ${fmtFecha(oposicion.fechaFin)}` });
        } else if (estado === 'cancelada') {
            embed.setFooter({ text: `Cancelada el ${fmtFecha(oposicion.fechaFin)}` });
        }

        await interaction.reply({ embeds: [embed], components: rows, flags: MessageFlagsBitField.Flags.Ephemeral, allowedMentions: { parse: [] } });
    },
};
