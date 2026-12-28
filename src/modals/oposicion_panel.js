const { MessageFlagsBitField } = require('discord.js');
const { getOposicion, updateOposicion } = require('../database/oposiciones');
const { guildDeOposicion, rolesDe } = require('../utils/servidores');
const { normalizarOposicion, esGestorOposicion, buildOposicionPanel, cardTexto, emoji } = require('../utils/oposicionPanel');
const { guardarPdfAdjunto } = require('../utils/oposicionAdjuntos');
const { logAction } = require('../utils/actionLog');

async function errorModal(interaction, texto, motivo = '') {
    if (motivo) logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'gestionar la convocatoria', motivo });
    return interaction.followUp({
        components: [cardTexto(`> ${emoji('emoji_redtick', '⛔')} ${texto}`)],
        flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
        allowedMentions: { parse: [] },
    });
}

async function editarPanel(interaction, code, op) {
    return interaction.editReply({
        components: [buildOposicionPanel(code, op, { puedeGestionar: true })],
        flags: MessageFlagsBitField.Flags.IsComponentsV2,
        allowedMentions: { parse: [] },
    });
}

async function cargarOposicionModal(interaction, code) {
    const op = getOposicion(code);
    if (!op || guildDeOposicion(op) !== interaction.guildId) {
        await errorModal(interaction, 'Oposición no encontrada.', 'oposición no encontrada');
        return null;
    }
    if (!(await esGestorOposicion(interaction, op))) {
        await errorModal(interaction, 'Solo instructores, superiores o quien solicitó la convocatoria pueden editarla.', 'no tiene permiso');
        return null;
    }
    if (op.estado === 'cancelada') {
        await errorModal(interaction, 'La convocatoria está cancelada y no se puede editar.', 'la oposición está cancelada');
        return null;
    }
    return op;
}

function primerValor(coleccion) {
    if (!coleccion) return null;
    if (typeof coleccion.first === 'function') return coleccion.first();
    if (typeof coleccion.values === 'function') return [...coleccion.values()][0] || null;
    return null;
}

