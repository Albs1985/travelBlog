import fs from 'node:fs/promises';
import { setVapidDetails, sendNotification } from 'web-push';

const rutaCumples = 'docs/assets/data/cumpleanyos.json';
const rutaDocsSubs = 'docs/assets/push-subscriptions.json';
const rutaSrcSubs = 'src/assets/push-subscriptions.json';

function obtenerFechaMadrid() {
  const ahora = new Date();
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric'
  }).formatToParts(ahora);

  const getNum = (tipo) => Number(partes.find((p) => p.type === tipo)?.value);
  return {
    anyo: getNum('year'),
    mes: getNum('month'),
    dia: getNum('day')
  };
}

function resolverFechaObjetivo() {
  const real = obtenerFechaMadrid();
  const prueba = (process.env.FECHA_PRUEBA || '').trim();

  if (!prueba) {
    return { ...real, esPrueba: false };
  }

  const match = prueba.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{4}))?$/);
  if (!match) {
    throw new Error(
      `Formato inválido en FECHA_PRUEBA ("${prueba}"). Usa DD/MM/YYYY o DD/MM (ej. 17/12/2026).`
    );
  }

  const dia = Number(match[1]);
  const mes = Number(match[2]);
  const anyo = match[3] ? Number(match[3]) : real.anyo;

  return { anyo, mes, dia, esPrueba: true };
}

const { anyo, mes, dia, esPrueba } = resolverFechaObjetivo();
if (esPrueba) {
  console.log(`Modo prueba activo con fecha: ${dia}/${mes}/${anyo}`);
}

const rawCumples = JSON.parse(await fs.readFile(rutaCumples, 'utf8'));
const listaCumples = Array.isArray(rawCumples) ? rawCumples : [];

const cumpleanerosHoy = listaCumples.filter(
  (c) => Number(c.dia) === dia && Number(c.mes) === mes
);

if (cumpleanerosHoy.length === 0) {
  console.log(`Sin cumpleaños en ${dia}/${mes}/${anyo}. No se envían notificaciones.`);
  process.exit(0);
}

const nombresConEdad = cumpleanerosHoy.map((c) => {
  if (typeof c.anyoNacimiento === 'number' && !Number.isNaN(c.anyoNacimiento)) {
    const edad = Math.max(0, anyo - c.anyoNacimiento);
    const unidad = edad === 1 ? 'any' : 'anys';
    return `${c.nombre} (${edad} ${unidad})`;
  }
  return c.nombre;
});

const titulo =
  cumpleanerosHoy.length === 1
    ? `Avui és l'aniversari de ${nombresConEdad[0]}!`
    : `Avui fan anys: ${nombresConEdad.join(', ')}!`;

const cuerpo =
  cumpleanerosHoy[0]?.nota?.trim() ||
  '¡Moltes felicitats de part de tota la família Serrador Casares!';

setVapidDetails(
  process.env.VAPID_SUBJECT,
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

const rawSubs = JSON.parse(await fs.readFile(rutaDocsSubs, 'utf8'));
const listaSubs = Array.isArray(rawSubs.subscriptions) ? rawSubs.subscriptions : [];

const payload = JSON.stringify({
  notification: {
    title: titulo,
    body: cuerpo,
    icon: 'assets/icons/icon-192x192.png',
    badge: 'assets/icons/icon-72x72.png',
    data: {
      tipo: 'cumpleanos',
      ruta: '/familia',
      onActionClick: {
        default: {
          operation: 'openWindow',
          url: './#/familia'
        }
      }
    }
  }
});

const MAX_FALLOS_CONSECUTIVOS = 3;
const activas = [];
let huboCambiosEnLista = false;

for (const item of listaSubs) {
  try {
    await sendNotification(item.subscription, payload);
    if (item.fallosConsecutivos) {
      const { fallosConsecutivos, ...limpio } = item;
      activas.push(limpio);
      huboCambiosEnLista = true;
    } else {
      activas.push(item);
    }
    console.log(`Cumpleaños enviado a: ${item.nombre || item.id}`);
  } catch (err) {
    if (err?.statusCode === 404 || err?.statusCode === 410) {
      const fallos = (item.fallosConsecutivos || 0) + 1;
      if (fallos >= MAX_FALLOS_CONSECUTIVOS) {
        console.log(
          `Eliminando suscripción tras ${fallos} fallos consecutivos (${err.statusCode}): ${item.nombre || item.id}`
        );
        huboCambiosEnLista = true;
      } else {
        console.warn(
          `Fallo ${fallos}/${MAX_FALLOS_CONSECUTIVOS} (${err.statusCode}) en ${item.nombre || item.id}; se conserva por ahora.`
        );
        activas.push({ ...item, fallosConsecutivos: fallos });
        huboCambiosEnLista = true;
      }
    } else {
      console.error(`Error enviando a ${item.nombre || item.id}:`, err);
      activas.push(item);
    }
  }
}

if (huboCambiosEnLista) {
  const limpio = JSON.stringify({ subscriptions: activas }, null, 2) + '\n';
  await Promise.all([
    fs.writeFile(rutaDocsSubs, limpio, 'utf8'),
    fs.writeFile(rutaSrcSubs, limpio, 'utf8')
  ]);
}

if (activas.length !== listaSubs.length) {
  const limpio = JSON.stringify({ subscriptions: activas }, null, 2) + '\n';
  await Promise.all([
    fs.writeFile(rutaDocsSubs, limpio, 'utf8'),
    fs.writeFile(rutaSrcSubs, limpio, 'utf8')
  ]);
}
