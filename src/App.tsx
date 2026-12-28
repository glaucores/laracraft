import { useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, SetStateAction, MutableRefObject, PointerEvent as ReactPointerEvent } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { Box, Heart, Leaf, MousePointer2, Pickaxe, RotateCcw, Sparkles, X } from "lucide-react";

type BlockType = "grass" | "dirt" | "stone" | "wood" | "leaves";
type Block = { id: string; position: [number, number, number]; type: BlockType };

const blockInfo: Record<BlockType, { label: string; color: string; description: string; emoji: string }> = {
  grass: { label: "Relva", color: "#78b957", description: "O bloco verde que cobre o chão. Perfeito para jardins e caminhos.", emoji: "🌱" },
  dirt: { label: "Terra", color: "#98633f", description: "Terra castanha para fazer colinas, canteiros e fundações.", emoji: "🟤" },
  stone: { label: "Pedra", color: "#92999a", description: "Um bloco resistente para construir muros e caminhos.", emoji: "🪨" },
  wood: { label: "Madeira", color: "#a87545", description: "Ideal para casas, pontes, portas e muitas outras construções.", emoji: "🪵" },
  leaves: { label: "Folhas", color: "#4c9a50", description: "Folhas verdinhas para árvores, arbustos e jardins.", emoji: "🍃" },
};

const inventory: { type: BlockType; key: string }[] = [
  { type: "grass", key: "1" }, { type: "dirt", key: "2" }, { type: "stone", key: "3" },
  { type: "wood", key: "4" }, { type: "leaves", key: "5" },
];

function createWorld(): Block[] {
  const blocks: Block[] = [];
  for (let x = -12; x <= 12; x++) {
    for (let z = -12; z <= 12; z++) {
      blocks.push({ id: `grass-${x}-${z}`, position: [x, 0, z], type: "grass" });
      if ((x * 7 + z * 11) % 13 === 0) blocks.push({ id: `dirt-${x}-${z}`, position: [x, -1, z], type: "dirt" });
    }
  }
  const addTree = (x: number, z: number) => {
    for (let y = 1; y <= 3; y++) blocks.push({ id: `wood-${x}-${y}-${z}`, position: [x, y, z], type: "wood" });
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 2; dy <= 4; dy++) {
      if (Math.abs(dx) + Math.abs(dz) + Math.abs(dy - 3) < 5) {
        blocks.push({ id: `leaf-${x + dx}-${dy}-${z + dz}`, position: [x + dx, dy, z + dz], type: "leaves" });
      }
    }
  };
  addTree(-6, -5); addTree(6, 3); addTree(-3, 8); addTree(8, -8); addTree(-9, 4);
  return blocks;
}

function BlockMesh({ block, onHit }: { block: Block; onHit: (event: ThreeEvent<PointerEvent>, block: Block) => void }) {
  return <mesh position={block.position} onPointerDown={(event) => onHit(event, block)}>
    <boxGeometry args={[1, 1, 1]} />
    <meshStandardMaterial color={blockInfo[block.type].color} roughness={1} />
  </mesh>;
}

