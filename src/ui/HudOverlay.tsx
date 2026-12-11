import { useEffect, useState } from 'react';
import { Eye, HelpCircle, X } from 'lucide-react';
import { defaultWorldEngine, type WorldEngine } from '@/sim/worldEngine';
import { useCityStore } from '@/store/useCityStore';
import { CameraPresets } from '@/ui/CameraPresets';
import { InspectorCard } from '@/ui/InspectorCard';
import { PerfOverlay } from '@/ui/PerfOverlay';
import { TimeWeatherBar } from '@/ui/TimeWeatherBar';
import { cityAudioManager } from '@/utils/audioManager';

interface HudOverlayProps {
  engine?: WorldEngine;
}

const SHORTCUTS = [
  ['Space', 'Play / Pause simulation'],
  ['1 – 4', 'Camera angles'],
  ['N', 'Toggle Day / Night'],
  ['R', 'Toggle Rain / Clear'],
  ['H', 'Photo Mode (hide HUD)'],
  ['P', 'Toggle perf details'],
  ['?', 'Show / hide shortcuts'],
  ['Esc', 'Close card / exit follow'],
] as const;

/**
 * Main responsive HUD shell, audio sync bridge, Photo Mode, and global keyboard shortcut handler.
 */
export function HudOverlay({ engine = defaultWorldEngine }: HudOverlayProps) {
  const [showHelp, setShowHelp] = useState(false);
  const soundEnabled = useCityStore((s) => s.soundEnabled);
  const soundVolume = useCityStore((s) => s.soundVolume);
  const weather = useCityStore((s) => s.weather);
  const timeOfDay = useCityStore((s) => s.timeOfDay);
  const simSpeed = useCityStore((s) => s.simSpeed);
  const hudHidden = useCityStore((s) => s.hudHidden);
  const toggleHudHidden = useCityStore((s) => s.toggleHudHidden);

  useEffect(() => {
    cityAudioManager.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    cityAudioManager.setVolume(soundVolume);
  }, [soundVolume]);

  useEffect(() => {
    cityAudioManager.setWeather(weather);
  }, [weather]);

  useEffect(() => {
    cityAudioManager.setTimeOfDay(timeOfDay);
  }, [timeOfDay]);

  useEffect(() => {
    cityAudioManager.setPaused(simSpeed === 0);
  }, [simSpeed]);

  // Auto-pause ambient audio when browser tab is hidden and dispose cleanly on unmount
  useEffect(() => {
    const handleVisibility = () => {
      const paused = document.hidden || useCityStore.getState().simSpeed === 0;
      cityAudioManager.setPaused(paused);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      cityAudioManager.dispose();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Never hijack browser shortcuts like Ctrl+R, Cmd+P, Alt+1
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const store = useCityStore.getState();

      if (e.code === 'Space') {
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault();
        store.togglePlayPause();
      } else if (e.key === 'Escape') {
        setShowHelp(false);
        store.clearSelection();
      } else if (e.key === '1') {
        store.setCameraPreset('overview');
      } else if (e.key === '2') {
        store.setCameraPreset('plaza');
      } else if (e.key === '3') {
        store.setCameraPreset('downtown');
      } else if (e.key === '4') {
        store.setCameraPreset('topdown');
      } else if (e.key === 'n' || e.key === 'N') {
        const isCurrentlyNight = store.timeOfDay < 6.5 || store.timeOfDay >= 18.5;
        store.setAutoCycleTime(false);
        store.setTimeOfDay(isCurrentlyNight ? 12.5 : 21.8);
      } else if (e.key === 'r' || e.key === 'R') {
        store.toggleWeather();
      } else if (e.key === 'p' || e.key === 'P') {
        store.togglePerfOverlay();
      } else if (e.key === 'h' || e.key === 'H') {
        store.toggleHudHidden();
      } else if (e.key === '?') {
        setShowHelp((v) => !v);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (hudHidden) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex items-end justify-end p-4">
        <button
          type="button"
          onClick={toggleHudHidden}
          aria-label="Show HUD"
          className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-white/15 bg-stone-950/70 px-3 py-1.5 text-xs font-medium text-stone-200 shadow-lg backdrop-blur-md transition hover:bg-stone-900/90 hover:text-white"
        >
          <Eye className="h-3.5 w-3.5 text-amber-300" />
          Show HUD (H)
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-5">
      {/* Top row: CITY SIM telemetry card (left) + Help & Navigation drawer (right) */}
      <div className="flex items-start justify-between gap-3">
        <PerfOverlay engine={engine} />
        <div className="flex items-start gap-2">
          <button
            type="button"
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard shortcuts"
            aria-expanded={showHelp}
            onClick={() => setShowHelp((v) => !v)}
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-stone-950/65 text-stone-200 shadow-lg backdrop-blur-md transition hover:border-amber-300/40 hover:bg-stone-900/80"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
          <CameraPresets engine={engine} />
        </div>
      </div>

      {/* Optional Keyboard Shortcuts Popover */}
      {showHelp && (
        <div
          role="dialog"
          aria-label="Keyboard shortcuts"
          className="pointer-events-auto fixed top-16 right-4 z-30 w-64 rounded-2xl border border-white/15 bg-stone-950/90 p-3.5 text-xs text-stone-100 shadow-2xl backdrop-blur-xl sm:right-16"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold tracking-wider text-amber-300 uppercase">Shortcuts</span>
            <button
              type="button"
              aria-label="Close shortcuts"
              onClick={() => setShowHelp(false)}
              className="rounded-md p-1 text-stone-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 space-y-1.5">
            {SHORTCUTS.map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-2">
                <span className="text-stone-300">{label}</span>
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                  {key}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom area: Contextual InspectorCard + Floating Time/Weather Dock */}
      <div className="flex flex-col items-center gap-3">
        <div className="flex w-full justify-center">
          <InspectorCard engine={engine} />
        </div>
        <TimeWeatherBar />
      </div>
    </div>
  );
}
