// Comprobaciones de permisos por rol con configuración fail-closed:
// si el rol no está configurado en el servidor, se deniega el acceso.
const { rolesDe } = require('./servidores');

function idActor(ctx) {
    if (!ctx) return '';
    return (ctx.user && ctx.user.id) || (ctx.author && ctx.author.id) || '';
}

function esDuenio(ctx, { incluirNoAfc = true } = {}) {
    const id = idActor(ctx);
    if (!id) return false;
    if (process.env.duenio_delbot && id === process.env.duenio_delbot) return true;
    return !!(incluirNoAfc && process.env.userid_noafc && id === process.env.userid_noafc);
}

async function obtenerMiembro(ctx, userId) {
    if (!ctx) return null;
    if (ctx.member && ctx.member.id === userId && ctx.member.roles && ctx.member.roles.cache) {
        return ctx.member;
    }
    const guild = ctx.guild;
    if (!guild || !guild.members) return null;
    const cached = guild.members.cache && guild.members.cache.get(userId);
    if (cached) return cached;
    try {
        return await guild.members.fetch(userId);
    } catch {
        return null;
    }
}

async function tienePermisoRol(ctx, clave, { permitirDuenio = true, permitirNoAfc = true } = {}) {
    const id = idActor(ctx);
    if (!id) return false;
    if (permitirDuenio && process.env.duenio_delbot && id === process.env.duenio_delbot) return true;
    if (permitirNoAfc && process.env.userid_noafc && id === process.env.userid_noafc) return true;

    const ids = rolesDe(ctx, clave);
    if (!ids.length) return false;

    const member = await obtenerMiembro(ctx, id);
    if (!member || !member.roles || !member.roles.cache) return false;
    return ids.some(rolId => member.roles.cache.has(rolId));
}

async function esSuperior(ctx, opciones = {}) {
    return tienePermisoRol(ctx, 'rolsuperioresacademia', opciones);
}

async function puedeAceptarOposiciones(ctx, opciones = {}) {
    return tienePermisoRol(ctx, 'rolaceptar_oposiciones', opciones);
}

async function esInstructor(ctx) {
    const id = idActor(ctx);
    if (!id) return false;
    if (process.env.duenio_delbot && id === process.env.duenio_delbot) return true;

    const ids = [...rolesDe(ctx, 'rolaceptar_plantillas'), ...rolesDe(ctx, 'rolinstructores')];
    if (!ids.length) return false;

    const member = await obtenerMiembro(ctx, id);
    if (!member || !member.roles || !member.roles.cache) return false;
    return ids.some(rolId => member.roles.cache.has(rolId));
}

// Instructor de academia: solo el rol rolinstructores (en el servidor principal,
// 1196137231426015334). No incluye otros roles ni el solicitante.
async function esInstructorAcademia(ctx) {
    const id = idActor(ctx);
    if (!id) return false;

    const ids = rolesDe(ctx, 'rolinstructores');
    if (!ids.length) return false;

    const member = await obtenerMiembro(ctx, id);
    if (!member || !member.roles || !member.roles.cache) return false;
    return ids.some(rolId => member.roles.cache.has(rolId));
}

module.exports = { idActor, esDuenio, obtenerMiembro, tienePermisoRol, esSuperior, puedeAceptarOposiciones, esInstructor, esInstructorAcademia };
