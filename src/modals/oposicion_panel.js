const { MessageFlagsBitField } = require('discord.js');
const { getOposicion, updateOposicion } = require('../database/oposiciones');
const { guildDeOposicion, rolesDe } = require('../utils/servidores');
const { normalizarOposicion, esGestorOposicion, buildOposicionPanel, cardTexto, adjuntosDeResultado } = require('../utils/oposicionPanel');
const { guardarPdfAdjunto } = require('../utils/oposicionAdjuntos');
const { logAction } = require('../utils/actionLog');

async function errorModal(interaction, texto, motivo = '') {
    if (motivo) logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'gestionar la convocatoria', motivo });
    return interaction.followUp({
        components: [cardTexto(texto)],
        flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
        allowedMentions: { parse: [] },
    });
}

async function editarPanel(interaction, code, op) {
    return interaction.editReply({
        ...buildOposicionPanel(code, op, { puedeGestionar: true }),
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
                const ids = interaction.fields.getStringSelectValues('instructores_add') || [];
                for (const rawId of ids) {
                    const id = String(rawId);
                    let m = interaction.guild && interaction.guild.members && interaction.guild.members.cache
                        ? interaction.guild.members.cache.get(id)
                        : null;
                    if (!m && interaction.guild && interaction.guild.members && typeof interaction.guild.members.fetch === 'function') {
                        try { m = await interaction.guild.members.fetch(id); } catch {}
                    }
                    const user = (m && m.user) || {};
                    agregados.push({
                        id,
                        nombre: (m && m.nickname) || user.globalName || user.username || id,
                    });
                }
            } catch {}
            // Compatibilidad con modales antiguos que usaban selector de usuarios/miembros.
            if (!agregados.length) {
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

            let archivo = null;
            try { archivo = primerValor(interaction.fields.getUploadedFiles('pdf')); } catch {}
            let metaPdf = null;
            let avisoPdf = '';
            if (archivo) {
                try {
                    metaPdf = await guardarPdfAdjunto({ code, attachment: archivo, userId: interaction.user.id });
                } catch (e) {
                    avisoPdf = e && e.message ? e.message : 'No se pudo guardar el PDF.';
                    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'editar el resultado de un opositor', motivo: `no se pudo guardar el PDF: ${avisoPdf}` });
                }
            }

            const actual = getOposicion(code) || op;
            const resultados = { ...(actual.resultados || {}) };
            const previo = resultados[userId] || {};
            const adjuntos = adjuntosDeResultado(previo);
            if (metaPdf) adjuntos.push(metaPdf);
            resultados[userId] = {
                ...previo,
                resultado,
                nota: nota.slice(0, 50),
                observaciones: observaciones.slice(0, 300),
                adjuntos,
                actualizadoPor: interaction.user.id,
                actualizadoEn: new Date().toISOString(),
            };

            const updated = updateOposicion(code, { resultados });
            await editarPanel(interaction, code, updated);
            if (avisoPdf) {
                return interaction.followUp({
                    components: [cardTexto(`La nota se guardó, pero el PDF no se pudo guardar: ${avisoPdf}`)],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }
        },
    },
];
