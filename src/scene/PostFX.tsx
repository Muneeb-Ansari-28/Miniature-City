import { Bloom, EffectComposer, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { useCityStore } from '@/store/useCityStore';

/**
 * Studio miniature post-processing pipeline:
 * - Warm-slate N8AO contact crevice shading
 * - Calibrated mipmap Bloom strictly targeting neon signs, lanterns, and headlights
 * - Single-pass ACES Filmic ToneMapping
 * - Subtle optical framing Vignette (zero blur)
 */
export function PostFX() {
  const highQuality = useCityStore((s) => s.highQuality);

  return (
    <EffectComposer enabled={highQuality} multisampling={0}>
      <N8AO
        quality="performance"
        halfRes
        color="#1c1628"
        aoRadius={1.25}
        distanceFalloff={0.85}
        intensity={0.65}
        aoSamples={4}
        denoiseSamples={2}
      />
      <Bloom
        intensity={1.05}
        luminanceThreshold={1.05}
        luminanceSmoothing={0.3}
        mipmapBlur
      />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.34} darkness={0.26} />
    </EffectComposer>
  );
}
