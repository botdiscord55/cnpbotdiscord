const {
    MessageFlagsBitField,
    ModalBuilder,
    LabelBuilder,
    UserSelectMenuBuilder,
    StringSelectMenuBuilder,
    AttachmentBuilder,
} = require('discord.js');
const { getOposicion } = require('../database/oposiciones');
const { guildDeOposicion, rolesDe } = require('../utils/servidores');
const { normalizarOposicion, esGestorOposicion, cardTexto, recortar, adjuntosDeOposicion } = require('../utils/oposicionPanel');
const { construirAdjuntos } = require('../utils/oposicionAdjuntos');
const { exportarCSV, enviarRegistroOposicion } = require('../utils/registroOposicion');
const { logAction } = require('../utils/actionLog');

async function responderError(interaction, texto, motivo = '') {
    if (motivo) logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'gestionar la convocatoria', motivo });
    const container = cardTexto(texto);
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

function nombreMiembro(member) {
    if (!member) return '';
    const user = member.user || {};
    return member.nickname || user.globalName || user.username || String(member.id || user.id || '');
}

// Instructores candidatos del gremio (con rol de instructor/alto cargo) que aún no están añadidos.
async function instructoresCandidatos(interaction, op) {
    const norm = normalizarOposicion(op);
    const ya = new Set(norm.instructoresAsistentes.filter(i => i && i.id).map(i => String(i.id)));
    const guild = interaction.guild;
    const porId = new Map();

    const roles = [...new Set([
        ...rolesDe(interaction, 'rolinstructores'),
        ...rolesDe(interaction, 'rolaceptar_plantillas'),
        ...rolesDe(interaction, 'rolsuperioresacademia'),
        ...rolesDe(interaction, 'rolaceptar_oposiciones'),
    ].filter(Boolean))];

    const setRoles = new Set(roles);
    const recoger = (lista) => {
        for (const m of lista) {
            if (!m || !m.id || (m.user && m.user.bot)) continue;
            const tiene = m.roles && m.roles.cache
                ? [...m.roles.cache.keys()].some(r => setRoles.has(r))
                : false;
            if (tiene) porId.set(String(m.id), m);
        }
    };
    const cache = guild && guild.members && guild.members.cache ? guild.members.cache : null;
    let miembros = cache ? [...cache.values()] : [];
    recoger(miembros);
    for (const p of norm.participantes) {
        if (!p || !p.id || p.tipo !== 'Instructor') continue;
        const id = String(p.id);
        if (porId.has(id)) continue;
        const m = cache ? cache.get(id) : null;
        porId.set(id, m || { id, nickname: p.apodo || p.nombre, user: { username: p.username } });
    }

    const hayCandidatosNuevos = () => [...porId.keys()].some(id => !ya.has(id));
    const cacheIncompleta = !!guild && typeof guild.memberCount === 'number' && (!cache || cache.size < guild.memberCount);
    if (!hayCandidatosNuevos() && cacheIncompleta && guild && guild.members && typeof guild.members.fetch === 'function') {
        try {
            // Si el caché aún no tiene a todos, se completa sin bloquear la apertura del modal.
            const todos = await Promise.race([
                guild.members.fetch().catch(() => null),
                new Promise(resolve => setTimeout(() => resolve(null), 1500)),
            ]);
            if (todos) {
                miembros = [...todos.values()];
                recoger(miembros);
            }
        } catch {}
    }

    return [...porId.values()]
        .filter(m => !ya.has(String(m.id)))
        .map(m => ({ id: String(m.id), nombre: nombreMiembro(m) || String(m.id) }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

function opcionesInstructores(lista) {
    return lista.slice(0, 25).map(x => ({
        label: recortar(x.nombre || x.id, 100),
        value: String(x.id),
    }));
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

            const norm = normalizarOposicion(op);
            const actuales = norm.instructoresAsistentes.filter(i => i && i.id);
            const ausentesActuales = norm.instructoresAusentes.filter(i => i && i.id);
            const candidatos = await instructoresCandidatos(interaction, op);
            const yaAusentes = new Set(ausentesActuales.map(i => String(i.id)));
            const paraMarcarAusentes = candidatos.filter(c => !yaAusentes.has(String(c.id)));

            if (!actuales.length && !candidatos.length && !ausentesActuales.length) {
                return responderError(interaction, 'No hay instructores disponibles para añadir, quitar o marcar.');
            }

            const modal = new ModalBuilder()
                .setCustomId(`modal_opos_instructores_${code}`)
                .setTitle('Instructores asistentes');

            if (candidatos.length) {
                const opciones = opcionesInstructores(candidatos);
                modal.addLabelComponents(
                    new LabelBuilder()
                        .setLabel('Añadir instructores que asistieron')
                        .setDescription(candidatos.length > 25
                            ? `Elige hasta 25 (hay ${candidatos.length} candidatos)`
                            : 'Elige los instructores que acudieron')
                        .setStringSelectMenuComponent(
                            new StringSelectMenuBuilder()
                                .setCustomId('instructores_add')
                                .setMinValues(0)
                                .setMaxValues(opciones.length)
                                .setRequired(false)
                                .addOptions(opciones)
                        )
                );
            }

            if (actuales.length) {
                const opciones = opcionesInstructores(actuales);
                modal.addLabelComponents(
                    new LabelBuilder()
                        .setLabel('Quitar de asistentes')
                        .setDescription('Quita a los que ya no quieras como asistentes')
                        .setStringSelectMenuComponent(
                            new StringSelectMenuBuilder()
                                .setCustomId('instructores_remove')
                                .setMinValues(0)
                                .setMaxValues(opciones.length)
                                .setRequired(false)
                                .addOptions(opciones)
                        )
                );
            }

            if (paraMarcarAusentes.length) {
                const opciones = opcionesInstructores(paraMarcarAusentes);
                modal.addLabelComponents(
                    new LabelBuilder()
                        .setLabel('Marcar instructores que NO asistieron')
                        .setDescription('Se guardan como no asistentes')
                        .setStringSelectMenuComponent(
                            new StringSelectMenuBuilder()
                                .setCustomId('instructores_ausentes')
                                .setMinValues(0)
                                .setMaxValues(opciones.length)
                                .setRequired(false)
                                .addOptions(opciones)
                        )
                );
            }

            if (ausentesActuales.length) {
                const opciones = opcionesInstructores(ausentesActuales);
                modal.addLabelComponents(
                    new LabelBuilder()
                        .setLabel('Quitar de no asistieron')
                        .setDescription('Quita la marca de inasistencia')
                        .setStringSelectMenuComponent(
                            new StringSelectMenuBuilder()
                                .setCustomId('instructores_quitar_ausentes')
                                .setMinValues(0)
                                .setMaxValues(opciones.length)
                                .setRequired(false)
                                .addOptions(opciones)
                        )
                );
            }

            try {
                await interaction.showModal(modal);
            } catch (e) {
                console.error('[Oposiciones] No se pudo abrir el modal de instructores:', e && e.message ? e.message : e);
                logAction(interaction, { tipo: 'accion', estado: 'error', nombre: 'gestionar la convocatoria', motivo: 'no se pudo abrir el formulario de instructores' });
                if (!interaction.replied && !interaction.deferred) {
                    return responderError(interaction, 'No se pudo abrir el formulario de instructores. Inténtalo de nuevo.');
                }
            }
        },
    },
    {
        customId: 'opos_add_opos_',
        execute: async (interaction) => {
            const code = interaction.customId.slice('opos_add_opos_'.length);
            const op = await cargarParaGestionar(interaction, code);
            if (!op) return;

            const modal = new ModalBuilder()
                .setCustomId(`modal_opos_add_opos_${code}`)
                .setTitle('Añadir opositores')
                .addLabelComponents(
                    new LabelBuilder()
                        .setLabel('Personas a añadir')
                        .setDescription('Elige hasta 10 personas para la convocatoria')
                        .setUserSelectMenuComponent(
                            new UserSelectMenuBuilder()
                                .setCustomId('opositor_add')
                                .setMinValues(1)
                                .setMaxValues(10)
                                .setRequired(true)
                        )
                );
            try {
                await interaction.showModal(modal);
            } catch (e) {
                console.error('[Oposiciones] No se pudo abrir el modal de añadir opositor:', e && e.message ? e.message : e);
                logAction(interaction, { tipo: 'accion', estado: 'error', nombre: 'gestionar la convocatoria', motivo: 'no se pudo abrir el formulario para añadir opositor' });
                if (!interaction.replied && !interaction.deferred) {
                    return responderError(interaction, 'No se pudo abrir el formulario. Inténtalo de nuevo.');
                }
            }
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
            const adjuntos = adjuntosDeOposicion(op);
            const files = construirAdjuntos(code, adjuntos, 10);
            if (!files.length) {
                return responderError(interaction, 'No hay ningún archivo guardado en esta convocatoria.');
            }
            const container = cardTexto(`Archivos guardados de la convocatoria \`${code}\` (${files.length}).`, 0x81c784);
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
            try {
                const { buffer, nombre } = await exportarCSV(interaction.client, code, op);
                const file = new AttachmentBuilder(buffer, { name: nombre });
                const container = cardTexto(`Excel de \`${code}\` descargado: \`${nombre}\` (hoja de cálculo con asistentes, notas y archivos; se abre en Excel/Sheets).`, 0x81c784);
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
                const container = cardTexto(`Registro de \`${code}\` enviado a <#${r.canalId}>.`, 0x81c784);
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
