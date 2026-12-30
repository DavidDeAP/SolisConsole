import type { GolfModifierDef, GolfModifierId, GolfWindDir } from './types.js';

export const GOLF_MYSTERY_BOX_RADIUS = 20;

export const GOLF_MODIFIERS: GolfModifierDef[] = [
  // A) INSTANTÁNEOS
  {
    id: 'self_reset',
    name: '¡Vuelta al Inicio!',
    shortDesc: 'Tu pelota vuelve catapultada a la salida del hoyo.',
    kind: 'instant',
    scope: 'self',
    turns: 0,
    badgeText: 'INSTANTÁNEO',
    accent: '#FF4D3D',
  },
  {
    id: 'sabotage_reset',
    name: 'Sabotaje al Inicio',
    shortDesc: 'Eliges a un rival y su pelota vuelve al tee de salida.',
    kind: 'instant',
    scope: 'target',
    turns: 0,
    badgeText: 'INSTANTÁNEO · RIVAL',
    accent: '#E53935',
  },
  {
    id: 'swap_positions',
    name: 'Intercambio Táctico',
    shortDesc: 'Intercambias tu posición exacta con el rival elegido.',
    kind: 'instant',
    scope: 'target',
    turns: 0,
    badgeText: 'INSTANTÁNEO · RIVAL',
    accent: '#8E24AA',
  },
  {
    id: 'rain_puddles',
    name: 'Lluvia de Charcos',
    shortDesc: 'Aparecen 3–4 charcos nuevos válidos en el césped este hoyo.',
    kind: 'instant',
    scope: 'map',
    turns: 0,
    badgeText: 'INSTANTÁNEO · MAPA',
    accent: '#0091EA',
  },
  {
    id: 'shockwave',
    name: 'Onda Expansiva',
    shortDesc: 'Empuja bruscamente a todas las pelotas rivales cercanas.',
    kind: 'instant',
    scope: 'map',
    turns: 0,
    badgeText: 'INSTANTÁNEO · MAPA',
    accent: '#FF6D00',
  },
  {
    id: 'extra_turn',
    name: 'Tiro Extra Gratis',
    shortDesc: 'Conservas el turno para disparar otra vez al instante.',
    kind: 'instant',
    scope: 'self',
    turns: 0,
    badgeText: 'INSTANTÁNEO',
    accent: '#00C853',
  },

  // B) TEMPORALES
  {
    id: 'rivals_half',
    name: 'Rivales al 50%',
    shortDesc: 'El próximo tiro de cada rival queda limitado al 50% de potencia.',
    kind: 'timed',
    scope: 'rivals',
    turns: 1,
    badgeText: '1 TURNO C/ RIVAL',
    accent: '#D84315',
  },
  {
    id: 'tiny_balls',
    name: 'Bolas Diminutas',
    shortDesc: 'Todas las pelotas encogen a 0.65× y salen volando fácil.',
    kind: 'timed',
    scope: 'global',
    turns: 3,
    badgeText: 'DURANTE 3 TURNOS',
    accent: '#7E57C2',
  },
  {
    id: 'giant_balls',
    name: 'Bolas Gigantes',
    shortDesc: 'Todas crecen a 1.4× con masa extra para empujar a lo grande.',
    kind: 'timed',
    scope: 'global',
    turns: 3,
    badgeText: 'DURANTE 3 TURNOS',
    accent: '#F59E0B',
  },
  {
    id: 'wind',
    name: 'Vendaval Lateral',
    shortDesc: 'Un viento fuerte empuja continuamente todas las pelotas.',
    kind: 'timed',
    scope: 'global',
    turns: 3,
    badgeText: 'DURANTE 3 TURNOS',
    accent: '#0288D1',
  },
  {
    id: 'frozen_map',
    name: 'Era Glacial',
    shortDesc: 'Todo el césped se congela y desliza como hielo.',
    kind: 'timed',
    scope: 'global',
    turns: 2,
    badgeText: 'DURANTE 2 TURNOS',
    accent: '#00ACC1',
  },
  {
    id: 'pinball_walls',
    name: 'Paredes Pinball',
    shortDesc: 'Todos los muros rebotan con fuerza multiplicada (1.22×).',
    kind: 'timed',
    scope: 'global',
    turns: 3,
    badgeText: 'DURANTE 3 TURNOS',
    accent: '#EC407A',
  },
  {
    id: 'sticky_brake',
    name: 'Freno Pegajoso',
    shortDesc: 'Los rivales pierden rebote y frenan un 60% más rápido.',
    kind: 'timed',
    scope: 'rivals',
    turns: 1,
    badgeText: '1 TURNO C/ RIVAL',
    accent: '#6D4C41',
  },
  {
    id: 'giant_cup',
    name: 'Hoyo Gigante',
    shortDesc: 'La copa crece un 65% con un aura dorada brillante.',
    kind: 'timed',
    scope: 'global',
    turns: 2,
    badgeText: 'DURANTE 2 TURNOS',
    accent: '#FFB300',
  },
  {
    id: 'inverted_sling',
    name: 'Slingshot Invertido',
    shortDesc: 'Los rivales disparan hacia donde arrastran el dedo.',
    kind: 'timed',
    scope: 'rivals',
    turns: 1,
    badgeText: '1 TURNO C/ RIVAL',
    accent: '#C2185B',
  },
  {
    id: 'ghost_ball',
    name: 'Bola Fantasma',
    shortDesc: 'Atraviesas otras pelotas e ignoras arena y pendientes.',
    kind: 'timed',
    scope: 'self',
    turns: 2,
    badgeText: 'TUS PRÓX. 2 TURNOS',
    accent: '#5C6BC0',
  },
];

export const GOLF_MODIFIER_MAP: Record<GolfModifierId, GolfModifierDef> = GOLF_MODIFIERS.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<GolfModifierId, GolfModifierDef>,
);

export function getGolfModifierDef(id: GolfModifierId): GolfModifierDef {
  return GOLF_MODIFIER_MAP[id];
}

export function getWindLabel(dir: GolfWindDir): string {
  if (dir === 'N') return 'NORTE';
  if (dir === 'S') return 'SUR';
  if (dir === 'E') return 'ESTE';
  return 'OESTE';
}

export function getWindVector(dir: GolfWindDir): { x: number; y: number } {
  if (dir === 'N') return { x: 0, y: -1 };
  if (dir === 'S') return { x: 0, y: 1 };
  if (dir === 'E') return { x: 1, y: 0 };
  return { x: -1, y: 0 };
}
