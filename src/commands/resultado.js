const {
    SlashCommandSubcommandBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    MessageFlagsBitField,
} = require('discord.js');
const { getSuspendidas, setSuspendidas, resetSuspendidas } = require('../database/suspendidas');
const { loadDB, updateOposicion } = require('../database/oposiciones');
const { logAction } = require('../utils/actionLog');
const { envGuild, rolesDe, guildDeOposicion } = require('../utils/servidores');
const { esSuperior } = require('../utils/permisos');

// Refleja el resultado en la convocatoria en curso del servidor, si existe.
function registrarResultadoEnOposicionActiva(interaction, userId, resultado) {
    try {
        const db = loadDB();
        const activa = Object.values(db)
            .filter(o => o && guildDeOposicion(o) === interaction.guildId && o.estado === 'en_curso')
            .sort((a, b) => new Date(b.fechaInicio || 0) - new Date(a.fechaInicio || 0))[0];
        if (!activa) return;
        const resultados = { ...(activa.resultados || {}) };
        resultados[String(userId)] = {
            ...(resultados[String(userId)] || {}),
            resultado,
            actualizadoPor: interaction.user.id,
            actualizadoEn: new Date().toISOString(),
        };
        updateOposicion(activa.code, { resultados });
    } catch {}
}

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

        if (!(await esSuperior(interaction))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion resultado', motivo: 'no tienes permiso' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para apuntar resultados de oposiciones.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        const targetUser = interaction.options.getUser('usuario');
        const resultado = interaction.options.getString('resultado');

        if (resultado !== 'aprobado' && resultado !== 'suspendido') {
            return interaction.editReply({ content: 'Resultado no válido.' });
        }

        const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
        if (!member) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion resultado', motivo: 'el usuario no está en el servidor' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Ese usuario no está en el servidor.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        const idsAgente = rolesDe(interaction, 'rolagente_cnp');
        const idsSuspendida1 = rolesDe(interaction, 'rol_suspendida1');
        const idsSuspendida2 = rolesDe(interaction, 'rol_suspendida2');
        const idsEnOposiciones = rolesDe(interaction, 'rolen_oposiciones');
        const tieneAlguno = (ids) => ids.some(id => member.roles.cache.has(id));

        let canal = null;
        try {
            const canalId = envGuild(interaction, 'canalresultado_oposiciones');
            if (canalId) canal = await interaction.client.channels.fetch(canalId);
        } catch {}
        if (!canal) {
            logAction(interaction, { tipo: 'comando', estado: 'error', nombre: '/oposicion resultado', motivo: 'canal de resultados no disponible' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se pudo acceder al canal de resultados. No se ha aplicado ningún cambio.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        if (tieneAlguno(idsAgente)) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion resultado', motivo: 'ya es Agente CNP' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> **${targetUser.username}** ya es Agente CNP. No se puede aplicar ningún resultado.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        if (resultado === 'aprobado') {
            if (tieneAlguno(idsSuspendida2)) {
                logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion resultado', motivo: 'ya tiene 2/2 de oposiciones - necesita CK' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> **${targetUser.username}** tiene 2/2 de oposiciones. No se puede aprobar, necesita CK.`)
                    );
                return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
            }

            const rolesQuitar = [...new Set([...idsSuspendida1, ...idsSuspendida2, ...idsEnOposiciones])];
            for (const roleId of rolesQuitar) {
                if (member.roles.cache.has(roleId)) {
                    try { await member.roles.remove(roleId); } catch {}
                }
            }

            const rolAgente = idsAgente[0];
            if (rolAgente && !member.roles.cache.has(rolAgente)) {
                try { await member.roles.add(rolAgente); } catch {}
            }

            resetSuspendidas(targetUser.id);
            registrarResultadoEnOposicionActiva(interaction, targetUser.id, 'aprobado');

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

            await canal.send({
                components: [container],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });

            const replyContainer = new ContainerBuilder()
                .setAccentColor(0x81c784)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_greentick}> **${targetUser.username}** ha aprobado. Se le ha asignado Agente CNP.`)
                );
            await interaction.editReply({ components: [replyContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });

        } else if (resultado === 'suspendido') {
            const prevCount = getSuspendidas(targetUser.id).count || 0;
            if (tieneAlguno(idsSuspendida2) || prevCount >= 2) {
                logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion resultado', motivo: 'ya tiene 2/2 de oposiciones' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> **${targetUser.username}** ya tiene 2/2 de oposiciones. No se puede aplicar otro suspendido.`)
                    );
                return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
            }

            const teniaSuspendida1 = tieneAlguno(idsSuspendida1);
            const count = Math.min(2, Math.max(prevCount + 1, teniaSuspendida1 ? 2 : 1));
            setSuspendidas(targetUser.id, count);
            registrarResultadoEnOposicionActiva(interaction, targetUser.id, 'suspendido');

            for (const roleId of idsEnOposiciones) {
                if (member.roles.cache.has(roleId)) {
                    try { await member.roles.remove(roleId); } catch {}
                }
            }

            const idsAceptada = rolesDe(interaction, 'rolplantilla_aceptada');
            if (idsAceptada.length && !idsAceptada.some(id => member.roles.cache.has(id))) {
                try { await member.roles.add(idsAceptada[0]); } catch {}
            }

            const rolSuspendida1 = idsSuspendida1[0];
            const rolSuspendida2 = idsSuspendida2[0];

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

                await canal.send({
                    components: [container],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2,
                    allowedMentions: { parse: [] },
                });

                const replyContainer = new ContainerBuilder()
                    .setAccentColor(0xfee75c)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_yellowtick}> **${targetUser.username}** suspendido (1/2). Se le mantiene Plantilla Aceptada.`)
                    );
                await interaction.editReply({ components: [replyContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });

            } else if (count >= 2) {
                for (const rolSuspendida of [rolSuspendida1, rolSuspendida2]) {
                    if (rolSuspendida && !member.roles.cache.has(rolSuspendida)) {
                        try { await member.roles.add(rolSuspendida); } catch {}
                    }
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

                await canal.send({
                    components: [container],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2,
                    allowedMentions: { parse: [] },
                });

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
