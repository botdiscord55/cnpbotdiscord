const {
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlagsBitField,
} = require('discord.js');
const { getOposicion, updateOposicion } = require('../database/oposiciones');
const { logAction } = require('../utils/actionLog');
const { envGuild, rolesDe, guildDeOposicion } = require('../utils/servidores');

// Roles que nunca se deben quitar al unirse a una convocatoria.
const CLAVES_PROTEGIDAS = [
    'rolveto_academico',
    'vetoedadooc_insuficiente',
    'rolagente_cnp',
    'rolinstructores',
    'rolaceptar_plantillas',
    'rolsuperioresacademia',
    'rolaceptar_oposiciones',
    'rolen_oposiciones',
    'rolplantilla_aceptada',
    'rolplantilla_denegada1',
    'rolplantilla_denegada2',
    'rol_suspendida1',
    'rol_suspendida2',
];

module.exports = [
    {
        customId: 'unirse_convocatoria_',
        execute: async (interaction) => {
            await interaction.deferUpdate();
            const code = interaction.customId.replace('unirse_convocatoria_', '');
            const oposicion = getOposicion(code);

            if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'unirse a la convocatoria', motivo: 'convocatoria no encontrada' });
                return interaction.followUp({ content: 'Convocatoria no encontrada.', flags: MessageFlagsBitField.Flags.Ephemeral });
            }

            if (oposicion.estado !== 'en_curso') {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'unirse a la convocatoria', motivo: 'esta convocatoria no está activa' });
                return interaction.followUp({ content: 'Esta convocatoria no está activa.', flags: MessageFlagsBitField.Flags.Ephemeral });
            }

            if (oposicion.unirseDesactivado) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'unirse a la convocatoria', motivo: 'el botón de unirse ha sido desactivado' });
                return interaction.followUp({ content: 'El botón de unirse ha sido desactivado por un superior.', flags: MessageFlagsBitField.Flags.Ephemeral });
            }

            const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
            if (!member) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'unirse a la convocatoria', motivo: 'no se pudo obtener el miembro' });
                return interaction.followUp({ content: 'No se pudo comprobar tu membresía en el servidor.', flags: MessageFlagsBitField.Flags.Ephemeral });
            }
            const rolOposiciones = envGuild(interaction, 'rolen_oposiciones');

            const rolesBloqueados = [
                envGuild(interaction, 'rolagente_cnp'),
                envGuild(interaction, 'rolinstructores'),
                envGuild(interaction, 'rolaceptar_plantillas'),
            ].filter(Boolean);
            if (rolesBloqueados.some(r => member.roles.cache.has(r))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'unirse a la convocatoria', motivo: 'es Agente CNP o instructor' });
                return interaction.followUp({ content: 'Los **Agentes CNP** e **instructores** no pueden unirse a la convocatoria.', flags: MessageFlagsBitField.Flags.Ephemeral });
            }

            if (rolOposiciones && member.roles.cache.has(rolOposiciones)) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'unirse a la convocatoria', motivo: 'ya tienes el rol de oposiciones' });
                return interaction.followUp({ content: 'Ya tienes el rol de oposiciones, no puedes unirte de nuevo.', flags: MessageFlagsBitField.Flags.Ephemeral });
            }

            const guildId = interaction.guild.id;
            const protegidos = new Set([guildId]);
            for (const clave of CLAVES_PROTEGIDAS) {
                for (const id of rolesDe(interaction, clave)) protegidos.add(id);
            }
            if (rolOposiciones) protegidos.add(rolOposiciones);
            const botMember = interaction.guild.members.me;
            const botTop = botMember && botMember.roles ? botMember.roles.highest.position : -1;

            for (const [roleId, role] of member.roles.cache) {
                if (protegidos.has(roleId)) continue;
                if (!role || role.managed) continue;
                if (role.position >= botTop) continue;
                try {
                    await member.roles.remove(roleId);
                } catch {}
            }

            if (rolOposiciones && !member.roles.cache.has(rolOposiciones)) {
                try {
                    await member.roles.add(rolOposiciones);
                } catch {}
            }

            const unidos = oposicion.unidos || [];
            if (!unidos.includes(interaction.user.id)) {
                unidos.push(interaction.user.id);
            }
            const participantes = Array.isArray(oposicion.participantes) ? oposicion.participantes : [];
            const yaApuntado = participantes.some(p => p && String(p.id) === String(interaction.user.id));
            if (!yaApuntado) {
                participantes.push({
                    id: interaction.user.id,
                    username: interaction.user.username,
                    apodo: member.nickname || interaction.user.globalName || interaction.user.username,
                    tipo: 'Opositor',
                    seUnio: true,
                });
            }
            updateOposicion(code, { unidos, participantes });

            const container = new ContainerBuilder()
                .setAccentColor(0x81c784)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_greentick}> Te has unido a la convocatoria. Tu rol ha sido actualizado.`)
                );
            await interaction.followUp({
                components: [container],
                flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                allowedMentions: { parse: [] },
            });
        },
    },
];
