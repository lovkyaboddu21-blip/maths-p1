import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';

const GRID_SIZE = 24;
const INSTANCE_COUNT = GRID_SIZE * GRID_SIZE;
const TILE_STEP = 0.21;
const INTRO_DURATION_SEC = 5;

class SceneErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback ?? null;
    return this.props.children;
  }
}

/**
 * Generates a 24x24 geometric MatrixVision Split-Prism M logo voxel field,
 * along with scatter coordinates for 0-12s convergence and quantized Rank-k plateaus.
 */
function buildLogoVoxelData() {
  const heights = new Float32Array(INSTANCE_COUNT);
  const rankHeights = new Float32Array(INSTANCE_COUNT);
  const roles = new Uint8Array(INSTANCE_COUNT); // 0 = base, 1 = frame, 2 = left M slate, 3 = right M prism, 4 = center vertex
  const scatter = new Float32Array(INSTANCE_COUNT * 3);

  const half = (GRID_SIZE - 1) * 0.5;

  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      const idx = row * GRID_SIZE + col;

      // Squircle border ring inside 24x24 grid
      const inOuter = row >= 2 && row <= 21 && col >= 2 && col <= 21;
      const distCorner =
        Math.min(Math.abs(row - 2), Math.abs(row - 21)) +
        Math.min(Math.abs(col - 2), Math.abs(col - 21));
      const isRoundedCornerCut =
        (row <= 3 || row >= 20) && (col <= 3 || col >= 20) && distCorner <= 1;

      const isFrame =
        inOuter &&
        !isRoundedCornerCut &&
        (row === 2 || row === 21 || col === 2 || col === 21);

      // Sculpted Split-Prism M Emblem Mask
      const isLeftPillar = col >= 5 && col <= 7 && row >= 6 && row <= 18;
      const isRightPillar = col >= 16 && col <= 18 && row >= 6 && row <= 18;
      const isLeftChevron =
        col >= 7 &&
        col <= 11 &&
        Math.abs(row - (6 + (col - 7) * 1.45)) <= 1.25;
      const isRightChevron =
        col >= 12 &&
        col <= 16 &&
        Math.abs(row - (6 + (16 - col) * 1.45)) <= 1.25;
      const isVertex = col >= 11 && col <= 12 && row === 6;

      let role = 0;
      let h = 0.28 + 0.08 * Math.sin(row * 0.45 + col * 0.45);
      let qH = 0.25;

      if (isVertex) {
        role = 4;
        h = 1.65;
        qH = 1.5;
      } else if (isLeftPillar || isLeftChevron) {
        role = 2;
        h = 1.25 + 0.22 * Math.cos((row - 12) * 0.25);
        qH = 1.15;
      } else if (isRightPillar || isRightChevron) {
        role = 3;
        h = 1.35 + 0.22 * Math.sin((col - 14) * 0.35);
        qH = 1.15;
      } else if (isFrame) {
        role = 1;
        h = 0.72 + 0.1 * Math.cos(row * 0.3 + col * 0.3);
        qH = 0.65;
      } else if (!inOuter || isRoundedCornerCut) {
        role = 0;
        h = 0.12;
        qH = 0.12;
      }

      roles[idx] = role;
      heights[idx] = h;
      rankHeights[idx] = qH;

      // Deterministic organic 3D explosion scatter vectors for t = 0s
      const angle = idx * 2.39996;
      const radius = 2.4 + ((idx * 17) % 19) * 0.18;
      const dx = (col - half) * TILE_STEP;
      const dy = -(row - half) * TILE_STEP;
      scatter[idx * 3] = dx * 0.7 + Math.cos(angle) * radius;
      scatter[idx * 3 + 1] = dy * 0.7 + Math.sin(angle) * radius * 0.85;
      scatter[idx * 3 + 2] = Math.sin(idx * 1.7) * 3.4;
    }
  }

  return { heights, rankHeights, roles, scatter };
}