function Player({ yaw, pitch, blocks }: { yaw: MutableRefObject<number>; pitch: React.MutableRefObject<number>; blocks: Block[] }) {
  const player = useRef<THREE.Group>(null);
  const keys = useRef<Record<string, boolean>>({});
  const cameraTarget = useRef(new THREE.Vector3());
  const verticalVelocity = useRef(0);
  const grounded = useRef(false);
  // Índice espacial: a física consulta apenas os blocos próximos da personagem.
  const blockColumns = useMemo(() => {
    const columns = new Map<string, Block[]>();
    for (const block of blocks) {
      const key = `${block.position[0]},${block.position[2]}`;
      const column = columns.get(key) ?? [];
      column.push(block);
      columns.set(key, column);
    }
    return columns;
  }, [blocks]);
  const nearbyBlocks = (x: number, z: number) => {
    const found: Block[] = [];
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    for (let bx = cx - 1; bx <= cx + 1; bx++) {
      for (let bz = cz - 1; bz <= cz + 1; bz++) {
        const column = blockColumns.get(`${bx},${bz}`);
        if (column) found.push(...column);
      }
    }
    return found;
  };

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      keys.current[event.code] = true;
      keys.current[key] = true;
      if (key === " " || event.code === "Space") event.preventDefault();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
        event.preventDefault();
      }
    };
    const up = (event: KeyboardEvent) => {
      keys.current[event.code] = false;
      keys.current[event.key.toLowerCase()] = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);

  useFrame(({ camera }, delta) => {
    if (!player.current) return;
    const dt = Math.min(delta, 0.05);
    const position = player.current.position;
    const forwardInput = Number(keys.current.KeyW || keys.current.w || keys.current.ArrowUp || keys.current.arrowup) - Number(keys.current.KeyS || keys.current.s || keys.current.ArrowDown || keys.current.arrowdown);
    const sideInput = Number(keys.current.KeyD || keys.current.d || keys.current.ArrowRight || keys.current.arrowright) - Number(keys.current.KeyA || keys.current.a || keys.current.ArrowLeft || keys.current.arrowleft);
    const forward = new THREE.Vector3(-Math.sin(yaw.current), 0, -Math.cos(yaw.current));
    const right = new THREE.Vector3(Math.cos(yaw.current), 0, -Math.sin(yaw.current));
    const move = forward.multiplyScalar(forwardInput).add(right.multiplyScalar(sideInput));

    const radius = 0.34;
    const height = 1.9;
    const collidesSide = (x: number, z: number, feetY: number) => nearbyBlocks(x, z).some((block) => {
      const [bx, by, bz] = block.position;
      const overlapsVertically = feetY + height > by - 0.5 && feetY < by + 0.5;
      return overlapsVertically &&
        Math.abs(x - bx) < radius + 0.5 &&
        Math.abs(z - bz) < radius + 0.5;
    });

    if (move.lengthSq() > 0) {
      move.normalize();
      const step = 5 * dt;
      const nextX = THREE.MathUtils.clamp(position.x + move.x * step, -10, 10);
      if (!collidesSide(nextX, position.z, position.y)) position.x = nextX;
      const nextZ = THREE.MathUtils.clamp(position.z + move.z * step, -10, 10);
      if (!collidesSide(position.x, nextZ, position.y)) position.z = nextZ;
      player.current.rotation.y = Math.atan2(-move.x, -move.z);
    }

    // Saltar apenas quando os pés estão apoiados num bloco.
    if ((keys.current.Space || keys.current[" "]) && grounded.current) {
      verticalVelocity.current = 7.2;
      grounded.current = false;
    }

    verticalVelocity.current -= 20 * dt;
    const nextY = position.y + verticalVelocity.current * dt;
    let landingTop: number | null = null;

    if (verticalVelocity.current <= 0) {
      for (const block of nearbyBlocks(position.x, position.z)) {
        const [bx, by, bz] = block.position;
        const top = by + 0.5;
        const overlapsFootprint = Math.abs(position.x - bx) < radius + 0.5 &&
          Math.abs(position.z - bz) < radius + 0.5;
        if (overlapsFootprint && position.y >= top - 0.12 && nextY <= top) {
          if (landingTop === null || top > landingTop) landingTop = top;
        }
      }
    }

    if (landingTop !== null) {
      position.y = landingTop;
      verticalVelocity.current = 0;
      grounded.current = true;
    } else {
      position.y = Math.max(-8, nextY);
      grounded.current = false;
    }

    // Impede que a cabeça atravesse o fundo de blocos suspensos.
    if (verticalVelocity.current > 0) {
      const headY = position.y + height;
      for (const block of nearbyBlocks(position.x, position.z)) {
        const [bx, by, bz] = block.position;
        const underside = by - 0.5;
        const overlapsFootprint = Math.abs(position.x - bx) < radius + 0.5 &&
          Math.abs(position.z - bz) < radius + 0.5;
        if (overlapsFootprint && headY >= underside && position.y < underside) {
          position.y = underside - height;
          verticalVelocity.current = 0;
          break;
        }
      }
    }

    const distance = 6.5;
    const horizontal = Math.cos(pitch.current) * distance;
    const desired = new THREE.Vector3(
      position.x + Math.sin(yaw.current) * horizontal,
      position.y + 2.5 + Math.sin(pitch.current) * distance,
      position.z + Math.cos(yaw.current) * horizontal,
    );
    camera.position.lerp(desired, 1 - Math.exp(-7 * dt));
    cameraTarget.current.set(position.x, position.y + 1.1, position.z);
    camera.lookAt(cameraTarget.current);
  });

  return <group ref={player} position={[0, 0.5, 5]}>
    {/* Avatar em estilo voxel: menina com cabelo castanho e roupa colorida. */}
    <mesh position={[0, 1.55, 0]} ><boxGeometry args={[0.68, 0.68, 0.68]} /><meshStandardMaterial color="#f2c6a5" /></mesh>
    <mesh position={[0, 1.91, 0]} castShadow><boxGeometry args={[0.74, 0.22, 0.76]} /><meshStandardMaterial color="#6b422d" /></mesh>
    <mesh position={[-0.31, 1.57, 0]} castShadow><boxGeometry args={[0.16, 0.62, 0.7]} /><meshStandardMaterial color="#6b422d" /></mesh>
    <mesh position={[0.31, 1.57, 0]} castShadow><boxGeometry args={[0.16, 0.62, 0.7]} /><meshStandardMaterial color="#6b422d" /></mesh>
    <mesh position={[0, 1.22, 0]} castShadow><boxGeometry args={[0.82, 0.68, 0.48]} /><meshStandardMaterial color="#ed83b5" /></mesh>
    <mesh position={[0, 0.78, 0]} castShadow><boxGeometry args={[0.88, 0.28, 0.55]} /><meshStandardMaterial color="#8c68c7" /></mesh>
    <mesh position={[-0.22, 0.34, 0]} castShadow><boxGeometry args={[0.25, 0.58, 0.28]} /><meshStandardMaterial color="#f2c6a5" /></mesh>
    <mesh position={[0.22, 0.34, 0]} castShadow><boxGeometry args={[0.25, 0.58, 0.28]} /><meshStandardMaterial color="#f2c6a5" /></mesh>
    <mesh position={[-0.22, 0.12, 0]} castShadow><boxGeometry args={[0.27, 0.22, 0.3]} /><meshStandardMaterial color="#6b75bb" /></mesh>
    <mesh position={[0.22, 0.12, 0]} castShadow><boxGeometry args={[0.27, 0.22, 0.3]} /><meshStandardMaterial color="#6b75bb" /></mesh>
    <mesh position={[-0.51, 1.22, 0]} castShadow><boxGeometry args={[0.2, 0.62, 0.25]} /><meshStandardMaterial color="#f2c6a5" /></mesh>
    <mesh position={[0.51, 1.22, 0]} castShadow><boxGeometry args={[0.2, 0.62, 0.25]} /><meshStandardMaterial color="#f2c6a5" /></mesh>
    <mesh position={[-0.38, 2.02, 0.18]} castShadow><boxGeometry args={[0.22, 0.18, 0.2]} /><meshStandardMaterial color="#ed83b5" /></mesh>
  </group>;
}

