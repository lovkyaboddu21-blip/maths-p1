import React, { useMemo, useRef, useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

const VERTEX_SHADER = `
  attribute vec3 aSpectrum;
  attribute vec3 aSpatial;
  attribute vec3 aColor;
  attribute float aSize;

  uniform float uMorph;
  uniform float uDepthScale;
  uniform float uTime;
  uniform float uPointScale;
  uniform vec2 uHover;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 spectrumPos = aSpectrum * (0.9 + uDepthScale * 0.22);
    spectrumPos.y += sin(uTime * 0.85 + aSpectrum.x * 2.4) * 0.03;

    vec3 spatialPos = vec3(aSpatial.x, aSpatial.y, aSpatial.z * (0.6 + uDepthScale * 1.1));
    spatialPos.z += sin(uTime * 1.15 + aSpatial.x * 2.1 + aSpatial.y * 1.8) * 0.025;

    // Gentle interactive hover ripple across the 3D droplet cloud
    vec2 delta = spatialPos.xy - uHover * vec2(2.4, 1.6);
    float d2 = dot(delta, delta);
    float boost = exp(-d2 * 1.2) * 0.24;
    spatialPos.z += boost;
    spectrumPos.z += boost * 0.55;

    vec3 pos = mix(spectrumPos, spatialPos, uMorph);

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float ptSize = aSize * uPointScale * (4.8 / max(-mvPos.z, 1.2));
    gl_PointSize = clamp(ptSize, 2.5, 26.0);

    vColor = aColor;
    vAlpha = 0.92;
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 cxy = 2.0 * gl_PointCoord - 1.0;
    float r2 = dot(cxy, cxy);
    if (r2 > 1.0) discard;

    float core = smoothstep(1.0, 0.14, r2);
    float specular = exp(-r2 * 4.5) * 0.18;
    vec3 color = clamp(vColor + vec3(specular), 0.0, 1.0);

    gl_FragColor = vec4(color, core * vAlpha);
  }
`;

function SpectrumParticles({
  pcaData,
  viewMode,
  depthRelief,
  orbitState,
  hoverRef,
}) {
  const pointsRef = useRef(null);
  const materialRef = useRef(null);
  const { size } = useThree();

  const geometry = useMemo(() => {
    const cloud = pcaData?.pointCloud;
    if (!cloud || cloud.length === 0) return null;

    const spatialSamples = pcaData?.spatialSamples || [];
    const count = cloud.length;
    const aspect = pcaData.aspect || 1.5;
    const mean = pcaData.meanVector || [128, 128, 128];
    const basis = pcaData.eigenvectors || [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];

    const spectrumArr = new Float32Array(count * 3);
    const spatialArr = new Float32Array(count * 3);
    const colorArr = new Float32Array(count * 3);
    const sizeArr = new Float32Array(count);

    const planeW = 4.0;
    const planeH = planeW / Math.max(aspect, 0.5);

    for (let i = 0; i < count; i++) {
      const pt = cloud[i];
      const rgb = Array.isArray(pt) ? pt : pt.rgb;
      const [r, g, b] = rgb;
      const spatial = spatialSamples[i];
      const u = spatial ? spatial[0] : pt.uv?.[0] ?? (i / count - 0.5);
      const v = spatial ? spatial[1] : pt.uv?.[1] ?? 0;
      const luma = spatial
        ? spatial[2]
        : pt.luma ?? (0.299 * r + 0.587 * g + 0.114 * b) / 255;

      // Project centered RGB vector onto dominant orthonormal color axes
      const dr = (r - mean[0]) / 128;
      const dg = (g - mean[1]) / 128;
      const db = (b - mean[2]) / 128;

      const p0 = dr * basis[0][0] + dg * basis[0][1] + db * basis[0][2];
      const p1 = dr * basis[1][0] + dg * basis[1][1] + db * basis[1][2];
      const p2 = dr * basis[2][0] + dg * basis[2][1] + db * basis[2][2];

      const i3 = i * 3;
      spectrumArr[i3] = p0 * 1.45;
      spectrumArr[i3 + 1] = p1 * 1.45;
      spectrumArr[i3 + 2] = p2 * 1.45;

      spatialArr[i3] = u * planeW;
      spatialArr[i3 + 1] = v * planeH;
      spatialArr[i3 + 2] = (luma - 0.45) * 1.2;

      colorArr[i3] = r / 255;
      colorArr[i3 + 1] = g / 255;
      colorArr[i3 + 2] = b / 255;

      sizeArr[i] = 4.8 + luma * 2.8;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(spectrumArr, 3));
    geo.setAttribute('aSpectrum', new THREE.BufferAttribute(spectrumArr, 3));
    geo.setAttribute('aSpatial', new THREE.BufferAttribute(spatialArr, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colorArr, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizeArr, 1));
    return geo;
  }, [pcaData]);

  useEffect(() => {
    return () => {
      if (geometry) geometry.dispose();
    };
  }, [geometry]);

  const uniforms = useMemo(
    () => ({
      uMorph: { value: viewMode === 'spatial' ? 1 : 0 },
      uDepthScale: { value: depthRelief },
      uTime: { value: 0 },
      uPointScale: { value: 1.0 },
      uHover: { value: new THREE.Vector2(0, 0) },
    }),
    []
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetMorph = viewMode === 'spatial' ? 1.0 : 0.0;

    if (materialRef.current) {
      const u = materialRef.current.uniforms;
      u.uTime.value = state.clock.elapsedTime;
      u.uMorph.value += (targetMorph - u.uMorph.value) * Math.min(1, dt * 5.0);
      u.uDepthScale.value += (depthRelief - u.uDepthScale.value) * Math.min(1, dt * 7.0);
      u.uPointScale.value = Math.max(0.85, size.height / 480);
      u.uHover.value.x += (hoverRef.current.x - u.uHover.value.x) * Math.min(1, dt * 6);
      u.uHover.value.y += (hoverRef.current.y - u.uHover.value.y) * Math.min(1, dt * 6);
    }

    if (pointsRef.current) {
      const targetRotY = orbitState.current.rotY + hoverRef.current.x * 0.14;
      const targetRotX = orbitState.current.rotX - hoverRef.current.y * 0.1;
      pointsRef.current.rotation.y += (targetRotY - pointsRef.current.rotation.y) * Math.min(1, dt * 7.5);
      pointsRef.current.rotation.x += (targetRotX - pointsRef.current.rotation.x) * Math.min(1, dt * 7.5);

      const s = orbitState.current.zoom;
      const curScale = pointsRef.current.scale.x;
      pointsRef.current.scale.setScalar(curScale + (s - curScale) * Math.min(1, dt * 7.5));
    }
  });

  if (!geometry) return null;

  return (
    <points ref={pointsRef} geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        ref={materialRef}
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
        uniforms={uniforms}
        transparent
        depthWrite={false}
      />
    </points>
  );
}

