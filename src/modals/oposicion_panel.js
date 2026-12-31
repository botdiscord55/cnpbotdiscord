const { MessageFlagsBitField } = require('discord.js');
const { getOposicion, updateOposicion } = require('../database/oposiciones');
const { guildDeOposicion, rolesDe } = require('../utils/servidores');
const { normalizarOposicion, esGestorOposicion, buildOposicionPanel, cardTexto, adjuntosDeResultado } = require('../utils/oposicionPanel');
const { guardarArchivoAdjunto } = require('../utils/oposicionAdjuntos');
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
            const leerIds = (nombre) => {
                try { return [...(interaction.fields.getStringSelectValues(nombre) || [])].map(String); } catch { return []; }
            };
            const nombreDeId = async (id) => {
                let m = interaction.guild && interaction.guild.members && interaction.guild.members.cache
                    ? interaction.guild.members.cache.get(id)
                    : null;
                if (!m && interaction.guild && interaction.guild.members && typeof interaction.guild.members.fetch === 'function') {
                    try { m = await interaction.guild.members.fetch(id); } catch {}
                }
                const user = (m && m.user) || {};
                return (m && m.nickname) || user.globalName || user.username || id;
            };

            const addIds = leerIds('instructores_add');
            const quitarIds = new Set(leerIds('instructores_remove'));
            const ausentesIds = leerIds('instructores_ausentes');
            const quitarAusentesIds = new Set(leerIds('instructores_quitar_ausentes'));

            // Compatibilidad con modales antiguos que usaban selector de usuarios/miembros.
            if (!addIds.length) {
                try {
                    const col = interaction.fields.getSelectedMembers('instructores_add');
                    if (col) for (const m of col.values()) addIds.push(String(m.id || (m.user && m.user.id)));
                } catch {}
                if (!addIds.length) {
                    try {
                        const col = interaction.fields.getSelectedUsers('instructores_add');
                        if (col) for (const u of col.values()) addIds.push(String(u.id));
                    } catch {}
                }
            }

            const asistentes = new Map();
            for (const inst of norm.instructoresAsistentes) {
                if (!inst || !inst.id) continue;
                const id = String(inst.id);
                if (quitarIds.has(id)) continue;
                asistentes.set(id, { id, nombre: inst.nombre || id });
            }
            for (const id of addIds) {
                if (!id) continue;
                asistentes.set(id, { id, nombre: await nombreDeId(id) });
            }

            const ausentes = new Map();
            for (const inst of norm.instructoresAusentes) {
                if (!inst || !inst.id) continue;
                const id = String(inst.id);
                if (quitarAusentesIds.has(id) || addIds.includes(id)) continue;
                ausentes.set(id, { id, nombre: inst.nombre || id });
            }
            for (const id of ausentesIds) {
                if (!id || asistentes.has(id)) continue;
                ausentes.set(id, { id, nombre: await nombreDeId(id) });
            }
            for (const id of asistentes.keys()) ausentes.delete(id);

            const updated = updateOposicion(code, {
                instructoresAsistentes: [...asistentes.values()],
                instructoresAusentes: [...ausentes.values()],
            });
            return editarPanel(interaction, code, updated);
        },
    },
    {
        customId: 'modal_opos_add_opos_',
        execute: async (interaction) => {
            await interaction.deferUpdate();
            const code = interaction.customId.slice('modal_opos_add_opos_'.length);
            const op = await cargarOposicionModal(interaction, code);
            if (!op) return;

            const norm = normalizarOposicion(op);
            const seleccionados = [];
            try {
                const col = interaction.fields.getSelectedMembers('opositor_add');
                if (col) for (const m of col.values()) seleccionados.push(m);
            } catch {}
            if (!seleccionados.length) {
                try {
                    const col = interaction.fields.getSelectedUsers('opositor_add');
                    if (col) for (const u of col.values()) seleccionados.push(u);
                } catch {}
            }
            if (!seleccionados.length) return errorModal(interaction, 'No has elegido ninguna persona.');

            const participantes = [...norm.participantes];
            const agregados = [...norm.agregados];
            const yaOpos = new Set();
            for (const p of participantes) {
                if (p && p.id && (!p.tipo || String(p.tipo).toLowerCase() === 'opositor')) yaOpos.add(String(p.id));
            }
            for (const a of agregados) {
                if (a && typeof a === 'object' && a.id) yaOpos.add(String(a.id));
                else if (a) yaOpos.add(String(a));
            }
            for (const r of Object.keys(norm.resultados || {})) yaOpos.add(String(r));

            for (const persona of seleccionados) {
                const id = String(persona.id || (persona.user && persona.user.id) || '');
                if (!id || yaOpos.has(id)) continue;
                const user = persona.user || persona;
                const apodo = persona.nickname || user.globalName || user.username || id;
                agregados.push({ id, nombre: apodo, agregadoPor: interaction.user.id, agregadoEn: new Date().toISOString() });
                participantes.push({
                    id,
                    username: user.username || '',
                    apodo,
                    nombre: apodo,
                    tipo: 'Opositor',
                    agregadoPor: interaction.user.id,
                    agregadoEn: new Date().toISOString(),
                });
                yaOpos.add(id);
            }

            const updated = updateOposicion(code, { participantes, agregados });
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

            let asistenciaLeida = null;
            try {
                const valores = interaction.fields.getStringSelectValues('asistencia') || [];
                if (['asistio', 'no_asistio', 'sin_marcar'].includes(valores[0])) asistenciaLeida = valores[0];
            } catch {}

            let nota = '';
            try { nota = String(interaction.fields.getTextInputValue('nota') || '').trim(); } catch {}
            if (/^\d+([.,]\d+)?$/.test(nota)) nota = nota.replace('.', ',');
            let observaciones = '';
            try { observaciones = String(interaction.fields.getTextInputValue('observaciones') || '').trim(); } catch {}

            const subidos = [];
            const recolectar = (id) => {
                try {
                    const col = interaction.fields.getUploadedFiles(id);
                    if (!col) return;
                    if (typeof col.values === 'function') subidos.push(...[...col.values()].filter(Boolean));
                    else if (typeof col.first === 'function') { const f = col.first(); if (f) subidos.push(f); }
                } catch {}
            };
            recolectar('archivos');
            recolectar('pdf');
            const metas = [];
            const avisos = [];
            for (const archivo of subidos) {
                try {
                    const meta = await guardarArchivoAdjunto({ code, attachment: archivo, userId: interaction.user.id });
                    metas.push(meta);
                } catch (e) {
                    const msg = e && e.message ? e.message : 'No se pudo guardar el archivo.';
                    avisos.push(`${(archivo && archivo.name) || 'archivo'}: ${msg}`);
                    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'editar el resultado de un opositor', motivo: `no se pudo guardar un archivo: ${msg}` });
                }
            }

            const actual = getOposicion(code) || op;
            const resultados = { ...(actual.resultados || {}) };
            const previo = resultados[userId] || {};
            const asistencia = asistenciaLeida === null
                ? (previo.asistencia || null)
                : (asistenciaLeida === 'sin_marcar' ? null : asistenciaLeida);
            const adjuntos = adjuntosDeResultado(previo);
            for (const meta of metas) adjuntos.push(meta);
            resultados[userId] = {
                ...previo,
                asistencia,
                resultado,
                nota: nota.slice(0, 50),
                observaciones: observaciones.slice(0, 300),
                adjuntos,
                actualizadoPor: interaction.user.id,
                actualizadoEn: new Date().toISOString(),
            };

            const updated = updateOposicion(code, { resultados });
            await editarPanel(interaction, code, updated);
            if (avisos.length) {
                return interaction.followUp({
                    components: [cardTexto(`Se guardó la ficha, pero algunos archivos no se pudieron guardar:\n${avisos.map(a => `• ${a}`).join('\n')}`)],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }
        },
    },
];
