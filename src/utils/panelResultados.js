const path = require('path');
const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    MessageFlagsBitField,
} = require('discord.js');
const { getAllPlantillas } = require('../database/plantillas');
const { createStore } = require('../database/jsonStore');
const { envGuild } = require('./servidores');

const store = createStore(path.join(__dirname, '..', 'database', 'panelResultados.json'), { crearSiFalta: true });

function contarPlantillas() {
    const reales = getAllPlantillas().filter(p => p.test !== true);
    const counts = { aceptada: 0, denegada: 0, retirada: 0, tramite: 0 };
    for (const p of reales) {
        if (p.estado === 'aceptada') counts.aceptada++;
        else if (p.estado === 'denegada') counts.denegada++;
        else if (p.estado === 'retirada') counts.retirada++;
        else if (p.estado === 'pendiente' || p.estado === 'reclamada') counts.tramite++;
    }
    return { total: reales.length, counts };
}

function buildPanel({ total, counts }) {
    const G = `<:${process.env.emoji_greentick}>`;
    const R = `<:${process.env.emoji_redtick}>`;
    const GY = `<:${process.env.emoji_greytick}>`;
    const Y = `<:${process.env.emoji_yellowtick}>`;

    return new ContainerBuilder()
        .setAccentColor(0x5865f2)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('## RESUMEN DE PLANTILLAS')
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `> ${G} **Aceptadas:** ${counts.aceptada}\n` +
                `> ${R} **Denegadas:** ${counts.denegada}\n` +
                `> ${GY} **Retiradas:** ${counts.retirada}\n` +
                `> ${Y} **En trámite:** ${counts.tramite}\n` +
                `**Total:** ${total}`
            )
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '-# Búsqueda con Ctrl+F: `ACE-` aceptadas · `DEN-` denegadas · `RET-` retiradas\n' +
                '-# Panel automático · no incluye plantillas de prueba'
            )
        );
}

// Crea o edita el panel fijado en el canal de resultados del servidor del contexto.
async function actualizarPanel(client, ctx) {
    try {
        if (!client) return;
        const canalId = envGuild(ctx, 'canalresultados_plantillasenviadas');
        if (!canalId) return;
        const canal = await client.channels.fetch(canalId).catch(() => null);
        if (!canal) return;

        const stats = contarPlantillas();
        const container = buildPanel(stats);
        const datos = store.leer() || {};
        const guardado = datos[String(canalId)];
        let msg = null;

        if (guardado && guardado.messageId) {
            msg = await canal.messages.fetch(guardado.messageId).catch(() => null);
        }

        if (msg) {
            await msg.edit({
                components: [container],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });
            return;
        }

        const enviado = await canal.send({
            components: [container],
            flags: MessageFlagsBitField.Flags.IsComponentsV2,
            allowedMentions: { parse: [] },
        });
        if (!enviado || !enviado.id) return;
        store.escribir({ ...datos, [String(canalId)]: { messageId: String(enviado.id) } });
        if (enviado.pin) await enviado.pin().catch(() => {});
    } catch (e) {
        console.error('[Panel] No se pudo actualizar el resumen de plantillas:', e.message || e);
    }
}

module.exports = { contarPlantillas, buildPanel, actualizarPanel };