function createRoundedBevelTile() {
  const half = 0.084;
  const r = 0.02;
  const s = new THREE.Shape();
  s.moveTo(-half + r, -half);
  s.lineTo(half - r, -half);
  s.quadraticCurveTo(half, -half, half, -half + r);
  s.lineTo(half, half - r);
  s.quadraticCurveTo(half, half, half - r, half);
  s.lineTo(-half + r, half);
  s.quadraticCurveTo(-half, half, -half, half - r);
  s.lineTo(-half, -half + r);
  s.quadraticCurveTo(-half, -half, -half + r, -half);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.center();
  return geo;
}

function BrandIntroRig({ startTimeRef, isExiting }) {
  const logoGroupRef = useRef(null);
  const axesGroupRef = useRef(null);
  const mainMeshRef = useRef(null);
  const redLayerRef = useRef(null);
  const blueLayerRef = useRef(null);
  const kernelGroupRef = useRef(null);
  const kernelPlateRef = useRef(null);
  const vectorLinesRef = useRef(null);

  const curHeightRef = useRef(new Float32Array(INSTANCE_COUNT));
  const curSepRef = useRef(0);
  const curSvdRef = useRef(0);
  const curConvergeRef = useRef(0);

  const { heights, rankHeights, roles, scatter } = useMemo(() => buildLogoVoxelData(), []);
  const tileGeo = useMemo(() => createRoundedBevelTile(), []);

  // Wireframe coordinate axes & outer bounding box
  const axisGeo = useMemo(() => {
    const pts = new Float32Array([
      // X-axis
      -3.3, 0, 0, 3.3, 0, 0,
      // Y-axis
      0, -3.1, 0, 0, 3.1, 0,
      // Z-axis
      0, 0, -2.2, 0, 0, 2.2,
    ]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    return g;
  }, []);

  const kernelEdgeGeo = useMemo(() => {
    const box = new THREE.BoxGeometry(TILE_STEP * 3.1, TILE_STEP * 3.1, 0.42);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    return edges;
  }, []);

  const vectorGeo = useMemo(() => {
    // 16 sample column vectors connecting Red (-sep) <-> Blue (+sep)
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 2 * 3), 3));
    return g;
  }, []);

  // Reusable scratch instances for zero-GC 60fps loop
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colTmp = useMemo(() => new THREE.Color(), []);
  const cPorcelain = useMemo(() => new THREE.Color('#E2E8F0'), []);
  const cSlate = useMemo(() => new THREE.Color('#0F172A'), []);
  const cIndigo = useMemo(() => new THREE.Color('#6366F1'), []);
  const cCyan = useMemo(() => new THREE.Color('#06B6D4'), []);
  const cCoral = useMemo(() => new THREE.Color('#FB7185'), []);
  const cViolet = useMemo(() => new THREE.Color('#8B5CF6'), []);
  const camTarget = useMemo(() => new THREE.Vector3(), []);
  const lookTarget = useMemo(() => new THREE.Vector3(0, 0, 0), []);

  useEffect(() => {
    return () => {
      tileGeo.dispose();
      axisGeo.dispose();
      kernelEdgeGeo.dispose();
      vectorGeo.dispose();
    };
  }, [tileGeo, axisGeo, kernelEdgeGeo, vectorGeo]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const elapsed = Math.min(
      INTRO_DURATION_SEC,
      (performance.now() - startTimeRef.current) / 1000
    );

    // -----------------------------------------------------------------------
    // 1. Compute Timed Choreography Parameters (0s -> 5s)
    // -----------------------------------------------------------------------
    // Phase 1 (0s-1.25s): Convergence 0 -> 1 smoothly by t = 0.95s
    const rawConverge = Math.min(1, elapsed / 0.95);
    const targetConverge = 1 - Math.pow(1 - rawConverge, 3);
    curConvergeRef.current = THREE.MathUtils.lerp(curConvergeRef.current, targetConverge, 0.28);
    const converge = curConvergeRef.current;

    // Phase 2 (1.25s-2.65s): RGB Tensor Split Z-separation curve (peaks around 1.95s)
    let targetSep = 0;
    if (elapsed >= 1.25 && elapsed <= 2.65) {
      const u = (elapsed - 1.25) / 1.4;
      targetSep = Math.sin(u * Math.PI) * 1.28;
    }
    curSepRef.current = THREE.MathUtils.lerp(curSepRef.current, targetSep, 0.25);
    const sep = curSepRef.current;

    // Phase 3 (2.65s-3.95s): Convolution 3x3 Kernel Sweep active window
    const isSweep = elapsed >= 2.65 && elapsed <= 3.95;
    const sweepU = isSweep ? (elapsed - 2.65) / 1.3 : 0;
    const kCol = 4.5 + (GRID_SIZE - 9) * (0.5 + 0.5 * Math.sin(sweepU * Math.PI * 2.5 - Math.PI * 0.5));
    const kRow = 4.5 + sweepU * (GRID_SIZE - 9);

    // Phase 4 (3.95s-5.0s): Rank-k Compression stepped planes (settles by 4.55s, holds to 5s)
    const targetSvd = elapsed >= 3.95 ? Math.min(1, (elapsed - 3.95) / 0.6) : 0;
    curSvdRef.current = THREE.MathUtils.lerp(curSvdRef.current, targetSvd, 0.26);
    const svdFactor = curSvdRef.current;

    // -----------------------------------------------------------------------
    // 2. Smooth Timed Camera Choreography + Subtle Cursor Parallax
    // -----------------------------------------------------------------------
    if (elapsed < 1.25) {
      const u = elapsed / 1.25;
      camTarget.set(
        THREE.MathUtils.lerp(0.8, 0.0, u),
        THREE.MathUtils.lerp(2.6, 2.35, u),
        THREE.MathUtils.lerp(8.8, 7.1, u)
      );
    } else if (elapsed < 2.65) {
      // Side orbit to showcase 3 separated RGB layers along Z
      const arc = Math.sin(((elapsed - 1.25) / 1.4) * Math.PI);
      camTarget.set(-arc * 3.1, 2.0 + arc * 0.45, 7.0 - arc * 0.4);
    } else if (elapsed < 3.95) {
      // Top-3/4 crisp framing during 3x3 Convolution Sweep
      const u = (elapsed - 2.65) / 1.3;
      camTarget.set(Math.sin(u * Math.PI) * 1.35, 2.8, 6.75);
    } else {
      // Balanced architectural front-3/4 hold for Rank-k Stepped Planes
      const u = (elapsed - 3.95) / 1.05;
      camTarget.set(0.9 - u * 0.45, 2.5, 6.95 + u * 0.3);
    }

    state.camera.position.lerp(camTarget, 0.16);
    state.camera.lookAt(lookTarget);

    if (logoGroupRef.current) {
      // Base smooth orbital motion + additive cursor parallax
      const baseRotX = -0.58 + Math.sin(elapsed * 1.4) * 0.08;
      const baseRotY = Math.sin(elapsed * 1.2) * 0.24;
      const parallaxX = state.pointer.y * 0.14;
      const parallaxY = state.pointer.x * 0.18;

      logoGroupRef.current.rotation.x = THREE.MathUtils.lerp(
        logoGroupRef.current.rotation.x,
        baseRotX + parallaxX,
        0.16
      );
      logoGroupRef.current.rotation.y = THREE.MathUtils.lerp(
        logoGroupRef.current.rotation.y,
        baseRotY + parallaxY,
        0.16
      );
      logoGroupRef.current.position.y = THREE.MathUtils.lerp(
        logoGroupRef.current.position.y,
        0.35 + Math.sin(elapsed * 2.2) * 0.04,
        0.14
      );

      if (isExiting) {
        logoGroupRef.current.scale.lerp(new THREE.Vector3(0.92, 0.92, 0.92), 0.2);
      }
    }

    if (axesGroupRef.current) {
      const axisScale = 1.45 - converge * 0.45;
      axesGroupRef.current.scale.setScalar(axisScale);
      axesGroupRef.current.rotation.z = elapsed * 0.35;
    }

    // -----------------------------------------------------------------------
    // 3. Convolution Kernel Frame Positioning
    // -----------------------------------------------------------------------
    const half = (GRID_SIZE - 1) * 0.5;
    if (kernelGroupRef.current) {
      const kx = (kCol - half) * TILE_STEP;
      const ky = -(kRow - half) * TILE_STEP;
      kernelGroupRef.current.position.x = THREE.MathUtils.lerp(kernelGroupRef.current.position.x, kx, 0.22);
      kernelGroupRef.current.position.y = THREE.MathUtils.lerp(kernelGroupRef.current.position.y, ky, 0.22);
      kernelGroupRef.current.position.z = 0.58 + Math.sin(elapsed * 3.0) * 0.03;

      const targetKScale = isSweep ? 1 : 0.001;
      const curKScale = THREE.MathUtils.lerp(kernelGroupRef.current.scale.x, targetKScale, 0.12);
      kernelGroupRef.current.scale.setScalar(curKScale);
      kernelGroupRef.current.visible = curKScale > 0.02;

      if (kernelPlateRef.current) {
        kernelPlateRef.current.opacity = isSweep ? 0.26 : 0;
      }
    }

    // -----------------------------------------------------------------------
    // 4. Update All 576 Voxel Tiles + Optional Split Red & Blue Matrices
    // -----------------------------------------------------------------------
    const mainMesh = mainMeshRef.current;
    const redMesh = redLayerRef.current;
    const blueMesh = blueLayerRef.current;
    const showSplit = sep > 0.025;

    if (redMesh) redMesh.visible = showSplit;
    if (blueMesh) blueMesh.visible = showSplit;

    const curH = curHeightRef.current;
    const scatterWeight = 1 - converge;

    for (let row = 0; row < GRID_SIZE; row++) {
      const targetY = -(row - half) * TILE_STEP;
      for (let col = 0; col < GRID_SIZE; col++) {
        const idx = row * GRID_SIZE + col;
        const targetX = (col - half) * TILE_STEP;
        const role = roles[idx];

        // Position interpolates smoothly from 0-12s scatter to aligned voxel matrix
        const px = THREE.MathUtils.lerp(targetX, scatter[idx * 3], scatterWeight);
        const py = THREE.MathUtils.lerp(targetY, scatter[idx * 3 + 1], scatterWeight);
        const scatterZ = scatter[idx * 3 + 2] * scatterWeight;

        const baseHeight =
          heights[idx] * (1 - svdFactor) + rankHeights[idx] * svdFactor;

        const inKernel =
          isSweep && Math.abs(col - kCol) <= 1.25 && Math.abs(row - kRow) <= 1.25;
        const kernelLift = inKernel ? 0.65 : 0;

        const targetH = Math.max(0.12, baseHeight + kernelLift);
        curH[idx] = THREE.MathUtils.lerp(curH[idx], targetH, 0.15);

        const hScale = curH[idx];
        dummy.position.set(px, py, scatterZ + hScale * 0.09);
        dummy.rotation.set(
          scatterWeight * Math.sin(idx) * 0.9,
          scatterWeight * Math.cos(idx) * 0.9,
          0
        );
        dummy.scale.set(1, 1, hScale);
        dummy.updateMatrix();
        mainMesh.setMatrixAt(idx, dummy.matrix);

        // Color Styling per Tile Role & Active Stage
        if (showSplit) {
          // Center plane turns emerald-cyan during RGB Tensor Split
          const mixAmt = role >= 2 ? 0.85 : role === 1 ? 0.45 : 0.15;
          colTmp.copy(cPorcelain).lerp(cCyan, mixAmt);
        } else if (role === 2) {
          colTmp.copy(cSlate);
        } else if (role === 3) {
          colTmp.copy(cIndigo).lerp(cCyan, 0.25);
        } else if (role === 4) {
          colTmp.copy(cViolet);
        } else if (role === 1) {
          colTmp.copy(cPorcelain).lerp(cIndigo, 0.18);
        } else {
          colTmp.copy(cPorcelain);
        }

        if (inKernel) {
          colTmp.lerp(cCoral, 0.68);
        }
        mainMesh.setColorAt(idx, colTmp);

        // Update Red (+Z) and Blue (-Z) layers during 12s-28s RGB Tensor Split
        if (showSplit && redMesh && blueMesh) {
          const rZ = sep + (role >= 2 ? 0.22 : 0.04);
          dummy.position.set(px, py, rZ);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(0.92, 0.92, Math.max(0.25, hScale * 0.72));
          dummy.updateMatrix();
          redMesh.setMatrixAt(idx, dummy.matrix);

          const bZ = -sep + (role >= 2 ? 0.22 : 0.04);
          dummy.position.set(px, py, bZ);
          dummy.scale.set(0.92, 0.92, Math.max(0.25, hScale * 0.72));
          dummy.updateMatrix();
          blueMesh.setMatrixAt(idx, dummy.matrix);
        }
      }
    }

    mainMesh.instanceMatrix.needsUpdate = true;
    if (mainMesh.instanceColor) mainMesh.instanceColor.needsUpdate = true;

    if (showSplit && redMesh && blueMesh) {
      redMesh.instanceMatrix.needsUpdate = true;
      blueMesh.instanceMatrix.needsUpdate = true;
    }

    // Update sampled Z-axis vector lines between Red and Blue channel planes
    if (vectorLinesRef.current) {
      vectorLinesRef.current.visible = showSplit;
      if (showSplit) {
        const arr = vectorGeo.attributes.position.array;
        let ptr = 0;
        for (let r = 6; r <= 18; r += 4) {
          const wy = -(r - half) * TILE_STEP;
          for (let c = 6; c <= 18; c += 4) {
            const wx = (c - half) * TILE_STEP;
            arr[ptr++] = wx;
            arr[ptr++] = wy;
            arr[ptr++] = -sep;
            arr[ptr++] = wx;
            arr[ptr++] = wy;
            arr[ptr++] = sep;
          }
        }
        vectorGeo.attributes.position.needsUpdate = true;
      }
    }

    // Smoothly avoid unused dt lint while ensuring animation stability
    if (dt < 0) return;
  });

  return (
    <group ref={logoGroupRef} position={[0, 0.35, 0]}>
      {/* Wireframe Coordinate Axes converging during 0-12s */}
      <group ref={axesGroupRef}>
        <lineSegments geometry={axisGeo}>
          <lineBasicMaterial color="#6366F1" transparent opacity={0.22} />
        </lineSegments>
      </group>

      {/* Main 3D MatrixVision M-Logo Voxel Grid */}
      <instancedMesh
        ref={mainMeshRef}
        args={[tileGeo, null, INSTANCE_COUNT]}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial
          roughness={0.16}
          metalness={0.05}
          clearcoat={0.88}
          clearcoatRoughness={0.12}
          transparent
          opacity={0.96}
        />
      </instancedMesh>

      {/* Translucent Red Channel Layer (12s-28s) */}
      <instancedMesh
        ref={redLayerRef}
        args={[tileGeo, null, INSTANCE_COUNT]}
        visible={false}
      >
        <meshPhysicalMaterial
          color="#FB7185"
          roughness={0.2}
          clearcoat={0.75}
          transparent
          opacity={0.56}
        />
      </instancedMesh>

      {/* Translucent Blue Channel Layer (12s-28s) */}
      <instancedMesh
        ref={blueLayerRef}
        args={[tileGeo, null, INSTANCE_COUNT]}
        visible={false}
      >
        <meshPhysicalMaterial
          color="#6366F1"
          roughness={0.2}
          clearcoat={0.75}
          transparent
          opacity={0.56}
        />
      </instancedMesh>

      {/* Z-Axis Vector Connectors during Tensor Split */}
      <lineSegments ref={vectorLinesRef} geometry={vectorGeo} visible={false}>
        <lineBasicMaterial color="#06B6D4" transparent opacity={0.38} />
      </lineSegments>

      {/* Glowing 3x3 Convolution Kernel Frame (28s-44s) */}
      <group ref={kernelGroupRef} position={[0, 0, 0.58]} scale={0.001} visible={false}>
        <lineSegments geometry={kernelEdgeGeo}>
          <lineBasicMaterial color="#4F46E5" transparent opacity={0.9} />
        </lineSegments>
        <mesh position={[0, 0, 0.16]}>
          <planeGeometry args={[TILE_STEP * 2.98, TILE_STEP * 2.98]} />
          <meshBasicMaterial
            ref={kernelPlateRef}
            color="#22D3EE"
            transparent
            opacity={0}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
    </group>
  );
}

