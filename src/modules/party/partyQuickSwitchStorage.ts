import type { PartyQuickSwitchSettings } from '../../types/party.ts';

const STORAGE_KEY = 'mystudent_party_quick_switch_v1';

export const DEFAULT_QUICK_SWITCH_SETTINGS: PartyQuickSwitchSettings = {
  shortcut: 'Alt+Q',
  muteVoiceOnSwitch: true,
  neutralPreset: 'study_summary',
  mode: 'classroom',
  targetSection: 'academic',
  customHeaderTitle: '',
  showReturnButton: true,
};

const RESERVED_COMBOS = new Set([
  'CTRL+W',
  'CTRL+T',
  'CTRL+N',
  'CTRL+SHIFT+N',
  'CTRL+SHIFT+T',
  'CTRL+R',
  'CTRL+L',
  'CTRL+Q',
  'CTRL+P',
  'CTRL+S',
  'CTRL+K', // Paleta de comandos de MyStudent
  'ALT+TAB',
  'ALT+F4',
  'ALT+LEFT',
  'ALT+RIGHT',
]);

function normalizeKeyToken(key: string, code?: string): string {
  if (code) {
    if (/^Key([A-Z])$/.test(code)) return code.slice(3);
    if (/^Digit([0-9])$/.test(code)) return code.slice(5);
  }
  const upper = key.trim().toUpperCase();
  if (upper === ' ') return 'SPACE';
  if (upper === 'ARROWUP') return 'UP';
  if (upper === 'ARROWDOWN') return 'DOWN';
  if (upper === 'ARROWLEFT') return 'LEFT';
  if (upper === 'ARROWRIGHT') return 'RIGHT';
  return upper;
}

export function formatKeyboardEventCombo(e: KeyboardEvent): string | null {
  const ignoredKeys = new Set([
    'CONTROL',
    'SHIFT',
    'ALT',
    'META',
    'ALTGRAPH',
    'CAPS LOCK',
    'CAPSLOCK',
    'OS',
  ]);
  const keyNorm = normalizeKeyToken(e.key, e.code);
  if (!keyNorm || ignoredKeys.has(keyNorm)) return null;

  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Meta');

  parts.push(keyNorm.length === 1 ? keyNorm.toUpperCase() : e.key);
  return parts.join('+');
}

export function validateQuickSwitchShortcut(combo: string): string | null {
  const trimmed = String(combo || '').trim();
  if (!trimmed) return 'El atajo no puede estar vacío.';

  const parts = trimmed.split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) {
    return 'Debes combinar al menos una tecla modificadora (Ctrl o Alt) con otra tecla.';
  }

  const mods = parts.slice(0, -1).map((m) => m.toUpperCase());
  const mainKey = parts[parts.length - 1].toUpperCase();

  if (mods.includes('META')) {
    return 'Las combinaciones con tecla Windows/Cmd están reservadas por el sistema.';
  }
  if (!mods.includes('CTRL') && !mods.includes('ALT')) {
    return 'Usa Ctrl o Alt en la combinación para no interferir al escribir.';
  }
  if (/^F([1-9]|1[0-2])$/.test(mainKey) || mainKey === 'ESCAPE' || mainKey === 'TAB') {
    return 'Teclas de función, Escape o Tab están reservadas por el navegador o modales.';
  }

  const canonical = [...mods.sort(), mainKey].join('+');
  // Rebuild human canonical for reserved lookup: CTRL / ALT / SHIFT order
  const orderedMods = ['CTRL', 'ALT', 'SHIFT'].filter((m) => mods.includes(m));
  const checkKey = [...orderedMods, mainKey].join('+');
  if (RESERVED_COMBOS.has(checkKey) || RESERVED_COMBOS.has(canonical)) {
    return `La combinación "${trimmed}" está reservada por el navegador o por MyStudent.`;
  }

  return null;
}

export function matchesQuickSwitchShortcut(e: KeyboardEvent, shortcut: string): boolean {
  if (typeof e.getModifierState === 'function' && e.getModifierState('AltGraph')) {
    return false;
  }
  const parts = String(shortcut || DEFAULT_QUICK_SWITCH_SETTINGS.shortcut)
    .split('+')
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean);
  if (parts.length < 2) return false;

  const expectedMods = new Set(parts.slice(0, -1));
  const expectedKey = parts[parts.length - 1];

  if (Boolean(e.ctrlKey) !== expectedMods.has('CTRL')) return false;
  if (Boolean(e.altKey) !== expectedMods.has('ALT')) return false;
  if (Boolean(e.shiftKey) !== expectedMods.has('SHIFT')) return false;
  if (e.metaKey && !expectedMods.has('META')) return false;

  const actualByCode = normalizeKeyToken(e.key, e.code);
  const actualByKey = normalizeKeyToken(e.key);
  return actualByCode === expectedKey || actualByKey === expectedKey;
}

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (target.closest('[contenteditable="true"], [role="textbox"]')) return true;
  return false;
}

const VALID_MODES = new Set([
  'classroom',
  'mystudent_section',
  'study_summary',
  'review_notes',
]);
const VALID_SECTIONS = new Set([
  'dashboard',
  'academic',
  'notes',
  'classes',
  'calendar',
  'schedule',
]);

export function loadQuickSwitchSettings(): PartyQuickSwitchSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_QUICK_SWITCH_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PartyQuickSwitchSettings>;
    const shortcut =
      typeof parsed.shortcut === 'string' && !validateQuickSwitchShortcut(parsed.shortcut)
        ? parsed.shortcut
        : DEFAULT_QUICK_SWITCH_SETTINGS.shortcut;
    const neutralPreset =
      parsed.neutralPreset === 'review_notes' ? 'review_notes' : 'study_summary';
    const mode =
      typeof parsed.mode === 'string' && VALID_MODES.has(parsed.mode)
        ? (parsed.mode as PartyQuickSwitchSettings['mode'])
        : parsed.neutralPreset === 'review_notes'
        ? 'review_notes'
        : DEFAULT_QUICK_SWITCH_SETTINGS.mode;
    const targetSection =
      typeof parsed.targetSection === 'string' && VALID_SECTIONS.has(parsed.targetSection)
        ? (parsed.targetSection as PartyQuickSwitchSettings['targetSection'])
        : DEFAULT_QUICK_SWITCH_SETTINGS.targetSection;

    return {
      shortcut,
      muteVoiceOnSwitch:
        typeof parsed.muteVoiceOnSwitch === 'boolean'
          ? parsed.muteVoiceOnSwitch
          : DEFAULT_QUICK_SWITCH_SETTINGS.muteVoiceOnSwitch,
      neutralPreset,
      mode,
      targetSection,
      customHeaderTitle:
        typeof parsed.customHeaderTitle === 'string' ? parsed.customHeaderTitle.slice(0, 80) : '',
      showReturnButton:
        typeof parsed.showReturnButton === 'boolean' ? parsed.showReturnButton : true,
    };
  } catch {
    return DEFAULT_QUICK_SWITCH_SETTINGS;
  }
}

export function saveQuickSwitchSettings(settings: PartyQuickSwitchSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}
