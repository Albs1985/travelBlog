import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subject } from 'rxjs';
import { distinctUntilChanged, map, takeUntil } from 'rxjs/operators';

export type FiltroFotos = 'galeria' | 'favoritos' | 'dibujos';

const FILTROS_VALIDOS = new Set<FiltroFotos>(['galeria', 'favoritos', 'dibujos']);

/**
 * Página única de imágenes: galería, favoritos y dibujos.
 * Un filtro decide cuál se ve. Se puede abrir uno concreto con /fotos?filtro=dibujos
 * (valores: galeria, favoritos, dibujos).
 */
@Component({
  selector: 'app-fotos',
  templateUrl: './fotos.component.html',
  styleUrls: ['./fotos.component.css']
})
export class FotosComponent implements OnInit, OnDestroy {
  filtro: FiltroFotos = 'favoritos';

  private readonly destroy$ = new Subject<void>();

  constructor(private route: ActivatedRoute) {}

  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(
        map((params) => params.get('filtro')?.trim().toLowerCase() || null),
        distinctUntilChanged(),
        takeUntil(this.destroy$)
      )
      .subscribe((f) => {
        if (f && FILTROS_VALIDOS.has(f as FiltroFotos)) {
          this.filtro = f as FiltroFotos;
        }
      });
  }

  elegir(filtro: FiltroFotos): void {
    this.filtro = filtro;
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
