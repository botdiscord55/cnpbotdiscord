const {
    SlashCommandSubcommandBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    MessageFlagsBitField,
} = require('discord.js');
const { addSuspendida, resetSuspendidas } = require('../database/suspendidas');
const { logAction } = require('../utils/actionLog');
const { envGuild, rolesDe } = require('../utils/servidores');

module.exports = {
    subcommand: 'resultado',
    data: new SlashCommandSubcommandBuilder()
        .setName('resultado')
        .setDescription('Apunta si alguien aprobó o suspendió')
        .addUserOption(opt =>
            opt.setName('usuario')
                .setDescription('Persona evaluada')
                .setRequired(true))
        .addStringOption(opt =>
            opt.setName('resultado')
                .setDescription('Aprobado o suspendido')
                .setRequired(true)
                .addChoices(
                    { name: 'Aprobado', value: 'aprobado' },
                    { name: 'Suspendido', value: 'suspendido' },
                )),

    execute: async (interaction) => {
        await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });

        const targetUser = interaction.options.getUser('usuario');
        const resultado = interaction.options.getString('resultado');

        const member = await interaction.guild.members.fetch(targetUser.id);
        const rolAgente = envGuild(interaction, 'rolagente_cnp');
        const rolSuspendida1 = envGuild(interaction, 'rol_suspendida1');
        const rolSuspendida2 = envGuild(interaction, 'rol_suspendida2');

        if (rolAgente && member.roles.cache.has(rolAgente)) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion resultado', motivo: 'ya es Agente CNP' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> **${targetUser.username}** ya es Agente CNP. No se puede aplicar ningún resultado.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        const canal = await interaction.client.channels.fetch(envGuild(interaction, 'canalresultado_oposiciones'));

        if (resultado === 'aprobado') {
            if (rolSuspendida2 && member.roles.cache.has(rolSuspendida2)) {
                logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion resultado', motivo: 'ya tiene 2/2 de oposiciones - necesita CK' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> **${targetUser.username}** tiene 2/2 de oposiciones. No se puede aprobar, necesita CK.`)
                    );
                return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
            }

            const rolEnOposiciones = envGuild(interaction, 'rolen_oposiciones');
            const rolesQuitar = [rolSuspendida1, rolSuspendida2, rolEnOposiciones].filter(Boolean);
            for (const roleId of rolesQuitar) {
                if (member.roles.cache.has(roleId)) {
                    try { await member.roles.remove(roleId); } catch {}
                }
            }

            if (rolAgente && !member.roles.cache.has(rolAgente)) {
                try { await member.roles.add(rolAgente); } catch {}
            }

            resetSuspendidas(targetUser.id);

            const currentNick = member.nickname || targetUser.username;
            const nombrePersonaje = currentNick.includes('|') ? currentNick.split('|').slice(1).join('|').trim() : currentNick;
            const newName = `CNP | ${nombrePersonaje}`;
            try { await member.setNickname(newName); } catch {}

            const container = new ContainerBuilder()
                .setAccentColor(0xfee75c)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent('### <:cuerponacionaldepolicia:1546957778193748018> AGENTE NUEVO')
                )
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <@${targetUser.id}> ha aprobado las oposiciones satisfactoriamente.`)
                );

            await canal.send({ components: [container], flags: MessageFlagsBitField.Flags.IsComponentsV2 });

            const replyContainer = new ContainerBuilder()
                .setAccentColor(0x81c784)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_greentick}> **${targetUser.username}** ha aprobado. Se le ha asignado Agente CNP.`)
                );
            await interaction.editReply({ components: [replyContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });

        } else if (resultado === 'suspendido') {
            if (rolSuspendida2 && member.roles.cache.has(rolSuspendida2)) {
                logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion resultado', motivo: 'ya tiene 2/2 de oposiciones' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> **${targetUser.username}** ya tiene 2/2 de oposiciones. No se puede aplicar otro suspendido.`)
                    );
                return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
            }

            const info = addSuspendida(targetUser.id);
            const count = info.count;

            const rolEnOposiciones = envGuild(interaction, 'rolen_oposiciones');
            const rolesQuitarSusp = [rolEnOposiciones].filter(Boolean);
            for (const roleId of rolesQuitarSusp) {
                if (member.roles.cache.has(roleId)) {
                    try { await member.roles.remove(roleId); } catch {}
                }
            }

            const idsAceptada = rolesDe(interaction, 'rolplantilla_aceptada');
            if (idsAceptada.length && !idsAceptada.some(id => member.roles.cache.has(id))) {
                try { await member.roles.add(idsAceptada[0]); } catch {}
            }

            if (count === 1) {
                if (rolSuspendida1 && !member.roles.cache.has(rolSuspendida1)) {
                    try { await member.roles.add(rolSuspendida1); } catch {}
                }

                const currentNick = member.nickname || targetUser.username;
                const nombrePersonaje = currentNick.includes('|') ? currentNick.split('|').slice(1).join('|').trim() : currentNick;
                const newName = `OS 1/2 | ${nombrePersonaje}`;
                try { await member.setNickname(newName); } catch {}

                const container = new ContainerBuilder()
                    .setAccentColor(0xfee75c)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`### ${process.env.emoji_oposiciones} OPOSITOR SUSPENDIDO 1/2`)
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <@${targetUser.id}> ha suspendido las oposiciones, le queda un intento.`)
                    );

                await canal.send({ components: [container], flags: MessageFlagsBitField.Flags.IsComponentsV2 });

                const replyContainer = new ContainerBuilder()
                    .setAccentColor(0xfee75c)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_yellowtick}> **${targetUser.username}** suspendido (1/2). Se le mantiene Plantilla Aceptada.`)
                    );
                await interaction.editReply({ components: [replyContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });

            } else if (count >= 2) {
                if (rolSuspendida1 && !member.roles.cache.has(rolSuspendida1)) {
                    try { await member.roles.add(rolSuspendida1); } catch {}
                }
                if (rolSuspendida2 && !member.roles.cache.has(rolSuspendida2)) {
                    try { await member.roles.add(rolSuspendida2); } catch {}
                }

                const currentNick = member.nickname || targetUser.username;
                const nombrePersonaje = currentNick.includes('|') ? currentNick.split('|').slice(1).join('|').trim() : currentNick;
                const newName = `OS 2/2 | ${nombrePersonaje}`;
                try { await member.setNickname(newName); } catch {}

                const container = new ContainerBuilder()
                    .setAccentColor(0xfee75c)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`### ${process.env.emoji_oposiciones} OPOSITOR SUSPENDIDO 2/2`)
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <@${targetUser.id}> ha suspendido las oposiciones, ya no puede opositar más.`)
                    );

                await canal.send({ components: [container], flags: MessageFlagsBitField.Flags.IsComponentsV2 });

                const replyContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> **${targetUser.username}** suspendido (2/2). No podrá opositar más hasta que no se haga un CK. Se le mantiene Plantilla Aceptada.`)
                    );
                await interaction.editReply({ components: [replyContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
            }
        }
    },
};
