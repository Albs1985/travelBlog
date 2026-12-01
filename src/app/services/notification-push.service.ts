import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { SwPush, SwUpdate } from '@angular/service-worker';
import { firstValueFrom, take } from 'rxjs';
import { ViajesService } from './viajes.service';
import { ContenidoService } from './contenido.service';

export type TipoNovedadPush = 'frase' | 'fotos' | 'dibujo' | 'favorito' | 'viaje' | 'relato';

interface DispositivoSuscrito {
  id: string;
  nombre: string;
  actualizadoEn: string;
  subscription: PushSubscriptionJSON;
}

interface ArchivoSuscripciones {
  subscriptions: DispositivoSuscrito[];
}

@Injectable({ providedIn: 'root' })
export class NotificationPushService {
  private http = inject(HttpClient);
  private swPush = inject(SwPush);
  private swUpdate = inject(SwUpdate);
  private router = inject(Router);
  private viajesService = inject(ViajesService);
  private contenidoService = inject(ContenidoService);

  private readonly owner = 'Albs1985';
  private readonly repo = 'travelBlog';
  private readonly workflowFile = 'notificar-familia.yml';
  private readonly vapidPublicKey =
    'BONMFtj1iDUFVQ4NtHzsSuP0InUeR7gH7ikx6r3TY99bGAiP-EU2sDxAs2o7stWvWYye8y9c6GgooEBoRTNj8ok';
  private readonly rama = 'main';
  // private readonly rutaArchivo = 'docs/assets/push-subscriptions.json';
  private readonly storageDeviceIdKey = 'familia_push_device_id';

  dispararNotificacion(
    token: string,
    tipo: TipoNovedadPush,
    titulo: string,
    rutaDestino?: string
  ) {
    const url = `https://api.github.com/repos/${this.owner}/${this.repo}/actions/workflows/${this.workflowFile}/dispatches`;

    const headers = new HttpHeaders({
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
    });

    const origenId = localStorage.getItem(this.storageDeviceIdKey) || '';

    const body = {
      ref: this.rama,
      inputs: {
        tipo,
        titulo,
        origen_id: origenId,
        ...(rutaDestino ? { ruta: rutaDestino } : {}),
      },
    };

    return this.http.post(url, body, { headers });
  }

  async registrarDispositivo(tokenGithub: string, nombreDispositivo: string): Promise<void> {
    if (!this.swPush.isEnabled) {
      throw new Error('Service Worker no habilitado en este contexto.');
    }

    const sub = await this.swPush.requestSubscription({
      serverPublicKey: this.vapidPublicKey,
    });
    const subJson = sub.toJSON();

    const idGenerado = btoa(
      unescape(encodeURIComponent(subJson.endpoint || Date.now().toString()))
    )
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 16);

    const nuevoRegistro: DispositivoSuscrito = {
      id: idGenerado,
      nombre: nombreDispositivo,
      actualizadoEn: new Date().toISOString(),
      subscription: subJson,
    };

    localStorage.setItem(this.storageDeviceIdKey, idGenerado);

    const operacion = (data: ArchivoSuscripciones): ArchivoSuscripciones => {
      const lista = Array.isArray(data?.subscriptions) ? [...data.subscriptions] : [];
      const idx = lista.findIndex(
        (item) => item.subscription?.endpoint === subJson.endpoint
      );

      if (idx >= 0) {
        lista[idx] = nuevoRegistro;
      } else {
        lista.push(nuevoRegistro);
      }

      return { subscriptions: lista };
    };

    const rutas = [
      { path: 'src/assets/push-subscriptions.json', sufijo: 'Origen' },
      { path: 'docs/assets/push-subscriptions.json', sufijo: 'Docs' },
    ];

    for (const ruta of rutas) {
      await this.actualizarJsonSuscripcionesEnGitHub(
        tokenGithub,
        ruta.path,
        `chore(push): registrar dispositivo ${nombreDispositivo} (${ruta.sufijo})`,
        operacion
      );
    }
  }

  private async actualizarJsonSuscripcionesEnGitHub(
    tokenGithub: string,
    filePath: string,
    mensajeCommit: string,
    operacion: (data: ArchivoSuscripciones) => ArchivoSuscripciones
  ): Promise<void> {
    const apiUrl = `https://api.github.com/repos/${this.owner}/${this.repo}/contents/${filePath}`;
    const headers = new HttpHeaders({
      Authorization: `Bearer ${tokenGithub}`,
      Accept: 'application/vnd.github+json',
    });

    const archivoRemoto = await firstValueFrom(
      this.http.get<{ content: string; sha: string }>(`${apiUrl}?ref=${this.rama}`, { headers })
    );

    const decoded = decodeURIComponent(escape(atob(archivoRemoto.content.replace(/\n/g, ''))));
    const dataActual: ArchivoSuscripciones = JSON.parse(decoded) || { subscriptions: [] };
    const dataActualizada = operacion(dataActual);

    const jsonString = JSON.stringify(dataActualizada, null, 2) + '\n';
    const base64Content = btoa(unescape(encodeURIComponent(jsonString)));

    await firstValueFrom(
      this.http.put(
        apiUrl,
        {
          message: mensajeCommit,
          content: base64Content,
          sha: archivoRemoto.sha,
          branch: this.rama,
        },
        { headers }
      )
    );
  }

  iniciar(): void {
    if (!this.swPush.isEnabled) return;

    this.swPush.messages.subscribe((payload: any) => {
      console.log('Push recibido en app:', payload);
    });

    this.swPush.notificationClicks.subscribe(async ({ notification }) => {
      const rutaCompleta: string | undefined = notification?.data?.ruta;

      try {
        // 1. Invalidar cachés en memoria de contenido y viajes
        this.contenidoService.invalidarTodo();
        this.viajesService.invalidarCache();

        if (!rutaCompleta || rutaCompleta.startsWith('/viaje/') || rutaCompleta.startsWith('/viajes')) {
          await firstValueFrom(this.viajesService.recargarIndice().pipe(take(1)));
        }

        // 2. Limpiar Cache Storage para forzar red fresca en el siguiente request
        if ('caches' in window) {
          const nombres = await caches.keys();
          await Promise.all(nombres.map((n) => caches.delete(n)));
        }
      } catch (err) {
        console.warn('Error refrescando datos al pulsar notificación:', err);
      }

      // 3. Navegar a la ruta (soportando query params como ?seccion=frases o ?filtro=dibujos)
      if (rutaCompleta) {
        const [pathname, queryString] = rutaCompleta.split('?');
        const destinoHash = rutaCompleta.startsWith('#') ? rutaCompleta : `#${rutaCompleta}`;

        if (window.location.hash !== destinoHash) {
          window.location.hash = destinoHash;
        }

        if (queryString) {
          const params = new URLSearchParams(queryString);
          const queryParams: Record<string, string> = {};
          params.forEach((value, key) => {
            queryParams[key] = value;
          });
          await this.router.navigate([pathname], { queryParams });
        } else {
          await this.router.navigateByUrl(pathname);
        }
      }

      // 4. Si hay versión nueva de la PWA/SW, activarla y recargar ya en la ruta de destino
      if (this.swUpdate.isEnabled) {
        try {
          const hayNueva = await this.swUpdate.checkForUpdate();
          if (hayNueva) {
            await this.swUpdate.activateUpdate();
            document.location.reload();
          }
        } catch (err) {
          console.warn('Error comprobando actualización del SW:', err);
        }
      }
    });
  }
}
