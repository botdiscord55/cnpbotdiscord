// Fecha y hora con el formato que se usa en el footer: 12/12/2026 a las 02:34:17
function fechaHora(fecha = new Date()) {
    const dos = (n) => String(n).padStart(2, '0');
    return `${dos(fecha.getDate())}/${dos(fecha.getMonth() + 1)}/${fecha.getFullYear()} ` +
        `a las ${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:${dos(fecha.getSeconds())}`;
}

const ALFANUMERICOS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const DIGITOS = '0123456789';
const MAYUSCULAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const tomar = (base, n) => Array.from(
    { length: n },
    () => base[Math.floor(Math.random() * base.length)]
).join('');

// Código de referencia aleatorio con el formato xXJFBA-4239C.
function codigoReferencia() {
    return `${tomar(ALFANUMERICOS, 6)}-${tomar(DIGITOS, 4)}${tomar(MAYUSCULAS, 1)}`;
}

// Texto del footer: fecha y hora reales y el código de referencia.
function footerTexto(fecha = new Date(), codigo = codigoReferencia()) {
    return `${fechaHora(fecha)} - ${codigo}`;
}

// Acepta fechas como 24/12/26, 24-12-26, 24.12.2026 o 24-12/26 y devuelve 24/12/26.
// Devuelve null si no es una fecha válida.
function normalizarFecha(texto) {
    if (!texto) return null;
    const m = String(texto).trim().match(/^(\d{1,2})\s*[\/\-.\s]\s*(\d{1,2})\s*[\/\-.\s]\s*(\d{2}|\d{4})$/);
    if (!m) return null;
    const dia = Number(m[1]);
    const mes = Number(m[2]);
    const anio = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    if (mes < 1 || mes > 12 || dia < 1) return null;
    const maxDia = new Date(anio, mes, 0).getDate();
    if (dia > maxDia) return null;
    const dos = (n) => String(n).padStart(2, '0');
    return `${dos(dia)}/${dos(mes)}/${dos(anio % 100)}`;
}

// Acepta horas como 18:30, 18-30, 18.30, 18h30 o 9:05 y devuelve 18:30 / 09:05.
// Devuelve null si no es una hora válida.
function normalizarHora(texto) {
    if (!texto) return null;
    const m = String(texto).trim().match(/^(\d{1,2})\s*[:.\-hH\s]\s*(\d{2})$/);
    if (!m) return null;
    const horas = Number(m[1]);
    const minutos = Number(m[2]);
    if (horas > 23 || minutos > 59) return null;
    const dos = (n) => String(n).padStart(2, '0');
    return `${dos(horas)}:${dos(minutos)}`;
}

module.exports = { fechaHora, codigoReferencia, footerTexto, normalizarFecha, normalizarHora };
