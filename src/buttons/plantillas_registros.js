const { ContainerBuilder, TextDisplayBuilder, MessageFlagsBitField } = require('discord.js');
const { buildPlantillasCard, buildRegistrosCard, buildVertotalCard, buildInstructoresCard, esAgenteCnp, esInstructor } = require('../utils/plantillasCard');
const { track } = require('../utils/plantillasLive');
const { programarBorrado } = require('../utils/tempMsg');
const { logAction, resolveActionNombre } = require('../utils/actionLog');

function denyContainer(texto) {
    return new ContainerBuilder()
        .setAccentColor(0xed4245)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> ${texto}`)
        );
}

async function puedeVerRegistros(ctx) {
    if (await esInstructor(ctx)) return true;
    return esAgenteCnp(ctx);
}

async function deny(interaction, key, texto = 'Solo los **Agentes de la CNP** o **instructores** pueden ver estos registros.', motivo = 'no tiene rol de Agente CNP ni de instructor') {
    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: resolveActionNombre(interaction, key), motivo });
    return interaction.reply({
        components: [denyContainer(texto)],
        flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
        allowedMentions: { parse: [] },
    });
}

async function denyInstr(interaction, key) {
    return deny(interaction, key, 'Solo los **instructores** pueden ver estas estadísticas.', 'no tiene el rol de instructor');
}

function parseNav(customId) {
    const rest = customId.replace('plantillas_nav_', '');
    const parts = rest.split('_');
    const page = parts.pop();
    const period = parts.pop();
    const userId = parts.join('_');
    return { userId, period, page };
}

async function show(interaction, build) {
    const { container } = build();
    await interaction.update({
        components: [container],
        flags: MessageFlagsBitField.Flags.IsComponentsV2,
        allowedMentions: { parse: [] },
    });
    track(interaction.client, interaction.message, () => ({ components: [build().container] }));
    programarBorrado(interaction.message);
}

module.exports = [
    {
        customId: 'plantillas_reg_',
        execute: async (interaction) => {
            const userId = interaction.customId.replace('plantillas_reg_', '');
            if (!(await puedeVerRegistros(interaction))) return deny(interaction, 'plantillas_reg_');

            await show(interaction, () => buildRegistrosCard(userId, 'total', 0));
        },
    },
    {
        customId: 'plantillas_nav_',
        execute: async (interaction) => {
            const { userId, period, page } = parseNav(interaction.customId);
            if (!(await puedeVerRegistros(interaction))) return deny(interaction, 'plantillas_nav_');

            await show(interaction, () => buildRegistrosCard(userId, period, page));
        },
    },
    {
        customId: 'plantillas_back_',
        execute: async (interaction) => {
            const userId = interaction.customId.replace('plantillas_back_', '');
            if (!(await puedeVerRegistros(interaction))) return deny(interaction, 'plantillas_back_');

            await show(interaction, () => buildPlantillasCard(userId, { instructor: userId === interaction.user.id }));
        },
    },
    {
        customId: 'plantillas_instr_',
        execute: async (interaction) => {
            if (!(await esInstructor(interaction))) return denyInstr(interaction, 'plantillas_instr_');

            await show(interaction, () => buildInstructoresCard(0));
        },
    },
    {
        customId: 'plantillas_instrnav_',
        execute: async (interaction) => {
            if (!(await esInstructor(interaction))) return denyInstr(interaction, 'plantillas_instrnav_');
            const page = interaction.customId.replace('plantillas_instrnav_', '');

            await show(interaction, () => buildInstructoresCard(page));
        },
    },
    {
        customId: 'plantillas_vertotal_',
        execute: async (interaction) => {
            if (!(await esInstructor(interaction))) return denyInstr(interaction, 'plantillas_vertotal_');

            await show(interaction, () => buildVertotalCard());
        },
    },
];
