import { useMemo, useRef, useState } from "react";
import { Canvas, ThreeEvent, useFrame } from "@react-three/fiber";
import { Sky, PointerLockControls } from "@react-three/drei";
import * as THREE from "three";
import { Box, Heart, Leaf, MousePointer2, Pickaxe, RotateCcw, Sparkles } from "lucide-react";

type BlockType = "grass" | "dirt" | "stone" | "wood" | "leaves";
type Block = { id: string; position: [number, number, number]; type: BlockType };

const blockColors: Record<BlockType, string> = {
  grass: "#78b957",
  dirt: "#98633f",
  stone: "#92999a",
  wood: "#a87545",
  leaves: "#4c9a50",
};

const initialBlocks: Block[] = (() => {
  const blocks: Block[] = [];
  for (let x = -9; x <= 9; x++) {
    for (let z = -9; z <= 9; z++) {
      blocks.push({ id: `grass-${x}-${z}`, position: [x, 0, z], type: "grass" });
      if ((x * 7 + z * 11) % 13 === 0) {
        blocks.push({ id: `dirt-${x}-${z}`, position: [x, -1, z], type: "dirt" });
      }
    }
  }
  const addTree = (x: number, z: number) => {
    for (let y = 1; y <= 3; y++) blocks.push({ id: `wood-${x}-${y}-${z}`, position: [x, y, z], type: "wood" });
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dy = 2; dy <= 4; dy++) {
          if (Math.abs(dx) + Math.abs(dz) + Math.abs(dy - 3) < 5) {
            blocks.push({ id: `leaf-${x + dx}-${dy}-${z + dz}`, position: [x + dx, dy, z + dz], type: "leaves" });
          }
        }
      }
    }
  };
  addTree(-5, -4);
  addTree(5, 3);
  addTree(-3, 6);
  return blocks;
})();

function BlockMesh({ block, onHit }: { block: Block; onHit: (event: ThreeEvent<PointerEvent>, block: Block) => void }) {
  return (
    <mesh position={block.position} castShadow receiveShadow onPointerDown={(event) => onHit(event, block)}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={blockColors[block.type]} roughness={1} />
    </mesh>
  );
}

