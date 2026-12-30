import type { ArenaMapDefinition } from '../../game/types.js';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../../game/weapons.js';

export interface MapThemePalette {
  seaTop: string;
  seaBottom: string;
  waveColor: string;
  foamColor: string;
  rimColor: string;
  floorBase: string;
  floorAlt: string;
  centerRingFill: string;
  centerRingStroke: string;
  lineColor: string;
  cornerGrass: string;
  bushBase: string;
  bushMid: string;
  bushLight: string;
  wallPalettes: {
    terracotta: { side: string; top: string; rim: string };
    stone: { side: string; top: string; rim: string };
    pillar: { side: string; top: string; rim: string };
  };
}

export interface ThemedArenaMap extends ArenaMapDefinition {
  tagline: string;
  theme: MapThemePalette;
}

/**
 * 5 mapas tácticos hechos a mano para Solis Arena.
 * Coordenadas 100 % agnósticas del renderer (compatibles con 2D y futuro 3D split-screen).
 */
export const BRAWLER_MAPS: ThemedArenaMap[] = [
  // 1. CAÑÓN TERRACOTA — Equilibrado clásico
  {
    id: 'canon-terracota',
    name: 'Cañón Terracota',
    tagline: 'Equilibrado · Cobertura clásica',
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    theme: {
      seaTop: '#1CB2C0',
      seaBottom: '#1389A3',
      waveColor: 'rgba(255,255,255,0.16)',
      foamColor: 'rgba(255,255,255,0.38)',
      rimColor: '#C96D43',
      floorBase: '#F4E1C1',
      floorAlt: '#EAD1AA',
      centerRingFill: 'rgba(255,247,232,0.55)',
      centerRingStroke: 'rgba(201,109,67,0.28)',
      lineColor: 'rgba(182,116,72,0.18)',
      cornerGrass: '#48B364',
      bushBase: 'rgba(26,132,70,0.94)',
      bushMid: '#32B864',
      bushLight: '#45CC77',
      wallPalettes: {
        terracotta: { side: '#B34C2C', top: '#E07549', rim: '#F29F74' },
        stone: { side: '#656D80', top: '#8E97AB', rim: '#BDC5D6' },
        pillar: { side: '#3B7F6E', top: '#58A891', rim: '#8CCDBB' },
      },
    },
    walls: [
      { id: 'w-c-nw', x: 560, y: 270, w: 120, h: 48, height: 0.9, style: 'terracotta' },
      { id: 'w-c-ne', x: 920, y: 270, w: 120, h: 48, height: 0.9, style: 'terracotta' },
      { id: 'w-c-sw', x: 560, y: 642, w: 120, h: 48, height: 0.9, style: 'terracotta' },
      { id: 'w-c-se', x: 920, y: 642, w: 120, h: 48, height: 0.9, style: 'terracotta' },
      { id: 'w-p-nw', x: 300, y: 210, w: 68, h: 128, height: 1.0, style: 'stone' },
      { id: 'w-p-ne', x: 1232, y: 210, w: 68, h: 128, height: 1.0, style: 'stone' },
      { id: 'w-p-sw', x: 300, y: 622, w: 68, h: 128, height: 1.0, style: 'stone' },
      { id: 'w-p-se', x: 1232, y: 622, w: 68, h: 128, height: 1.0, style: 'stone' },
      { id: 'w-side-w', x: 210, y: 448, w: 112, h: 64, height: 0.9, style: 'pillar' },
      { id: 'w-side-e', x: 1278, y: 448, w: 112, h: 64, height: 0.9, style: 'pillar' },
      { id: 'w-n', x: 742, y: 122, w: 116, h: 52, height: 0.9, style: 'stone' },
      { id: 'w-s', x: 742, y: 786, w: 116, h: 52, height: 0.9, style: 'stone' },
    ],
    bushes: [
      { id: 'b-nw', x: 400, y: 110, w: 150, h: 100 },
      { id: 'b-ne', x: 1050, y: 110, w: 150, h: 100 },
      { id: 'b-sw', x: 400, y: 750, w: 150, h: 100 },
      { id: 'b-se', x: 1050, y: 750, w: 150, h: 100 },
      { id: 'b-mid-w', x: 410, y: 405, w: 105, h: 150 },
      { id: 'b-mid-e', x: 1085, y: 405, w: 105, h: 150 },
      { id: 'b-c-top', x: 735, y: 345, w: 130, h: 68 },
      { id: 'b-c-bot', x: 735, y: 547, w: 130, h: 68 },
    ],
    playerSpawns: [
      { slot: 1, x: 145, y: 145 },
      { slot: 2, x: 1455, y: 815 },
      { slot: 3, x: 1455, y: 145 },
      { slot: 4, x: 145, y: 815 },
    ],
    cratePositions: [
      { x: 768, y: 449 },
      { x: 832, y: 449 },
      { x: 768, y: 511 },
      { x: 832, y: 511 },
      { x: 245, y: 350 },
      { x: 1355, y: 350 },
      { x: 245, y: 610 },
      { x: 1355, y: 610 },
      { x: 640, y: 165 },
      { x: 960, y: 165 },
      { x: 640, y: 795 },
      { x: 960, y: 795 },
    ],
    weaponPads: [
      { x: 560, y: 480, weaponId: 'shotgun' },
      { x: 1040, y: 480, weaponId: 'sniper' },
      { x: 800, y: 235, weaponId: 'grenade' },
      { x: 800, y: 725, weaponId: 'shotgun' },
    ],
    itemPads: [
      { x: 485, y: 245, kind: 'medkit' },
      { x: 1115, y: 715, kind: 'medkit' },
      { x: 1115, y: 245, kind: 'shield' },
      { x: 485, y: 715, kind: 'speed' },
    ],
  },

  // 2. JARDÍN LABERINTO — Combate cercano y emboscadas
  {
    id: 'jardin-laberinto',
    name: 'Jardín Laberinto',
    tagline: 'Emboscadas · Ideal para escopeta',
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    theme: {
      seaTop: '#249E6E',
      seaBottom: '#167054',
      waveColor: 'rgba(255,255,255,0.12)',
      foamColor: 'rgba(220,255,228,0.36)',
      rimColor: '#5D8A57',
      floorBase: '#A9DC8B',
      floorAlt: '#97CF78',
      centerRingFill: 'rgba(244,240,224,0.68)',
      centerRingStroke: 'rgba(92,128,84,0.36)',
      lineColor: 'rgba(72,118,62,0.18)',
      cornerGrass: '#288C4E',
      bushBase: 'rgba(18,108,58,0.96)',
      bushMid: '#239E55',
      bushLight: '#3FC272',
      wallPalettes: {
        terracotta: { side: '#8A806E', top: '#C7BDA9', rim: '#E8E0D0' },
        stone: { side: '#557363', top: '#7AA38B', rim: '#AED1BD' },
        pillar: { side: '#9B7647', top: '#C99C61', rim: '#E6C290' },
      },
    },
    walls: [
      { id: 'jl-w1', x: 320, y: 150, w: 56, h: 210, height: 1.0, style: 'terracotta' },
      { id: 'jl-w2', x: 1224, y: 150, w: 56, h: 210, height: 1.0, style: 'terracotta' },
      { id: 'jl-w3', x: 320, y: 600, w: 56, h: 210, height: 1.0, style: 'terracotta' },
      { id: 'jl-w4', x: 1224, y: 600, w: 56, h: 210, height: 1.0, style: 'terracotta' },
      { id: 'jl-h1', x: 520, y: 360, w: 200, h: 50, height: 0.9, style: 'stone' },
      { id: 'jl-h2', x: 880, y: 360, w: 200, h: 50, height: 0.9, style: 'stone' },
      { id: 'jl-h3', x: 520, y: 550, w: 200, h: 50, height: 0.9, style: 'stone' },
      { id: 'jl-h4', x: 880, y: 550, w: 200, h: 50, height: 0.9, style: 'stone' },
      { id: 'jl-p1', x: 770, y: 170, w: 60, h: 90, height: 1.0, style: 'pillar' },
      { id: 'jl-p2', x: 770, y: 700, w: 60, h: 90, height: 1.0, style: 'pillar' },
    ],
    bushes: [
      { id: 'jl-b1', x: 420, y: 130, w: 220, h: 170 },
      { id: 'jl-b2', x: 960, y: 130, w: 220, h: 170 },
      { id: 'jl-b3', x: 420, y: 660, w: 220, h: 170 },
      { id: 'jl-b4', x: 960, y: 660, w: 220, h: 170 },
      { id: 'jl-b5', x: 200, y: 390, w: 180, h: 180 },
      { id: 'jl-b6', x: 1220, y: 390, w: 180, h: 180 },
      { id: 'jl-b7', x: 560, y: 420, w: 150, h: 120 },
      { id: 'jl-b8', x: 890, y: 420, w: 150, h: 120 },
    ],
    playerSpawns: [
      { slot: 1, x: 155, y: 165 },
      { slot: 2, x: 1445, y: 795 },
      { slot: 3, x: 1445, y: 165 },
      { slot: 4, x: 155, y: 795 },
    ],
    cratePositions: [
      { x: 800, y: 446 },
      { x: 800, y: 514 },
      { x: 495, y: 215 },
      { x: 1105, y: 215 },
      { x: 495, y: 745 },
      { x: 1105, y: 745 },
      { x: 255, y: 480 },
      { x: 1345, y: 480 },
      { x: 695, y: 215 },
      { x: 905, y: 745 },
    ],
    weaponPads: [
      { x: 600, y: 480, weaponId: 'shotgun' },
      { x: 1000, y: 480, weaponId: 'shotgun' },
      { x: 800, y: 300, weaponId: 'grenade' },
      { x: 800, y: 660, weaponId: 'sniper' },
    ],
    itemPads: [
      { x: 470, y: 480, kind: 'medkit' },
      { x: 1130, y: 480, kind: 'medkit' },
      { x: 660, y: 135, kind: 'speed' },
      { x: 940, y: 825, kind: 'shield' },
    ],
  },

  // 3. ATOLÓN TURQUESA — Líneas largas para francotirador
  {
    id: 'atolon-turquesa',
    name: 'Atolón Turquesa',
    tagline: 'Líneas largas · Ideal para láser',
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    theme: {
      seaTop: '#00A8D6',
      seaBottom: '#0077A8',
      waveColor: 'rgba(255,255,255,0.22)',
      foamColor: 'rgba(255,255,255,0.52)',
      rimColor: '#36B8C4',
      floorBase: '#FBE5AE',
      floorAlt: '#F2D694',
      centerRingFill: 'rgba(255,251,232,0.62)',
      centerRingStroke: 'rgba(0,168,214,0.28)',
      lineColor: 'rgba(0,150,180,0.16)',
      cornerGrass: '#22C2A8',
      bushBase: 'rgba(20,138,108,0.92)',
      bushMid: '#24B88F',
      bushLight: '#56DBB5',
      wallPalettes: {
        terracotta: { side: '#3B4254', top: '#5D667D', rim: '#8C97B2' },
        stone: { side: '#2D6D7A', top: '#4295A6', rim: '#7EC4D1' },
        pillar: { side: '#A6693C', top: '#D48F59', rim: '#EEB789' },
      },
    },
    walls: [
      // Rocas volcánicas formando dos grandes carriles de francotirador N y S
      { id: 'at-r1', x: 380, y: 290, w: 96, h: 96, height: 1.0, style: 'terracotta' },
      { id: 'at-r2', x: 1124, y: 290, w: 96, h: 96, height: 1.0, style: 'terracotta' },
      { id: 'at-r3', x: 380, y: 574, w: 96, h: 96, height: 1.0, style: 'terracotta' },
      { id: 'at-r4', x: 1124, y: 574, w: 96, h: 96, height: 1.0, style: 'terracotta' },
      // Muros de arrecife protectores laterales
      { id: 'at-m1', x: 640, y: 448, w: 92, h: 64, height: 0.9, style: 'stone' },
      { id: 'at-m2', x: 868, y: 448, w: 92, h: 64, height: 0.9, style: 'stone' },
      // Topes pequeños en carriles abiertos
      { id: 'at-t1', x: 758, y: 185, w: 84, h: 42, height: 0.8, style: 'pillar' },
      { id: 'at-t2', x: 758, y: 733, w: 84, h: 42, height: 0.8, style: 'pillar' },
    ],
    bushes: [
      { id: 'at-b1', x: 215, y: 410, w: 110, h: 140 },
      { id: 'at-b2', x: 1275, y: 410, w: 110, h: 140 },
      { id: 'at-b3', x: 540, y: 115, w: 140, h: 72 },
      { id: 'at-b4', x: 920, y: 773, w: 140, h: 72 },
    ],
    playerSpawns: [
      { slot: 1, x: 145, y: 145 },
      { slot: 2, x: 1455, y: 815 },
      { slot: 3, x: 1455, y: 145 },
      { slot: 4, x: 145, y: 815 },
    ],
    cratePositions: [
      { x: 800, y: 480 },
      { x: 800, y: 412 },
      { x: 800, y: 548 },
      { x: 545, y: 338 },
      { x: 1055, y: 338 },
      { x: 545, y: 622 },
      { x: 1055, y: 622 },
      { x: 265, y: 205 },
      { x: 1335, y: 755 },
    ],
    weaponPads: [
      { x: 800, y: 120, weaponId: 'sniper' },
      { x: 800, y: 840, weaponId: 'sniper' },
      { x: 430, y: 480, weaponId: 'grenade' },
      { x: 1170, y: 480, weaponId: 'shotgun' },
    ],
    itemPads: [
      { x: 260, y: 760, kind: 'speed' },
      { x: 1340, y: 200, kind: 'speed' },
      { x: 640, y: 338, kind: 'shield' },
      { x: 960, y: 622, kind: 'medkit' },
    ],
  },

  // 4. RUINAS DEL TEMPLO — Fortaleza central y altar de botín
  {
    id: 'ruinas-del-templo',
    name: 'Ruinas del Templo',
    tagline: 'Fortaleza central · Altar de armas',
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    theme: {
      seaTop: '#3E8BA8',
      seaBottom: '#2B627D',
      waveColor: 'rgba(255,244,210,0.16)',
      foamColor: 'rgba(255,248,224,0.36)',
      rimColor: '#BFA266',
      floorBase: '#EFE6D0',
      floorAlt: '#E3D6B8',
      centerRingFill: 'rgba(255,222,125,0.44)',
      centerRingStroke: 'rgba(196,143,40,0.46)',
      lineColor: 'rgba(165,134,76,0.2)',
      cornerGrass: '#6BA353',
      bushBase: 'rgba(64,122,60,0.92)',
      bushMid: '#7DB558',
      bushLight: '#A2D17B',
      wallPalettes: {
        terracotta: { side: '#A68338', top: '#D4B059', rim: '#F2D68A' },
        stone: { side: '#7A746A', top: '#A8A092', rim: '#CFC8BA' },
        pillar: { side: '#995E45', top: '#C78265', rim: '#E5AA90' },
      },
    },
    walls: [
      // Anillo de columnas rotas alrededor del altar central
      { id: 'rt-c1', x: 585, y: 265, w: 140, h: 46, height: 1.0, style: 'terracotta' },
      { id: 'rt-c2', x: 875, y: 265, w: 140, h: 46, height: 1.0, style: 'terracotta' },
      { id: 'rt-c3', x: 585, y: 649, w: 140, h: 46, height: 1.0, style: 'terracotta' },
      { id: 'rt-c4', x: 875, y: 649, w: 140, h: 46, height: 1.0, style: 'terracotta' },
      { id: 'rt-v1', x: 585, y: 311, w: 48, h: 108, height: 1.0, style: 'stone' },
      { id: 'rt-v2', x: 967, y: 311, w: 48, h: 108, height: 1.0, style: 'stone' },
      { id: 'rt-v3', x: 585, y: 541, w: 48, h: 108, height: 1.0, style: 'stone' },
      { id: 'rt-v4', x: 967, y: 541, w: 48, h: 108, height: 1.0, style: 'stone' },
      // Columnas exteriores de esquina
      { id: 'rt-o1', x: 265, y: 235, w: 72, h: 72, height: 0.9, style: 'pillar' },
      { id: 'rt-o2', x: 1263, y: 235, w: 72, h: 72, height: 0.9, style: 'pillar' },
      { id: 'rt-o3', x: 265, y: 653, w: 72, h: 72, height: 0.9, style: 'pillar' },
      { id: 'rt-o4', x: 1263, y: 653, w: 72, h: 72, height: 0.9, style: 'pillar' },
    ],
    bushes: [
      { id: 'rt-b1', x: 390, y: 125, w: 130, h: 120 },
      { id: 'rt-b2', x: 1080, y: 125, w: 130, h: 120 },
      { id: 'rt-b3', x: 390, y: 715, w: 130, h: 120 },
      { id: 'rt-b4', x: 1080, y: 715, w: 130, h: 120 },
      { id: 'rt-b5', x: 330, y: 410, w: 115, h: 140 },
      { id: 'rt-b6', x: 1155, y: 410, w: 115, h: 140 },
    ],
    playerSpawns: [
      { slot: 1, x: 145, y: 145 },
      { slot: 2, x: 1455, y: 815 },
      { slot: 3, x: 1455, y: 145 },
      { slot: 4, x: 145, y: 815 },
    ],
    cratePositions: [
      { x: 690, y: 380 },
      { x: 910, y: 380 },
      { x: 690, y: 580 },
      { x: 910, y: 580 },
      { x: 480, y: 480 },
      { x: 1120, y: 480 },
      { x: 800, y: 155 },
      { x: 800, y: 805 },
    ],
    weaponPads: [
      { x: 750, y: 480, weaponId: 'sniper' },
      { x: 850, y: 480, weaponId: 'grenade' },
      { x: 225, y: 480, weaponId: 'shotgun' },
      { x: 1375, y: 480, weaponId: 'shotgun' },
    ],
    itemPads: [
      { x: 800, y: 420, kind: 'medkit' },
      { x: 800, y: 540, kind: 'shield' },
      { x: 465, y: 270, kind: 'speed' },
      { x: 1135, y: 690, kind: 'medkit' },
    ],
  },

  // 5. TALLER SOLAR — Coberturas asimétricas y mucha caja explosiva
  {
    id: 'taller-solar',
    name: 'Taller Solar',
    tagline: 'Cajas destructibles · Ideal para mortero',
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    theme: {
      seaTop: '#D97B29',
      seaBottom: '#B5571E',
      waveColor: 'rgba(255,240,200,0.16)',
      foamColor: 'rgba(255,232,179,0.34)',
      rimColor: '#5B6270',
      floorBase: '#E6E2DA',
      floorAlt: '#D8D3C9',
      centerRingFill: 'rgba(255,193,7,0.22)',
      centerRingStroke: 'rgba(91,98,112,0.36)',
      lineColor: 'rgba(91,98,112,0.16)',
      cornerGrass: '#E09A24',
      bushBase: 'rgba(42,118,86,0.92)',
      bushMid: '#3C9E74',
      bushLight: '#6AC49B',
      wallPalettes: {
        terracotta: { side: '#BA5A1A', top: '#E8832E', rim: '#F7B06A' },
        stone: { side: '#4A5161', top: '#6D768A', rim: '#9AA3B5' },
        pillar: { side: '#9E7812', top: '#D1A324', rim: '#F0CE65' },
      },
    },
    walls: [
      // Bloques de contención escalonados (asimetría controlada de doble rotación)
      { id: 'ts-1', x: 350, y: 170, w: 170, h: 52, height: 0.9, style: 'stone' },
      { id: 'ts-2', x: 1080, y: 738, w: 170, h: 52, height: 0.9, style: 'stone' },
      { id: 'ts-3', x: 1080, y: 190, w: 58, h: 156, height: 0.9, style: 'terracotta' },
      { id: 'ts-4', x: 462, y: 614, w: 58, h: 156, height: 0.9, style: 'terracotta' },
      { id: 'ts-5', x: 675, y: 365, w: 96, h: 56, height: 0.9, style: 'pillar' },
      { id: 'ts-6', x: 829, y: 539, w: 96, h: 56, height: 0.9, style: 'pillar' },
      { id: 'ts-7', x: 220, y: 448, w: 90, h: 64, height: 0.9, style: 'stone' },
      { id: 'ts-8', x: 1290, y: 448, w: 90, h: 64, height: 0.9, style: 'stone' },
    ],
    bushes: [
      { id: 'ts-b1', x: 580, y: 130, w: 130, h: 90 },
      { id: 'ts-b2', x: 890, y: 740, w: 130, h: 90 },
      { id: 'ts-b3', x: 340, y: 410, w: 100, h: 140 },
      { id: 'ts-b4', x: 1160, y: 410, w: 100, h: 140 },
    ],
    playerSpawns: [
      { slot: 1, x: 145, y: 145 },
      { slot: 2, x: 1455, y: 815 },
      { slot: 3, x: 1455, y: 145 },
      { slot: 4, x: 145, y: 815 },
    ],
    cratePositions: [
      // Muchas cajas destructibles agrupadas para el mortero
      { x: 766, y: 480 },
      { x: 834, y: 480 },
      { x: 540, y: 330 },
      { x: 604, y: 330 },
      { x: 996, y: 630 },
      { x: 1060, y: 630 },
      { x: 910, y: 240 },
      { x: 974, y: 240 },
      { x: 626, y: 720 },
      { x: 690, y: 720 },
      { x: 245, y: 315 },
      { x: 1355, y: 645 },
    ],
    weaponPads: [
      { x: 890, y: 400, weaponId: 'grenade' },
      { x: 710, y: 560, weaponId: 'grenade' },
      { x: 520, y: 480, weaponId: 'shotgun' },
      { x: 1080, y: 480, weaponId: 'sniper' },
    ],
    itemPads: [
      { x: 800, y: 165, kind: 'medkit' },
      { x: 800, y: 795, kind: 'medkit' },
      { x: 290, y: 690, kind: 'shield' },
      { x: 1310, y: 270, kind: 'speed' },
    ],
  },
];

export function getBrawlerMapById(id: string): ThemedArenaMap {
  return BRAWLER_MAPS.find((m) => m.id === id) ?? BRAWLER_MAPS[0];
}
