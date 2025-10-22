import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MindARThree } from 'https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image-three.prod.js';

// ===== Konfigurasi =====
const TARGETS_URL = '/targets/sop-targets.mind';
const MODEL_URL = '/models/part.glb'; // opsional; jika gagal → placeholder geometries
const SOP_LINK = 'https://contoh-sop.local/ABC-123';

// SOP steps (contoh).
const STEPS = [
  {
    title: 'Matikan listrik utama',
    desc: 'Pastikan MCB utama pada posisi OFF dan lakukan lockout/tagout.',
    checks: ['MCB OFF', 'Tagout terpasang', 'Area aman'],
    highlights: [{ type:'arrow', pos:[0.0, 0.15, 0.05] }],
  },
  {
    title: 'Buka cover inspeksi',
    desc: 'Lepas baut penahan dan angkat cover secara hati-hati.',
    checks: ['Baut lepas', 'Cover diletakkan aman'],
    highlights: [{ type:'ring', r:0.12, pos:[0,0.1,0] }],
  },
  {
    title: 'Periksa impeller',
    desc: 'Cek keausan/kerusakan pada impeller dan celah rumah pompa.',
    checks: ['Visual check', 'Catat temuan'],
    highlights: [{ type:'pointer', pos:[0.1,0.12,0] }],
  },
  {
    title: 'Tutup kembali & uji',
    desc: 'Pasang cover, kencangkan baut, aktifkan listrik dan uji fungsi.',
    checks: ['Cover terpasang', 'Baut kencang', 'Uji fungsi OK'],
    highlights: [],
  },
];

// ===== State =====
let mindarThree, renderer, scene, camera;
let anchor;             // anchor untuk target index 0
let overlayGroup;       // konten 3D yang menempel pada poster
let panelMesh;          // plane untuk CanvasTexture panel
let panelCanvas, ctx, panelTex;
let glbPart = null;     // opsional
let placeholderGroup;   // jika GLB gagal
let currentStep = 0;
let checksState = STEPS.map(s => s.checks.map(() => false));

// DOM refs
const ui = {
  status: document.getElementById('status'),
  track: document.getElementById('track'),
  stepTitle: document.getElementById('stepTitle'),
  stepDesc: document.getElementById('stepDesc'),
  checklist: document.getElementById('checklist'),
  progress: document.getElementById('progress'),
  prev: document.getElementById('prev'),
  next: document.getElementById('next'),
  reset: document.getElementById('reset'),
  open: document.getElementById('openSOP'),
};
ui.open.href = SOP_LINK;

start();

async function start(){
  try{
    mindarThree = new MindARThree({ container: document.body, imageTargetSrc: TARGETS_URL });
    ({ renderer, scene, camera } = mindarThree);

    // lights
    scene.add(new THREE.HemisphereLight(0xffffff, 0x222222, 1));
    const dir = new THREE.DirectionalLight(0xffffff, 0.8); dir.position.set(1,2,1); scene.add(dir);

    // anchor on first target (index 0)
    anchor = mindarThree.addAnchor(0);
    overlayGroup = new THREE.Group();
    anchor.group.add(overlayGroup);

    // panel 3D (canvas)
    panelCanvas = document.createElement('canvas');
    panelCanvas.width = 1024; panelCanvas.height = 512;
    ctx = panelCanvas.getContext('2d');
    panelTex = new THREE.CanvasTexture(panelCanvas);
    const panelMat = new THREE.MeshBasicMaterial({ map: panelTex, transparent:true, depthWrite:false });
    panelMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), panelMat);
    panelMesh.position.set(0, 0.2, 0); // di atas poster
    overlayGroup.add(panelMesh);

    // load optional GLB
    try{
      const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
      glbPart = gltf.scene || gltf.scenes?.[0] || gltf; glbPart.scale.setScalar(0.3);
      glbPart.position.set(0.0, 0.02, 0.0);
      overlayGroup.add(glbPart);
    }catch(e){
      console.warn('GLB tidak tersedia, pakai placeholder highlight.', e);
      placeholderGroup = buildPlaceholder();
      overlayGroup.add(placeholderGroup);
    }

    // target events
    anchor.onTargetFound = () => ui.track.textContent = 'Poster: ✅ terdeteksi';
    anchor.onTargetLost  = () => ui.track.textContent = 'Poster: 🔍 cari lagi...';

    // UI handlers
    ui.prev.addEventListener('click', ()=> setStep(currentStep-1));
    ui.next.addEventListener('click', ()=> setStep(currentStep+1));
    ui.reset.addEventListener('click', resetAll);

    renderChecklist();
    setStep(0);
    await mindarThree.start();
    ui.status.textContent = 'Kamera aktif. Arahkan ke poster.';

    renderer.setAnimationLoop(()=>{
      renderer.render(scene, camera);
    });
  }catch(err){
    console.warn('MindAR gagal, masuk mode non-tracking.', err);
    ui.status.textContent = '⚠️ MindAR gagal. Menjalankan fallback viewer.';
    startFallbackViewer();
  }
}

