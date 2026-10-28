"use client";

import { useFrame } from "@react-three/fiber";
import { memo, useEffect, useRef } from "react";
import * as THREE from "three";
import type { RuntimeWorker } from "@/lib/runtime/types";
import {
  formatWorkerGoal,
  getWorkerStatusVisual,
  type WorkerMotion,
} from "@/lib/worker-visuals";
import { runtimeAccent, runtimeLabel } from "@/lib/office-workers";
import {
  createWorkerLabelTexture,
  disposeTexture,
} from "./label-texture";
import { OFFICE_PALETTE as C, type WorkstationSpec } from "@/lib/office";
import type { ThreeEvent } from "@react-three/fiber";

const BOT_OFFSET: [number, number, number] = [0, 0, 0.95];

function WorkerDesk() {
  return (
    <group>
      <mesh position={[0, 0.7, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.4, 0.1, 1.2]} />
        <meshStandardMaterial
          color={C.desk}
          roughness={0.55}
          metalness={0.25}
        />
      </mesh>

      {[-1.1, 1.1].map((x) => (
        <mesh key={x} position={[x, 0.35, 0]} castShadow>
          <boxGeometry args={[0.1, 0.7, 1.0]} />
          <meshStandardMaterial
            color={C.metal}
            roughness={0.6}
            metalness={0.3}
          />
        </mesh>
      ))}

      <mesh position={[0, 0.76, 0.15]} castShadow>
        <boxGeometry args={[0.6, 0.04, 0.26]} />
        <meshStandardMaterial color={C.metalLight} roughness={0.5} />
      </mesh>
    </group>
  );
}

function WorkerMonitor({
  color,
  active,
}: {
  color: string;
  active: boolean;
}) {
  return (
    <group position={[0, 0.7, -0.42]}>
      <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.5, 0.06, 0.3]} />
        <meshStandardMaterial color={C.metalLight} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.2, 0]} castShadow>
        <boxGeometry args={[0.08, 0.34, 0.08]} />
        <meshStandardMaterial color={C.metalLight} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.62, 0]} castShadow>
        <boxGeometry args={[1.1, 0.72, 0.08]} />
        <meshStandardMaterial
          color={C.screenFrame}
          roughness={0.4}
          metalness={0.3}
        />
      </mesh>
      <mesh position={[0, 0.62, 0.045]}>
        <planeGeometry args={[0.98, 0.6]} />
        <meshStandardMaterial
          color={C.screenFrame}
          emissive={color}
          emissiveIntensity={active ? 0.55 : 0.18}
          roughness={0.3}
        />
      </mesh>
    </group>
  );
}

function WorkerStool() {
  return (
    <group position={[0, 0, 1.05]}>
      <mesh position={[0, 0.32, 0]} castShadow>
        <cylinderGeometry args={[0.26, 0.26, 0.08, 16]} />
        <meshStandardMaterial color={C.metalLight} roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.16, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 0.32, 12]} />
        <meshStandardMaterial color={C.metal} metalness={0.5} />
      </mesh>
      <mesh position={[0, 0.02, 0]}>
        <cylinderGeometry args={[0.22, 0.22, 0.04, 16]} />
        <meshStandardMaterial color={C.metal} metalness={0.5} />
      </mesh>
    </group>
  );
}

