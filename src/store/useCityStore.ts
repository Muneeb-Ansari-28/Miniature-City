import { create } from 'zustand';
import { ALLOWED_SIM_SPEEDS, DEFAULT_TIME_OF_DAY } from '@/config/constants';
import { normalizeTimeOfDay } from '@/sim/atmosphereSim';
import type { CameraPresetId, SimSpeed, WeatherMode } from '@/sim/types';

const STORAGE_KEY = 'miniature-city-prefs-v1';

interface PersistedPrefs {
  highQuality?: boolean;
  showPerfOverlay?: boolean;
  soundVolume?: number;
}

function loadPrefs(): PersistedPrefs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as PersistedPrefs;
  } catch {
    return {};
  }
}

function savePrefs(patch: PersistedPrefs): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const merged = { ...loadPrefs(), ...patch };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export interface CityStoreState {
  timeOfDay: number;
  autoCycleTime: boolean;
  simSpeed: SimSpeed;
  lastNonZeroSpeed: SimSpeed;
  weather: WeatherMode;
  soundEnabled: boolean;
  soundVolume: number;
  showPerfOverlay: boolean;
  highQuality: boolean;
  hudHidden: boolean;
  cameraPreset: CameraPresetId;
  cameraPresetVersion: number;
  selectedPoiId: string | null;
  poiFocusVersion: number;
  followedVehicleId: string | null;
  followedAnimalId: string | null;
  isSceneReady: boolean;

  setTimeOfDay: (hours: number) => void;
  setAutoCycleTime: (enabled: boolean) => void;
  toggleAutoCycleTime: () => void;
  setSimSpeed: (speed: number) => void;
  togglePlayPause: () => void;
  setWeather: (weather: WeatherMode) => void;
  toggleWeather: () => void;
  toggleSound: () => void;
  setSoundVolume: (volume: number) => void;
  togglePerfOverlay: () => void;
  toggleHighQuality: () => void;
  toggleHudHidden: () => void;
  setCameraPreset: (preset: CameraPresetId) => void;
  selectPoi: (poiId: string | null) => void;
  followVehicle: (vehicleId: string | null) => void;
  followAnimal: (animalId: string | null) => void;
  clearSelection: () => void;
  setSceneReady: (ready: boolean) => void;
}

function clampSimSpeed(raw: number): SimSpeed {
  let closest: SimSpeed = 1;
  let minDiff = Infinity;
  for (const allowed of ALLOWED_SIM_SPEEDS) {
    const diff = Math.abs(raw - allowed);
    if (diff < minDiff) {
      minDiff = diff;
      closest = allowed;
    }
  }
  return closest;
}

const initialPrefs = loadPrefs();

export const useCityStore = create<CityStoreState>((set) => ({
  timeOfDay: DEFAULT_TIME_OF_DAY,
  autoCycleTime: false,
  simSpeed: 1,
  lastNonZeroSpeed: 1,
  weather: 'clear',
  soundEnabled: false,
  soundVolume: typeof initialPrefs.soundVolume === 'number' ? initialPrefs.soundVolume : 0.7,
  showPerfOverlay:
    typeof initialPrefs.showPerfOverlay === 'boolean' ? initialPrefs.showPerfOverlay : true,
  highQuality: typeof initialPrefs.highQuality === 'boolean' ? initialPrefs.highQuality : true,
  hudHidden: false,
  cameraPreset: 'overview',
  cameraPresetVersion: 0,
  selectedPoiId: null,
  poiFocusVersion: 0,
  followedVehicleId: null,
  followedAnimalId: null,
  isSceneReady: false,

  setTimeOfDay: (hours) =>
    set({
      timeOfDay: normalizeTimeOfDay(hours),
    }),

  setAutoCycleTime: (enabled) => set({ autoCycleTime: enabled }),

  toggleAutoCycleTime: () =>
    set((state) => ({
      autoCycleTime: !state.autoCycleTime,
    })),

  setSimSpeed: (speed) =>
    set((state) => {
      const clamped = clampSimSpeed(speed);
      return {
        simSpeed: clamped,
        lastNonZeroSpeed: clamped > 0 ? clamped : state.lastNonZeroSpeed,
      };
    }),

  togglePlayPause: () =>
    set((state) => ({
      simSpeed: state.simSpeed === 0 ? state.lastNonZeroSpeed : 0,
    })),

  setWeather: (weather) => set({ weather }),

  toggleWeather: () =>
    set((state) => ({
      weather: state.weather === 'clear' ? 'rain' : 'clear',
    })),

  toggleSound: () =>
    set((state) => ({
      soundEnabled: !state.soundEnabled,
    })),

  setSoundVolume: (volume) => {
    const clamped = Math.max(0, Math.min(1, volume));
    savePrefs({ soundVolume: clamped });
    set({ soundVolume: clamped });
  },

  togglePerfOverlay: () =>
    set((state) => {
      const next = !state.showPerfOverlay;
      savePrefs({ showPerfOverlay: next });
      return { showPerfOverlay: next };
    }),

  toggleHighQuality: () =>
    set((state) => {
      const next = !state.highQuality;
      savePrefs({ highQuality: next });
      return { highQuality: next };
    }),

  toggleHudHidden: () =>
    set((state) => ({
      hudHidden: !state.hudHidden,
    })),

  setCameraPreset: (preset) =>
    set((state) => ({
      cameraPreset: preset,
      cameraPresetVersion: state.cameraPresetVersion + 1,
      selectedPoiId: null,
      followedVehicleId: null,
      followedAnimalId: null,
    })),

  selectPoi: (poiId) =>
    set((state) => ({
      selectedPoiId: poiId,
      poiFocusVersion: poiId ? state.poiFocusVersion + 1 : state.poiFocusVersion,
      followedVehicleId: null,
      followedAnimalId: null,
    })),

  followVehicle: (vehicleId) =>
    set({
      followedVehicleId: vehicleId,
      followedAnimalId: null,
      selectedPoiId: null,
    }),

  followAnimal: (animalId) =>
    set({
      followedAnimalId: animalId,
      followedVehicleId: null,
      selectedPoiId: null,
    }),

  clearSelection: () =>
    set({
      selectedPoiId: null,
      followedVehicleId: null,
      followedAnimalId: null,
    }),

  setSceneReady: (ready) => set({ isSceneReady: ready }),
}));
