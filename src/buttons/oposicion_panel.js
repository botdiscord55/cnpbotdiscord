const {
    MessageFlagsBitField,
    ModalBuilder,
    LabelBuilder,
    UserSelectMenuBuilder,
    StringSelectMenuBuilder,
    FileUploadBuilder,
    AttachmentBuilder,
} = require('discord.js');
const { getOposicion } = require('../database/oposiciones');
const { guildDeOposicion } = require('../utils/servidores');
const { normalizarOposicion, esGestorOposicion, cardTexto, recortar, emoji } = require('../utils/oposicionPanel');
const { construirAdjuntos } = require('../utils/oposicionAdjuntos');
const { exportarCSV, enviarRegistroOposicion } = require('../utils/registroOposicion');
const { logAction } = require('../utils/actionLog');

async function responderError(interaction, texto, motivo = '') {
    if (motivo) logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'gestionar la convocatoria', motivo });
    const container = cardTexto(`> ${emoji('emoji_redtick', '⛔')} ${texto}`);
    if (interaction.deferred || interaction.replied) {
        return interaction.editReply({
            components: [container],
            flags: MessageFlagsBitField.Flags.IsComponentsV2,
            allowedMentions: { parse: [] },
        });
    }
    return interaction.reply({
        components: [container],
        flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
        allowedMentions: { parse: [] },
    });
}

async function cargarParaGestionar(interaction, code) {
    const op = getOposicion(code);
    if (!op || guildDeOposicion(op) !== interaction.guildId) {
        await responderError(interaction, 'Oposición no encontrada.', 'oposición no encontrada');
        return null;
    }
    if (!(await esGestorOposicion(interaction, op))) {
        await responderError(interaction, 'Solo instructores, superiores o quien solicitó la convocatoria pueden editarla.', 'no tiene permiso');
        return null;
    }
    if (op.estado === 'cancelada') {
        await responderError(interaction, 'La convocatoria está cancelada y no se puede editar.', 'la oposición está cancelada');
        return null;
    }
    return op;
}