function WorkerBot({
  color,
  motion,
  completed,
  reducedMotion,
}: {
  color: string;
  motion: WorkerMotion;
  completed: boolean;
  reducedMotion: boolean;
}) {
  const root = useRef<THREE.Group>(null);
  const antenna = useRef<THREE.MeshStandardMaterial>(null);
  const armLeft = useRef<THREE.Group>(null);
  const armRight = useRef<THREE.Group>(null);

  useFrame((state) => {
    const group = root.current;

    if (!group) {
      return;
    }

    const t = state.clock.elapsedTime;

    // Motionless defaults; every mode opts into the motion it truthfully owns.
    let y = 0.05;
    let roll = 0;
    let left = 0;
    let right = 0;
    let glow = 0.45;

    if (!reducedMotion) {
      switch (motion) {
        case "working":
          y = 0.05 + Math.abs(Math.sin(t * 3.2)) * 0.05;
          roll = Math.sin(t * 2.4) * 0.03;
          left = Math.sin(t * 8) * 0.4;
          right = Math.sin(t * 8 + Math.PI) * 0.4;
          glow = 1.3 + Math.sin(t * 7) * 0.7;
          break;

        case "tool":
          y = 0.05 + Math.abs(Math.sin(t * 6)) * 0.04;
          roll = Math.sin(t * 4.5) * 0.02;
          left = Math.sin(t * 13) * 0.6;
          right = Math.sin(t * 13 + Math.PI) * 0.6;
          glow = 1.5 + Math.sin(t * 10) * 0.5;
          break;

        case "thinking":
          y = 0.05 + Math.sin(t * 1.6) * 0.025;
          roll = Math.sin(t * 1.1) * 0.02;
          left = Math.sin(t * 1.6) * 0.06;
          right = -Math.sin(t * 1.6) * 0.06;
          glow = 0.7 + Math.sin(t * 2.4) * 0.3;
          break;

        case "dormant":
          y = 0.05 + Math.sin(t * 1.1) * 0.015;
          glow = 0.35 + Math.sin(t * 1.4) * 0.1;
          break;

        case "failed":
          // Brief attention flicker only; never live-work motion.
          glow = Math.sin(t * 12) > 0.6 ? 1.4 : 0.4;
          break;

        case "settled":
          // A short, readable success acknowledgement while the terminal
          // worker is retained; it settles naturally without inventing work.
          if (completed) {
            y = 0.05 + Math.abs(Math.sin(t * 4.2)) * 0.075;
            roll = Math.sin(t * 4.2) * 0.045;
            glow = 1.1 + Math.sin(t * 8) * 0.35;
          }
          break;
        default:
          break;
      }
    }

    group.position.y = y;
    group.rotation.z = roll;

    if (antenna.current) {
      antenna.current.emissiveIntensity = glow;
    }

    if (armLeft.current) {
      armLeft.current.rotation.x = left;
    }

    if (armRight.current) {
      armRight.current.rotation.x = right;
    }
  });

  return (
    <group ref={root} position={[0, 0.05, 0]}>
      <mesh position={[0, 0.05, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.24, 0.1, 16]} />
        <meshStandardMaterial
          color={C.metal}
          metalness={0.5}
          roughness={0.5}
        />
      </mesh>

      <mesh position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[0.52, 0.62, 0.42]} />
        <meshStandardMaterial
          color={color}
          roughness={0.45}
          metalness={0.15}
        />
      </mesh>

      <mesh position={[0, 0.52, -0.215]}>
        <boxGeometry args={[0.26, 0.08, 0.02]} />
        <meshStandardMaterial
          color={C.screenFrame}
          emissive={color}
          emissiveIntensity={1.1}
        />
      </mesh>

      <mesh position={[0, 0.98, 0]} castShadow>
        <boxGeometry args={[0.46, 0.34, 0.38]} />
        <meshStandardMaterial
          color={C.metalLight}
          roughness={0.5}
          metalness={0.2}
        />
      </mesh>

      <mesh position={[0, 0.99, -0.2]}>
        <boxGeometry args={[0.34, 0.12, 0.04]} />
        <meshStandardMaterial
          color={C.screenFrame}
          emissive={color}
          emissiveIntensity={1.4}
        />
      </mesh>

      <mesh position={[0, 1.26, 0]}>
        <cylinderGeometry args={[0.016, 0.016, 0.2, 8]} />
        <meshStandardMaterial color={C.metalLight} metalness={0.5} />
      </mesh>

      <mesh position={[0, 1.4, 0]}>
        <sphereGeometry args={[0.05, 12, 12]} />
        <meshStandardMaterial
          ref={antenna}
          color={color}
          emissive={color}
          emissiveIntensity={0.6}
        />
      </mesh>

      <group ref={armLeft} position={[-0.32, 0.72, 0]}>
        <mesh position={[0, -0.17, 0]} castShadow>
          <boxGeometry args={[0.1, 0.34, 0.1]} />
          <meshStandardMaterial color={C.metalLight} roughness={0.5} />
        </mesh>
      </group>
      <group ref={armRight} position={[0.32, 0.72, 0]}>
        <mesh position={[0, -0.17, 0]} castShadow>
          <boxGeometry args={[0.1, 0.34, 0.1]} />
          <meshStandardMaterial color={C.metalLight} roughness={0.5} />
        </mesh>
      </group>
    </group>
  );
}

