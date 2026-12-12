import * as THREE from 'three';

export interface AsphaltTextureSet {
  dryRoughnessMap: THREE.DataTexture;
  wetRoughnessMap: THREE.DataTexture;
  bumpMap: THREE.DataTexture;
  dispose: () => void;
}

export interface MasonryTextureSet {
  plasterBumpMap: THREE.DataTexture;
  paverBumpMap: THREE.DataTexture;
  dispose: () => void;
}

function hash2D(x: number, y: number, seed: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

/**
 * Tileable smooth value noise on an integer period `period` so RepeatWrapping has zero seams.
 */
function periodicValueNoise(nx: number, ny: number, period: number, seed: number): number {
  const gx = nx * period;
  const gy = ny * period;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;

  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const x0 = ((ix % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((iy % period) + period) % period;
  const y1 = (y0 + 1) % period;

  const c00 = hash2D(x0, y0, seed);
  const c10 = hash2D(x1, y0, seed);
  const c01 = hash2D(x0, y1, seed);
  const c11 = hash2D(x1, y1, seed);

  const top = c00 + (c10 - c00) * ux;
  const bot = c01 + (c11 - c01) * ux;
  return top + (bot - top) * uy;
}

function buildGrayscaleDataTexture(
  size: number,
  repeatX: number,
  repeatY: number,
  pixelFn: (u: number, v: number, px: number, py: number) => number,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const val = Math.max(0, Math.min(255, Math.round(pixelFn(u, v, x, y) * 255)));
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates zero-network-overhead procedural asphalt aggregate & wet rain-puddle roughness maps.
 * - Dry weather: fine mineral aggregate roughness (0.74 - 0.90)
 * - Rain weather: mirror-smooth puddles (0.05 - 0.11) with damp transitions (0.34 - 0.50)
 */
export function createAsphaltTextures(size = 128): AsphaltTextureSet {
  const dryRoughnessMap = buildGrayscaleDataTexture(size, 12, 12, (u, v, px, py) => {
    const grain = hash2D(px, py, 11);
    const patch = periodicValueNoise(u, v, 6, 23);
    return 0.74 + grain * 0.1 + patch * 0.07;
  });

  const wetRoughnessMap = buildGrayscaleDataTexture(size, 6, 6, (u, v, px, py) => {
    const macro = periodicValueNoise(u, v, 4, 37);
    const detail = periodicValueNoise(u, v, 8, 53);
    const fbm = macro * 0.68 + detail * 0.32;
    const grain = hash2D(px, py, 19) * 0.04;
    // Puddle basins where fbm < 0.46 drop to glossy water sheen (0.06)
    if (fbm < 0.43) {
      return 0.06 + grain * 0.4;
    }
    if (fbm < 0.52) {
      const t = (fbm - 0.43) / 0.09;
      return 0.06 + t * 0.34 + grain;
    }
    return 0.4 + (fbm - 0.52) * 0.28 + grain;
  });

  const bumpMap = buildGrayscaleDataTexture(size, 14, 14, (_u, _v, px, py) => {
    return 0.4 + hash2D(px, py, 71) * 0.45;
  });

  return {
    dryRoughnessMap,
    wetRoughnessMap,
    bumpMap,
    dispose: () => {
      dryRoughnessMap.dispose();
      wetRoughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Generates subtle plaster stucco and masonry coursework relief maps for miniature facades & pavers.
 */
export function createMasonryTextures(size = 128): MasonryTextureSet {
  const plasterBumpMap = buildGrayscaleDataTexture(size, 4, 4, (u, v, px, py) => {
    const stucco = periodicValueNoise(u, v, 8, 91) * 0.35 + hash2D(px, py, 103) * 0.25;
    // Subtle horizontal masonry course line every 16 pixels
    const mortar = py % 16 === 0 ? -0.18 : 0;
    return 0.5 + stucco + mortar;
  });

  const paverBumpMap = buildGrayscaleDataTexture(size, 8, 8, (u, v, px, py) => {
    const stone = periodicValueNoise(u, v, 6, 131) * 0.25 + hash2D(px, py, 149) * 0.18;
    const seamX = px % 32 === 0 ? -0.22 : 0;
    const seamY = py % 32 === 0 ? -0.22 : 0;
    return 0.55 + stone + Math.min(seamX, seamY);
  });

  return {
    plasterBumpMap,
    paverBumpMap,
    dispose: () => {
      plasterBumpMap.dispose();
      paverBumpMap.dispose();
    },
  };
}