function Pig({ blocks }: { blocks: Block[] }) {
  const pig = useRef<THREE.Group>(null);
  const target = useRef(new THREE.Vector3(-3, 0.5, 1));
  const wait = useRef(0);

  useFrame((_, delta) => {
    if (!pig.current) return;
    const dt = Math.min(delta, 0.05);
    const position = pig.current.position;
    wait.current -= dt;

    const dx = target.current.x - position.x;
    const dz = target.current.z - position.z;
    const distance = Math.hypot(dx, dz);

    if (distance < 0.25 || (wait.current <= 0 && distance < 0.5)) {
      if (wait.current <= 0) {
        target.current.set(THREE.MathUtils.randFloat(-9, 9), 0.5, THREE.MathUtils.randFloat(-9, 9));
        wait.current = THREE.MathUtils.randFloat(1.5, 3.5);
      }
    } else {
      const direction = new THREE.Vector3(dx, 0, dz).normalize();
      const nextX = THREE.MathUtils.clamp(position.x + direction.x * 1.25 * dt, -10, 10);
      const nextZ = THREE.MathUtils.clamp(position.z + direction.z * 1.25 * dt, -10, 10);
      const blocked = blocks.some((block) => {
        if (block.position[1] <= 0) return false;
        return Math.abs(nextX - block.position[0]) < 0.85 &&
          Math.abs(nextZ - block.position[2]) < 0.85 &&
          block.position[1] < 2;
      });
      if (blocked) {
        target.current.set(THREE.MathUtils.randFloat(-9, 9), 0.5, THREE.MathUtils.randFloat(-9, 9));
        wait.current = 0.5;
      } else {
        position.x = nextX;
        position.z = nextZ;
        pig.current.rotation.y = Math.atan2(direction.x, direction.z);
      }
    }
  });

  return <group ref={pig} position={[-3, 0.5, 1]}>
    {/* Porquinho voxel cor-de-rosa */}
    <mesh position={[0, 0.58, 0]} castShadow><boxGeometry args={[1.05, 0.72, 0.62]} /><meshStandardMaterial color="#f3a5b5" /></mesh>
    <mesh position={[0, 0.66, -0.48]} castShadow><boxGeometry args={[0.62, 0.58, 0.42]} /><meshStandardMaterial color="#f5b2bf" /></mesh>
    <mesh position={[0, 0.52, -0.72]} castShadow><boxGeometry args={[0.38, 0.25, 0.16]} /><meshStandardMaterial color="#e8879d" /></mesh>
    <mesh position={[-0.2, 0.98, -0.57]} castShadow><boxGeometry args={[0.18, 0.28, 0.16]} /><meshStandardMaterial color="#e8879d" /></mesh>
    <mesh position={[0.2, 0.98, -0.57]} castShadow><boxGeometry args={[0.18, 0.28, 0.16]} /><meshStandardMaterial color="#e8879d" /></mesh>
    <mesh position={[-0.14, 0.73, -0.7]}><boxGeometry args={[0.07, 0.07, 0.04]} /><meshStandardMaterial color="#382b35" /></mesh>
    <mesh position={[0.14, 0.73, -0.7]}><boxGeometry args={[0.07, 0.07, 0.04]} /><meshStandardMaterial color="#382b35" /></mesh>
    {[-0.34, 0.34].map((x) => [-0.19, 0.19].map((z) =>
      <mesh key={`${x}-${z}`} position={[x, 0.17, z]} castShadow><boxGeometry args={[0.2, 0.34, 0.2]} /><meshStandardMaterial color="#d98296" /></mesh>
    ))}
    <mesh position={[0, 0.57, 0.38]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.11, 0.035, 6, 10]} /><meshStandardMaterial color="#e8879d" /></mesh>
  </group>;
}

