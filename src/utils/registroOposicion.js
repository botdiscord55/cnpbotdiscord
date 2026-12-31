const {
    EmbedBuilder,
    AttachmentBuilder,
} = require('discord.js');
const { updateOposicion } = require('../database/oposiciones');
const { envGuild, guildDeOposicion } = require('./servidores');
const { ESTADO_LABELS, normalizarOposicion, listaOpositores, textoAsistencia, recortar, adjuntosDeOposicion } = require('./oposicionPanel');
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
    for (const inst of op.instructoresAusentes) if (inst && inst.id) ids.add(String(inst.id));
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

function textoAsistenciaCSV(valor) {
    if (valor === 'asistio') return 'Asistió';
    if (valor === 'no_asistio') return 'No asistió';
    return 'Sin marcar';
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
                asistencia: '',
                archivos: '',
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
        row.asistencia = 'Asistió';
        if (inst.nombre) row.nombre = inst.nombre;
    }
    for (const inst of op.instructoresAusentes) {
        if (!inst || !inst.id) continue;
        const row = asegurar(inst.id);
        row.tipos.add('Instructor');
        row.asistencia = 'No asistió';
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
        row.asistencia = o.asistencia || null;
        row.archivos = (o.adjuntos || []).map(a => a.nombre || a.archivo || 'archivo').join(' | ');
        if ((!row.nombre || row.nombre === row.id) && o.nombre) row.nombre = o.nombre;
        if (o.username && !row.username) row.username = o.username;
    }

    const encargado = op.encargado && op.encargado.id
        ? `${op.encargado.nombre || nombres[String(op.encargado.id)] || ''} (${op.encargado.id})`.trim()
        : '';
    const instructores = op.instructoresAsistentes
        .map(i => `${i.nombre || nombres[String(i.id)] || ''} (${i.id})`.trim())
        .join(' | ');
    const instructoresAusentes = op.instructoresAusentes
        .map(i => `${i.nombre || nombres[String(i.id)] || ''} (${i.id})`.trim())
        .join(' | ');
    const solicitante = [nombres[String(op.userId)] || '', op.userId ? `(${op.userId})` : ''].join(' ').trim();

    const cabecera = [
        'Codigo', 'Estado', 'Fecha', 'Hora', 'Iniciada', 'Finalizada',
        'Solicitante', 'AceptadaPor', 'Encargado', 'Instructores asistentes', 'Instructores ausentes',
        'Tipo', 'Usuario', 'Usuario ID', 'Asistencia', 'Se unio', 'Resultado', 'Nota', 'Observaciones', 'Archivos',
    ];
    const lineas = [cabecera.join(';')];
    const filas = [...personas.values()];
    if (!filas.length) {
        filas.push({ id: '', nombre: '', username: '', tipos: new Set(), seUnio: false, resultado: '', nota: '', observaciones: '', asistencia: '', archivos: '' });
    }

    for (const row of filas) {
        const esOpositor = row.tipos.has('Opositor');
        const esInstructor = row.tipos.has('Instructor');
        const asistencia = esOpositor
            ? textoAsistenciaCSV(row.asistencia)
            : (esInstructor ? (row.asistencia || 'Sin marcar') : '');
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
            instructoresAusentes,
            [...row.tipos].join(' / '),
            row.nombre || row.username || '',
            row.id || '',
            asistencia,
            esOpositor ? (row.seUnio ? 'Sí' : 'No') : '',
            esOpositor ? resultadoLegible(row.resultado || 'pendiente') : '',
            esOpositor ? row.nota || '' : '',
            esOpositor ? row.observaciones || '' : '',
            esOpositor ? row.archivos || '' : '',
        ];
        lineas.push(valores.map(campoCSV).join(';'));
    }

    return '\uFEFF' + lineas.join('\r\n') + '\r\n';
}