function buildPlaceholder(){
  const g = new THREE.Group();
  // ring di lantai
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.08, 0.1, 48).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({ color:0x22c55e, transparent:true, opacity:0.7 })
  ); g.add(ring);
  // panah
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 24), new THREE.MeshStandardMaterial({ color:0xf59e0b }));
  cone.position.set(0.1, 0.07, 0); g.add(cone);
  return g;
}

function drawPanel(){
  const W = panelCanvas.width, H = panelCanvas.height;
  ctx.clearRect(0,0,W,H);
  // background frame
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0,0,W,H);
  ctx.strokeStyle = '#93c5fd'; ctx.lineWidth = 6; ctx.strokeRect(8,8,W-16,H-16);

  const step = STEPS[currentStep];
  const doneCount = checksState[currentStep].filter(Boolean).length;

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px system-ui, Arial';
  ctx.fillText(`Step ${currentStep+1}`, 36, 70);
  ctx.font = 'bold 36px system-ui, Arial';
  ctx.fillText(step.title, 36, 120);

  ctx.font = '28px system-ui, Arial';
  wrapText(ctx, step.desc, 36, 170, W-72, 34);

  // progress bar
  const x=36, y=H-90, w=W-72, h=28;
  ctx.fillStyle = 'rgba(255,255,255,0.15)'; roundRect(ctx, x, y, w, h, 14, true);
  const pct = step.checks.length? doneCount/step.checks.length : 1;
  ctx.fillStyle = '#10b981'; roundRect(ctx, x, y, Math.max(0, w*pct), h, 14, true);
  ctx.fillStyle = '#e5e7eb'; ctx.font = 'bold 26px system-ui, Arial';
  ctx.fillText(`${doneCount}/${step.checks.length} selesai`, x+12, y-8);

  panelTex.needsUpdate = true;
}

function renderChecklist(){
  ui.checklist.innerHTML = '';
  const step = STEPS[currentStep];
  step.checks.forEach((label, idx)=>{
    const id = `chk-${currentStep}-${idx}`;
    const wrap = document.createElement('div'); wrap.style.display='contents';
    const cb = document.createElement('input'); cb.type='checkbox'; cb.id=id; cb.checked=!!checksState[currentStep][idx];
    const lb = document.createElement('label'); lb.setAttribute('for', id); lb.textContent = label; lb.style.cursor='pointer';
    cb.addEventListener('change', ()=>{ checksState[currentStep][idx] = cb.checked; drawPanel(); updateProgressChip(); });
    ui.checklist.appendChild(cb); ui.checklist.appendChild(lb);
  });
  updateProgressChip();
}

function updateProgressChip(){
  const done = checksState[currentStep].filter(Boolean).length;
  const total = checksState[currentStep].length;
  ui.progress.textContent = `${done}/${total} selesai`;
}

