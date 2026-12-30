export type GameSlotStatus = 'playable' | 'coming_soon';

export type ControllerLayoutKind = 'dual-stick' | 'none';

export interface GameSlotDefinition {
  slotIndex: number; // 0..8 en cuadrícula 3x3
  id: string;
  code: string; // '01'..'09'
  status: GameSlotStatus;
  title: string;
  subtitle: string;
  minPlayers: number;
  maxPlayers: number;
  supportsBots: boolean;
  accentColor: string;
  controllerLayout: ControllerLayoutKind;
  badgeText: string;
}

/**
 * Registro central de la consola (cuadrícula 3×3).
 *
 * Para añadir un juego nuevo en cualquiera de las casillas 02–09:
 * 1. Cambia `status: 'playable'`, asigna `id`, `title`, `subtitle` y `controllerLayout`.
 * 2. Registra su módulo servidor en `server/src/games/index.ts`.
 * 3. Crea sus vistas TV/mando en `client/src/games/<id>/` y conéctalas en `TvShell` / `ControllerShell`.
 */
export const GAME_SLOTS: GameSlotDefinition[] = [
  {
    slotIndex: 0,
    id: 'brawler',
    code: '01',
    status: 'playable',
    title: 'Solis Arena',
    subtitle: 'Supervivencia PvP · 5 mapas',
    minPlayers: 2,
    maxPlayers: 4,
    supportsBots: true,
    accentColor: '#FF4D3D',
    controllerLayout: 'dual-stick',
    badgeText: '1–4 CON BOTS',
  },
  {
    slotIndex: 1,
    id: 'impostor',
    code: '02',
    status: 'playable',
    title: 'El Impostor',
    subtitle: 'Palabra secreta',
    minPlayers: 3,
    maxPlayers: 20,
    supportsBots: false,
    accentColor: '#FF4D3D',
    controllerLayout: 'none',
    badgeText: '3–20 JUGADORES',
  },
  {
    slotIndex: 2,
    id: 'golf',
    code: '03',
    status: 'playable',
    title: 'Solis Golf',
    subtitle: 'Minigolf PvP',
    minPlayers: 1,
    maxPlayers: 8,
    supportsBots: true,
    accentColor: '#00C853',
    controllerLayout: 'none',
    badgeText: '1–8 CON BOTS',
  },
  {
    slotIndex: 3,
    id: 'slot-04',
    code: '04',
    status: 'coming_soon',
    title: 'Próximamente',
    subtitle: '',
    minPlayers: 1,
    maxPlayers: 4,
    supportsBots: false,
    accentColor: '#00C853',
    controllerLayout: 'none',
    badgeText: 'PRÓXIMAMENTE',
  },
  {
    slotIndex: 4,
    id: 'slot-05',
    code: '05',
    status: 'coming_soon',
    title: 'Próximamente',
    subtitle: '',
    minPlayers: 1,
    maxPlayers: 4,
    supportsBots: false,
    accentColor: '#2979FF',
    controllerLayout: 'none',
    badgeText: 'PRÓXIMAMENTE',
  },
  {
    slotIndex: 5,
    id: 'slot-06',
    code: '06',
    status: 'coming_soon',
    title: 'Próximamente',
    subtitle: '',
    minPlayers: 1,
    maxPlayers: 4,
    supportsBots: false,
    accentColor: '#FF4D3D',
    controllerLayout: 'none',
    badgeText: 'PRÓXIMAMENTE',
  },
  {
    slotIndex: 6,
    id: 'slot-07',
    code: '07',
    status: 'coming_soon',
    title: 'Próximamente',
    subtitle: '',
    minPlayers: 1,
    maxPlayers: 4,
    supportsBots: false,
    accentColor: '#00C853',
    controllerLayout: 'none',
    badgeText: 'PRÓXIMAMENTE',
  },
  {
    slotIndex: 7,
    id: 'slot-08',
    code: '08',
    status: 'coming_soon',
    title: 'Próximamente',
    subtitle: '',
    minPlayers: 1,
    maxPlayers: 4,
    supportsBots: false,
    accentColor: '#FFB300',
    controllerLayout: 'none',
    badgeText: 'PRÓXIMAMENTE',
  },
  {
    slotIndex: 8,
    id: 'slot-09',
    code: '09',
    status: 'coming_soon',
    title: 'Próximamente',
    subtitle: '',
    minPlayers: 1,
    maxPlayers: 4,
    supportsBots: false,
    accentColor: '#2979FF',
    controllerLayout: 'none',
    badgeText: 'PRÓXIMAMENTE',
  },
];

export function getSlotByIndex(index: number): GameSlotDefinition {
  const clamped = Math.max(0, Math.min(GAME_SLOTS.length - 1, index));
  return GAME_SLOTS[clamped];
}

export function getSlotById(id: string | null): GameSlotDefinition | undefined {
  if (!id) return undefined;
  return GAME_SLOTS.find((s) => s.id === id);
}
