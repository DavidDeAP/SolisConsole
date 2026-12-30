export type ImpostorPhase =
  | 'lobby'
  | 'deal'
  | 'speaking'
  | 'round_end'
  | 'revealing'
  | 'revealed';

export type ImpostorCategoryId =
  | 'all'
  | 'comida'
  | 'animales'
  | 'lugares'
  | 'cultura'
  | 'objetos'
  | 'deportes'
  | 'profesiones';

export interface ImpostorCategoryMeta {
  id: ImpostorCategoryId;
  label: string;
}

export interface ImpostorConfig {
  impostorCount: number;
  category: ImpostorCategoryId;
}

export interface ImpostorPublicPlayer {
  slot: number;
  name: string;
  color: string;
  seen: boolean;
  /** Orden de turno fijo (0..n-1) asignado durante la partida */
  turnIndex: number;
}

export interface ImpostorRevealResult {
  impostorSlots: number[];
  impostorNames: string[];
  secretWord: string;
  categoryLabel: string;
}

/**
 * Snapshot público enviado a la TV y a todos los móviles.
 * GARANTÍA DE SEGURIDAD: `reveal` es estrictamente `null` hasta la fase `revealed`
 * (y durante `revealing` solo se envía el índice del barrido dramático `sweepSlot`).
 */
export interface ImpostorPublicSnapshot {
  phase: ImpostorPhase;
  roundId: number;
  config: ImpostorConfig;
  maxImpostors: number;
  categoryLabel: string;
  players: ImpostorPublicPlayer[];
  seenCount: number;
  totalPlayers: number;
  /** Vuelta de palabras actual (1, 2, 3...) */
  speakingRound: number;
  /** Índice dentro del array ordenado `turnOrder` */
  currentTurnPos: number;
  /** Slots ordenados con el orden fijo de toda la partida */
  turnOrder: number[];
  /** Slot destacado durante el barrido animado de revelación */
  revealSweepSlot: number | null;
  /** Solo relleno cuando phase === 'revealed' */
  reveal: ImpostorRevealResult | null;
  /** Contador de secuencia para disparar sonidos discretos en la TV */
  eventSeq: number;
  lastEvent: 'none' | 'seen' | 'turn' | 'round_end' | 'reveal_start' | 'reveal_done';
}

/**
 * Payload estrictamente PRIVADO emitido por socket individual.
 * Al impostor JAMÁS se le incluye el campo `word`.
 */
export type ImpostorPrivatePayload =
  | {
      roundId: number;
      role: 'civilian';
      categoryLabel: string;
      word: string;
      seen: boolean;
    }
  | {
      roundId: number;
      role: 'impostor';
      categoryLabel: string;
      seen: boolean;
    };

export type ImpostorHostAction =
  | { action: 'set_config'; impostorCount?: number; category?: ImpostorCategoryId }
  | { action: 'start' }
  | { action: 'force_speaking' }
  | { action: 'next_turn' }
  | { action: 'next_speaking_round' }
  | { action: 'reveal' }
  | { action: 'new_game' }
  | { action: 'change_options' };
