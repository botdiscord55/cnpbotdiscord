const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    MessageFlagsBitField,
    AttachmentBuilder,
} = require('discord.js');
const { updateOposicion } = require('../database/oposiciones');
const { envGuild, guildDeOposicion } = require('./servidores');
const { ESTADO_LABELS, normalizarOposicion, listaOpositores, recortar, adjuntosDeOposicion } = require('./oposicionPanel');
const { construirAdjuntos } = require('./oposicionAdjuntos');
const { formatearFechaHoraMadrid } = require('./tiempoMadrid');

const CANAL_REGISTRO_OPOSICIONES = '1360906841017680063';

function canalRegistroId(ctx) {
    return envGuild(ctx, 'canalregistro_oposiciones') || CANAL_REGISTRO_OPOSICIONES;
}

function campoCSV(valor) {
    const s = valor === null || valor === undefined ? '' : String(valor);
    if (/[";\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
}

function resultadoLegible(resultado) {
    if (resultado === 'aprobado') return 'Aprobado';
    if (resultado === 'suspendido') return 'Suspendido';
    return 'Sin resultado';
}

async function resolverNombres(client, guildId, opRaw) {
    const op = normalizarOposicion(opRaw);
    const ids = new Set();
    if (op.userId) ids.add(String(op.userId));
    if (op.encargado && op.encargado.id) ids.add(String(op.encargado.id));
    for (const inst of op.instructoresAsistentes) if (inst && inst.id) ids.add(String(inst.id));
    for (const p of op.participantes) if (p && p.id) ids.add(String(p.id));
    for (const id of op.unidos) if (id) ids.add(String(id));
    for (const a of op.agregados) {
        if (a && typeof a === 'object' && a.id) ids.add(String(a.id));
        else if (typeof a === 'string' || typeof a === 'number') ids.add(String(a));
    }
    for (const id of Object.keys(op.resultados)) ids.add(String(id));

    const guild = client && client.guilds && client.guilds.cache ? client.guilds.cache.get(guildId) : null;
    const nombres = {};
    for (const id of ids) {
        const member = guild && guild.members && guild.members.cache ? guild.members.cache.get(id) : null;
        if (member) {
            nombres[id] = member.nickname || (member.user && (member.user.globalName || member.user.username)) || id;
            continue;
        }
        let user = client && client.users && client.users.cache ? client.users.cache.get(id) : null;
        if (!user && client && client.users && typeof client.users.fetch === 'function') {
            try { user = await client.users.fetch(id); } catch {}
        }
        if (user) nombres[id] = user.globalName || user.username || id;
    }
    return nombres;
}

function construirCSV(opRaw, nombres = {}) {
    const op = normalizarOposicion(opRaw);
    const opositores = listaOpositores(op);
    const porId = new Map(opositores.map(o => [o.id, o]));
    const personas = new Map();

    const asegurar = (id) => {
        const key = String(id || '');
        if (!personas.has(key)) {
            const o = porId.get(key);
            personas.set(key, {
                id: key,
                nombre: nombres[key] || (o && o.nombre) || '',
                username: (o && o.username) || '',
                tipos: new Set(),
                seUnio: op.unidos.some(x => String(x) === key),
                resultado: '',
                nota: '',
                observaciones: '',
                pdf: '',
            });
        }
        return personas.get(key);
    };

    for (const p of op.participantes) {
        if (!p || !p.id) continue;
        const row = asegurar(p.id);
        const nombre = p.apodo || p.nombre || p.username || nombres[String(p.id)];
        if (nombre && (!row.nombre || row.nombre === row.id)) row.nombre = nombre;
        if (p.username && !row.username) row.username = p.username;
        if (p.tipo) row.tipos.add(String(p.tipo));
        else if (p.agregadoPor) row.tipos.add('Opositor');
    }
    if (op.encargado && op.encargado.id) {
        const row = asegurar(op.encargado.id);
        row.tipos.add('Encargado');
        if (op.encargado.nombre) row.nombre = op.encargado.nombre;
    }
    for (const inst of op.instructoresAsistentes) {
        if (!inst || !inst.id) continue;
        const row = asegurar(inst.id);
        row.tipos.add('Instructor');
        if (inst.nombre) row.nombre = inst.nombre;
    }
    for (const id of op.unidos) {
        const row = asegurar(id);
        if (!row.tipos.size) row.tipos.add('Opositor');
    }
    for (const a of op.agregados) {
        if (!a) continue;
        if (typeof a === 'object') {
            if (!a.id) continue;
            const row = asegurar(a.id);
            row.tipos.add('Opositor');
            const nombre = a.nombre || a.apodo || nombres[String(a.id)];
            if (nombre && (!row.nombre || row.nombre === row.id)) row.nombre = nombre;
        } else {
            const row = asegurar(a);
            row.tipos.add('Opositor');
        }
    }
    for (const o of opositores) {
        const row = asegurar(o.id);
        row.tipos.add('Opositor');
        row.resultado = o.resultado;
        row.nota = o.nota;
        row.observaciones = o.observaciones;
        row.pdf = (o.adjuntos || []).map(a => a.nombre || a.archivo || 'PDF').join(' | ');
        if ((!row.nombre || row.nombre === row.id) && o.nombre) row.nombre = o.nombre;
        if (o.username && !row.username) row.username = o.username;
    }

    const encargado = op.encargado && op.encargado.id
        ? `${op.encargado.nombre || nombres[String(op.encargado.id)] || ''} (${op.encargado.id})`.trim()
        : '';
    const instructores = op.instructoresAsistentes
        .map(i => `${i.nombre || nombres[String(i.id)] || ''} (${i.id})`.trim())
        .join(' | ');
    const solicitante = [nombres[String(op.userId)] || '', op.userId ? `(${op.userId})` : ''].join(' ').trim();

    const cabecera = [
        'Codigo', 'Estado', 'Fecha', 'Hora', 'Iniciada', 'Finalizada',
        'Solicitante', 'AceptadaPor', 'Encargado', 'Instructores asistentes',
        'Tipo', 'Usuario', 'Usuario ID', 'Se unio', 'Resultado', 'Nota', 'Observaciones', 'PDF',
    ];
    const lineas = [cabecera.join(';')];
    const filas = [...personas.values()];
    if (!filas.length) {
        filas.push({ id: '', nombre: '', username: '', tipos: new Set(), seUnio: false, resultado: '', nota: '', observaciones: '', pdf: '' });
    }

    for (const row of filas) {
        const esOpositor = row.tipos.has('Opositor');
        const valores = [
            op.code || '',
            ESTADO_LABELS[op.estado] || op.estado || '',
            op.fecha || '',
            op.hora || '',
            op.fechaInicio ? formatearFechaHoraMadrid(op.fechaInicio) : '',
            op.fechaFin ? formatearFechaHoraMadrid(op.fechaFin) : '',
            solicitante,
            op.aceptadoPorTag || '',
            encargado,
            instructores,
            [...row.tipos].join(' / '),
            row.nombre || row.username || '',
            row.id || '',
            esOpositor ? (row.seUnio ? 'Sí' : 'No') : '',
            esOpositor ? resultadoLegible(row.resultado || 'pendiente') : '',
            esOpositor ? row.nota || '' : '',
            esOpositor ? row.observaciones || '' : '',
            esOpositor ? row.pdf || '' : '',
        ];
        lineas.push(valores.map(campoCSV).join(';'));
    }

    return '\uFEFF' + lineas.join('\r\n') + '\r\n';
}

function buildResumenRegistro(opRaw, nombres = {}) {
    const op = normalizarOposicion(opRaw);
    const code = op.code || '';
    const opositores = listaOpositores(op);
    const aprobados = opositores.filter(o => o.resultado === 'aprobado').length;
    const suspendidos = opositores.filter(o => o.resultado === 'suspendido').length;
    const pendientes = opositores.length - aprobados - suspendidos;

    const lineas = [];
    lineas.push(`> **Fecha:** ${op.fecha || '—'} · **Hora:** ${op.hora || '—'}`);
    if (op.userId) lineas.push(`> **Solicitante:** <@${op.userId}>`);
    if (op.aceptadoPorTag) lineas.push(`> **Aceptada por:** ${op.aceptadoPorTag}`);
    const enc = op.encargado && op.encargado.id ? op.encargado : null;
    lineas.push(`> **A cargo:** ${enc ? `<@${enc.id}>${enc.nombre ? ` (${enc.nombre})` : ''}` : 'sin asignar'}`);
    if (op.fechaInicio) lineas.push(`> **Iniciada:** ${formatearFechaHoraMadrid(op.fechaInicio)}`);
    if (op.fechaFin) lineas.push(`> **Finalizada:** ${formatearFechaHoraMadrid(op.fechaFin)}`);
    if (op.motivoFinalizacion) lineas.push(`> **Motivo de cierre:** ${op.motivoFinalizacion}`);
    if (op.instructoresAsistentes.length) {
        const inst = op.instructoresAsistentes.map(i => `<@${i.id}>`).join(', ');
        lineas.push(`> **Instructores asistentes (${op.instructoresAsistentes.length}):** ${inst}`);
    } else {
        lineas.push('> **Instructores asistentes:** ninguno anotado');
    }
    lineas.push(`> **Opositores:** ${opositores.length} · Aprobados: ${aprobados} · Suspendidos: ${suspendidos} · Sin resultado: ${pendientes}`);

    const visibles = opositores.slice(0, 20);
    for (const o of visibles) {
        const nota = o.nota ? ` · Nota: ${recortar(o.nota, 30)}` : '';
        const obs = o.observaciones ? ` · ${recortar(o.observaciones, 60)}` : '';
        const pdf = o.adjuntos && o.adjuntos.length
            ? ` · PDF: ${recortar(o.adjuntos.map(a => a.nombre || 'PDF').join(', '), 60)}`
            : '';
        lineas.push(`> • <@${o.id}> — ${resultadoLegible(o.resultado)}${nota}${obs}${pdf}`);
    }
    if (opositores.length > visibles.length) {
        lineas.push(`> … y ${opositores.length - visibles.length} más (en el CSV).`);
    }
    const pdfs = adjuntosDeOposicion(op);
    if (pdfs.length) {
        lineas.push(`> **PDFs:** ${recortar(pdfs.map(a => a.nombre || 'PDF').join(', '), 300)}`);
    }
    lineas.push('> **Datos completos:** en el archivo CSV adjunto (se abre con Excel).');

    return new ContainerBuilder()
        .setAccentColor(0x2b2d31)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`### REGISTRO DE OPOSICIÓN · ${code}`)
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
        )
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(lineas.join('\n')));
}

