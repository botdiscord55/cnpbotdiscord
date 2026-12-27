const {
    SlashCommandBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    EmbedBuilder,
    MessageFlagsBitField,
} = require('discord.js');
const { logAction } = require('../utils/actionLog');
const { envGuild } = require('../utils/servidores');
const { esSuperior } = require('../utils/permisos');

const EMOJI_CNP2 = process.env.emoji_cnp2 || 'cuerponacionaldepolicia2:1513664086804664491';

module.exports = {
    data: new SlashCommandBuilder()
        .setName('tramitar')
        .setDescription('Tramita el CK de un usuario')
        .addSubcommand(sub =>
            sub.setName('ck')
                .setDescription('Haz el CK de un personaje')
                .addUserOption(opt =>
                    opt.setName('usuario')
                        .setDescription('Persona a la que se le hace el CK')
                        .setRequired(true))
                .addStringOption(opt =>
                    opt.setName('nombre_nuevo')
                        .setDescription('Nombre del personaje nuevo')
                        .setRequired(true))),
    execute: async (interaction) => {
        await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });

        const targetUser = interaction.options.getUser('usuario');
        const nombreNuevo = interaction.options.getString('nombre_nuevo');

        // Antes cualquier usuario con acceso al comando podía tramitar un CK a un staff.
        if (!(await esSuperior(interaction))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/tramitar ck', motivo: 'no tienes permiso' });
            const sinPermiso = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para tramitar CK.`)
                );
            return interaction.editReply({ components: [sinPermiso], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        const targetMember = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
        if (!targetMember) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/tramitar ck', motivo: 'el usuario no está en el servidor' });
            const noEncontrado = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Ese usuario no está en el servidor.`)
                );
            return interaction.editReply({ components: [noEncontrado], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        let canalCK = null;
        try {
            const canalId = envGuild(interaction, 'canalregistro_ck');
            if (canalId) canalCK = await interaction.client.channels.fetch(canalId);
        } catch {}
        if (!canalCK) {
            logAction(interaction, { tipo: 'comando', estado: 'error', nombre: '/tramitar ck', motivo: 'canal de registro CK no disponible' });
            const sinCanal = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se pudo acceder al canal de registro de CK. No se ha modificado al usuario.`)
                );
            return interaction.editReply({ components: [sinCanal], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        const targetNick = targetMember.nickname || targetUser.username;
        const nombreAnterior = targetNick.includes('|') ? targetNick.split('|').slice(1).join('|').trim() : targetNick;

        const rolSinPlantilla = envGuild(interaction, 'rol_sinplantilla');
        // El veto es OOC y no debe desaparecer al tramitar un CK.
        const rolesToKeep = [
            rolSinPlantilla,
            interaction.guild.id,
            envGuild(interaction, 'rolveto_academico'),
            envGuild(interaction, 'vetoedadooc_insuficiente'),
        ].filter(Boolean);

        let rolesQuitados = [];
        for (const [roleId, role] of targetMember.roles.cache) {
            if (rolesToKeep.includes(roleId)) continue;
            try {
                await targetMember.roles.remove(roleId);
                rolesQuitados.push(`${role.name} (\`${roleId}\`)`);
            } catch {}
        }

        if (rolSinPlantilla) {
            try {
                if (!targetMember.roles.cache.has(rolSinPlantilla)) {
                    await targetMember.roles.add(rolSinPlantilla);
                }
            } catch {}
        }

        const newName = `SP | ${nombreNuevo}`;
        try { await targetMember.setNickname(newName); } catch {}

        const now = new Date();
        const time = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
        const date = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;

        const rolesTexto = rolesQuitados.length > 0
            ? rolesQuitados.map(r => `<:${process.env.emoji_redtick}> ${r}`).join('\n')
            : `<:${process.env.emoji_greytick}> Ninguno`;

        const embed = new EmbedBuilder()
            .setColor(0x2b2d31)
            .setTitle(`<:${EMOJI_CNP2}> TRÁMITE DE CK`)
            .setDescription(`<@${interaction.user.id}> (ID: \`${interaction.user.id}\`) ha tramitado un CK de <@${targetUser.id}> (ID: \`${targetUser.id}\`).`)
            .addFields(
                { name: 'Antiguo', value: (nombreAnterior || '—').slice(0, 1024), inline: true },
                { name: 'Nuevo', value: (nombreNuevo || '—').slice(0, 1024), inline: true },
                { name: 'Roles revocados', value: rolesTexto.slice(0, 1024), inline: false }
            )
            .setFooter({ text: `${date} a las ${time}` });

        await canalCK.send({ embeds: [embed], allowedMentions: { parse: [] } });

        const confirmContainer = new ContainerBuilder()
            .setAccentColor(0x81c784)
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`> <:${process.env.emoji_greentick}> CK tramitado correctamente para <@${targetUser.id}>.`)
            );
        await interaction.editReply({ components: [confirmContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });

        logAction(interaction, {
            tipo: 'comando',
            estado: 'ok',
            nombre: '/tramitar ck',
            extra: `CK de <@${targetUser.id}> → "${nombreNuevo}" · ${rolesQuitados.length} rol(es) revocado(s)`,
        });
    },
};
