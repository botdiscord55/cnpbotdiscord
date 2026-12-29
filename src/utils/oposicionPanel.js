const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    StringSelectMenuBuilder,
} = require('discord.js');
const { esInstructor } = require('./plantillasCard');
const { esSuperior, tienePermisoRol } = require('./permisos');
const { formatearFechaHoraMadrid } = require('./tiempoMadrid');

const ESTADO_LABELS = {
    pendiente: 'Pendiente',
    en_curso: 'En curso',
    finalizada: 'Finalizada',
    cancelada: 'Cancelada',
};

const ESTADO_COLORES = {
    pendiente: 0xfee75c,
    en_curso: 0x81c784,
    finalizada: 0x2b2d31,
    cancelada: 0xed4245,
};

function recortar(texto, max) {
    const s = String(texto || '');
    return s.length > max ? `${s.slice(0, Math.max(0, max - 1))}…` : s;
}

function emoji(key, defecto = '•') {
    const raw = process.env[key];
    if (!raw) return defecto;
    return raw.startsWith('<') ? raw : `<:${raw}>`;
}

function cardTexto(texto, color = 0xed4245) {
    return new ContainerBuilder()
        .setAccentColor(color)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(texto));
}

function adjuntosDeResultado(resultado) {
    if (!resultado || typeof resultado !== 'object') return [];
    if (Array.isArray(resultado.adjuntos)) return resultado.adjuntos.filter(Boolean);
    if (resultado.pdf) return [resultado.pdf];
    return [];
}

function adjuntosDeOposicion(opRaw) {
    const op = normalizarOposicion(opRaw);
    const lista = Array.isArray(op.adjuntos) ? [...op.adjuntos] : [];
    for (const r of Object.values(op.resultados || {})) {
        lista.push(...adjuntosDeResultado(r));
    }
    const vistos = new Set();
    return lista.filter(a => {
        if (!a || (!a.archivo && !a.nombre)) return false;
        const key = a.id || a.archivo || a.nombre;
        if (vistos.has(key)) return false;
        vistos.add(key);
        return true;
    });
}

function normalizarOposicion(opRaw) {
    const op = opRaw && typeof opRaw === 'object' ? opRaw : {};
    const participantes = Array.isArray(op.participantes) ? op.participantes : [];
    const resultados = op.resultados && typeof op.resultados === 'object' && !Array.isArray(op.resultados)
        ? op.resultados
        : {};
    const unidos = Array.isArray(op.unidos) ? op.unidos : [];
    const agregados = Array.isArray(op.agregados) ? op.agregados : [];
    const adjuntos = Array.isArray(op.adjuntos) ? op.adjuntos : [];

    let instructoresAsistentes = Array.isArray(op.instructoresAsistentes)
        ? op.instructoresAsistentes
        : null;
    if (!instructoresAsistentes) {
        const vistos = new Set();
        instructoresAsistentes = [];
        for (const p of participantes) {
            if (!p || p.tipo !== 'Instructor' || !p.id || vistos.has(String(p.id))) continue;
            vistos.add(String(p.id));
            instructoresAsistentes.push({
                id: String(p.id),
                nombre: p.apodo || p.nombre || p.username || String(p.id),
            });
        }
    }

    return {
        ...op,
        participantes,
        resultados,
        unidos,
        agregados,
        adjuntos,
        instructoresAsistentes,
    };
}

function listaOpositores(opRaw) {
    const op = normalizarOposicion(opRaw);
    const porId = new Map();

    const meter = (id, nombre, username, extra = {}) => {
        if (!id) return;
        const key = String(id);
        if (!porId.has(key)) {
            porId.set(key, {
                id: key,
                nombre: nombre || username || key,
                username: username || '',
                seUnio: false,
                agregado: false,
            });
        }
        const actual = porId.get(key);
        if (nombre && (!actual.nombre || actual.nombre === actual.id)) actual.nombre = nombre;
        if (username && !actual.username) actual.username = username;
        if (extra.seUnio) actual.seUnio = true;
        if (extra.agregado) actual.agregado = true;
    };

    for (const p of op.participantes) {
        if (!p || !p.id) continue;
        const tipo = String(p.tipo || '').toLowerCase();
        if (!tipo || tipo === 'opositor' || p.agregadoPor) {
            meter(p.id, p.apodo || p.nombre, p.username, { agregado: !!p.agregadoPor });
        }
    }
    for (const id of op.unidos) meter(id, null, null, { seUnio: true });
    for (const a of op.agregados) {
        if (!a) continue;
        if (typeof a === 'string') meter(a, null, null, { agregado: true });
        else meter(a.id, a.nombre || a.apodo, a.username, { agregado: true });
    }
    for (const [id, r] of Object.entries(op.resultados)) {
        if (!r) continue;
        const p = op.participantes.find(x => x && String(x.id) === String(id));
        meter(id, (p && (p.apodo || p.nombre)) || r.nombre || null, p && p.username, {});
    }

    return [...porId.values()].map(o => {
        const r = op.resultados[o.id] || {};
        return {
            ...o,
            resultado: r.resultado || 'pendiente',
            nota: r.nota || '',
            observaciones: r.observaciones || '',
            adjuntos: adjuntosDeResultado(r),
        };
    });
}

