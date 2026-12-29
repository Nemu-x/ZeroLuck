import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { MorrisBoardProps, Quality } from '@zeroluck/engine';
import { type PointerEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { ACESFilmicToneMapping, type PerspectiveCamera } from 'three';
import { BACKGROUND, TIERS } from './kit';
import { Stage, type StageProps } from './stage';

export interface MorrisBoard3DProps extends MorrisBoardProps {
  readonly quality: Quality;
}

const DRAG = 8;

interface SceneProps {
  readonly board: StageProps;
  readonly quality: Quality;
  readonly stageRef: RefObject<Stage | null>;
  readonly onReady: () => void;
}

function MorrisScene({ board, quality, stageRef, onReady }: SceneProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const made = new Stage(gl, scene, camera as PerspectiveCamera, quality, () => invalidate());
    stageRef.current = made;
    onReady();
    return () => {
      stageRef.current = null;
      made.dispose();
    };
  }, [gl, scene, camera, quality, invalidate, stageRef, onReady]);

  useEffect(() => {
    stageRef.current?.resize(size.width, size.height);
  }, [size, dpr, gl, scene, camera, quality, stageRef]);

  useEffect(() => {
    stageRef.current?.update(board);
  }, [board, gl, scene, camera, quality, stageRef]);

  useFrame((_, delta) => {
    stageRef.current?.tick(delta);
    stageRef.current?.render();
  }, 1);

  return null;
}

/** Three-dimensional Nine Men's Morris board. Fills its parent, which must have a size. */
export default function MorrisBoard3D({ quality, onPoint, ...board }: MorrisBoard3DProps) {
  const tier = TIERS[quality];
  const stageRef = useRef<Stage | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; turning: boolean } | null>(null);
  const [ready, setReady] = useState(false);
  const [onReady] = useState(() => () => setReady(true));
  const [cursor, setCursor] = useState('default');

  const pointAt = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const point = stageRef.current?.pick(
      event.clientX - box.left,
      event.clientY - box.top,
      box.width,
      box.height,
    );
    return point ?? null;
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, turning: false };
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const from = drag.current;
    if (!from) {
      const point = event.pointerType === 'mouse' ? pointAt(event) : null;
      // Without hints the cursor must not give away which points are playable.
      const active =
        point !== null && board.targets.size > 0 && (!board.showHints || board.targets.has(point));
      setCursor(active ? 'pointer' : 'default');
      return;
    }
    if (from.id !== event.pointerId) return;
    const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
    if (!from.turning) {
      if (Math.hypot(dx, dy) < DRAG) return;
      from.turning = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const box = event.currentTarget.getBoundingClientRect();
    stageRef.current?.turn(dx / box.width, dy / box.height);
    from.x = event.clientX;
    from.y = event.clientY;
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const from = drag.current;
    if (from?.id !== event.pointerId) return;
    drag.current = null;
    if (from.turning) return;
    const point = pointAt(event);
    if (point !== null && board.targets.has(point)) onPoint(point);
  };

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        drag.current = null;
      }}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: BACKGROUND,
        // Vertical swipes still scroll the page; horizontal ones turn the board.
        touchAction: 'pan-y',
        userSelect: 'none',
        WebkitTapHighlightColor: 'transparent',
        cursor,
      }}
    >
      <Canvas
        // Antialiasing and shadows are fixed when a context is created.
        key={quality}
        frameloop="demand"
        dpr={[1, tier.dpr]}
        shadows={tier.shadow > 0 ? 'percentage' : false}
        camera={{ fov: 26 }}
        gl={{
          antialias: !tier.bloom,
          powerPreference: quality === 'high' ? 'high-performance' : 'default',
          toneMapping: ACESFilmicToneMapping,
          toneMappingExposure: 1.12,
        }}
        style={{
          opacity: ready ? 1 : 0,
          transition: board.reducedMotion ? undefined : 'opacity 500ms ease-out',
        }}
      >
        <color attach="background" args={[BACKGROUND]} />
        <MorrisScene board={board} quality={quality} stageRef={stageRef} onReady={onReady} />
      </Canvas>
    </div>
  );
}
