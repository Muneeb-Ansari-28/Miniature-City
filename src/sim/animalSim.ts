import { SIDEWALK_HEIGHT } from '@/config/constants';
import { createPRNG, type SeededPRNG } from '@/sim/prng';
import type { GeneratedCity, PedestrianAgent, Vec3 } from '@/sim/types';

export type AnimalType = 'dog' | 'cat' | 'pigeon' | 'bird_nest';

export interface AnimalAgent {
  id: string;
  type: AnimalType;
  position: Vec3;
  homePos?: Vec3;
  rotationY: number;
  scale: number;
  color: string;
  state: 'idle' | 'walking' | 'sleeping' | 'pecking';
  pedestrianOwnerId?: string;
  tetherOffset?: { dx: number; dz: number };
  nestEggs?: number;
  peckTimer?: number;
  hopPhase?: number;
}

function lotLocalToWorld(
  worldPos: Vec3,
  rotationY: number,
  lx: number,
  ly: number,
  lz: number,
): Vec3 {
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  return {
    x: Number((worldPos.x + lx * cos + lz * sin).toFixed(3)),
    y: Number((worldPos.y + ly).toFixed(3)),
    z: Number((worldPos.z - lx * sin + lz * cos).toFixed(3)),
  };
}

/**
 * Creates the initial living roster of urban pets, strays, plaza pigeons, and rooftop nests.
 * Every position is derived deterministically from `city.lots` and `prng` — zero hardcoded road overlaps.
 */
