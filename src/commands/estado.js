const { SlashCommandSubcommandBuilder, MessageFlagsBitField } = require('discord.js');
const { getOposicion, loadDB } = require('../database/oposiciones');
const { logAction } = require('../utils/actionLog');
const { guildDeOposicion } = require('../utils/servidores');
const { buildOposicionPanel, esGestorOposicion, cardTexto } = require('../utils/oposicionPanel');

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
        .setDescription('Abre el panel de una oposición (si no pasas código, coge la activa)')
        .addStringOption(opt =>
            opt.setName('codigo')
                .setDescription('Código de la oposición, tipo OPS-1234 (opcional)')
                .setRequired(false)),

    async execute(interaction) {
        const pedido = interaction.options.getString('codigo');
        let code = pedido ? pedido.toUpperCase().trim() : '';
        let oposicion = code ? getOposicion(code) : null;

        if (!code) {
            oposicion = buscarActiva(interaction.guildId);
            if (oposicion) code = oposicion.code;
            if (!oposicion) {
                logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion estado', motivo: 'no hay convocatoria activa' });
                return interaction.reply({
                    components: [cardTexto('No hay ninguna convocatoria activa en este servidor. Pasa el código: `/oposicion estado codigo:OPS-XXXX`.', 0xed4245)],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }
        }

        if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion estado', motivo: 'código de oposición no encontrado' });
            return interaction.reply({
                components: [cardTexto(`No se encontró ninguna oposición con el código \`${code}\`.`, 0xed4245)],
                flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                allowedMentions: { parse: [] },
            });
        }

        if (!(await esGestorOposicion(interaction, oposicion))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion estado', motivo: 'este código no te pertenece y no eres instructor' });
            return interaction.reply({
                components: [cardTexto('Este código no te pertenece.', 0xed4245)],
                flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                allowedMentions: { parse: [] },
            });
        }

        const panel = buildOposicionPanel(code, oposicion, { puedeGestionar: true });
        await interaction.reply({
            ...panel,
            flags: MessageFlagsBitField.Flags.Ephemeral,
            allowedMentions: { parse: [] },
        });
    },
};
