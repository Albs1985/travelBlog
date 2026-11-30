import { AfterViewInit, Component, ElementRef, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subject } from 'rxjs';
import { distinctUntilChanged, map, takeUntil } from 'rxjs/operators';

const SECCIONES_VALIDAS = new Set(['apodos', 'cumpleanos', 'frases']);

/**
 * Página única de la familia: apodos, cumpleaños y frases.
 * Cada sección es el componente de siempre (app-apodos, app-cumpleanos, app-frases), así que la
 * lógica no cambia. Se puede llegar a una sección concreta con /familia?seccion=frases
 * (valores: apodos, cumpleanos, frases).
 */
@Component({
  selector: 'app-familia',
  templateUrl: './familia.component.html',
  styleUrls: ['./familia.component.css']
})
export class FamiliaComponent implements AfterViewInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  private scrollTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private route: ActivatedRoute,
    private host: ElementRef<HTMLElement>
  ) {}

  ngAfterViewInit(): void {
    this.route.queryParamMap
      .pipe(
        map((params) => params.get('seccion')?.trim().toLowerCase() || null),
        distinctUntilChanged(),
        takeUntil(this.destroy$)
      )
      .subscribe((seccion) => {
        if (seccion && SECCIONES_VALIDAS.has(seccion)) {
          this.programarScroll(seccion);
        }
      });
  }

  ir(seccion: string): void {
    const limpia = seccion?.trim().toLowerCase();
    if (!limpia || !SECCIONES_VALIDAS.has(limpia)) {
      return;
    }

    this.host.nativeElement
      .querySelector(`#seccion-${limpia}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  ngOnDestroy(): void {
    if (this.scrollTimer) {
      clearTimeout(this.scrollTimer);
    }
    this.destroy$.next();
    this.destroy$.complete();
  }

  private programarScroll(seccion: string): void {
    if (this.scrollTimer) {
      clearTimeout(this.scrollTimer);
    }
    this.scrollTimer = setTimeout(() => {
      this.ir(seccion);
      this.scrollTimer = null;
    }, 300);
  }
}
