type ScreenshotFn = () => string | null;

let activeScreenshotFn: ScreenshotFn | null = null;

/**
 * Registers an on-demand synchronous WebGL frame capture callback so `<Canvas>`
 * can run with `preserveDrawingBuffer: false` (zero-copy hardware swap chain)
 * while still supporting crisp PNG screenshot exports on button click.
 */
export function registerScreenshotHandler(fn: ScreenshotFn | null): void {
  activeScreenshotFn = fn;
}

export function triggerCityScreenshot(filename: string): void {
  try {
    let dataUrl = activeScreenshotFn ? activeScreenshotFn() : null;
    if (!dataUrl && typeof document !== 'undefined') {
      const canvas = document.querySelector('canvas');
      if (canvas) dataUrl = canvas.toDataURL('image/png');
    }
    if (!dataUrl || typeof document === 'undefined') return;
    const link = document.createElement('a');
    link.download = filename;
    link.href = dataUrl;
    link.click();
  } catch {
    // Ignore if canvas capture is unavailable in headless/test JSDOM
  }
}
