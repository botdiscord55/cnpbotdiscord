const { envGuild } = require('./servidores');

function actorId(ctx) {
    const user = (ctx && (ctx.user || ctx.author)) || null;
    return user ? user.id : null;
}

async function esAgenteCnp(ctx) {
    const id = actorId(ctx);
    if (!id) return false;
    if (id === process.env.duenio_delbot) return true;

    const rolAgente = envGuild(ctx, 'rolagente_cnp');
    if (!rolAgente) return false;

    try {
        const member = ctx.member || (ctx.guild && await ctx.guild.members.fetch(id));
        return !!(member && member.roles.cache.has(rolAgente));
    } catch {
        return false;
    }
}

async function esInstructor(ctx) {
    const id = actorId(ctx);
    if (!id) return false;
    if (id === process.env.duenio_delbot) return true;

    const roles = `${envGuild(ctx, 'rolaceptar_plantillas') || ''},${envGuild(ctx, 'rolinstructores') || ''}`
        .split(',')
        .map(r => r.trim())
        .filter(Boolean);
    if (!roles.length) return false;

    try {
        const member = ctx.member || (ctx.guild && await ctx.guild.members.fetch(id));
        return !!(member && roles.some(r => member.roles.cache.has(r)));
    } catch {
        return false;
    }
}

module.exports = { esAgenteCnp, esInstructor };