async function esGestorOposicion(ctx, op) {
    try {
        if (op && op.userId && ctx.user && String(ctx.user.id) === String(op.userId)) return true;
    } catch {}
    try {
        if (await esInstructor(ctx)) return true;
    } catch {}
    try {
        if (await esSuperior(ctx)) return true;
    } catch {}
    try {
        if (await tienePermisoRol(ctx, 'rolaceptar_oposiciones')) return true;
    } catch {}
    return false;
}

function resultadoTexto(resultado) {
    if (resultado === 'aprobado') return 'Aprobado';
    if (resultado === 'suspendido') return 'Suspendido';
    return 'Sin resultado';
}

function buildOposicionPanel(code, opRaw, { puedeGestionar = false } = {}) {
    const op = normalizarOposicion(opRaw);
    const estado = op.estado || 'pendiente';
    const color = ESTADO_COLORES[estado] || 0xfee75c;
    const opositores = listaOpositores(op);
    const instructores = op.instructoresAsistentes;
    const pdfs = adjuntosDeOposicion(op);

    const container = new ContainerBuilder()
        .setAccentColor(color)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`### ${code} · ${ESTADO_LABELS[estado] || estado}`)
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
        );

    const lineas = [];
    lineas.push(`> **Fecha:** ${op.fecha || '—'} · **Hora:** ${op.hora || '—'}`);
    if (op.userId) lineas.push(`> **Solicitante:** <@${op.userId}>`);
    if (op.aceptadoPorTag) lineas.push(`> **Aceptada por:** ${op.aceptadoPorTag}`);

    const enc = op.encargado && op.encargado.id ? op.encargado : null;
    lineas.push(`> **A cargo:** ${enc ? `<@${enc.id}>${enc.nombre ? ` (${enc.nombre})` : ''}` : 'sin asignar'}`);

    if (instructores.length) {
        const nombres = instructores.map(i => (i.id ? `<@${i.id}>` : i.nombre || '—'));
        lineas.push(`> **Instructores asistentes (${instructores.length}):** ${recortar(nombres.join(', '), 600)}`);
    } else {
        lineas.push('> **Instructores asistentes:** ninguno anotado');
    }

    if (op.fechaInicio) lineas.push(`> **Iniciada:** ${formatearFechaHoraMadrid(op.fechaInicio)}`);
    if (op.fechaFin) lineas.push(`> **Finalizada:** ${formatearFechaHoraMadrid(op.fechaFin)}`);
    if (estado === 'cancelada' && op.motivoCancelacion) {
        lineas.push(`> **Motivo de cancelación:** ${recortar(op.motivoCancelacion, 300)}`);
    }
    if (estado === 'finalizada') {
        lineas.push(`> **Registro:** ${op.registroEnviado ? 'enviado al canal de registros' : 'pendiente de envío'}`);
    }

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(lineas.join('\n')));

    const aprobados = opositores.filter(o => o.resultado === 'aprobado').length;
    const suspendidos = opositores.filter(o => o.resultado === 'suspendido').length;
    const pendientes = opositores.length - aprobados - suspendidos;

    let textoOpositores = `> **Opositores (${opositores.length})** — Aprobados: ${aprobados} · Suspendidos: ${suspendidos} · Sin resultado: ${pendientes}\n`;
    if (!opositores.length) {
        textoOpositores += '> Agrégalos con `/oposicion agregar` o con el botón **Unirse a la convocatoria**.';
    } else {
        for (const o of opositores.slice(0, 20)) {
            const nota = o.nota ? ` · Nota: ${recortar(o.nota, 30)}` : '';
            const obs = o.observaciones ? ` · ${recortar(o.observaciones, 40)}` : '';
            const pdf = o.adjuntos.length
                ? ` · PDF: ${recortar(o.adjuntos.map(a => a.nombre || a.archivo || 'PDF').join(', '), 60)}`
                : '';
            textoOpositores += `> • <@${o.id}> — ${resultadoTexto(o.resultado)}${nota}${obs}${pdf}\n`;
        }
        if (opositores.length > 20) {
            textoOpositores += `> … y ${opositores.length - 20} más (elige abajo para editarlos).`;
        }
    }
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(textoOpositores.trimEnd()));

    const gestionar = !!puedeGestionar && estado !== 'cancelada';

    if (gestionar) {
        const fila = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`opos_encargado_${code}`)
                .setLabel('A cargo')
                .setStyle(ButtonStyle.Secondary),
            new ButtonBuilder()
                .setCustomId(`opos_instructores_${code}`)
                .setLabel('Instructores')
                .setStyle(ButtonStyle.Secondary),
        );
        if (pdfs.length) {
            fila.addComponents(
                new ButtonBuilder()
                    .setCustomId(`opos_adjuntos_${code}`)
                    .setLabel('Ver PDFs')
                    .setStyle(ButtonStyle.Secondary)
            );
        }
        container.addActionRowComponents(fila);

        if (opositores.length) {
            const opciones = opositores.slice(0, 25).map(o => {
                const nota = o.nota ? ` · ${o.nota}` : '';
                const descripcion = `${resultadoTexto(o.resultado)}${nota}${o.observaciones ? ` · ${o.observaciones}` : ''}`;
                return {
                    label: recortar(`${o.nombre || o.id}${o.nota ? ` · ${o.nota}` : ''}`, 100),
                    description: recortar(descripcion, 100),
                    value: o.id,
                };
            });
            container.addActionRowComponents(
                new ActionRowBuilder().addComponents(
                    new StringSelectMenuBuilder()
                        .setCustomId(`opos_res_sel_${code}`)
                        .setPlaceholder('Elegir opositor para resultado y nota')
                        .addOptions(opciones)
                )
            );
            const opcionesVer = opositores.slice(0, 25).map(o => ({
                label: recortar(`${o.nombre || o.id}${o.nota ? ` · ${o.nota}` : ''}`, 100),
                description: recortar(`${resultadoTexto(o.resultado)}${o.adjuntos.length ? ' · PDF adjunto' : ''}`, 100),
                value: o.id,
            }));
            container.addActionRowComponents(
                new ActionRowBuilder().addComponents(
                    new StringSelectMenuBuilder()
                        .setCustomId(`opos_ver_sel_${code}`)
                        .setPlaceholder('Ver ficha de un opositor (nota y PDF)')
                        .addOptions(opcionesVer)
                )
            );
        }
    }

    if (gestionar) {
        if (estado === 'pendiente') {
            container.addActionRowComponents(
                new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`iniciar_oposicion_${code}`)
                        .setLabel('Iniciar')
                        .setStyle(ButtonStyle.Success),
                    new ButtonBuilder()
                        .setCustomId(`cancelar_oposicion_${code}`)
                        .setLabel('Cancelar')
                        .setStyle(ButtonStyle.Danger),
                )
            );
        } else if (estado === 'en_curso') {
            const fila = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`finalizar_oposicion_${code}`)
                    .setLabel('Finalizar')
                    .setStyle(ButtonStyle.Primary),
            );
            if (op.unirseDesactivado) {
                fila.addComponents(
                    new ButtonBuilder()
                        .setCustomId(`reactivar_unirse_${code}`)
                        .setLabel('Reactivar unirse')
                        .setStyle(ButtonStyle.Success)
                );
            } else {
                fila.addComponents(
                    new ButtonBuilder()
                        .setCustomId(`desactivar_unirse_${code}`)
                        .setLabel('Desactivar unirse')
                        .setStyle(ButtonStyle.Danger)
                );
            }
            container.addActionRowComponents(fila);
        } else if (estado === 'finalizada') {
            container.addActionRowComponents(
                new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`opos_exportar_${code}`)
                        .setLabel('Descargar CSV')
                        .setStyle(ButtonStyle.Secondary),
                    new ButtonBuilder()
                        .setCustomId(`opos_reenviar_reg_${code}`)
                        .setLabel('Reenviar registro')
                        .setStyle(ButtonStyle.Secondary),
                )
            );
        }
    }

    return container;
}