function World({ blocks, setBlocks, selected, setRemoved, yaw, pitch }: {
  blocks: Block[]; setBlocks: Dispatch<SetStateAction<Block[]>>; selected: BlockType;
  setRemoved: Dispatch<SetStateAction<number>>; yaw: React.MutableRefObject<number>; pitch: React.MutableRefObject<number>;
}) {
  const handleHit = (event: ThreeEvent<PointerEvent>, block: Block) => {
    event.stopPropagation();
    if (event.button === 0) {
      // O piso original de relva é a base permanente do mundo.
      if (block.id.startsWith("grass-")) return;
      setBlocks((current) => current.filter((item) => item.id !== block.id));
      setRemoved((count) => count + 1);
    } else if (event.button === 2 && event.face) {
      const n = event.face.normal;
      const position: [number, number, number] = [block.position[0] + Math.round(n.x), block.position[1] + Math.round(n.y), block.position[2] + Math.round(n.z)];
      setBlocks((current) => {
        if (current.some((item) => item.position.every((v, i) => v === position[i]))) return current;
        return [...current, { id: `placed-${Date.now()}-${Math.random()}`, position, type: selected }];
      });
    }
  };

  return <>
    <color attach="background" args={["#a9d8e8"]} />
    <ambientLight intensity={1.35} />
    <directionalLight position={[8, 15, 6]} intensity={2.2} />
    <hemisphereLight args={["#dff5ff", "#66824c", 0.8]} />
    {blocks.map((block) => <BlockMesh key={block.id} block={block} onHit={handleHit} />)}
    <Player yaw={yaw} pitch={pitch} blocks={blocks} />
    <Pig blocks={blocks} />
  </>;
}