async function exportarCSV(client, code, opRaw) {
    const op = normalizarOposicion(opRaw);
    const guildId = guildDeOposicion(op);
    const nombres = await resolverNombres(client, guildId, op);
    const csv = construirCSV(op, nombres);
    return {
        buffer: Buffer.from(csv, 'utf8'),
        nombre: `registro_${code}.csv`,
    };
}

async function enviarRegistroOposicion(client, code, opRaw, { guildId, forzar = false } = {}) {
    const op = normalizarOposicion(opRaw);
    const codigo = code || op.code;
    if (!codigo) return { ok: false, error: 'Falta el código de la oposición.' };
    if (!forzar && op.registroEnviado) return { ok: true, omitido: true };

    const ctx = { guildId: guildId || guildDeOposicion(op) };
    const canalId = canalRegistroId(ctx);

    let canal = null;
    try {
        canal = await client.channels.fetch(canalId);
        if (!canal) throw new Error('canal no encontrado');
    } catch (e) {
        console.error(`[Oposiciones] No se pudo abrir el canal de registros ${canalId}: ${e && e.message ? e.message : e}`);
        return { ok: false, error: 'No se pudo acceder al canal de registros.' };
    }

    const nombres = await resolverNombres(client, ctx.guildId, op);
    const csv = construirCSV(op, nombres);
    const resumen = buildResumenRegistro(op, nombres);
    const archivoCsv = new AttachmentBuilder(Buffer.from(csv, 'utf8'), { name: `registro_${codigo}.csv` });
    const adjuntosPdf = construirAdjuntos(codigo, adjuntosDeOposicion(op), 9);

    let msg = null;
    try {
        msg = await canal.send({
            components: [resumen],
            files: [archivoCsv, ...adjuntosPdf],
            flags: MessageFlagsBitField.Flags.IsComponentsV2,
            allowedMentions: { parse: [] },
        });
    } catch (e1) {
        try {
            const csvSolo = new AttachmentBuilder(Buffer.from(csv, 'utf8'), { name: `registro_${codigo}.csv` });
            msg = await canal.send({
                components: [resumen],
                files: [csvSolo],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });
        } catch (e2) {
            console.error(`[Oposiciones] No se pudo enviar el registro de ${codigo}: ${e2 && e2.message ? e2.message : e2}`);
            return { ok: false, error: 'No se pudo enviar el registro al canal de registros.' };
        }
    }

    updateOposicion(codigo, {
        registroEnviado: true,
        registroFecha: new Date().toISOString(),
        registroCanalId: canalId,
        registroMsgId: msg.id,
    });

    return { ok: true, msgId: msg.id, canalId };
}

module.exports = {
    CANAL_REGISTRO_OPOSICIONES,
    canalRegistroId,
    construirCSV,
    buildResumenRegistro,
    exportarCSV,
    enviarRegistroOposicion,
    resolverNombres,
};