module.exports = [
    {
        customId: 'modal_opos_encargado_',
        execute: async (interaction) => {
            await interaction.deferUpdate();
            const code = interaction.customId.slice('modal_opos_encargado_'.length);
            const op = await cargarOposicionModal(interaction, code);
            if (!op) return;

            let persona = null;
            try { persona = primerValor(interaction.fields.getSelectedMembers('encargado')); } catch {}
            if (!persona) {
                try { persona = primerValor(interaction.fields.getSelectedUsers('encargado')); } catch {}
            }
            if (!persona) return errorModal(interaction, 'No has elegido ninguna persona.');

            const member = persona.roles
                ? persona
                : await interaction.guild.members.fetch(persona.id).catch(() => null);
            if (!member) return errorModal(interaction, 'Esa persona no está en el servidor.');

            const claves = ['rolinstructores', 'rolaceptar_plantillas', 'rolsuperioresacademia', 'rolaceptar_oposiciones'];
            const idsPermitidos = claves.flatMap(k => rolesDe(interaction, k));
            const tieneRol = idsPermitidos.some(id => member.roles && member.roles.cache && member.roles.cache.has(id));
            const esDuenio = process.env.duenio_delbot && String(interaction.user.id) === String(process.env.duenio_delbot);
            if (!tieneRol && !esDuenio) {
                return errorModal(interaction, 'Esa persona no tiene rol de instructor ni alto cargo.');
            }

            const user = member.user || member;
            const nombre = member.nickname || user.globalName || user.username || String(member.id);
            const updated = updateOposicion(code, { encargado: { id: String(member.id), nombre } });
            return editarPanel(interaction, code, updated);
        },
    },
    {
        customId: 'modal_opos_instructores_',
        execute: async (interaction) => {
            await interaction.deferUpdate();
            const code = interaction.customId.slice('modal_opos_instructores_'.length);
            const op = await cargarOposicionModal(interaction, code);
            if (!op) return;

            const norm = normalizarOposicion(op);
            const agregados = [];
            try {
                const col = interaction.fields.getSelectedMembers('instructores_add');
                if (col) {
                    for (const m of col.values()) {
                        const user = (m && m.user) || m || {};
                        agregados.push({
                            id: String(m.id || user.id),
                            nombre: (m && m.nickname) || user.globalName || user.username || String(m.id || user.id),
                        });
                    }
                }
            } catch {}
            if (!agregados.length) {
                try {
                    const col = interaction.fields.getSelectedUsers('instructores_add');
                    if (col) {
                        for (const u of col.values()) {
                            agregados.push({
                                id: String(u.id),
                                nombre: u.globalName || u.username || String(u.id),
                            });
                        }
                    }
                } catch {}
            }

            let quitar = [];
            try { quitar = [...(interaction.fields.getStringSelectValues('instructores_remove') || [])]; } catch {}
            const quitSet = new Set(quitar.map(String));

            const porId = new Map();
            for (const inst of norm.instructoresAsistentes) {
                if (!inst || !inst.id) continue;
                const id = String(inst.id);
                if (quitSet.has(id)) continue;
                porId.set(id, { id, nombre: inst.nombre || id });
            }
            for (const inst of agregados) {
                if (!inst.id || quitSet.has(inst.id)) continue;
                if (!porId.has(inst.id)) porId.set(inst.id, inst);
            }

            const updated = updateOposicion(code, { instructoresAsistentes: [...porId.values()] });
            return editarPanel(interaction, code, updated);
        },
    },
    {
        customId: 'modal_opos_pdf_',
        execute: async (interaction) => {
            await interaction.deferUpdate();
            const code = interaction.customId.slice('modal_opos_pdf_'.length);
            const op = await cargarOposicionModal(interaction, code);
            if (!op) return;

            let archivo = null;
            try { archivo = primerValor(interaction.fields.getUploadedFiles('archivo')); } catch {}
            if (!archivo) return errorModal(interaction, 'No has adjuntado ningún PDF.');

            try {
                const meta = await guardarPdfAdjunto({ code, attachment: archivo, userId: interaction.user.id });
                const actual = getOposicion(code) || op;
                const adjuntos = Array.isArray(actual.adjuntos) ? actual.adjuntos : [];
                const updated = updateOposicion(code, { adjuntos: [...adjuntos, meta] });
                return editarPanel(interaction, code, updated);
            } catch (e) {
                return errorModal(interaction, e && e.message ? e.message : 'No se pudo guardar el PDF.');
            }
        },
    },
    {
        customId: 'modal_opos_resultado_',
        execute: async (interaction) => {
            const m = String(interaction.customId).match(/^modal_opos_resultado_(.+)_(\d{15,21})$/);
            if (!m) return interaction.deferUpdate();
            const code = m[1].toUpperCase();
            const userId = m[2];

            await interaction.deferUpdate();
            const op = await cargarOposicionModal(interaction, code);
            if (!op) return;

            let resultado = 'pendiente';
            try {
                const valores = interaction.fields.getStringSelectValues('resultado') || [];
                if (['pendiente', 'aprobado', 'suspendido'].includes(valores[0])) resultado = valores[0];
            } catch {}

            let nota = '';
            try { nota = String(interaction.fields.getTextInputValue('nota') || '').trim(); } catch {}
            let observaciones = '';
            try { observaciones = String(interaction.fields.getTextInputValue('observaciones') || '').trim(); } catch {}

            const actual = getOposicion(code) || op;
            const resultados = { ...(actual.resultados || {}) };
            resultados[userId] = {
                ...(resultados[userId] || {}),
                resultado,
                nota: nota.slice(0, 50),
                observaciones: observaciones.slice(0, 300),
                actualizadoPor: interaction.user.id,
                actualizadoEn: new Date().toISOString(),
            };

            const updated = updateOposicion(code, { resultados });
            return editarPanel(interaction, code, updated);
        },
    },
];
