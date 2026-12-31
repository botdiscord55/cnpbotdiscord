const {
    MessageFlagsBitField,
    ModalBuilder,
    LabelBuilder,
    StringSelectMenuBuilder,
    TextInputBuilder,
    TextInputStyle,
    FileUploadBuilder,
} = require('discord.js');
const { getOposicion } = require('../database/oposiciones');
const { guildDeOposicion } = require('../utils/servidores');
const { normalizarOposicion, listaOpositores, esGestorOposicion, cardTexto, recortar, buildOpositorCard } = require('../utils/oposicionPanel');
const { construirAdjuntos } = require('../utils/oposicionAdjuntos');
const { logAction } = require('../utils/actionLog');

function errorFicha(interaction, texto) {
    return interaction.reply({
        components: [cardTexto(texto)],
        flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
        allowedMentions: { parse: [] },
    });
}

function opcionesResultado(actual) {
    const base = [
        { label: 'Sin resultado', value: 'pendiente' },
        { label: 'Aprobado', value: 'aprobado' },
        { label: 'Suspendido', value: 'suspendido' },
    ];
    return base.map(o => ({ ...o, default: o.value === actual }));
}

module.exports = [
    {
        customId: 'opos_res_sel_',
        execute: async (interaction) => {
            const code = interaction.customId.slice('opos_res_sel_'.length);
            const op = getOposicion(code);
            if (!op || guildDeOposicion(op) !== interaction.guildId) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'editar el resultado de un opositor', motivo: 'oposición no encontrada' });
                return interaction.reply({
                    components: [cardTexto(`Oposición no encontrada.`)],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }
            if (!(await esGestorOposicion(interaction, op))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'editar el resultado de un opositor', motivo: 'no tiene permiso' });
                return interaction.reply({
                    components: [cardTexto(`Solo instructores, superiores o quien solicitó la convocatoria pueden editar asistencia y resultados.`)],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }
            if (op.estado === 'cancelada') {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'editar el resultado de un opositor', motivo: 'la oposición está cancelada' });
                return interaction.reply({
                    components: [cardTexto(`La convocatoria está cancelada y no se puede editar.`)],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }

            const userId = String((interaction.values && interaction.values[0]) || '');
            const opositores = listaOpositores(op);
            const opositor = opositores.find(o => o.id === userId);
            if (!opositor) {
                return interaction.reply({
                    components: [cardTexto(`Ese usuario no está en la lista de opositores de la convocatoria.`)],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }

            const actual = normalizarOposicion(op).resultados[userId] || {};
            const actualResultado = actual.resultado || 'pendiente';
            const actualAsistencia = actual.asistencia === 'asistio' || actual.asistencia === 'no_asistio'
                ? actual.asistencia
                : 'sin_marcar';

            const notaInput = new TextInputBuilder()
                .setCustomId('nota')
                .setStyle(TextInputStyle.Short)
                .setRequired(false)
                .setMaxLength(50)
                .setPlaceholder('Ej.: 7,5 o Apto');
            if (actual.nota) notaInput.setValue(String(actual.nota).slice(0, 50));

            const observacionesInput = new TextInputBuilder()
                .setCustomId('observaciones')
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(false)
                .setMaxLength(300)
                .setPlaceholder('Algo que quieras anotar sobre esta persona');
            if (actual.observaciones) observacionesInput.setValue(String(actual.observaciones).slice(0, 300));

            const modal = new ModalBuilder()
                .setCustomId(`modal_opos_resultado_${code}_${userId}`)
                .setTitle(recortar(`Resultado de ${opositor.nombre || userId}`, 45))
                .addLabelComponents(
                    new LabelBuilder()
                        .setLabel('Asistencia')
                        .setDescription('Marca si asistió a la convocatoria')
                        .setStringSelectMenuComponent(
                            new StringSelectMenuBuilder()
                                .setCustomId('asistencia')
                                .setRequired(true)
                                .addOptions([
                                    { label: 'Asistió', value: 'asistio', default: actualAsistencia === 'asistio' },
                                    { label: 'No asistió', value: 'no_asistio', default: actualAsistencia === 'no_asistio' },
                                    { label: 'Sin marcar', value: 'sin_marcar', default: actualAsistencia === 'sin_marcar' },
                                ])
                        ),
                    new LabelBuilder()
                        .setLabel('Resultado')
                        .setDescription('Marca cómo le fue al opositor')
                        .setStringSelectMenuComponent(
                            new StringSelectMenuBuilder()
                                .setCustomId('resultado')
                                .setRequired(true)
                                .addOptions(opcionesResultado(actualResultado))
                        ),
                    new LabelBuilder()
                        .setLabel('Nota (opcional)')
                        .setTextInputComponent(notaInput),
                    new LabelBuilder()
                        .setLabel('Observaciones (opcional)')
                        .setTextInputComponent(observacionesInput),
                    new LabelBuilder()
                        .setLabel('Archivos (opcional)')
                        .setDescription('PDF u otros archivos (no .zip/.rar/.7z ni ejecutables)')
                        .setFileUploadComponent(
                            new FileUploadBuilder()
                                .setCustomId('archivos')
                                .setMinValues(0)
                                .setMaxValues(5)
                                .setRequired(false)
                        )
                );

            try {
                await interaction.showModal(modal);
            } catch (e) {
                console.error('[Oposiciones] No se pudo abrir el modal de resultado:', e && e.message ? e.message : e);
                logAction(interaction, { tipo: 'accion', estado: 'error', nombre: 'editar el resultado de un opositor', motivo: 'no se pudo abrir el formulario' });
                if (!interaction.replied && !interaction.deferred) {
                    return interaction.reply({
                        components: [cardTexto('No se pudo abrir el formulario de resultado. Inténtalo de nuevo.')],
                        flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                        allowedMentions: { parse: [] },
                    });
                }
            }
        },
    },
    {
        customId: 'opos_ver_sel_',
        execute: async (interaction) => {
            const code = interaction.customId.slice('opos_ver_sel_'.length);
            const op = getOposicion(code);
            if (!op || guildDeOposicion(op) !== interaction.guildId) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'ver la ficha de un opositor', motivo: 'oposición no encontrada' });
                return errorFicha(interaction, 'Oposición no encontrada.');
            }
            if (!(await esGestorOposicion(interaction, op))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'ver la ficha de un opositor', motivo: 'no tiene permiso' });
                return errorFicha(interaction, 'Solo instructores, superiores o quien solicitó la convocatoria pueden ver las fichas.');
            }
            const userId = String((interaction.values && interaction.values[0]) || '');
            const opositor = listaOpositores(op).find(o => o.id === userId);
            if (!opositor) return errorFicha(interaction, 'Ese usuario no está en la lista de opositores de la convocatoria.');
            const files = construirAdjuntos(code, opositor.adjuntos, 5);
            return interaction.reply({
                embeds: [buildOpositorCard(code, opositor)],
                files,
                flags: MessageFlagsBitField.Flags.Ephemeral,
                allowedMentions: { parse: [] },
            });
        },
    },
];
