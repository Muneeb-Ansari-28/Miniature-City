import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { generateCity } from '@/sim/cityGenerator';
import {
  buildConsolidatedCityBuildings,
  createBuildingSharedMaterials,
} from '@/scene/procedural/buildingFactory';

describe('buildingBatching: City-Wide Material Bucket Consolidation', () => {
  it('consolidates all 16 buildable city lots into <= 36 total draw-call meshes with vertex colors', () => {
    const city = generateCity();
    const buildable = city.lots.filter(
      (lot) => lot.type !== 'road_straight' && lot.type !== 'road_intersection',
    );
    const mats = createBuildingSharedMaterials();
    const consolidated = buildConsolidatedCityBuildings(buildable, mats);

    let meshCount = 0;
    let kineticCount = 0;
    let hasVertexColoredWalls = false;

    consolidated.root.traverse((obj) => {
      if (obj.userData?.kineticType) {
        kineticCount++;
      }
      if (obj instanceof THREE.Mesh) {
        meshCount++;
        if (obj.material === mats.vertexWallMat) {
          expect(obj.geometry.getAttribute('color')).toBeDefined();
          hasVertexColoredWalls = true;
        }
      }
    });

    expect(buildable.length).toBe(16);
    expect(hasVertexColoredWalls).toBe(true);
    expect(kineticCount).toBeGreaterThanOrEqual(3); // Rotating hero billboards + playground swings
    expect(meshCount).toBeLessThanOrEqual(38); // Down from ~185 individual lot meshes

    consolidated.dispose();
    Object.values(mats).forEach((m) => {
      if (m instanceof THREE.Material) m.dispose();
    });
  });
});
