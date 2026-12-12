import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createAsphaltTextures,
  createMasonryTextures,
} from '@/scene/procedural/surfaceMaterials';

describe('surfaceMaterials: Procedural Micro-Surface & Puddle Maps', () => {
  it('generates tileable dry and wet asphalt puddle roughness maps with valid contrast', () => {
    const asphalt = createAsphaltTextures(64);
    expect(asphalt.dryRoughnessMap).toBeInstanceOf(THREE.DataTexture);
    expect(asphalt.wetRoughnessMap).toBeInstanceOf(THREE.DataTexture);
    expect(asphalt.dryRoughnessMap.wrapS).toBe(THREE.RepeatWrapping);
    expect(asphalt.wetRoughnessMap.wrapT).toBe(THREE.RepeatWrapping);

    const wetData = asphalt.wetRoughnessMap.image.data as Uint8Array;
    let minVal = 255;
    let maxVal = 0;
    for (let i = 0; i < wetData.length; i += 4) {
      const r = wetData[i]!;
      if (r < minVal) minVal = r;
      if (r > maxVal) maxVal = r;
    }
    // Puddles should contain mirror-glossy low roughness (< 35/255) alongside damp asphalt (> 95/255)
    expect(minVal).toBeLessThan(35);
    expect(maxVal).toBeGreaterThan(95);

    asphalt.dispose();
  });

  it('generates tileable plaster and paver bump maps and disposes cleanly', () => {
    const masonry = createMasonryTextures(64);
    expect(masonry.plasterBumpMap.image.width).toBe(64);
    expect(masonry.paverBumpMap.wrapS).toBe(THREE.RepeatWrapping);
    masonry.dispose();
  });
});