function setStep(i){
  currentStep = THREE.MathUtils.clamp(i, 0, STEPS.length-1);
  const step = STEPS[currentStep];
  ui.stepTitle.textContent = `Step ${currentStep+1} — ${step.title}`;
  ui.stepDesc.textContent = step.desc;
  renderChecklist();
  drawPanel();
  updateHighlights();
}

function resetAll(){
  checksState = STEPS.map(s=> s.checks.map(()=>false));
  setStep(0);
}

// ===== Highlight 3D sesuai step =====
function updateHighlights(){
  // bersihkan highlight lama
  const old = overlayGroup.getObjectByName('HGroup');
  if (old){ overlayGroup.remove(old); old.traverse(n=>{ if (n.isMesh){ n.geometry?.dispose(); n.material?.dispose(); } }); }

  const step = STEPS[currentStep];
  const hg = new THREE.Group(); hg.name = 'HGroup';

  step.highlights.forEach(h=>{
    if (h.type==='ring'){
      const r = h.r || 0.1;
      const mesh = new THREE.Mesh(new THREE.RingGeometry(r*0.85, r, 48).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ color:0x22c55e, transparent:true, opacity:0.6 }));
      mesh.position.set(...(h.pos||[0,0.02,0]));
      hg.add(mesh);
    } else if (h.type==='arrow' || h.type==='pointer'){
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 24), new THREE.MeshStandardMaterial({ color:0xf59e0b }));
      cone.position.set(...(h.pos||[0.1,0.07,0]));
      hg.add(cone);
    }
  });

  overlayGroup.add(hg);
}

// ===== Fallback viewer (non-tracking) =====
function startFallbackViewer(){
  const renderer2 = new THREE.WebGLRenderer({ antialias:true, alpha:true });
  renderer2.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer2.setSize(window.innerWidth, window.innerHeight);
  document.getElementById('app').appendChild(renderer2.domElement);

  const scene2 = new THREE.Scene();
  const camera2 = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 50);
  camera2.position.set(0, 0.4, 1.2);

  scene2.add(new THREE.HemisphereLight(0xffffff, 0x222222, 1));
  const dir = new THREE.DirectionalLight(0xffffff, 0.8); dir.position.set(1,2,1); scene2.add(dir);

  const group = new THREE.Group(); scene2.add(group);

  // panel canvas
  panelCanvas = document.createElement('canvas'); panelCanvas.width=1024; panelCanvas.height=512; ctx = panelCanvas.getContext('2d'); panelTex = new THREE.CanvasTexture(panelCanvas);
  const mat = new THREE.MeshBasicMaterial({ map: panelTex, transparent:true, depthWrite:false });
  panelMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.4), mat);
  panelMesh.position.set(0, 0.2, 0); group.add(panelMesh);

  // placeholder highlight
  placeholderGroup = buildPlaceholder(); group.add(placeholderGroup);

  renderChecklist(); setStep(0);

  window.addEventListener('resize', ()=>{
    camera2.aspect = window.innerWidth / window.innerHeight; camera2.updateProjectionMatrix(); renderer2.setSize(window.innerWidth, window.innerHeight);
  });
  renderer2.setAnimationLoop(()=> renderer2.render(scene2, camera2));
}

// ===== Canvas helpers =====
function wrapText(ctx, text, x, y, maxWidth, lineHeight){
  const words = text.split(' '); let line='';
  for (let n=0;n<words.length;n++){
    const test = line + words[n] + ' ';
    const w = ctx.measureText(test).width;
    if (w > maxWidth && n>0){ ctx.fillText(line, x, y); line=words[n]+' '; y+=lineHeight; }
    else line = test;
  }
  ctx.fillText(line, x, y);
}

function roundRect(ctx, x,y,w,h,r,fill){
  ctx.beginPath();
  ctx.moveTo(x+r,y);
  ctx.arcTo(x+w,y, x+w,y+h, r);
  ctx.arcTo(x+w,y+h, x, y+h, r);
  ctx.arcTo(x,y+h, x, y, r);
  ctx.arcTo(x, y, x+w, y, r);
  if (fill) ctx.fill(); else ctx.stroke();
}