function buildResumenRegistro(opRaw, nombres = {}) {
    const op = normalizarOposicion(opRaw);
    const code = op.code || '';
    const opositores = listaOpositores(op);
    const instructores = op.instructoresAsistentes.filter(i => i && i.id);
    const aprobados = opositores.filter(o => o.resultado === 'aprobado').length;
    const suspendidos = opositores.filter(o => o.resultado === 'suspendido').length;
    const pendientes = opositores.length - aprobados - suspendidos;

    const nombreDe = (id, alternativo) => {
        const n = nombres[String(id)] || alternativo;
        return n && String(n).trim() ? String(n).trim() : String(id);
    };

    const lineas = [];
    lineas.push(`**Fecha:** ${op.fecha || '—'}`);
    lineas.push(`**Hora:** ${op.hora || '—'}`);
    if (op.fechaInicio) lineas.push(`**Iniciada:** ${formatearFechaHoraMadrid(op.fechaInicio)}`);
    if (op.fechaFin) lineas.push(`**Finalizada:** ${formatearFechaHoraMadrid(op.fechaFin)}`);
    if (op.motivoFinalizacion) lineas.push(`**Motivo de cierre:** ${op.motivoFinalizacion}`);
    lineas.push('');

    if (op.userId) lineas.push(`**Solicitante:** <@${op.userId}> (ID: ${op.userId})`);
    const enc = op.encargado && op.encargado.id ? op.encargado : null;
    lineas.push(`**A cargo:** ${enc ? `<@${enc.id}> (ID: ${enc.id})` : 'sin asignar'}`);
    lineas.push('');

    lineas.push('**Instructores a cargo:**');
    if (instructores.length) {
        for (const i of instructores.slice(0, 30)) {
            lineas.push(`${i.id} (${nombreDe(i.id, i.nombre)}) — Asistió`);
        }
        if (instructores.length > 30) {
            lineas.push(`… y ${instructores.length - 30} más (en el Excel).`);
        }
    } else {
        lineas.push('Ninguno anotado como asistente');
    }
    const ausentes = op.instructoresAusentes.filter(i => i && i.id);
    if (ausentes.length) {
        lineas.push('**Instructores que no asistieron:**');
        for (const i of ausentes.slice(0, 30)) {
            lineas.push(`${i.id} (${nombreDe(i.id, i.nombre)})`);
        }
    }
    lineas.push('');

    lineas.push('**Opositores:**');
    if (opositores.length) {
        for (const o of opositores.slice(0, 30)) {
            const partes = [textoAsistencia(o.asistencia), resultadoLegible(o.resultado)];
            if (o.nota) partes.push(`Nota: ${recortar(o.nota, 30)}`);
            if (o.observaciones) partes.push(recortar(o.observaciones, 60));
            if (o.adjuntos && o.adjuntos.length) {
                partes.push(`Archivos: ${recortar(o.adjuntos.map(a => a.nombre || 'archivo').join(', '), 60)}`);
            }
            lineas.push(`${o.id} (${nombreDe(o.id, o.nombre || o.username)}) — ${partes.join('; ')}`);
        }
        if (opositores.length > 30) {
            lineas.push(`… y ${opositores.length - 30} más (en el Excel).`);
        }
        lineas.push(`Aprobados: ${aprobados}, Suspendidos: ${suspendidos}, Sin resultado: ${pendientes}`);
    } else {
        lineas.push('Ninguno');
    }
    lineas.push('');

    const pdfs = adjuntosDeOposicion(op);
    if (pdfs.length) {
        lineas.push(`**Archivos:** ${recortar(pdfs.map(a => a.nombre || 'archivo').join(', '), 300)}`);
    }
    lineas.push('**Datos completos:** en el archivo Excel adjunto (.csv que se abre con Excel).');

    return new EmbedBuilder()
        .setColor(0x2b2d31)
        .setTitle(recortar(`REGISTRO DE OPOSICIÓN: ${code}`, 256))
        .setDescription(recortar(lineas.join('\n'), 4096));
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
            embeds: [resumen],
            files: [archivoCsv, ...adjuntosPdf],
            allowedMentions: { parse: [] },
        });
    } catch (e1) {
        try {
            const csvSolo = new AttachmentBuilder(Buffer.from(csv, 'utf8'), { name: `registro_${codigo}.csv` });
            msg = await canal.send({
                embeds: [resumen],
                files: [csvSolo],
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
