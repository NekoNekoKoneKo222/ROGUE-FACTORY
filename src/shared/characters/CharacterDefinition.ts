import { CharacterId } from '../types';

export interface AbilitySlotInfo {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  cooldown?: number;
  maxCharge?: number;
  damageText?: string;
}

export interface CharacterDefinition {
  id: CharacterId;
  name: string;
  title: string;
  archetype: string;
  color: string; // Signature base color
  accentColor: string; // Secondary VFX color
  summary: string;
  altColors: [string, string, string, string]; // 1P..4P
  trimColors: [string, string, string, string]; // 1P..4P trim
  normal: AbilitySlotInfo;
  special: AbilitySlotInfo;
  charge: AbilitySlotInfo;
  passive: AbilitySlotInfo;
  aiPreferredRange: { min: number; max: number };
  aiStyle: 'RANGED' | 'RHYTHM' | 'MELEE' | 'CONTROL' | 'CHAIN' | 'TRICKSTER';
}