export default function ColorDepth3DStage({
  pcaData,
  viewMode = 'spectrum',
  depthRelief = 0.75,
  zoomLevel = 1.0,
  resetSignal = 0,
  canvasRefOut,
}) {
  const orbitState = useRef({ rotX: 0.16, rotY: -0.35, zoom: zoomLevel });
  const hoverRef = useRef({ x: 0, y: 0 });
  const draggingRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    orbitState.current.zoom = zoomLevel;
  }, [zoomLevel]);

  useEffect(() => {
    orbitState.current.rotX = 0.16;
    orbitState.current.rotY = -0.35;
  }, [resetSignal]);

  const handlePointerDown = (e) => {
    draggingRef.current = true;
    lastPosRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1);
    hoverRef.current = { x: nx, y: ny };

    if (!draggingRef.current) return;
    const dx = e.clientX - lastPosRef.current.x;
    const dy = e.clientY - lastPosRef.current.y;
    lastPosRef.current = { x: e.clientX, y: e.clientY };

    orbitState.current.rotY += dx * 0.007;
    orbitState.current.rotX = Math.max(-1.1, Math.min(1.1, orbitState.current.rotX + dy * 0.006));
  };

  const handlePointerUp = (e) => {
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div
      className="relative w-full h-full cursor-grab active:cursor-grabbing select-none"
      style={{
        background:
          'radial-gradient(circle at 50% 45%, #1E1938 0%, #0E101F 60%, #080912 100%)',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => {
        draggingRef.current = false;
        hoverRef.current = { x: 0, y: 0 };
      }}
    >
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0, 4.2], fov: 44 }}
        gl={{ preserveDrawingBuffer: true, antialias: true, alpha: true }}
        onCreated={({ gl }) => {
          if (canvasRefOut) canvasRefOut.current = gl.domElement;
        }}
      >
        <SpectrumParticles
          pcaData={pcaData}
          viewMode={viewMode}
          depthRelief={depthRelief}
          orbitState={orbitState}
          hoverRef={hoverRef}
        />
      </Canvas>

      <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-[11px] font-medium text-white/85 tracking-wide">
        Drag to orbit 3D color cloud
      </div>
    </div>
  );
}