function buildOpositorCard(code, opositor) {
    const o = opositor || {};
    const resultado = o.resultado || 'pendiente';
    const color = resultado === 'aprobado' ? 0x81c784 : resultado === 'suspendido' ? 0xed4245 : 0xfee75c;
    const adjuntos = Array.isArray(o.adjuntos) ? o.adjuntos : [];
    const lineas = [];
    lineas.push(`> **Usuario:** <@${o.id}>`);
    lineas.push(`> **Convocatoria:** \`${code}\``);
    lineas.push(`> **Resultado:** ${resultadoTexto(resultado)}`);
    lineas.push(`> **Nota:** ${o.nota ? recortar(o.nota, 50) : 'sin nota'}`);
    lineas.push(`> **Observaciones:** ${o.observaciones ? recortar(o.observaciones, 300) : 'ninguna'}`);
    lineas.push(`> **PDF:** ${adjuntos.length ? recortar(adjuntos.map(a => a.nombre || a.archivo || 'PDF').join(', '), 300) : 'ninguno'}`);
    return new ContainerBuilder()
        .setAccentColor(color)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`### FICHA DE OPOSITOR · ${recortar(o.nombre || o.id || '—', 80)}`)
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
        )
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(lineas.join('\n')));
}

module.exports = {
    ESTADO_LABELS,
    ESTADO_COLORES,
    normalizarOposicion,
    listaOpositores,
    esGestorOposicion,
    buildOposicionPanel,
    buildOpositorCard,
    cardTexto,
    recortar,
    emoji,
    adjuntosDeResultado,
    adjuntosDeOposicion,
};
