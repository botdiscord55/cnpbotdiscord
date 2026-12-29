// Canales y roles propios de cada servidor.
// El .env apunta al servidor de pruebas (CNP Prueba); aquí van los IDs
// equivalentes del servidor principal para que las plantillas funcionen en los dos.

const GUILD_PRINCIPAL = process.env.GUILD_PRINCIPAL || '952486133978239086'; // Escuela Nacional de Policía (EB y EJ)
const GUILD_PRUEBAS = process.env.GUILD_PRUEBAS || '1509188460681101384'; // CNP Prueba

// Canales de prueba que no deben depender del .env del servidor.
const PRUEBAS = {
    canalregistro_oposiciones: '1587275713550221393',
};

const PRINCIPAL = {
    // Plantillas
    canalenviar_plantillaenviar: '952486134443814963',
    canalregistro_plantillaenviar: '1197281086573658282',
    canalresultados_plantillasenviadas: '952486134443814964',
    canalmaterial_estudio: '952486134729015356',
    canaloposiciones: '952486134443814969',
    canaloposicion_pendiente: '952486134443814969',
    canalsolicitud_oposicion: '1181910515430215680',
    canalresultado_oposiciones: '1360906978133803090',
    canalregistro_oposiciones: '1360906841017680063',
    canalregistro_ck: '1155880256943698021',
    canalregistros_vetos: '1167940612784406609',
    rolen_oposiciones: '1080858122006048838',
    rolaceptar_oposiciones: '1166812303837114389',
    // Escala Básica y Escala Ejecutiva: mismo rol lógico en dos variantes (EB, EJ)
    rolplantilla_denegada1: '952486133978239090,1222391062782410782',
    rolplantilla_denegada2: '952486133978239087,1122252555691503627',
    rolplantilla_aceptada: '952486133978239092,1122249760234029087',
    rol_sinplantilla: '952486133978239091',
    rolaceptar_plantillas: '1196137231426015334,1166812303837114389',
    rolinstructores: '1196137231426015334',
    rolsuperioresacademia: '1166812303837114389',
    rolagente_cnp: '952486133978239093',
    rol_suspendida1: '1400227940800794715',
    rol_suspendida2: '1400227973285810319',
    vetoedadooc_insuficiente: '1150849542787448882',
    rolveto_academico: '1122252240036581487',
};

function guildIdDe(ctx) {
    if (!ctx || typeof ctx !== 'object') return '';
    if (ctx.guildId) return String(ctx.guildId);
    if (ctx.guild && ctx.guild.id) return String(ctx.guild.id);
    if (ctx.channel && ctx.channel.guildId) return String(ctx.channel.guildId);
    return '';
}

function esServidorPrincipal(ctx) {
    return guildIdDe(ctx) === GUILD_PRINCIPAL;
}

// Devuelve el valor de una clave del .env adaptado al servidor del contexto.
// En CNP Prueba usa el .env; en el servidor principal usa su propio ID.
function envGuild(ctx, clave) {
    if (esServidorPrincipal(ctx) && PRINCIPAL[clave] !== undefined) return PRINCIPAL[clave];
    if (guildIdDe(ctx) === GUILD_PRUEBAS && PRUEBAS[clave] !== undefined) return PRUEBAS[clave];
    return process.env[clave];
}

// Servidor al que pertenece una oposición guardada. Las antiguas no lo tienen.
function guildDeOposicion(op) {
    return (op && op.guildId) || process.env.GUILD_ID || '1509188460681101384';
}

// Un valor puede tener varios IDs separados por coma (p. ej. rol EB y rol EJ).
function idsDeRol(valor) {
    return String(valor || '').split(',').map(s => s.trim()).filter(Boolean);
}

function rolesDe(ctx, clave) {
    return idsDeRol(envGuild(ctx, clave));
}

// true si el miembro tiene cualquiera de las variantes del rol.
function tieneRol(ctx, member, clave) {
    if (!member || !member.roles || !member.roles.cache) return false;
    return rolesDe(ctx, clave).some(id => member.roles.cache.has(id));
}

// Variante del rol en la posición indicada (o la primera si no existe).
function varianteDeRol(ctx, clave, indice = 0) {
    const ids = rolesDe(ctx, clave);
    return ids[indice] || ids[0] || '';
}

module.exports = {
    GUILD_PRINCIPAL, GUILD_PRUEBAS, PRINCIPAL, PRUEBAS, esServidorPrincipal, envGuild, guildDeOposicion,
    idsDeRol, rolesDe, tieneRol, varianteDeRol,
};
