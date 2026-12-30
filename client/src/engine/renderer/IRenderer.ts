import type { ArenaSnapshot, CameraConfig, WorldEvent } from '@shared/game/types';

/**
 * Interfaz abstracta de renderizado de Solis Arena.
 *
 * El servidor y el protocolo emiten `ArenaSnapshot` en coordenadas de mundo (x, y, z?),
 * 100 % independientes de Canvas 2D o DOM. En el futuro puedes añadir una clase
 * `SplitScreen3DRenderer` (Three.js / WebGL con 2–4 viewports) que implemente esta
 * misma interfaz sin modificar la simulación ni el mando móvil.
 */
export interface ArenaRenderer {
  mount(container: HTMLElement): void;
  pushSnapshot(snapshot: ArenaSnapshot): void;
  handleEvents(events: WorldEvent[]): void;
  render(cameraConfig: CameraConfig, nowMs: number): void;
  resize(): void;
  destroy(): void;
}
