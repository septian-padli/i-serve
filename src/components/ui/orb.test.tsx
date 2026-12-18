import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('ElevenLabs UI Orb', () => {
  test('ships local perlin noise texture and uses official ElevenLabs Three.js Orb', () => {
    expect(
      existsSync(
        resolve(process.cwd(), 'public/assets/images/perlin-noise.png'),
      ),
    ).toBe(true);

    const source = readFileSync(
      resolve(process.cwd(), 'src/components/ui/orb.tsx'),
      'utf8',
    );
    expect(source).toContain("from '@react-three/drei'");
    expect(source).toContain("from '@react-three/fiber'");
    expect(source).toContain("from 'three'");
    expect(source).toContain('/assets/images/perlin-noise.png');
    expect(source).toContain('shaderMaterial');
    expect(source).toContain('data-appearance="dark"');
    expect(source).toContain('OrbErrorBoundary');
  });

  test('is dynamically imported solely inside ConversationLiveView so other student routes stay clean', () => {
    const liveViewSource = readFileSync(
      resolve(process.cwd(), 'src/features/student/conversation-live-view.tsx'),
      'utf8',
    );
    expect(liveViewSource).toContain("import('@/components/ui/orb')");
    expect(liveViewSource).toContain('ssr: false');
  });
});
