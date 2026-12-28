const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
} = require('discord.js');
const { fechaHora } = require('./fechaHora');
const { lineaReconocimiento } = require('./reconocimiento');

const EMOJI_MAP = {
    bien: `<:${process.env.emoji_greentick}>`,
    dudoso: `<:${process.env.emoji_greytick}>`,
    mal: `<:${process.env.emoji_redtick}>`,
};

// Tarjeta de una plantilla con Components V2 (container), con la fecha al final.
// footerText = línea extra antes de la fecha (por ejemplo «Reclamada por ...»), motivo = razón del instructor.
function buildPlantillaCard(plantilla, { footerText = null, motivo = null, color = 0x2b2d31 } = {}) {
    const evaluacion = plantilla.evaluacion || {};
    const razones = evaluacion.razones || {};

    const container = new ContainerBuilder()
        .setAccentColor(color)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('### SOLICITUD DE INGRESO - ACADEMIA DE POLICÍA')
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `<:${process.env.emoji_ciudadano}> **Info. OOC de** <@${plantilla.userId}> (ID: \`${plantilla.userId}\`)`
            )
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '**Ficha de Identificación General**\n' +
                `> ***Nombre Completo:*** ${plantilla.nombre}\n` +
                `> ***Número de DNI:*** ${plantilla.dni}\n` +
                `> ***Edad OOC:*** ${plantilla.edad}`
            )
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '**Evaluación de Conocimientos Teóricos**\n' +
                `> ${EMOJI_MAP[evaluacion.pg] || ''} ***Concepto de PG:*** ${plantilla.pg}${razones.pg ? `\n> -# ${razones.pg}` : ''}\n` +
                `> ${EMOJI_MAP[evaluacion.mg] || ''} ***Concepto de MG:*** ${plantilla.mg}${razones.mg ? `\n> -# ${razones.mg}` : ''}\n` +
                `> ${EMOJI_MAP[evaluacion.bd] || ''} ***Concepto de BD:*** ${plantilla.bd}${razones.bd ? `\n> -# ${razones.bd}` : ''}\n` +
                `> ${EMOJI_MAP[evaluacion.vdm] || ''} ***Concepto de VDM:*** ${plantilla.vdm}${razones.vdm ? `\n> -# ${razones.vdm}` : ''}`
            )
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '**Estatus de Trámites y Permisos**\n' +
                `> ${plantilla.licConducir === 'Sí' ? `<:${process.env.emoji_greentick}>` : `<:${process.env.emoji_redtick}>`} ***Licencia de Conducir:*** ${plantilla.licConducir}\n` +
                `> ${plantilla.licArmas === 'Sí' ? `<:${process.env.emoji_greentick}>` : `<:${process.env.emoji_redtick}>`} ***Licencia de Armas:*** ${plantilla.licArmas}\n` +
                `> ${plantilla.multas === 'Sí' ? `<:${process.env.emoji_yellowtick}>` : `<:${process.env.emoji_greentick}>`} ***Multas/Antecedentes:*** ${plantilla.multas}`
            )
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
        );

    if (evaluacion.razon_general) {
        container
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`**Razón de la evaluación:**\n${evaluacion.razon_general}`)
            )
            .addSeparatorComponents(
                new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
            );
    }

    if (motivo) {
        container
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`**Razón del instructor:**\n${motivo}`)
            )
            .addSeparatorComponents(
                new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
            );
    }

    if (footerText) {
        container.addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`*${footerText}*`)
        );
    }

    container
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`-# ${fechaHora()}`)
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`-# ID de la solicitud: \`${plantilla.id}\``)
        );

    const reconocimiento = lineaReconocimiento(plantilla);
    if (reconocimiento) {
        container.addTextDisplayComponents(
            new TextDisplayBuilder().setContent(reconocimiento)
        );
    }

    return container;
}

module.exports = { buildPlantillaCard };
