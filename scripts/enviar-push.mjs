import fs from 'node:fs/promises';
import { setVapidDetails, sendNotification } from 'web-push';

const tipo = process.env.TIPO_NOVEDAD || 'fotos';
const titulo = process.env.TITULO_NOVEDAD || 'Novedad familiar';
const rutaDocs = 'docs/assets/push-subscriptions.json';
const rutaSrc = 'src/assets/push-subscriptions.json';

const configTipo = {
  frase: {
    etiqueta: 'Nova frase',
    cuerpo: 'S’han pujat noves frases.',
    ruta: '/familia',
    query: 'seccion=frases'
  },
  fotos: {
    etiqueta: 'Noves fotos',
    cuerpo: 'S’han pujat noves fotos familiars.',
    ruta: '/fotos',
    query: 'filtro=galeria'
  },
  dibujo: {
    etiqueta: 'Nou dibuix',
    cuerpo: 'S’ha afegit un nou dibuix.',
    ruta: '/fotos',
    query: 'filtro=dibujos'
  },
  favorito: {
    etiqueta: 'Nou favorit',
    cuerpo: 'S’ha afegit una nova foto favorita.',
    ruta: '/fotos',
    query: 'filtro=favoritos'
  },
  viaje: {
    etiqueta: 'Nou viatge',
    cuerpo: 'S’ha afegit un nou viatge al diari.',
    ruta: '/viajes'
  },
  relato: {
    etiqueta: 'Nou relat',
    cuerpo: 'Hi ha un nou relat disponible per a llegir.',
    ruta: '/viajes'
  }
};

const cfg = configTipo[tipo] || configTipo.fotos;
const rutaPersonalizada = (process.env.RUTA_DESTINO || '').trim();
const rutaBase = rutaPersonalizada || cfg.ruta;
const rutaConQuery = !rutaPersonalizada && cfg.query ? `${rutaBase}?${cfg.query}` : rutaBase;
const urlDestino = `./#${rutaConQuery}`;

setVapidDetails(
  process.env.VAPID_SUBJECT,
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

const raw = await fs.readFile(rutaDocs, 'utf8');
const parsed = JSON.parse(raw);
const lista = Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [];

const recortar = (texto, max = 140) =>
  texto.length > max ? `${texto.slice(0, max - 1).trim()}…` : texto;

let notificacionTitle = `${cfg.etiqueta}: ${titulo}`;
let notificacionBody = cfg.cuerpo;

if (tipo === 'frase') {
  const sepIndex = titulo.indexOf(':');
  if (sepIndex > 0) {
    const persona = titulo.slice(0, sepIndex).trim();
    const textoFrase = titulo.slice(sepIndex + 1).trim();
    notificacionTitle = `Nova frase · ${persona}`;
    notificacionBody = recortar(textoFrase || cfg.cuerpo, 160);
  } else {
    notificacionBody = recortar(titulo || cfg.cuerpo, 160);
  }
}

const payload = JSON.stringify({
  notification: {
    title: notificacionTitle,
    body: notificacionBody,
    icon: 'assets/icons/icon-192x192.png',
    badge: 'assets/icons/icon-72x72.png',
    data: {
      tipo,
      ruta: rutaConQuery,
      seccion: cfg.query?.startsWith('seccion=') ? cfg.query.replace('seccion=', '') : null,
      filtro: cfg.query?.startsWith('filtro=') ? cfg.query.replace('filtro=', '') : null,
      onActionClick: {
        default: {
          operation: 'openWindow',
          url: urlDestino
        }
      }
    }
  }
});

const MAX_FALLOS_CONSECUTIVOS = 3;
const activas = [];
let huboCambiosEnLista = false;
const origenId = (process.env.ORIGEN_ID || '').trim();

for (const item of lista) {
  if (origenId && item.id === origenId) {
    activas.push(item);
    console.log(`Omitido dispositivo emisor: ${item.nombre || item.id}`);
    continue;
  }

  try {
    await sendNotification(item.subscription, payload);
    if (item.fallosConsecutivos) {
      const { fallosConsecutivos, ...limpio } = item;
      activas.push(limpio);
      huboCambiosEnLista = true;
    } else {
      activas.push(item);
    }
    console.log(`Enviado a: ${item.nombre || item.id}`);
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
  const contenidoLimpio = JSON.stringify({ subscriptions: activas }, null, 2) + '\n';
  await Promise.all([
    fs.writeFile(rutaDocs, contenidoLimpio, 'utf8'),
    fs.writeFile(rutaSrc, contenidoLimpio, 'utf8')
  ]);
  console.log('Archivos de suscripciones actualizados en docs/ y src/.');
}

if (activas.length !== lista.length) {
  const contenidoLimpio = JSON.stringify({ subscriptions: activas }, null, 2) + '\n';
  await Promise.all([
    fs.writeFile(rutaDocs, contenidoLimpio, 'utf8'),
    fs.writeFile(rutaSrc, contenidoLimpio, 'utf8')
  ]);
  console.log('Archivos de suscripciones actualizados en docs/ y src/.');
}
