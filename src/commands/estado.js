const { SlashCommandSubcommandBuilder, MessageFlagsBitField } = require('discord.js');
const { getOposicion } = require('../database/oposiciones');
const { logAction } = require('../utils/actionLog');
const { guildDeOposicion } = require('../utils/servidores');
const { buildOposicionPanel, esGestorOposicion, cardTexto, emoji } = require('../utils/oposicionPanel');

module.exports = {
    subcommand: 'estado',
    data: new SlashCommandSubcommandBuilder()
        .setName('estado')
        .setDescription('Abre el panel de una oposición')
        .addStringOption(opt =>
            opt.setName('codigo')
                .setDescription('Código de la oposición, tipo OPS-1234')
                .setRequired(true)),

    async execute(interaction) {
        const code = interaction.options.getString('codigo').toUpperCase().trim();
        const oposicion = getOposicion(code);

        if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion estado', motivo: 'código de oposición no encontrado' });
            return interaction.reply({
                components: [cardTexto(`> ${emoji('emoji_redtick', '⛔')} No se encontró ninguna oposición con el código \`${code}\`.`)],
                flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                allowedMentions: { parse: [] },
            });
        }

        if (!(await esGestorOposicion(interaction, oposicion))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion estado', motivo: 'este código no te pertenece y no eres instructor' });
            return interaction.reply({
                components: [cardTexto(`> ${emoji('emoji_redtick', '⛔')} Este código no te pertenece.`)],
                flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                allowedMentions: { parse: [] },
            });
        }

        await interaction.reply({
            components: [buildOposicionPanel(code, oposicion, { puedeGestionar: true })],
            flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
            allowedMentions: { parse: [] },
        });
    },
};