export function createAnimalRoster(
  city: GeneratedCity,
  pedestrians: PedestrianAgent[],
  prng: SeededPRNG = createPRNG(1337),
): AnimalAgent[] {
  const animals: AnimalAgent[] = [];
  let idCounter = 1;

  // 1. Dogs (4 total: 3 leashed walking dogs + 1 resting cafe companion)
  const walkingPeds = pedestrians.filter((p) => p.state === 'walking');
  const dog1Owner = walkingPeds[0] ?? pedestrians[0];
  const dog2Owner = walkingPeds[2] ?? pedestrians[1];
  const dog3Owner = walkingPeds[4] ?? pedestrians[2];

  if (dog1Owner) {
    animals.push({
      id: `animal_${idCounter++}`,
      type: 'dog',
      position: {
        x: dog1Owner.position.x - 0.35,
        y: dog1Owner.position.y,
        z: dog1Owner.position.z - 0.25,
      },
      rotationY: dog1Owner.yaw,
      scale: 0.85,
      color: '#d48c46', // Shiba Inu orange/tan
      state: 'walking',
      pedestrianOwnerId: dog1Owner.id,
      tetherOffset: { dx: -0.32, dz: -0.3 },
    });
  }

  if (dog2Owner) {
    animals.push({
      id: `animal_${idCounter++}`,
      type: 'dog',
      position: {
        x: dog2Owner.position.x + 0.3,
        y: dog2Owner.position.y,
        z: dog2Owner.position.z - 0.35,
      },
      rotationY: dog2Owner.yaw,
      scale: 0.92,
      color: '#e3a857', // Golden Retriever warm gold
      state: 'walking',
      pedestrianOwnerId: dog2Owner.id,
      tetherOffset: { dx: 0.3, dz: -0.3 },
    });
  }

  if (dog3Owner) {
    animals.push({
      id: `animal_${idCounter++}`,
      type: 'dog',
      position: {
        x: dog3Owner.position.x - 0.28,
        y: dog3Owner.position.y,
        z: dog3Owner.position.z - 0.3,
      },
      rotationY: dog3Owner.yaw,
      scale: 0.8,
      color: '#5a3d28', // Chocolate Lab
      state: 'walking',
      pedestrianOwnerId: dog3Owner.id,
      tetherOffset: { dx: -0.28, dz: -0.28 },
    });
  }

  // Resting dog 4: Cafe companion resting on the frontage sidewalk
  const dogPatioLot =
    city.lots.find((lot) => lot.poiId === 'bean-steam-cafe') ??
    city.lots.find((lot) => lot.type === 'restaurant');
  if (dogPatioLot) {
    const pos = lotLocalToWorld(
      dogPatioLot.worldPos,
      dogPatioLot.rotationY,
      -1.5,
      SIDEWALK_HEIGHT + 0.02,
      city.tileSize * 0.5 - 0.35,
    );
    animals.push({
      id: `animal_${idCounter++}`,
      type: 'dog',
      position: pos,
      rotationY: dogPatioLot.rotationY + Math.PI * 0.85,
      scale: 0.88,
      color: '#d48c46',
      state: 'idle',
    });
  }

  // 2. Cats (4 total: lot-derived perches on park borders, plaza rim, and cafe stoops)
  const westParkLot =
    city.lots.find((lot) => lot.assetId === 'park_pocket') ??
    city.lots.find((lot) => lot.type === 'park');
  const eastParkLot =
    city.lots.find((lot) => lot.assetId === 'park_pocket_east') ??
    city.lots.filter((lot) => lot.type === 'park')[1] ??
    westParkLot;
  const plazaLot = city.lots.find((lot) => lot.type === 'plaza');
  const cafeLot =
    city.lots.find((lot) => lot.poiId === 'bean-steam-cafe') ??
    city.lots.find((lot) => lot.type === 'restaurant');

  if (westParkLot) {
    // Cat 1: Curled up asleep on the West Playground perimeter bench/border (never in traffic)
    animals.push({
      id: `animal_${idCounter++}`,
      type: 'cat',
      position: lotLocalToWorld(westParkLot.worldPos, 0, 0.0, SIDEWALK_HEIGHT + 0.42, 2.25),
      rotationY: 0.25,
      scale: 0.75,
      color: '#e07a5f', // Ginger Tabby
      state: 'sleeping',
    });
  }

  if (plazaLot) {
    // Cat 2: Sunbathing on the north stone bench of Harbor Plaza
    animals.push({
      id: `animal_${idCounter++}`,
      type: 'cat',
      position: lotLocalToWorld(plazaLot.worldPos, 0, 2.1, SIDEWALK_HEIGHT + 0.42, 0.2),
      rotationY: -Math.PI * 0.45,
      scale: 0.72,
      color: '#2b2d36', // Black & white tuxedo
      state: 'idle',
    });
  }

  if (cafeLot) {
    // Cat 3: Sitting on the sunny storefront stoop of Bean & Steam Cafe
    animals.push({
      id: `animal_${idCounter++}`,
      type: 'cat',
      position: lotLocalToWorld(
        cafeLot.worldPos,
        cafeLot.rotationY,
        1.65,
        SIDEWALK_HEIGHT + 0.22,
        city.tileSize * 0.5 - 0.5,
      ),
      rotationY: cafeLot.rotationY + 0.3,
      scale: 0.7,
      color: '#f4a261', // Calico tricolor
      state: 'idle',
    });
  }

  if (eastParkLot) {
    // Cat 4: Lounging on the stone flowerbed border in East Botanical Garden
    animals.push({
      id: `animal_${idCounter++}`,
      type: 'cat',
      position: lotLocalToWorld(eastParkLot.worldPos, 0, -0.1, SIDEWALK_HEIGHT + 0.34, -1.55),
      rotationY: Math.PI * 0.85,
      scale: 0.74,
      color: '#e2d4c0', // Siamese cream
      state: 'sleeping',
    });
  }

  // 3. Ground Pigeons (10 total: 5 in Harbor Plaza apron, 5 in Botanical Garden)
  const pigeonColors = ['#708090', '#556270', '#88929a', '#606c76', '#4a5568'];
  if (plazaLot) {
    const plazaPigeonOffsets: [number, number][] = [
      [-1.5, -1.9],
      [-0.6, -2.1],
      [1.3, -1.6],
      [1.6, 1.4],
      [-0.5, 2.0],
    ];
    for (let i = 0; i < plazaPigeonOffsets.length; i++) {
      const [dx, dz] = plazaPigeonOffsets[i]!;
      const pos: Vec3 = {
        x: plazaLot.worldPos.x + dx,
        y: SIDEWALK_HEIGHT + 0.12,
        z: plazaLot.worldPos.z + dz,
      };
      animals.push({
        id: `animal_${idCounter++}`,
        type: 'pigeon',
        position: { ...pos },
        homePos: { ...pos },
        rotationY: prng.range(0, Math.PI * 2),
        scale: 0.55,
        color: pigeonColors[i % pigeonColors.length]!,
        state: 'pecking',
        peckTimer: prng.range(0, 2.2),
        hopPhase: prng.range(0, Math.PI * 2),
      });
    }
  }

  const pigeonParkLot = eastParkLot ?? westParkLot;
  if (pigeonParkLot) {
    const parkPigeonOffsets: [number, number][] = [
      [-0.8, 0.3],
      [0.5, 0.8],
      [0.2, -0.6],
      [-0.4, -0.7],
      [1.1, 0.15],
    ];
    for (let i = 0; i < parkPigeonOffsets.length; i++) {
      const [dx, dz] = parkPigeonOffsets[i]!;
      const pos: Vec3 = {
        x: pigeonParkLot.worldPos.x + dx,
        y: SIDEWALK_HEIGHT + 0.16,
        z: pigeonParkLot.worldPos.z + dz,
      };
      animals.push({
        id: `animal_${idCounter++}`,
        type: 'pigeon',
        position: { ...pos },
        homePos: { ...pos },
        rotationY: prng.range(0, Math.PI * 2),
        scale: 0.52,
        color: pigeonColors[(i + 2) % pigeonColors.length]!,
        state: 'pecking',
        peckTimer: prng.range(0, 2.2),
        hopPhase: prng.range(0, Math.PI * 2),
      });
    }
  }

  // 4. Bird nests: derived from real roof lots and their configured heights
  const roofLots = [
    city.lots.find((lot) => lot.style === 'apartment_balcony'),
    city.lots.find((lot) => lot.style === 'commercial_tower'),
    city.lots.find((lot) => lot.style === 'apartment_warm'),
    city.lots.find((lot) => lot.style === 'corner_shop'),
  ].filter((lot) => lot !== undefined);
  const roofOffsets: [number, number][] = [
    [1.8, 1.8],
    [-1.8, 1.8],
    [-1.8, -1.8],
    [1.8, -1.8],
  ];
  const nestColors = ['#8b6f47', '#7a5a3a', '#9c7b52', '#826544'];

  roofLots.forEach((lot, i) => {
    const [localX, localZ] = roofOffsets[i]!;
    animals.push({
      id: `animal_${idCounter++}`,
      type: 'bird_nest',
      position: lotLocalToWorld(
        lot.worldPos,
        lot.rotationY,
        localX,
        SIDEWALK_HEIGHT + (lot.height ?? 4) + 0.12,
        localZ,
      ),
      rotationY: i * 0.6,
      scale: 0.48,
      color: nestColors[i % nestColors.length]!,
      state: 'idle',
      nestEggs: 3,
    });
  });

  return animals;
}