export default function HeroTensorScene({ onComplete }) {
  const startTimeRef = useRef(performance.now());
  const glRef = useRef(null);
  const exitTimerRef = useRef(null);
  const exitedRef = useRef(false);

  const [isExiting, setIsExiting] = useState(false);

  const triggerExit = useCallback(() => {
    if (exitedRef.current) return;
    exitedRef.current = true;
    setIsExiting(true);
    exitTimerRef.current = setTimeout(() => {
      onComplete?.();
    }, 360);
  }, [onComplete]);

  useEffect(() => {
    startTimeRef.current = performance.now();

    const completeTimer = setTimeout(() => {
      triggerExit();
    }, INTRO_DURATION_SEC * 1000);

    const onKeyDown = (e) => {
      if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimeout(completeTimer);
      clearTimeout(exitTimerRef.current);
      window.removeEventListener('keydown', onKeyDown);
      if (glRef.current) {
        glRef.current.dispose();
        glRef.current = null;
      }
    };
  }, [triggerExit]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: isExiting ? 0 : 1 }}
      transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
      onClick={triggerExit}
      className="fixed inset-0 z-[100] bg-[#FAF9F6] text-[#0F172A] overflow-hidden cursor-pointer select-none flex flex-col justify-between"
      role="button"
      tabIndex={0}
      aria-label="MatrixVision Studio 3D Intro — Click anywhere to enter Studio"
    >
      {/* Subtle Pastel Light-Mode Ambient Diffusion */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden -z-0">
        <div
          className="absolute left-1/2 -translate-x-1/2 top-1/4 w-[680px] h-[520px] rounded-full blur-[120px] opacity-60"
          style={{
            background:
              'radial-gradient(circle, rgba(99,102,241,0.16) 0%, rgba(34,211,238,0.12) 48%, rgba(250,249,246,0) 78%)',
          }}
        />
        <div
          className="absolute right-1/4 bottom-12 w-[480px] h-[380px] rounded-full blur-[110px] opacity-45"
          style={{
            background:
              'radial-gradient(circle, rgba(251,113,133,0.14) 0%, rgba(237,233,254,0.35) 55%, rgba(250,249,246,0) 80%)',
          }}
        />
      </div>

      {/* Fullscreen 3D Canvas */}
      <div className="absolute inset-0 z-0">
        <SceneErrorBoundary
          fallback={<div className="w-full h-full bg-[#FAF9F6]" />}
        >
          <Canvas
            dpr={[1, 2]}
            shadows
            camera={{ position: [0.8, 2.6, 9.2], fov: 36 }}
            gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => {
              glRef.current = gl;
            }}
          >
            <ambientLight intensity={0.78} color="#FAF9F6" />
            <directionalLight
              position={[4.5, 7.5, 6.0]}
              intensity={1.45}
              color="#FFF8EE"
              castShadow
              shadow-mapSize-width={1024}
              shadow-mapSize-height={1024}
            />
            <directionalLight position={[-5, 3, -4]} intensity={0.6} color="#E0F2FE" />
            <hemisphereLight args={['#FFFFFF', '#EDE9FE', 0.48]} />

            <SceneErrorBoundary fallback={null}>
              <Suspense fallback={null}>
                <Environment preset="studio" />
              </Suspense>
            </SceneErrorBoundary>

            <BrandIntroRig startTimeRef={startTimeRef} isExiting={isExiting} />

            <ContactShadows
              position={[0, -2.05, 0]}
              opacity={0.24}
              scale={14}
              blur={2.5}
              far={5}
              color="#312E81"
            />
          </Canvas>
        </SceneErrorBoundary>
      </div>

      {/* Top Minimal Wordmark Reveal */}
      <header className="relative z-10 pt-10 sm:pt-12 px-6 flex flex-col items-center text-center pointer-events-none">
        <motion.h1
          initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ duration: 0.45, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.04em] text-[#0F172A]"
        >
          MatrixVision Studio
        </motion.h1>
      </header>

      {/* Subtle Bottom Click-Anywhere Hint */}
      <footer className="relative z-10 pb-8 px-4 flex justify-center pointer-events-none">
        <p className="text-[11.5px] font-medium uppercase tracking-[0.2em] text-slate-500">
          Click anywhere to enter MatrixVision Studio
        </p>
      </footer>
    </motion.div>
  );
}
