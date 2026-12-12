import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { WorldEngine } from '@/sim/worldEngine';
import { useCityStore } from '@/store/useCityStore';

interface CityEnvironmentProps {
  engine: WorldEngine;
}

const RAIN_COUNT = 320;
const SPLASH_COUNT = 64;
const CLOUD_COUNT = 5;
const STAR_COUNT = 140;

const scratchObj = new THREE.Object3D();
const scratchColorA = new THREE.Color();
const scratchColorB = new THREE.Color();
const scratchVec = new THREE.Vector3();

const SKY_VERTEX_SHADER = `
  varying vec3 vWorldPosition;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const SKY_FRAGMENT_SHADER = `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uIsNight;
  varying vec3 vWorldPosition;
  void main() {
    vec3 dir = normalize(vWorldPosition);
    float h = normalize(vWorldPosition + vec3(0.0, 22.0, 0.0)).y;
    float factor = pow(max(h, 0.0), 0.55);
    vec3 col = mix(uHorizonColor, uTopColor, factor);

    // Glowing sun / moon disc and atmospheric halo
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float halo = pow(sunDot, mix(14.0, 28.0, uIsNight)) * mix(0.45, 0.22, uIsNight);
    float disc = smoothstep(0.9965, 0.9985, sunDot) * mix(1.2, 0.95, uIsNight);
    col += uSunColor * (halo + disc);

    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Renders the dynamic sky gradient dome with sun/moon disc, night starfield, drifting clouds,
 * solar-arc directional light with shadows, hemisphere fill, rain-adaptive fog, and
 * instanced rain streaks + ground splash rings.
 */
export function CityEnvironment({ engine }: CityEnvironmentProps) {
  const weather = useCityStore((s) => s.weather);
  const highQuality = useCityStore((s) => s.highQuality);
  const { gl, scene } = useThree();

  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const rainRef = useRef<THREE.InstancedMesh>(null);
  const splashRef = useRef<THREE.InstancedMesh>(null);
  const cloudsRef = useRef<THREE.InstancedMesh>(null);
  const starMatRef = useRef<THREE.PointsMaterial>(null);

  // Create sky ShaderMaterial once (uniforms updated in useFrame — zero shader recompilation)
  const skyMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTopColor: { value: new THREE.Color('#6892d0') },
          uHorizonColor: { value: new THREE.Color('#f4c28e') },
          uSunDir: { value: new THREE.Vector3(0.5, 0.5, 0.4).normalize() },
          uSunColor: { value: new THREE.Color('#ffd69c') },
          uIsNight: { value: 0 },
        },
        vertexShader: SKY_VERTEX_SHADER,
        fragmentShader: SKY_FRAGMENT_SHADER,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    [],
  );

  // Starfield geometry for nighttime sky
  const starGeometry = useMemo(() => {
    const positions = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const s1 = Math.sin(i * 19.31 + 1.7) * 43758.5453;
      const s2 = Math.sin(i * 73.17 + 4.3) * 43758.5453;
      const u = s1 - Math.floor(s1);
      const v = s2 - Math.floor(s2);
      const theta = u * Math.PI * 2;
      const phi = Math.acos(0.18 + v * 0.8); // Upper hemisphere only
      const r = 108;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  const cloudSeeds = useMemo(
    () => [
      { x: -24, y: 24, z: -18, sx: 4.8, sy: 1.15, sz: 2.6, speed: 0.42 },
      { x: 14, y: 27, z: -26, sx: 5.6, sy: 1.25, sz: 3.0, speed: 0.34 },
      { x: -8, y: 25.5, z: 22, sx: 4.2, sy: 1.05, sz: 2.4, speed: 0.48 },
      { x: 26, y: 23.5, z: 12, sx: 5.0, sy: 1.15, sz: 2.7, speed: 0.38 },
      { x: -30, y: 28, z: 4, sx: 4.5, sy: 1.1, sz: 2.5, speed: 0.3 },
    ],
    [],
  );

  const rainSeeds = useMemo(() => {
    const arr: { x: number; y: number; z: number; speed: number }[] = [];
    for (let i = 0; i < RAIN_COUNT; i++) {
      const sx = Math.sin(i * 12.9898) * 43758.5453;
      const sz = Math.sin(i * 78.233) * 43758.5453;
      const sy = Math.sin(i * 39.425) * 43758.5453;
      arr.push({
        x: (sx - Math.floor(sx) - 0.5) * 44,
        y: (sy - Math.floor(sy)) * 28,
        z: (sz - Math.floor(sz) - 0.5) * 44,
        speed: 19 + (i % 7) * 1.6,
      });
    }
    return arr;
  }, []);

  const splashSeeds = useMemo(() => {
    const arr: { x: number; z: number; phase: number; rate: number }[] = [];
    for (let i = 0; i < SPLASH_COUNT; i++) {
      const sx = Math.sin(i * 41.73) * 43758.5453;
      const sz = Math.sin(i * 93.11) * 43758.5453;
      arr.push({
        x: (sx - Math.floor(sx) - 0.5) * 38,
        z: (sz - Math.floor(sz) - 0.5) * 38,
        phase: (i / SPLASH_COUNT) * Math.PI * 2,
        rate: 2.2 + (i % 5) * 0.35,
      });
    }
    return arr;
  }, []);

  // Pre-populate rain & splash matrices synchronously on mount so they never flash at (0,0,0) on frame 1
  useLayoutEffect(() => {
    if (weather !== 'rain') return;
    if (rainRef.current) {
      for (let i = 0; i < RAIN_COUNT; i++) {
        const drop = rainSeeds[i]!;
        scratchObj.position.set(drop.x, drop.y, drop.z);
        scratchObj.rotation.set(0.08, 0, -0.06);
        scratchObj.scale.set(1, 1, 1);
        scratchObj.updateMatrix();
        rainRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      rainRef.current.instanceMatrix.needsUpdate = true;
    }
    if (splashRef.current) {
      for (let i = 0; i < SPLASH_COUNT; i++) {
        const sp = splashSeeds[i]!;
        scratchObj.position.set(sp.x, 0.05, sp.z);
        scratchObj.rotation.set(-Math.PI * 0.5, 0, 0);
        scratchObj.scale.set(0.1, 0.1, 0.1);
        scratchObj.updateMatrix();
        splashRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      splashRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [weather, rainSeeds, splashSeeds]);

  // Bake a zero-network procedural IBL environment map once so car glass, chrome, and wet rain
  // puddles reflect soft studio sky highlights without external HDR downloads or runtime draw calls
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    pmrem.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.55;

    return () => {
      if (scene.environment === envRT.texture) {
        scene.environment = null;
      }
      envRT.dispose();
    };
  }, [gl, scene]);

  useEffect(() => {
    return () => {
      skyMaterial.dispose();
      starGeometry.dispose();
    };
  }, [skyMaterial, starGeometry]);

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    const dt = Math.min(delta, 0.05);
    const atm = engine.atmosphere;
    const isRain = weather === 'rain';
    const rainDim = isRain ? 0.68 : 1.0;

    // Update sky gradient & sun/moon disc uniforms
    scratchColorA.set(atm.skyTopColor);
    scratchColorB.set(atm.skyHorizonColor);
    if (isRain) {
      scratchColorA.multiplyScalar(0.72);
      scratchColorB.multiplyScalar(0.76);
    }
    skyMaterial.uniforms.uTopColor!.value.copy(scratchColorA);
    skyMaterial.uniforms.uHorizonColor!.value.copy(scratchColorB);
    scratchVec.set(atm.sunPosition.x, atm.sunPosition.y, atm.sunPosition.z).normalize();
    skyMaterial.uniforms.uSunDir!.value.copy(scratchVec);
    skyMaterial.uniforms.uSunColor!.value.set(atm.sunColor);
    skyMaterial.uniforms.uIsNight!.value = atm.isNight ? 1.0 : 0.0;

    // Twinkling night stars
    if (starMatRef.current) {
      const starVis = isRain ? 0 : Math.max(0, (atm.emissiveStrength - 0.55) / 0.45);
      starMatRef.current.opacity = starVis * (0.78 + Math.sin(t * 2.2) * 0.15);
    }

    // Drifting low-poly clouds
    if (cloudsRef.current) {
      for (let i = 0; i < CLOUD_COUNT; i++) {
        const c = cloudSeeds[i]!;
        const cx = ((c.x + t * c.speed + 48) % 96) - 48;
        scratchObj.position.set(cx, c.y, c.z);
        scratchObj.rotation.set(0, i * 0.6, 0);
        scratchObj.scale.set(c.sx, c.sy, c.sz);
        scratchObj.updateMatrix();
        cloudsRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      cloudsRef.current.instanceMatrix.needsUpdate = true;
    }

    // Update scene fog smoothly (tighter mist during rain)
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.set(atm.fogColor);
      if (isRain) scene.fog.color.multiplyScalar(0.75);
      scene.fog.near = isRain ? 30 : 48;
      scene.fog.far = isRain ? 92 : 125;
    }

    // Update directional sun/moon light
    if (sunLightRef.current) {
      sunLightRef.current.position.set(atm.sunPosition.x, atm.sunPosition.y, atm.sunPosition.z);
      sunLightRef.current.intensity = atm.sunIntensity * rainDim;
      sunLightRef.current.color.set(atm.sunColor);
    }

    if (hemiLightRef.current) {
      hemiLightRef.current.intensity =
        Math.min(1.05, atm.ambientIntensity + 0.1) * (isRain ? 0.9 : 1.0);
      hemiLightRef.current.color.set(atm.skyHorizonColor);
    }

    // Scale PBR environment reflections so daytime glass/chrome shines and nighttime stays moody
    const dayFactor = 1 - atm.emissiveStrength;
    scene.environmentIntensity = dayFactor * 0.22 + (isRain ? 0.08 : 0.035);

    // Animate falling rain streaks & ground splash rings
    if (rainRef.current && isRain) {
      for (let i = 0; i < RAIN_COUNT; i++) {
        const drop = rainSeeds[i]!;
        drop.y -= drop.speed * dt;
        if (drop.y < 0.2) {
          drop.y = 26 + (i % 4);
        }
        scratchObj.position.set(drop.x, drop.y, drop.z);
        scratchObj.rotation.set(0.08, 0, -0.06);
        scratchObj.scale.set(1, 1, 1);
        scratchObj.updateMatrix();
        rainRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      rainRef.current.instanceMatrix.needsUpdate = true;
    }

    if (splashRef.current && isRain) {
      for (let i = 0; i < SPLASH_COUNT; i++) {
        const sp = splashSeeds[i]!;
        const cycle = (t * sp.rate + sp.phase) % 1;
        const s = 0.08 + cycle * 0.42;
        scratchObj.position.set(sp.x, 0.055, sp.z);
        scratchObj.rotation.set(-Math.PI * 0.5, 0, 0);
        scratchObj.scale.set(s, s, 1);
        scratchObj.updateMatrix();
        splashRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      splashRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="city-environment">
      <fog attach="fog" args={[engine.atmosphere.fogColor, 48, 125]} />

      {/* Sky dome with sun/moon disc */}
      <mesh material={skyMaterial}>
        <sphereGeometry args={[120, 24, 16]} />
      </mesh>

      {/* Nighttime starfield */}
      <points geometry={starGeometry}>
        <pointsMaterial
          ref={starMatRef}
          color="#e8f0ff"
          size={0.85}
          sizeAttenuation
          transparent
          opacity={0}
          depthWrite={false}
        />
      </points>

      {/* Drifting stylized clouds */}
      <instancedMesh ref={cloudsRef} args={[undefined, undefined, CLOUD_COUNT]}>
        <dodecahedronGeometry args={[1, 1]} />
        <meshStandardMaterial
          color={weather === 'rain' ? '#7b8599' : '#f7f1e8'}
          roughness={0.95}
          transparent
          opacity={weather === 'rain' ? 0.58 : 0.72}
          depthWrite={false}
          flatShading
        />
      </instancedMesh>

      {/* Hemisphere ambient fill */}
      <hemisphereLight
        ref={hemiLightRef}
        args={['#ffd6a5', '#3d334c', engine.atmosphere.ambientIntensity]}
      />

      {/* Sun / Moon key light with full island shadow coverage */}
      <directionalLight
        ref={sunLightRef}
        position={[24, 30, 18]}
        intensity={engine.atmosphere.sunIntensity}
        color={engine.atmosphere.sunColor}
        castShadow={highQuality}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={5}
        shadow-camera-far={115}
        shadow-camera-left={-32}
        shadow-camera-right={32}
        shadow-camera-top={32}
        shadow-camera-bottom={-32}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />

      {/* Instanced rain streaks & splash rings */}
      {weather === 'rain' && (
        <>
          <instancedMesh ref={rainRef} args={[undefined, undefined, RAIN_COUNT]}>
            <boxGeometry args={[0.035, 0.85, 0.035]} />
            <meshBasicMaterial color="#b7d8f7" transparent opacity={0.45} depthWrite={false} />
          </instancedMesh>
          <instancedMesh ref={splashRef} args={[undefined, undefined, SPLASH_COUNT]}>
            <ringGeometry args={[0.35, 0.5, 10]} />
            <meshBasicMaterial
              color="#c8e1fa"
              transparent
              opacity={0.32}
              depthWrite={false}
            />
          </instancedMesh>
        </>
      )}
    </group>
  );
}
