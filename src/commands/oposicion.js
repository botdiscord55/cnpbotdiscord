const { SlashCommandBuilder, MessageFlagsBitField } = require('discord.js');

// Panel de /oposicion estado deshabilitado temporalmente. El código se conserva
// en ./estado.js; para reactivarlo basta con poner ESTADO_HABILITADO en true.
const ESTADO_HABILITADO = false;
const estado = require('./estado');

const partes = [
    require('./solicitar'),
    require('./resultado'),
    ...(ESTADO_HABILITADO ? [estado] : []),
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
if (!ESTADO_HABILITADO) {
    porSubcomando.set('estado', async (interaction) => interaction.reply({
        content: 'El panel de estado está deshabilitado temporalmente.',
        flags: MessageFlagsBitField.Flags.Ephemeral,
    }));
}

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