function Player({ onReady }: { onReady: (camera: THREE.Camera) => void }) {
  const velocity = useRef(new THREE.Vector3());
  const direction = useRef(new THREE.Vector3());
  const keys = useRef<Record<string, boolean>>({});
  const [cameraReady, setCameraReady] = useState(false);

  useFrame(({ camera }, delta) => {
    if (!cameraReady) {
      camera.position.set(0, 2.2, 7);
      onReady(camera);
      setCameraReady(true);
    }
    const speed = 5 * Math.min(delta, 0.05);
    direction.current.set(0, 0, 0);
    if (keys.current.KeyW || keys.current.ArrowUp) direction.current.z -= 1;
    if (keys.current.KeyS || keys.current.ArrowDown) direction.current.z += 1;
    if (keys.current.KeyA || keys.current.ArrowLeft) direction.current.x -= 1;
    if (keys.current.KeyD || keys.current.ArrowRight) direction.current.x += 1;
    direction.current.normalize();
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
    velocity.current.copy(forward).multiplyScalar(-direction.current.z)
      .addScaledVector(right, direction.current.x).multiplyScalar(speed);
    camera.position.add(velocity.current);
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -9, 9);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, -9, 9);
    camera.position.y = 2.2;
  });

  useMemo(() => {
    const down = (event: KeyboardEvent) => { keys.current[event.code] = true; };
    const up = (event: KeyboardEvent) => { keys.current[event.code] = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  return <PointerLockControls selector="#game-view" />;
}

function World({ blocks, setBlocks, selected, setCount }: {
  blocks: Block[];
  setBlocks: React.Dispatch<React.SetStateAction<Block[]>>;
  selected: BlockType;
  setCount: (count: number) => void;
}) {
  const handleHit = (event: ThreeEvent<PointerEvent>, block: Block) => {
    event.stopPropagation();
    if (event.button === 0) {
      setBlocks((current) => current.filter((item) => item.id !== block.id));
      setCount((count) => count + 1);
    } else if (event.button === 2) {
      const normal = event.face?.normal.clone();
      if (!normal) return;
      const position: [number, number, number] = [
        block.position[0] + Math.round(normal.x),
        block.position[1] + Math.round(normal.y),
        block.position[2] + Math.round(normal.z),
      ];
      const id = `placed-${position.join("-")}-${Date.now()}`;
      setBlocks((current) => [...current, { id, position, type: selected }]);
    }
  };

  return (
    <>
      <ambientLight intensity={1.4} />
      <directionalLight position={[8, 14, 6]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} />
      <Sky sunPosition={[80, 30, 60]} />
      {blocks.map((block) => <BlockMesh key={block.id} block={block} onHit={handleHit} />)}
      <Player onReady={() => undefined} />
    </>
  );
}

const inventory: { type: BlockType; label: string; key: string }[] = [
  { type: "grass", label: "Relva", key: "1" },
  { type: "dirt", label: "Terra", key: "2" },
  { type: "stone", label: "Pedra", key: "3" },
  { type: "wood", label: "Madeira", key: "4" },
  { type: "leaves", label: "Folhas", key: "5" },
];

export default function App() {
  const [blocks, setBlocks] = useState(initialBlocks);
  const [selected, setSelected] = useState<BlockType>("grass");
  const [removed, setRemoved] = useState(0);
  const [showHelp, setShowHelp] = useState(true);
  const blockCount = blocks.length;

  useMemo(() => {
    const onKey = (event: KeyboardEvent) => {
      const item = inventory.find((entry) => entry.key === event.key);
      if (item) setSelected(item.type);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const resetWorld = () => {
    setBlocks(initialBlocks);
    setRemoved(0);
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="LaraCraft início">
          <span className="brand-mark"><Box size={22} /></span>
          <span>Lara<span>Craft</span><small>UM MUNDO SÓ TEU</small></span>
        </a>
        <div className="world-status"><span className="status-dot" /> Mundo criativo <span className="status-divider">•</span> Guardado neste dispositivo em breve</div>
        <button className="reset-button" onClick={resetWorld}><RotateCcw size={16} /> Reiniciar mundo</button>
      </header>

      <section className="welcome-strip">
        <div>
          <p className="eyebrow"><Sparkles size={14} /> BEM-VINDA À AVENTURA</p>
          <h1>Olá, Lara! <span>🌻</span></h1>
          <p>Este é o teu mundo. Explora, constrói e deixa a imaginação voar.</p>
        </div>
        <div className="stats">
          <div><strong>{blockCount}</strong><span>blocos no mundo</span></div>
          <div><strong>{removed}</strong><span>blocos partidos</span></div>
        </div>
      </section>

      <section className="game-layout">
        <div className="game-frame">
          <div className="game-toolbar">
            <span><span className="live-dot" /> O TEU MUNDO</span>
            <span className="coordinates">MODO CRIATIVO · SEM PERIGOS</span>
          </div>
          <div id="game-view" className="game-view" onContextMenu={(event) => event.preventDefault()}>
            <Canvas shadows camera={{ position: [0, 2.2, 7], fov: 72 }} gl={{ antialias: false }}>
              <World blocks={blocks} setBlocks={setBlocks} selected={selected} setCount={setRemoved} />
            </Canvas>
            <div className="crosshair">+</div>
            {showHelp && <div className="welcome-overlay">
              <div className="overlay-card">
                <div className="overlay-icon"><MousePointer2 size={24} /></div>
                <h2>O teu mundo está à tua espera!</h2>
                <p>Clica aqui para começar a explorar. Usa o rato para olhar à tua volta.</p>
                <button onClick={() => setShowHelp(false)}>Vamos jogar!</button>
                <small>Podes sair do modo de jogo com a tecla ESC.</small>
              </div>
            </div>}
          </div>
          <div className="game-footer"><span><Heart size={14} fill="currentColor" /> Sem monstros. Só diversão.</span><span>🌤️ Dia de sol</span></div>
        </div>

        <aside className="side-panel">
          <div className="panel-heading"><div><p className="eyebrow">MOCHILA</p><h2>Os teus blocos</h2></div><span className="bag-icon">🎒</span></div>
          <p className="panel-description">Escolhe um bloco e usa-o para construir o que quiseres.</p>
          <div className="inventory-grid">
            {inventory.map((item, index) => <button key={item.type} className={selected === item.type ? "inventory-item selected" : "inventory-item"} onClick={() => setSelected(item.type)}>
              <span className="block-swatch" style={{ background: blockColors[item.type] }} />
              <span>{item.label}</span><kbd>{item.key}</kbd>
            </button>)}
          </div>
          <div className="tip-card"><Leaf size={18} /><div><strong>Dica de construção</strong><p>Combina madeira e folhas para criar árvores e jardins!</p></div></div>
          <div className="controls-card"><h3><Pickaxe size={16} /> Controlos</h3><div><kbd>W A S D</kbd><span>Andar</span></div><div><kbd>RATO</kbd><span>Olhar à volta</span></div><div><kbd>CLIQUE ESQ.</kbd><span>Partir bloco</span></div><div><kbd>CLIQUE DIR.</kbd><span>Colocar bloco</span></div><div><kbd>1 — 5</kbd><span>Escolher bloco</span></div></div>
        </aside>
      </section>
      <footer className="page-footer">Feito com carinho para a Lara <span>✦</span> A aventura está só a começar.</footer>
    </main>
  );
}