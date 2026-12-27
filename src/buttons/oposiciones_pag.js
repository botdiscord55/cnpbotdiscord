const { MessageFlagsBitField } = require('discord.js');
const { buildVerCard } = require('../commands/ver');
const { esSuperior } = require('../utils/permisos');
const { logAction } = require('../utils/actionLog');

function parseNav(customId) {
    const rest = customId.replace('opos_pag_', '');
    const partes = rest.split('_');
    const page = partes.pop();
    return { userId: partes.join('_'), page };
}

module.exports = [
    {
        customId: 'opos_pag_',
        execute: async (interaction) => {
            const { userId, page } = parseNav(interaction.customId);
            if (!(await esSuperior(interaction))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'cambiar la página de oposiciones', motivo: 'no tienes permiso' });
                return interaction.reply({
                    content: `<:${process.env.emoji_redtick}> No tienes permiso para ver esta lista.`,
                    flags: MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }
            if (userId !== interaction.user.id) return interaction.deferUpdate();

            const { embed, row } = buildVerCard(userId, page, interaction.guildId);
            await interaction.update({
                embeds: [embed],
                components: [row],
                allowedMentions: { parse: [] },
            });
        },
    },
];
