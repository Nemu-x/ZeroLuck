import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { Look, Quality } from '@zeroluck/engine';
import { type PointerEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { ACESFilmicToneMapping, type PerspectiveCamera } from 'three';
import { Loupe, LOUPE_STYLE } from './loupe';
import { TIERS } from './materials';
import { paced } from './pace';
import type { AnyStageProps, BoardStage, StageHost } from './stage';
import { CLASSIC, FIELD_DRESSES } from './styles';

/** What makes one game's board different from another. Must be a constant. */
export interface BoardSpec<P extends AnyStageProps> {
  readonly create: (host: StageHost) => BoardStage<P>;
  readonly background: string;
  readonly exposure?: number;
  /**
   * For boards whose points are smaller than a fingertip: a press shows what it
   * would do, with a magnifier on touch screens, and commits on release.
   */
  readonly preview?: boolean;
}

/** Movement in pixels that turns a press into a drag. */
const DRAG = 8;

interface SceneProps<P extends AnyStageProps> {
  readonly spec: BoardSpec<P>;
  readonly board: P;
  readonly quality: Quality;
  readonly look: Look;
  readonly stageRef: RefObject<BoardStage<P> | null>;
  readonly loupeRef: RefObject<Loupe | null>;
  readonly onReady: () => void;
}

function BoardScene<P extends AnyStageProps>({
  spec,
  board,
  quality,
  look: { field, men },
  stageRef,
  loupeRef,
  onReady,
}: SceneProps<P>) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const frames = paced(() => invalidate(), TIERS[quality].fps);
    const made = spec.create({
      gl,
      scene,
      camera: camera as PerspectiveCamera,
      quality,
      look: { field, men },
      requestFrame: frames.request,
    });
    stageRef.current = made;
    onReady();
    return () => {
      stageRef.current = null;
      frames.stop();
      made.dispose();
    };
  }, [spec, gl, scene, camera, quality, field, men, invalidate, stageRef, onReady]);

  useEffect(() => {
    stageRef.current?.resize(size.width, size.height);
  }, [size, dpr, spec, gl, scene, camera, quality, field, men, stageRef]);

  useEffect(() => {
    stageRef.current?.update(board);
  }, [board, spec, gl, scene, camera, quality, field, men, stageRef]);

  useFrame((_, delta) => {
    stageRef.current?.tick(delta);
    stageRef.current?.render();
    loupeRef.current?.paint(gl.domElement);
  }, 1);

  return null;
}

interface Press {
  readonly id: number;
  x: number;
  y: number;
  turning: boolean;
  /** The point shown as a preview, which is what a release commits. */
  readonly point: number | null;
}

export interface Board3DProps<P extends AnyStageProps> {
  readonly spec: BoardSpec<P>;
  readonly board: P;
  readonly quality: Quality;
  readonly look?: Look | undefined;
  readonly onPoint: (point: number | null) => void;
}

/** Canvas, pointer handling and life cycle of a board. Fills its parent, which must have a size. */
export function Board3D<P extends AnyStageProps>({
  spec,
  board,
  quality,
  look = CLASSIC,
  onPoint,
}: Board3DProps<P>) {
  const tier = TIERS[quality];
  const background = (look.field !== 'classic' && FIELD_DRESSES[look.field].world?.background) || spec.background;
  const stageRef = useRef<BoardStage<P> | null>(null);
  const loupeRef = useRef<Loupe | null>(null);
  const lens = useRef<HTMLCanvasElement>(null);
  const press = useRef<Press | null>(null);
  const [ready, setReady] = useState(false);
  const [onReady] = useState(() => () => setReady(true));
  const [cursor, setCursor] = useState('default');

  useEffect(() => {
    loupeRef.current = lens.current && new Loupe(lens.current);
    return () => {
      loupeRef.current = null;
    };
  }, []);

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

  const drop = () => {
    press.current = null;
    if (!spec.preview) return;
    stageRef.current?.preview(null);
    loupeRef.current?.show(null);
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!event.isPrimary) {
      // A second finger means a pinch, not a choice.
      if (spec.preview) drop();
      return;
    }
    if (event.button !== 0) return;
    const point = spec.preview ? pointAt(event) : null;
    press.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      turning: false,
      point,
    };
    if (point === null || board.targets.size === 0) return;
    stageRef.current?.preview(point);
    if (event.pointerType === 'mouse') return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = stageRef.current?.locate(point, box.width, box.height);
    if (at) loupeRef.current?.show(at, [event.clientX - box.left, event.clientY - box.top]);
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const from = press.current;
    if (!from) {
      const point = event.pointerType === 'mouse' ? pointAt(event) : null;
      // Without hints the cursor must not give away which points are playable.
      const active =
        point !== null &&
        board.targets.size > 0 &&
        (!board.showHints || board.targets.has(point) || point === board.selected);
      setCursor(active ? 'pointer' : 'default');
      if (spec.preview) stageRef.current?.preview(active ? point : null);
      return;
    }
    if (from.id !== event.pointerId) return;
    const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
    if (!from.turning) {
      if (Math.hypot(dx, dy) < DRAG) return;
      from.turning = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      if (spec.preview) {
        stageRef.current?.preview(null);
        loupeRef.current?.show(null);
      }
    }
    const box = event.currentTarget.getBoundingClientRect();
    stageRef.current?.turn(dx / box.width, dy / box.height);
    from.x = event.clientX;
    from.y = event.clientY;
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const from = press.current;
    if (from?.id !== event.pointerId) return;
    drop();
    if (from.turning) return;
    onPoint(spec.preview ? from.point : pointAt(event));
  };

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={drop}
      onPointerLeave={() => {
        if (spec.preview && !press.current) stageRef.current?.preview(null);
      }}
      onContextMenu={(event) => {
        // A long look at the preview must not open the browser's menu.
        if (spec.preview && press.current) event.preventDefault();
      }}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background,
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
          toneMappingExposure: spec.exposure ?? 1.12,
        }}
        style={{
          opacity: ready ? 1 : 0,
          transition: board.reducedMotion ? undefined : 'opacity 500ms ease-out',
        }}
      >
        <color attach="background" args={[background]} />
        <BoardScene
          spec={spec}
          board={board}
          quality={quality}
          look={look}
          stageRef={stageRef}
          loupeRef={loupeRef}
          onReady={onReady}
        />
      </Canvas>
      {spec.preview && <canvas ref={lens} aria-hidden style={LOUPE_STYLE} />}
    </div>
  );
}