/**
 * Updates dynamic animal positions and states (loyal leashed dogs follow their owner without
 * teleporting through buildings; pigeons peck, hop, and scatter gently from nearby pedestrians).
 */
export function updateAnimalSim(
  animals: AnimalAgent[],
  dt: number,
  pedestrians: PedestrianAgent[],
  prng?: SeededPRNG,
  pedMap?: Map<string, PedestrianAgent>,
): void {
  const lookup = pedMap ?? new Map(pedestrians.map((p) => [p.id, p]));

  for (let i = 0; i < animals.length; i++) {
    const animal = animals[i]!;

    // 1. Leashed dogs stay loyal to their assigned pedestrian (wait/sit beside them when paused)
    if (animal.type === 'dog' && animal.pedestrianOwnerId) {
      const owner = lookup.get(animal.pedestrianOwnerId);
      if (owner) {
        const backDist = owner.state === 'walking' ? 0.42 : 0.25;
        const sideDist = animal.tetherOffset?.dx ?? -0.28;
        const cosH = Math.cos(owner.yaw);
        const sinH = Math.sin(owner.yaw);

        const goalX = owner.position.x - sinH * backDist + cosH * sideDist;
        const goalZ = owner.position.z - cosH * backDist - sinH * sideDist;

        const lerpSpeed = Math.min(1, 7.5 * dt);
        animal.position.x += (goalX - animal.position.x) * lerpSpeed;
        animal.position.z += (goalZ - animal.position.z) * lerpSpeed;
        animal.position.y = owner.position.y;
        animal.rotationY = owner.yaw;
        animal.state = owner.state === 'walking' ? 'walking' : 'idle';
      }
    }

    // 2. Pigeons peck, hop gently around their home patch, and scatter slightly if a ped walks close
    if (animal.type === 'pigeon') {
      animal.peckTimer = (animal.peckTimer ?? 0) + dt;
      if (animal.peckTimer > 2.4) {
        animal.peckTimer = 0;
        const turn = prng ? prng.range(-0.9, 0.9) : (((i * 73) % 100) / 100 - 0.5) * 1.4;
        animal.rotationY += turn;
      }

      if (animal.homePos) {
        // Check if any pedestrian is very close (< 0.75m) -> gently flutter away within home radius
        let fleeX = 0;
        let fleeZ = 0;
        for (let pIdx = 0; pIdx < pedestrians.length; pIdx++) {
          const ped = pedestrians[pIdx]!;
          const dx = animal.position.x - ped.position.x;
          const dz = animal.position.z - ped.position.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < 0.75 * 0.75 && dSq > 0.0001) {
            const d = Math.sqrt(dSq);
            fleeX += (dx / d) * 0.9;
            fleeZ += (dz / d) * 0.9;
          }
        }

        if (fleeX !== 0 || fleeZ !== 0) {
          animal.position.x += fleeX * dt;
          animal.position.z += fleeZ * dt;
          animal.rotationY = Math.atan2(fleeX, fleeZ);
        } else {
          // Gentle drift back toward home patch if displaced too far
          const hx = animal.homePos.x - animal.position.x;
          const hz = animal.homePos.z - animal.position.z;
          const hDist = Math.hypot(hx, hz);
          if (hDist > 0.95) {
            animal.position.x += (hx / hDist) * 0.35 * dt;
            animal.position.z += (hz / hDist) * 0.35 * dt;
          }
        }
      }
    }
  }
}
