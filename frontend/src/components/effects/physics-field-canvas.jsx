"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

const QUALITY_PRESETS = {
  low: {
    dpr: [1, 1],
    planeSegments: [44, 36],
    wireSegments: [22, 18],
    particleCount: 130,
    nodeCount: 3,
    pointSize: 0.03,
    waveIntensity: 0.78,
    maxFps: 22,
    antialias: false,
    scrollLift: 0.44,
    pointerLift: 0.11,
    pointerPan: 0.15,
    cameraFov: 49,
    cameraZ: 8.8,
  },
  medium: {
    dpr: [1, 1.35],
    planeSegments: [70, 58],
    wireSegments: [34, 28],
    particleCount: 250,
    nodeCount: 4,
    pointSize: 0.034,
    waveIntensity: 0.95,
    maxFps: 30,
    antialias: true,
    scrollLift: 0.58,
    pointerLift: 0.14,
    pointerPan: 0.18,
    cameraFov: 47,
    cameraZ: 8.55,
  },
  high: {
    dpr: [1, 1.7],
    planeSegments: [92, 78],
    wireSegments: [48, 40],
    particleCount: 420,
    nodeCount: 5,
    pointSize: 0.038,
    waveIntensity: 1.08,
    maxFps: 42,
    antialias: true,
    scrollLift: 0.74,
    pointerLift: 0.18,
    pointerPan: 0.22,
    cameraFov: 46,
    cameraZ: 8.35,
  },
};

const vertexShader = `
varying vec2 vUv;
varying float vWave;
uniform float uTime;
uniform float uIntensity;

void main() {
  vUv = uv;
  vec3 pos = position;

  float waveA = sin((pos.x * 2.2) + (uTime * 0.9)) * 0.18;
  float waveB = cos((pos.y * 2.9) + (uTime * 0.65)) * 0.14;
  float waveC = sin((length(pos.xy) * 3.7) - (uTime * 1.1)) * 0.12;

  pos.z += (waveA + waveB + waveC) * uIntensity;
  vWave = pos.z;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const fragmentShader = `
varying vec2 vUv;
varying float vWave;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uTime;
uniform float uIntensity;