module.exports = [
    {
        customId: 'opos_encargado_',
        execute: async (interaction) => {
            const code = interaction.customId.slice('opos_encargado_'.length);
            const op = await cargarParaGestionar(interaction, code);
            if (!op) return;

            const modal = new ModalBuilder()
                .setCustomId(`modal_opos_encargado_${code}`)
                .setTitle('Persona a cargo')
                .addLabelComponents(
                    new LabelBuilder()
                        .setLabel('Instructor o alto cargo')
                        .setDescription('Elige quién lleva la convocatoria')
                        .setUserSelectMenuComponent(
                            new UserSelectMenuBuilder()
                                .setCustomId('encargado')
                                .setMinValues(1)
                                .setMaxValues(1)
                                .setRequired(true)
                        )
                );
            await interaction.showModal(modal);
        },
    },
    {
        customId: 'opos_instructores_',
        execute: async (interaction) => {
            const code = interaction.customId.slice('opos_instructores_'.length);
            const op = await cargarParaGestionar(interaction, code);
            if (!op) return;

            const actuales = normalizarOposicion(op).instructoresAsistentes;
            const modal = new ModalBuilder()
                .setCustomId(`modal_opos_instructores_${code}`)
                .setTitle('Instructores asistentes');

            const etiquetaAdd = new LabelBuilder()
                .setLabel('Añadir instructores')
                .setDescription('Marca los instructores que acudieron')
                .setUserSelectMenuComponent(
                    new UserSelectMenuBuilder()
                        .setCustomId('instructores_add')
                        .setMinValues(0)
                        .setMaxValues(25)
                        .setRequired(false)
                );
            modal.addLabelComponents(etiquetaAdd);

            if (actuales.length) {
                const opciones = actuales.slice(0, 25).map(inst => ({
                    label: recortar(inst.nombre || inst.id, 100),
                    value: String(inst.id),
                }));
                modal.addLabelComponents(
                    new LabelBuilder()
                        .setLabel('Quitar de la lista')
                        .setDescription('Marca los que no acudieron')
                        .setStringSelectMenuComponent(
                            new StringSelectMenuBuilder()
                                .setCustomId('instructores_remove')
                                .setMinValues(0)
                                .setMaxValues(Math.min(25, opciones.length))
                                .setRequired(false)
                                .addOptions(opciones)
                        )
                );
            }

            await interaction.showModal(modal);
        },
    },
    {
        customId: 'opos_pdf_',
        execute: async (interaction) => {
            const code = interaction.customId.slice('opos_pdf_'.length);
            const op = await cargarParaGestionar(interaction, code);
            if (!op) return;

            const modal = new ModalBuilder()
                .setCustomId(`modal_opos_pdf_${code}`)
                .setTitle('Adjuntar notas en PDF')
                .addLabelComponents(
                    new LabelBuilder()
                        .setLabel('Notas en PDF (opcional)')
                        .setDescription('Sube el PDF con las notas; puedes dejarlo vacío')
                        .setFileUploadComponent(
                            new FileUploadBuilder()
                                .setCustomId('archivo')
                                .setMinValues(0)
                                .setMaxValues(1)
                                .setRequired(false)
                        )
                );
            await interaction.showModal(modal);
        },
    },
    {
        customId: 'opos_adjuntos_',
        execute: async (interaction) => {
            await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });
            const code = interaction.customId.slice('opos_adjuntos_'.length);
            const op = getOposicion(code);
            if (!op || guildDeOposicion(op) !== interaction.guildId) {
                return responderError(interaction, 'Oposición no encontrada.', 'oposición no encontrada');
            }
            if (!(await esGestorOposicion(interaction, op))) {
                return responderError(interaction, 'Solo instructores, superiores o quien solicitó la convocatoria pueden ver los adjuntos.', 'no tiene permiso');
            }
            const adjuntos = normalizarOposicion(op).adjuntos;
            const files = construirAdjuntos(code, adjuntos, 10);
            if (!files.length) {
                return responderError(interaction, 'No hay ningún PDF guardado en esta convocatoria.');
            }
            const container = cardTexto(`> ${emoji('emoji_greentick', '✅')} PDFs guardados de la convocatoria \`${code}\` (${files.length}).`, 0x81c784);
            return interaction.editReply({
                components: [container],
                files,
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });
        },
    },
    {
        customId: 'opos_exportar_',
        execute: async (interaction) => {
            await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });
            const code = interaction.customId.slice('opos_exportar_'.length);
            const op = getOposicion(code);
            if (!op || guildDeOposicion(op) !== interaction.guildId) {
                return responderError(interaction, 'Oposición no encontrada.', 'oposición no encontrada');
            }
            if (!(await esGestorOposicion(interaction, op))) {
                return responderError(interaction, 'Solo instructores, superiores o quien solicitó la convocatoria pueden exportar el registro.', 'no tiene permiso');
            }
            if (op.estado !== 'finalizada') {
                return responderError(interaction, 'El registro solo está disponible cuando la convocatoria está finalizada.', 'la oposición no está finalizada');
            }
            try {
                const { buffer, nombre } = await exportarCSV(interaction.client, code, op);
                const file = new AttachmentBuilder(buffer, { name: nombre });
                const container = cardTexto(`> ${emoji('emoji_greentick', '✅')} Registro de \`${code}\` exportado: \`${nombre}\`.`, 0x81c784);
                return interaction.editReply({
                    components: [container],
                    files: [file],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2,
                    allowedMentions: { parse: [] },
                });
            } catch (e) {
                return responderError(interaction, `No se pudo exportar el registro: ${e && e.message ? e.message : e}`, 'error al exportar el registro');
            }
        },
    },
    {
        customId: 'opos_reenviar_reg_',
        execute: async (interaction) => {
            await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });
            const code = interaction.customId.slice('opos_reenviar_reg_'.length);
            const op = getOposicion(code);
            if (!op || guildDeOposicion(op) !== interaction.guildId) {
                return responderError(interaction, 'Oposición no encontrada.', 'oposición no encontrada');
            }
            if (!(await esGestorOposicion(interaction, op))) {
                return responderError(interaction, 'Solo instructores, superiores o quien solicitó la convocatoria pueden reenviar el registro.', 'no tiene permiso');
            }
            if (op.estado !== 'finalizada') {
                return responderError(interaction, 'Solo se puede reenviar el registro de una convocatoria finalizada.', 'la oposición no está finalizada');
            }
            try {
                const r = await enviarRegistroOposicion(interaction.client, code, op, { forzar: true });
                if (!r.ok) {
                    return responderError(interaction, r.error || 'No se pudo enviar el registro.', 'no se pudo enviar el registro');
                }
                const container = cardTexto(`> ${emoji('emoji_greentick', '✅')} Registro de \`${code}\` enviado a <#${r.canalId}>.`, 0x81c784);
                return interaction.editReply({
                    components: [container],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2,
                    allowedMentions: { parse: [] },
                });
            } catch (e) {
                return responderError(interaction, `No se pudo enviar el registro: ${e && e.message ? e.message : e}`, 'error al enviar el registro');
            }
        },
    },
];
