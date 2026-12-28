const { SlashCommandBuilder, MessageFlagsBitField } = require('discord.js');

const partes = [
    require('./solicitar'),
    require('./resultado'),
    require('./estado'),
    require('./agregar'),
    require('./ver'),
    require('./eliminar'),
];

const data = new SlashCommandBuilder()
    .setName('oposicion')
    .setDescription('Organiza y consulta las oposiciones');

for (const parte of partes) {
    data.addSubcommand(parte.data);
}

const porSubcomando = new Map(partes.map(parte => [parte.subcommand, parte.execute]));

module.exports = {
    data,
    execute: async (interaction) => {
        const sub = interaction.options.getSubcommand();
        const ejecutar = porSubcomando.get(sub);
        if (!ejecutar) {
            return interaction.reply({ content: 'Subcomando no reconocido.', flags: MessageFlagsBitField.Flags.Ephemeral });
        }
        return ejecutar(interaction);
    },
};