export default function App() {
  const [blocks, setBlocks] = useState<Block[]>(createWorld);
  const [selected, setSelected] = useState<BlockType>("grass");
  const [removed, setRemoved] = useState(0);
  const [showWelcome, setShowWelcome] = useState(true);
  const [showBlockMenu, setShowBlockMenu] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const yaw = useRef(0);
  const pitch = useRef(0.22);
  const lastPointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const item = inventory.find((entry) => entry.key === event.key);
      if (item) setSelected(item.type);
      if (event.code === "KeyB") setShowBlockMenu((open) => !open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (showWelcome || (event.target as HTMLElement).closest(".in-game-panel,button")) return;
    setIsDragging(true);
    lastPointer.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dx = event.clientX - lastPointer.current.x;
    const dy = event.clientY - lastPointer.current.y;
    yaw.current -= dx * 0.005;
    pitch.current = THREE.MathUtils.clamp(pitch.current + dy * 0.003, -0.15, 0.8);
    lastPointer.current = { x: event.clientX, y: event.clientY };
  };

  const resetWorld = () => { setBlocks(createWorld()); setRemoved(0); };

  return <main className="app-shell">
    <header className="topbar">
      <a className="brand" href="#" aria-label="LaraCraft início"><span className="brand-mark"><Box size={22} /></span><span>Lara<span>Craft</span><small>UM MUNDO SÓ TEU</small></span></a>
      <div className="world-status"><span className="status-dot" /> Mundo criativo <span className="status-divider">•</span> Explora e constrói</div>
      <button className="reset-button" onClick={resetWorld}><RotateCcw size={16} /> Reiniciar mundo</button>
    </header>

    <section className="welcome-strip">
      <div><p className="eyebrow"><Sparkles size={14} /> BEM-VINDA À AVENTURA</p><h1>Olá, Lara! <span>🌻</span></h1><p>Explora o teu mundo e constrói tudo o que imaginares.</p></div>
      <div className="stats"><div><strong>{blocks.length}</strong><span>blocos no mundo</span></div><div><strong>{removed}</strong><span>blocos partidos</span></div></div>
    </section>

    <section className="game-frame">
      <div className="game-toolbar"><span><span className="live-dot" /> O TEU MUNDO</span><span className="coordinates">MODO CRIATIVO · SEM PERIGOS</span></div>
      <div id="game-view" className={isDragging ? "game-view dragging" : "game-view"}
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => setIsDragging(false)}
        onPointerCancel={() => setIsDragging(false)}>
        <Canvas camera={{ position: [0, 4, 11], fov: 65 }} gl={{ antialias: false, powerPreference: "high-performance" }}>
          <World blocks={blocks} setBlocks={setBlocks} selected={selected} setRemoved={setRemoved} yaw={yaw} pitch={pitch} />
        </Canvas>
        <div className="crosshair">+</div>
        <div className="game-hud">
          <div className="hud-top-left"><span className="hud-pill"><Heart size={13} fill="currentColor" /> Modo criativo</span><span className="hud-pill">🌤️ Dia de sol</span></div>
          <div className="hud-top-right"><span className="hud-pill">WASD mover · Espaço saltar</span><span className="hud-pill">Arrastar rato: olhar</span></div>
          <div className="in-game-panel block-menu">
            <div className="in-game-panel-title"><div><small>MOCHILA</small><strong>Blocos disponíveis</strong></div><button aria-label="Fechar menu de blocos" onClick={() => setShowBlockMenu(false)}><X size={15} /></button></div>
            {showBlockMenu ? <div className="hud-inventory">{inventory.map((item) => <button key={item.type} className={selected === item.type ? "hud-block selected" : "hud-block"} onClick={() => setSelected(item.type)} title={blockInfo[item.type].description}><span style={{ background: blockInfo[item.type].color }} />{blockInfo[item.type].label}<kbd>{item.key}</kbd></button>)}</div> : <button className="reopen-menu" onClick={() => setShowBlockMenu(true)}>🎒 Abrir mochila (B)</button>}
            {showBlockMenu && <div className="selected-block-info"><span>{blockInfo[selected].emoji}</span><p><strong>{blockInfo[selected].label}</strong>{blockInfo[selected].description}</p></div>}
          </div>
          <div className="in-game-panel controls-hud"><strong><MousePointer2 size={14} /> Como jogar</strong><span><kbd>W A S D</kbd> Mover</span><span><kbd>Espaço</kbd> Saltar</span><span><kbd>Arrastar</kbd> Olhar à volta</span><span><kbd>Esquerdo</kbd> Partir bloco</span><span><kbd>Direito</kbd> Colocar bloco</span></div>
        </div>
        {showWelcome && <div className="welcome-overlay"><div className="overlay-card"><div className="overlay-icon"><Sparkles size={25} /></div><h2>Olá, Lara! O teu mundo está pronto!</h2><p>Agora podes explorar em terceira pessoa. Usa W A S D para andar, Espaço para saltar e arrasta o rato para olhar à tua volta.</p><button onClick={() => setShowWelcome(false)}>Vamos jogar!</button><small>Não há monstros nem perigos. Diverte-te a construir!</small></div></div>}
      </div>
      <div className="game-footer"><span><Heart size={14} fill="currentColor" /> Sem monstros. Só diversão.</span><span>Personagem em terceira pessoa</span></div>
    </section>
    <footer className="page-footer">Feito com carinho para a Lara <span>✦</span> A aventura está só a começar.</footer>
  </main>;
}