function WorkerLabel({ worker, color }: { worker: RuntimeWorker; color: string }) {
  const material = useRef<THREE.SpriteMaterial>(null);
  const visual = getWorkerStatusVisual(worker.status);
  const goal = formatWorkerGoal(worker.goal ?? worker.name ?? null);
  const stale = worker.stale === true;
  const accent = runtimeAccent(worker.runtime);
  const rtLabel = runtimeLabel(worker.runtime);

  useEffect(() => {
    // Cached: the same inputs always return the same texture object so repeated
    // renders of the same label skip allocation. The cleanup always disposes the
    // *previous* texture for this key only — never a still-live cache entry.
    const prev = material.current?.map as THREE.CanvasTexture | null;
    const texture = createWorkerLabelTexture({
      statusLabel: stale ? `${visual.label} · stale` : visual.label,
      statusColor: color,
      goal,
      runtimeLabel: rtLabel,
      runtimeColor: accent,
      stale,
    });
    const current = material.current;

    if (current) {
      current.map = texture;
      current.needsUpdate = true;
    }

    return () => {
      // Only dispose when the replaced texture is no longer the active entry
      // for this key (e.g., the label changed to a different text/color combo).
      if (prev && prev !== texture) disposeTexture(prev);
    };
  }, [color, visual.label, goal, rtLabel, accent, stale]);

  return (
    <sprite position={[0, 2.02, 0.35]} scale={[2.6, 0.975, 1]}>
      <spriteMaterial
        ref={material}
        transparent
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
      />
    </sprite>
  );
}

/**
 * A short emissive bar clamped to the desk front that carries the runtime
 * accent, so a Hermes worker and an OpenCode worker are distinguishable at a
 * glance even before the status color is read.
 */
function RuntimeBar({ color, dim }: { color: string; dim: boolean }) {
  return (
    <mesh position={[0, 0.62, 0.62]}>
      <boxGeometry args={[0.9, 0.05, 0.04]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={dim ? 0.25 : 0.9}
      />
    </mesh>
  );
}

export const WorkerStation = memo(function WorkerStation({
  spec,
  worker,
  reducedMotion = false,
  selected = false,
  onSelect,
}: {
  spec: WorkstationSpec;
  worker: RuntimeWorker;
  reducedMotion?: boolean;
  selected?: boolean;
  onSelect?: (workerId: string) => void;
}) {
  const stale = worker.stale === true;
  const visual = getWorkerStatusVisual(worker.status);
  const accent = runtimeAccent(worker.runtime);
  // A stale worker flips out of any live-work animation: we only animate what
  // the runtime actually substantiates.
  const motion: WorkerMotion = stale ? "dormant" : visual.motion;
  const active = stale ? false : visual.active;
  const labelColor = stale ? "#71717a" : visual.color;

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect?.(worker.id);
  };

  return (
    <group position={spec.position} rotation={[0, spec.rotationY, 0]} onClick={handleClick}>
      <WorkerDesk />
      <WorkerMonitor color={labelColor} active={active} />
      {selected ? (
        <mesh position={[0, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[3.2, 3.4, 32]} />
          <meshBasicMaterial color={accent} transparent opacity={0.6} />
        </mesh>
      ) : null}
      <WorkerStool />
      <RuntimeBar color={accent} dim={stale} />
      <group position={BOT_OFFSET}>
        <WorkerBot
          color={labelColor}
          motion={motion}
          completed={!stale && worker.status === "completed"}
          reducedMotion={reducedMotion}
        />
      </group>
      <WorkerLabel worker={worker} color={labelColor} />
    </group>
  );
});
