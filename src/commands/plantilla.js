const {
    SlashCommandBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlagsBitField,
} = require('discord.js');
const { logAction } = require('../utils/actionLog');
const { esInstructor, buildPlantillasCard, buildVertotalCard } = require('../utils/plantillasCard');

function tarjeta(texto, color) {
    return new ContainerBuilder()
        .setAccentColor(color)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(texto));
}

function respuesta(interaction, texto, color) {
    return interaction.editReply({
        components: [tarjeta(texto, color)],
        flags: MessageFlagsBitField.Flags.IsComponentsV2,
        allowedMentions: { parse: [] },
    });
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('plantilla')
        .setDescription('Consulta las plantillas de una persona o el total')
        .addSubcommand(sub =>
            sub.setName('ver')
                .setDescription('Mira las plantillas de un usuario o todas (solo instructores)')
                .addUserOption(opt =>
                    opt.setName('usuario')
                        .setDescription('Persona cuyas plantillas quieres ver')
                        .setRequired(false))
                .addStringOption(opt =>
                    opt.setName('todo')
                        .setDescription('Elige "Todo" para ver las estadísticas globales')
                        .setRequired(false)
                        .addChoices({ name: 'Todo', value: 'todo' }))),
    execute: async (interaction) => {
        await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });

        if (!(await esInstructor(interaction))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/plantilla ver', motivo: 'no tienes permiso' });
            return respuesta(interaction, `> <:${process.env.emoji_redtick}> Solo los **instructores** pueden usar este comando.`, 0xed4245);
        }

        const usuario = interaction.options.getUser('usuario');
        const todo = interaction.options.getString('todo');

        if (!usuario && !todo) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/plantilla ver', motivo: 'sin usuario ni todo' });
            return respuesta(interaction, `> <:${process.env.emoji_redtick}> Obligatorio: menciona a un usuario o indica \`todo\`.`, 0xed4245);
        }

        if (usuario && todo) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/plantilla ver', motivo: 'usuario y todo a la vez' });
            return respuesta(interaction, `> <:${process.env.emoji_redtick}> Elige solo una opción: menciona a un usuario o indica \`todo\`.`, 0xed4245);
        }

        if (todo && todo !== 'todo') {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/plantilla ver', motivo: 'valor de todo no válido' });
            return respuesta(interaction, `> <:${process.env.emoji_redtick}> Para ver todo, indica \`todo\`.`, 0xed4245);
        }

        const { container } = usuario
            ? buildPlantillasCard(usuario.id, { instructor: true })
            : buildVertotalCard();

        await interaction.editReply({
            components: [container],
            flags: MessageFlagsBitField.Flags.IsComponentsV2,
            allowedMentions: { parse: [] },
        });
    },
};
