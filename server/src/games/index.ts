import { BrawlerGameModule } from './brawler/index.js';
import type { GameModule } from './types.js';

/**
 * Registro de motores de juego en el servidor.
 * Añade aquí nuevos módulos al activar las casillas 02–09 del menú 3×3.
 */
export const GAME_MODULES: Record<string, GameModule> = {
  [BrawlerGameModule.id]: BrawlerGameModule,
};
