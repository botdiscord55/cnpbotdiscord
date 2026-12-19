const { buildVerCard } = require('../commands/ver');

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
            if (userId !== interaction.user.id) return interaction.deferUpdate();

            const { embed, row } = buildVerCard(userId, page, interaction.guildId);
            await interaction.update({ embeds: [embed], components: [row] });
        },
    },
];
