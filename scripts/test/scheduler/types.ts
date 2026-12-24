export type Slot = 't1' | 't2';

export interface Job {
  id: string;
  files: string[];
  backend: 'fast' | 'unit' | 'integration' | 'e2e';
  weight: number;
  workers: number;
  scopes: string[];
  needsSlot: boolean;
  garage: boolean;
  realtime: boolean;
}

export interface Options {
  autoStart?: boolean;
  maxWorkers: number;
  waitTimeout: number;
  slot?: Slot;
}