void main() {
  float mixFactor = smoothstep(-0.45, 0.5, vWave);
  vec3 gradient = mix(uColorA, uColorB, mixFactor);

  float ring = smoothstep(0.4, 0.08, abs(distance(vUv, vec2(0.7, 0.52)) - 0.14));
  float pulse = (0.35 + 0.35 * sin((uTime * 1.2) + (vUv.x * 9.0))) * uIntensity;

  vec3 color = gradient + vec3(0.16, 0.22, 0.45) * ring * pulse;
  float alpha = 0.85;

  gl_FragColor = vec4(color, alpha);
}
`;

function getQualityTier() {
  if (typeof window === "undefined") {
    return "medium";
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lowCpu = typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency <= 4;
  const smallViewport = window.innerWidth < 1024;

  if (reducedMotion) return "low";
  if (lowCpu || smallViewport) return "medium";
  return "high";
}

function useQualityTier() {
  const [tier, setTier] = useState("medium");

  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const updateTier = () => {
      setTier(getQualityTier());
    };

    updateTier();
    window.addEventListener("resize", updateTier);
    if (motionQuery.addEventListener) {
      motionQuery.addEventListener("change", updateTier);
    } else {
      motionQuery.addListener(updateTier);
    }

    return () => {
      window.removeEventListener("resize", updateTier);
      if (motionQuery.removeEventListener) {
        motionQuery.removeEventListener("change", updateTier);
      } else {
        motionQuery.removeListener(updateTier);
      }
    };
  }, []);

  return tier;
}

function FieldSurface({ quality }) {
  const materialRef = useRef(null);
  const wireRef = useRef(null);
  const particlesRef = useRef(null);
  const glowNodesRef = useRef(null);
  const surfaceGroupRef = useRef(null);
  const frameAccumulatorRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });
  const scrollRef = useRef(0);
  const isVisibleRef = useRef(true);
  const previousScrollRef = useRef(0);
  const previousPointerRef = useRef({ x: 0, y: 0 });
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);

  const shaderUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color("#2058ff") },
      uColorB: { value: new THREE.Color("#5ed3ff") },
      uIntensity: { value: quality.waveIntensity },
    }),
    [quality.waveIntensity],
  );

  const particlePositions = useMemo(() => {
    const count = quality.particleCount;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const radius = 2.6 + Math.random() * 5.1;
      const angle = Math.random() * Math.PI * 2;
      const height = (Math.random() - 0.5) * 2.8;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = height;
      positions[i * 3 + 2] = Math.sin(angle) * radius - 0.5;
    }
    return positions;
  }, [quality.particleCount]);

  const glowNodes = useMemo(() => {
    const allNodes = [
      [1.4, 0.2, 1.2],
      [-1.2, -0.4, 0.1],
      [0.3, 0.6, -1.1],
      [2.2, -0.2, -1.8],
      [-2.0, 0.15, -1.3],
    ];
    return allNodes.slice(0, quality.nodeCount);
  }, [quality.nodeCount]);

  useEffect(() => {
    const handlePointerMove = (event) => {
      pointerRef.current.x = (event.clientX / window.innerWidth - 0.5) * 2;
      pointerRef.current.y = (event.clientY / window.innerHeight - 0.5) * 2;
      invalidate();
    };

    const handleScroll = () => {
      const maxScrollable = document.documentElement.scrollHeight - window.innerHeight;
      scrollRef.current = maxScrollable > 0 ? window.scrollY / maxScrollable : 0;
      invalidate();
    };

    const handleVisibility = () => {
      isVisibleRef.current = document.visibilityState === "visible";
      if (isVisibleRef.current) {
        invalidate();
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("scroll", handleScroll, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);
    handleScroll();

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("scroll", handleScroll);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [invalidate]);

  useEffect(() => {
    if (materialRef.current) {
      materialRef.current.uniforms.uIntensity.value = quality.waveIntensity;
    }
    invalidate();
  }, [quality.waveIntensity, invalidate]);

  useFrame((state, delta) => {
    if (!isVisibleRef.current) {
      return;
    }

    const frameStep = 1 / quality.maxFps;
    frameAccumulatorRef.current += delta;
    if (frameAccumulatorRef.current < frameStep) {
      return;
    }

    const elapsed = state.clock.getElapsedTime();
    const smoothedStep = frameAccumulatorRef.current;
    frameAccumulatorRef.current = 0;

    const pointerTarget = pointerRef.current;
    const scrollTarget = scrollRef.current;

    previousPointerRef.current.x = THREE.MathUtils.lerp(previousPointerRef.current.x, pointerTarget.x, 0.085);
    previousPointerRef.current.y = THREE.MathUtils.lerp(previousPointerRef.current.y, pointerTarget.y, 0.085);
    previousScrollRef.current = THREE.MathUtils.lerp(previousScrollRef.current, scrollTarget, 0.07);

    const smoothPointerX = previousPointerRef.current.x;
    const smoothPointerY = previousPointerRef.current.y;
    const smoothScroll = previousScrollRef.current;

    if (materialRef.current) {
      materialRef.current.uniforms.uTime.value = elapsed;
    }

    if (wireRef.current) {
      wireRef.current.rotation.z = Math.sin(elapsed * 0.25) * 0.05 + smoothPointerX * 0.06;
    }

    if (surfaceGroupRef.current) {
      surfaceGroupRef.current.position.x = THREE.MathUtils.lerp(
        surfaceGroupRef.current.position.x,
        smoothPointerX * quality.pointerPan,
        0.07,
      );
      surfaceGroupRef.current.position.y = THREE.MathUtils.lerp(
        surfaceGroupRef.current.position.y,
        -0.35 - smoothScroll * quality.scrollLift + smoothPointerY * quality.pointerLift,
        0.07,
      );
      surfaceGroupRef.current.rotation.z = THREE.MathUtils.lerp(
        surfaceGroupRef.current.rotation.z,
        smoothPointerX * 0.05 + smoothScroll * 0.09,
        0.07,
      );
    }

    if (particlesRef.current) {
      particlesRef.current.rotation.y += smoothedStep * 0.055;
      particlesRef.current.rotation.x = Math.sin(elapsed * 0.18) * 0.08 + smoothPointerY * 0.05;
      particlesRef.current.position.y = THREE.MathUtils.lerp(
        particlesRef.current.position.y,
        0.2 + smoothScroll * 0.2,
        0.06,
      );
    }

    if (glowNodesRef.current) {
      glowNodesRef.current.children.forEach((node, index) => {
        const phase = elapsed * 1.3 + index * 0.9;
        const scale = 0.88 + Math.sin(phase) * 0.16;
        node.scale.setScalar(scale);
      });
    }

    camera.position.x = THREE.MathUtils.lerp(camera.position.x, smoothPointerX * 0.44, 0.06);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, 1.5 + smoothScroll * 0.84 + smoothPointerY * 0.14, 0.06);
    camera.lookAt(0, -0.18 + smoothScroll * 0.52, 0);

    invalidate();
  });

  return (
    <group ref={surfaceGroupRef} position={[0, -0.35, 0]}>
      <mesh rotation={[-0.95, 0.1, 0]}>
        <planeGeometry args={[16, 12, quality.planeSegments[0], quality.planeSegments[1]]} />
        <shaderMaterial
          ref={materialRef}
          uniforms={shaderUniforms}
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      <mesh ref={wireRef} rotation={[-0.95, 0.1, 0]}>
        <planeGeometry args={[16, 12, quality.wireSegments[0], quality.wireSegments[1]]} />
        <meshBasicMaterial
          color="#7cb8ff"
          wireframe
          transparent
          opacity={0.2}
        />
      </mesh>

      <points ref={particlesRef} position={[0, 0.2, -1.3]}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            array={particlePositions}
            count={particlePositions.length / 3}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial
          color="#75b8ff"
          size={quality.pointSize}
          sizeAttenuation
          transparent
          opacity={0.72}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      <group ref={glowNodesRef} position={[0.5, 0.2, 0.2]}>
        {glowNodes.map((position, index) => (
          <mesh key={position.join("-")} position={position}>
            <sphereGeometry args={[0.08 + index * 0.01, 20, 20]} />
            <meshBasicMaterial
              color={index % 2 === 0 ? "#78b7ff" : "#72f3ff"}
              transparent
              opacity={0.85}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export default function PhysicsFieldCanvas() {
  const tier = useQualityTier();
  const quality = QUALITY_PRESETS[tier];

  return (
    <div className="pointer-events-none fixed inset-0 z-[2]">
      <Canvas
        key={tier}
        dpr={quality.dpr}
        camera={{ position: [0, 1.5, quality.cameraZ], fov: quality.cameraFov }}
        frameloop="demand"
        gl={{ antialias: quality.antialias, alpha: true, powerPreference: "high-performance" }}
      >
        <ambientLight intensity={tier === "high" ? 0.16 : 0.12} />
        <pointLight position={[2.4, 2.4, 2.6]} intensity={tier === "low" ? 2.4 : 3.2} color="#5ea6ff" />
        <pointLight position={[-2.2, 1.2, -2.4]} intensity={tier === "low" ? 1.2 : 1.8} color="#5ef3ff" />
        <FieldSurface key={tier} quality={quality} />
      </Canvas>
    </div>
  );
}
