const {
    SlashCommandBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlagsBitField,
} = require('discord.js');
const { logAction } = require('../utils/actionLog');
const { envGuild, rolesDe } = require('../utils/servidores');

// Roles que se pueden otorgar o revocar con estos comandos.
const ROLES = [
    { key: 'rolplantilla_aceptada', label: 'Plantilla Aceptada' },
    { key: 'rolplantilla_denegada1', label: 'Plantilla Denegada 1/2' },
    { key: 'rolplantilla_denegada2', label: 'Plantilla Denegada 2/2' },
    { key: 'rol_suspendida1', label: 'Oposiciones Suspendidas 1/2' },
    { key: 'rol_suspendida2', label: 'Oposiciones Suspendidas 2/2' },
    { key: 'rol_sinplantilla', label: 'Sin Plantilla' },
    { key: 'rolagente_cnp', label: 'Agente CNP' },
];

function tarjeta(texto, color) {
    return new ContainerBuilder()
        .setAccentColor(color)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(texto));
}

function respuesta(interaction, texto, color) {
    return interaction.editReply({ components: [tarjeta(texto, color)], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
}

async function puedeUsar(interaction) {
    if (interaction.user.id === process.env.duenio_delbot) return true;
    if (interaction.user.id === process.env.userid_noafc) return true;
    const rolPermitido = envGuild(interaction, 'rolsuperioresacademia');
    if (!rolPermitido) return true;
    const member = await interaction.guild.members.fetch(interaction.user.id);
    return member.roles.cache.has(rolPermitido);
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('revocar')
        .setDescription('Quita un rol de plantilla u oposición')
        .addSubcommand(sub =>
            sub.setName('rol')
                .setDescription('Quítale un rol a una persona')
                .addUserOption(opt =>
                    opt.setName('usuario')
                        .setDescription('Persona a la que se le quita el rol')
                        .setRequired(true))
                .addStringOption(opt =>
                    opt.setName('rol')
                        .setDescription('Rol que se quita')
                        .setRequired(true)
                        .addChoices(...ROLES.map(r => ({ name: r.label, value: r.key }))))),
    execute: async (interaction) => {
        await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });

        if (!(await puedeUsar(interaction))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/revocar rol', motivo: 'no tienes permiso' });
            return respuesta(interaction, `> <:${process.env.emoji_redtick}> No tienes permiso para revocar roles.`, 0xed4245);
        }

        const targetUser = interaction.options.getUser('usuario');
        const clave = interaction.options.getString('rol');
        const meta = ROLES.find(r => r.key === clave);
        const idsRol = rolesDe(interaction, clave);

        if (!meta || !idsRol.length) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/revocar rol', motivo: 'rol no configurado en este servidor' });
            return respuesta(interaction, `> <:${process.env.emoji_redtick}> Ese rol no está configurado en este servidor.`, 0xed4245);
        }

        let target;
        try {
            target = await interaction.guild.members.fetch(targetUser.id);
        } catch {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/revocar rol', motivo: 'el usuario no está en el servidor' });
            return respuesta(interaction, `> <:${process.env.emoji_redtick}> Ese usuario no está en el servidor.`, 0xed4245);
        }

        const presentes = idsRol.filter(id => target.roles.cache.has(id));
        if (!presentes.length) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/revocar rol', objetivoId: target.id, motivo: `no tiene el rol ${meta.label}` });
            return respuesta(interaction, `> <:${process.env.emoji_yellowtick}> <@${target.id}> no tiene el rol **${meta.label}**.`, 0xfee75c);
        }

        try {
            await target.roles.remove(presentes);
        } catch (e) {
            logAction(interaction, { tipo: 'comando', estado: 'error', nombre: '/revocar rol', objetivoId: target.id, motivo: e.message });
            return respuesta(interaction, `> <:${process.env.emoji_redtick}> No se pudo revocar el rol **${meta.label}**: ${e.message}`, 0xed4245);
        }

        logAction(interaction, { tipo: 'comando', estado: 'ok', nombre: '/revocar rol', objetivoId: target.id, extra: `rol: ${meta.label}` });
        return respuesta(interaction, `> <:${process.env.emoji_greentick}> Se ha revocado el rol **${meta.label}** a <@${target.id}>.`, 0x81c784);
    },
};
