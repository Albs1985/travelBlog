import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { TranslateService } from '@ngx-translate/core';
import { AutenticationService } from 'src/app/services/autentication.service';
import { CommonService } from 'src/app/services/common.service';
import { ContenidoService } from 'src/app/services/contenido.service';
import { NotificationPushService } from 'src/app/services/notification-push.service';

@Component({
  selector: 'app-header',
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.css']
})
export class HeaderComponent {
  palabra : any;
  isSelectedSpanish : boolean = false;
  isSelectedValenciano : boolean = true;
  registrandoPush = false;
  refrescando = false;
  private readonly storageDeviceNameKey = 'familia_push_device_name';
  nombreDispositivoGuardado: string = localStorage.getItem(this.storageDeviceNameKey) || '';

  private contenidoService = inject(ContenidoService);
  private swUpdate = inject(SwUpdate);

  constructor(
              private translate: TranslateService,
              protected commonService : CommonService,
              public authenticationService: AutenticationService,
              protected notificationPushService: NotificationPushService,
              private router: Router){
  }

  public changeLanguageToSpanish(): void {
    this.translate.use('es');
    this.isSelectedSpanish = true;
    this.isSelectedValenciano = false;
  }
  // Se cambia el idioma a Valenciano
  changeLanguageToValenciano(): void {
    this.translate.use('val');
    this.isSelectedSpanish = false;
    this.isSelectedValenciano = true;
  }

  buscar(palabra: string): void {

    // Limpiamos espacios y comprobamos que haya texto
    const texto = palabra?.trim();

    if (!texto) {
      return;
    }

    // Navegamos a la página de resultados
    this.router.navigate(['/viajesFiltrados', texto]);

  }

  onTokenIaGuardado(token: string): void {
    this.commonService.claveGuardada = Boolean((token ?? '').trim());
  }

  async registrarDispositivo(nombreIngresado: string, inputEl?: HTMLInputElement): Promise<void> {
    const token = (localStorage.getItem('gh_travel_token') || '').trim();
    const nombre = (nombreIngresado || '').trim() || 'Móvil Albert';
    if (!token) {
      console.warn('No hay token de GitHub guardado en localStorage (gh_travel_token).');
      return;
    }

    if (this.registrandoPush) return;
    this.registrandoPush = true;

    try {
      await this.notificationPushService.registrarDispositivo(token, nombre);
      localStorage.setItem(this.storageDeviceNameKey, nombre);
      this.nombreDispositivoGuardado = nombre;
      if (inputEl) {
        inputEl.value = nombre;
      }
      console.log(`Dispositivo "${nombre}" registrado correctamente.`);
    } catch (error) {
      console.error('Error al registrar el dispositivo push:', error);
    } finally {
      this.registrandoPush = false;
    }
  }

  async refrescarDatos(): Promise<void> {
    if (this.refrescando) return;
    this.refrescando = true;

    try {
      // 1. Limpiar caché en memoria de la app
      this.contenidoService.cache?.clear();

      // 2. Intentar activar actualización pendiente vía SwUpdate
      if (this.swUpdate.isEnabled) {
        const hayNueva = await this.swUpdate.checkForUpdate();
        if (hayNueva) {
          await this.swUpdate.activateUpdate();
        }
      }

      // 3. Borrar todas las cachés del navegador / Service Worker (Cache Storage)
      if ('caches' in window) {
        const nombresCache = await caches.keys();
        await Promise.all(nombresCache.map((nombre) => caches.delete(nombre)));
      }

      // 4. Borrar bases de datos IndexedDB (sin tocar localStorage ni sessionStorage)
      if ('indexedDB' in window && typeof indexedDB.databases === 'function') {
        const dbs = await indexedDB.databases();
        await Promise.all(
          dbs
            .map((db) => db.name)
            .filter((name): name is string => Boolean(name))
            .map(
              (name) =>
                new Promise<void>((resolve) => {
                  const req = indexedDB.deleteDatabase(name);
                  req.onsuccess = () => resolve();
                  req.onerror = () => resolve();
                  req.onblocked = () => resolve();
                })
            )
        );
      }

      // 5. Desregistrar Service Workers activos para forzar un arranque limpio al recargar
      if ('serviceWorker' in navigator) {
        const registros = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registros.map((reg) => reg.unregister()));
      }
    } catch (err) {
      console.warn('Error al limpiar cachés antes de refrescar:', err);
    } finally {
      document.location.reload();
    }
  }
}
