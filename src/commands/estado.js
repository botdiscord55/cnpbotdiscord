const { SlashCommandSubcommandBuilder, MessageFlagsBitField } = require('discord.js');
const { loadDB } = require('../database/oposiciones');
const { logAction } = require('../utils/actionLog');
const { guildDeOposicion } = require('../utils/servidores');
const { buildOposicionPanel, esGestorOposicion } = require('../utils/oposicionPanel');

function buscarActiva(guildId) {
    let db = {};
    try { db = loadDB() || {}; } catch { db = {}; }
    const delGuild = Object.values(db).filter(op => {
        if (!op || !op.code) return false;
        if (op.estado !== 'en_curso' && op.estado !== 'pendiente') return false;
        try { return guildDeOposicion(op) === guildId; } catch { return op.guildId === guildId; }
    });
    return delGuild.find(op => op.estado === 'en_curso')
        || delGuild.sort((a, b) => String(b.fechaCreacion || '').localeCompare(String(a.fechaCreacion || '')))[0]
        || null;
}

module.exports = {
    subcommand: 'estado',
    data: new SlashCommandSubcommandBuilder()
        .setName('estado')
        .setDescription('Abre el panel de la convocatoria activa del servidor'),

    async execute(interaction) {
        if (!(await esGestorOposicion(interaction))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion estado', motivo: 'no tiene permiso' });
            return interaction.reply({
                content: 'Solo instructores de academia o el dueño del bot pueden usar `/oposicion estado`.',
                flags: MessageFlagsBitField.Flags.Ephemeral,
                allowedMentions: { parse: [] },
            });
        }

        const oposicion = buscarActiva(interaction.guildId);
        if (!oposicion) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion estado', motivo: 'no hay convocatoria activa' });
            return interaction.reply({
                content: 'No hay ninguna convocatoria activa en este servidor.',
                flags: MessageFlagsBitField.Flags.Ephemeral,
                allowedMentions: { parse: [] },
            });
        }

        const code = oposicion.code;
        const panel = buildOposicionPanel(code, oposicion, { puedeGestionar: true });
        await interaction.reply({
            ...panel,
            flags: MessageFlagsBitField.Flags.Ephemeral,
            allowedMentions: { parse: [] },
        });
    },
};
