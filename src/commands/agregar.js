const { SlashCommandSubcommandBuilder, MessageFlagsBitField } = require('discord.js');
const { loadDB, updateOposicion } = require('../database/oposiciones');
const { logAction } = require('../utils/actionLog');
const { guildDeOposicion } = require('../utils/servidores');
const { esGestorOposicion, normalizarOposicion, cardTexto, emoji } = require('../utils/oposicionPanel');

function respuesta(interaction, texto, color) {
    return interaction.editReply({
        components: [cardTexto(texto, color)],
        flags: MessageFlagsBitField.Flags.IsComponentsV2,
        allowedMentions: { parse: [] },
    });
}

module.exports = {
    subcommand: 'agregar',
    data: new SlashCommandSubcommandBuilder()
        .setName('agregar')
        .setDescription('Agrega un usuario a la convocatoria en curso')
        .addUserOption(opt =>
            opt.setName('usuario')
                .setDescription('Usuario que participará como opositor')
                .setRequired(true)),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });

        const target = interaction.options.getUser('usuario');
        if (!target || target.bot) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion agregar', motivo: 'usuario no válido' });
            return respuesta(interaction, `> ${emoji('emoji_redtick', '⛔')} Elige un usuario que no sea un bot.`, 0xed4245);
        }

        const db = loadDB();
        const activas = Object.values(db)
            .filter(o => o && guildDeOposicion(o) === interaction.guildId && o.estado === 'en_curso')
            .sort((a, b) => new Date(b.fechaInicio || 0) - new Date(a.fechaInicio || 0));
        const op = activas[0];

        if (!op) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion agregar', motivo: 'no hay convocatoria en curso' });
            return respuesta(interaction, `> ${emoji('emoji_redtick', '⛔')} No hay ninguna convocatoria en curso. Iníciala primero con \`/oposicion estado\`.`, 0xed4245);
        }

        if (!(await esGestorOposicion(interaction, op))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion agregar', motivo: 'no tiene permiso' });
            return respuesta(interaction, `> ${emoji('emoji_redtick', '⛔')} Solo instructores, superiores o quien solicitó la convocatoria pueden agregar opositores.`, 0xed4245);
        }

        const member = await interaction.guild.members.fetch(target.id).catch(() => null);
        if (!member) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion agregar', motivo: 'el usuario no está en el servidor' });
            return respuesta(interaction, `> ${emoji('emoji_redtick', '⛔')} Ese usuario no está en el servidor.`, 0xed4245);
        }

        const norm = normalizarOposicion(op);
        const yaEsta = norm.participantes.some(p => p && String(p.id) === String(target.id))
            || norm.unidos.some(id => String(id) === String(target.id))
            || (norm.resultados && Object.prototype.hasOwnProperty.call(norm.resultados, String(target.id)));
        if (yaEsta) {
            return respuesta(interaction, `> ${emoji('emoji_yellowtick', '🟡')} <@${target.id}> ya está apuntado en la convocatoria \`${op.code}\`.`, 0xfee75c);
        }

        const nombre = member.nickname || target.globalName || target.username;
        const participantes = [
            ...norm.participantes,
            {
                id: target.id,
                username: target.username,
                apodo: nombre,
                tipo: 'Opositor',
                agregadoPor: interaction.user.id,
                agregadoEn: new Date().toISOString(),
            },
        ];

        updateOposicion(op.code, { participantes });

        return respuesta(interaction, `> ${emoji('emoji_greentick', '✅')} <@${target.id}> agregado como opositor a la convocatoria \`${op.code}\`.`, 0x81c784);
    },
};
