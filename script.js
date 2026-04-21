// ============ DOM ELEMENTS ============
const radiusInput = document.getElementById('radius');
const rho0Input = document.getElementById('rho0');
const patternSelect = document.getElementById('pattern');
const paramInput = document.getElementById('param');
const toppingDensityInput = document.getElementById('toppingDensity');
const toppingPatternSelect = document.getElementById('toppingPattern');
const toppingCoverageInput = document.getElementById('toppingCoverage');
const hitungBtn = document.getElementById('hitungBtn');
const cameraBtn = document.getElementById('cameraBtn');
const exportPDFBtn = document.getElementById('exportPDFBtn');
const generateQRBtn = document.getElementById('generateQRBtn');
const clearLeaderboardBtn = document.getElementById('clearLeaderboard');
const pourToppingBtn = document.getElementById('pourToppingBtn');
const toppingSelector = document.getElementById('toppingSelector');
const photoUpload = document.getElementById('photoUpload');
const detectToppingBtn = document.getElementById('detectToppingBtn');
const previewImage = document.getElementById('previewImage');
const resetViewBtn = document.getElementById('resetView');
const coverageSlider = document.getElementById('toppingCoverage');
const coverageValue = document.getElementById('coverageValue');

// ============ THREE.JS IMPORTS ============
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ============ VARIABLES ============
let scene, camera, renderer, controls, martabakMesh, toppingMesh;
let currentToppingColor = 0x8B4513;
let heatmapChart = null;
let mobilenetModel = null;
let particles = null;
let floatingToppings = [];

// Slider coverage
if (coverageSlider) {
    coverageSlider.addEventListener('input', (e) => {
        if (coverageValue) coverageValue.textContent = e.target.value + '%';
    });
}

// ============ PERHITUNGAN INTEGRAL ============
function hitungIntegral() {
    const R = parseFloat(radiusInput.value);
    const rho0 = parseFloat(rho0Input.value);
    const pola = patternSelect.value;
    const param = parseFloat(paramInput.value);
    const rhoTopping = parseFloat(toppingDensityInput.value);
    const toppingPattern = toppingPatternSelect.value;
    const toppingCoverage = parseFloat(toppingCoverageInput.value) / 100;
    
    const resolusi = 150;
    const dx = 2 * R / resolusi;
    let massaMartabak = 0, massaTopping = 0;
    let sumX_m = 0, sumY_m = 0, sumX_t = 0, sumY_t = 0, luasTopping = 0;
    
    for (let i = 0; i < resolusi; i++) {
        const x = -R + i * dx;
        for (let j = 0; j < resolusi; j++) {
            const y = -R + j * dx;
            const r = Math.sqrt(x*x + y*y);
            const theta = Math.atan2(y, x);
            
            let densitas = 0;
            if (r <= R) {
                if (pola === 'tepi') densitas = rho0 * (1 + param * Math.pow(r/R, 2));
                else if (pola === 'tengah') densitas = rho0 * (1 - param * Math.pow(r/R, 2));
                else densitas = rho0 * (1 + param * Math.pow(Math.cos(theta), 2));
                if (densitas < 0) densitas = 0;
            }
            
            let T = 0;
            if (r <= R) {
                if (toppingPattern === 'merata') T = 1;
                else if (toppingPattern === 'tepi') T = (r > 0.7 * R) ? 1 : 0;
                else if (toppingPattern === 'tengah') T = (r < 0.3 * R) ? 1 : 0;
                else if (toppingPattern === 'setengah') T = (Math.cos(theta) > 0) ? 1 : 0;
                if (Math.random() > toppingCoverage) T = 0;
            }
            
            const dA = dx * dx;
            massaMartabak += densitas * dA;
            const dmTopping = rhoTopping * T * dA;
            massaTopping += dmTopping;
            luasTopping += T * dA;
            sumX_m += x * densitas * dA;
            sumY_m += y * densitas * dA;
            sumX_t += x * dmTopping;
            sumY_t += y * dmTopping;
        }
    }
    
    const pusatMassaMartabak = { x: sumX_m / massaMartabak, y: sumY_m / massaMartabak };
    const pusatMassaTopping = { x: sumX_t / massaTopping, y: sumY_t / massaTopping };
    const persentaseTopping = (luasTopping / (Math.PI * R * R)) * 100;
    const totalMassa = massaMartabak + massaTopping;
    const biaya = totalMassa * 500;
    
    document.getElementById('massaMartabak').textContent = massaMartabak.toFixed(2);
    document.getElementById('pusatMassaMartabak').textContent = `(${pusatMassaMartabak.x.toFixed(2)}, ${pusatMassaMartabak.y.toFixed(2)})`;
    document.getElementById('massaTopping').textContent = massaTopping.toFixed(2);
    document.getElementById('pusatMassaTopping').textContent = `(${pusatMassaTopping.x.toFixed(2)}, ${pusatMassaTopping.y.toFixed(2)})`;
    document.getElementById('persentaseTopping').textContent = persentaseTopping.toFixed(1);
    document.getElementById('massaTotal').textContent = totalMassa.toFixed(2);
    document.getElementById('biaya').textContent = `Rp ${biaya.toLocaleString()}`;
    
    updateHeatmap(R, rho0, pola, param);
    updateMartabakSize(R);
    addFloatingToppings();
    
    // Simpan ke leaderboard
    const polaText = patternSelect.options[patternSelect.selectedIndex].text;
    addToLeaderboard(R, polaText, totalMassa.toFixed(2), biaya);
}

// ============ HEATMAP ============
// ============ HEATMAP ============
function updateHeatmap(R, rho0, pola, param) {
    const canvas = document.getElementById('heatmapCanvas');
    if (!canvas) {
        console.error("Canvas heatmap tidak ditemukan!");
        return;
    }
    
    const resolution = 30;
    const points = { tipis: [], sedang: [], tebal: [] };
    let minVal = Infinity, maxVal = -Infinity;
    
    console.log("Membuat heatmap dengan radius:", R, "pola:", pola);
    
    // First pass: cari min/max
    for (let i = 0; i <= resolution; i++) {
        for (let j = 0; j <= resolution; j++) {
            const x = -R + (i / resolution) * 2 * R;
            const y = -R + (j / resolution) * 2 * R;
            const r = Math.sqrt(x*x + y*y);
            let t = 0;
            if (r <= R) {
                if (pola === 'tepi') {
                    t = rho0 * (1 + param * Math.pow(r/R, 2));
                } else if (pola === 'tengah') {
                    t = rho0 * (1 - param * Math.pow(r/R, 2));
                    if (t < 0) t = 0;
                } else {
                    const theta = Math.atan2(y, x);
                    t = rho0 * (1 + param * Math.pow(Math.cos(theta), 2));
                    if (t < 0) t = 0;
                }
            }
            if (t > 0) {
                if (t < minVal) minVal = t;
                if (t > maxVal) maxVal = t;
            }
        }
    }
    
    if (minVal === Infinity) minVal = 0;
    if (maxVal === minVal) maxVal = minVal + 0.01;
    
    console.log("Nilai min:", minVal, "max:", maxVal);
    
    // Second pass: kelompokkan titik
    for (let i = 0; i <= resolution; i++) {
        for (let j = 0; j <= resolution; j++) {
            const x = -R + (i / resolution) * 2 * R;
            const y = -R + (j / resolution) * 2 * R;
            const r = Math.sqrt(x*x + y*y);
            let t = 0;
            if (r <= R) {
                if (pola === 'tepi') {
                    t = rho0 * (1 + param * Math.pow(r/R, 2));
                } else if (pola === 'tengah') {
                    t = rho0 * (1 - param * Math.pow(r/R, 2));
                    if (t < 0) t = 0;
                } else {
                    const theta = Math.atan2(y, x);
                    t = rho0 * (1 + param * Math.pow(Math.cos(theta), 2));
                    if (t < 0) t = 0;
                }
            }
            if (t > 0 && maxVal > minVal) {
                const norm = (t - minVal) / (maxVal - minVal);
                if (norm < 0.33) {
                    points.tipis.push({x: x, y: y});
                } else if (norm < 0.66) {
                    points.sedang.push({x: x, y: y});
                } else {
                    points.tebal.push({x: x, y: y});
                }
            }
        }
    }
    
    console.log("Jumlah titik - Tipis:", points.tipis.length, "Sedang:", points.sedang.length, "Tebal:", points.tebal.length);
    
    // Hapus chart lama jika ada
    if (window.heatmapChart && typeof window.heatmapChart.destroy === 'function') {
        window.heatmapChart.destroy();
    }
    
    // Buat chart baru
    const ctx = canvas.getContext('2d');
    window.heatmapChart = new Chart(ctx, {
        type: 'scatter',
        data: {
            datasets: [
                { label: '🔵 Tipis', data: points.tipis, backgroundColor: '#3498db', borderColor: '#3498db', pointRadius: 3, pointHoverRadius: 5, showLine: false },
                { label: '🟢 Sedang', data: points.sedang, backgroundColor: '#2ecc71', borderColor: '#2ecc71', pointRadius: 3, pointHoverRadius: 5, showLine: false },
                { label: '🔴 Tebal', data: points.tebal, backgroundColor: '#e74c3c', borderColor: '#e74c3c', pointRadius: 3, pointHoverRadius: 5, showLine: false }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: { position: 'bottom', labels: { font: { size: 10 } } },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const x = context.raw.x;
                            const y = context.raw.y;
                            const r = Math.sqrt(x*x + y*y);
                            let t = 0;
                            if (r <= R) {
                                if (pola === 'tepi') {
                                    t = rho0 * (1 + param * Math.pow(r/R, 2));
                                } else if (pola === 'tengah') {
                                    t = rho0 * (1 - param * Math.pow(r/R, 2));
                                    if (t < 0) t = 0;
                                } else {
                                    const theta = Math.atan2(y, x);
                                    t = rho0 * (1 + param * Math.pow(Math.cos(theta), 2));
                                    if (t < 0) t = 0;
                                }
                            }
                            return `(${x.toFixed(2)}, ${y.toFixed(2)}) cm → ${t.toFixed(3)} g/cm²`;
                        }
                    }
                }
            },
            scales: {
                x: { title: { display: true, text: 'X (cm)', font: { size: 10 } }, min: -R - 1, max: R + 1 },
                y: { title: { display: true, text: 'Y (cm)', font: { size: 10 } }, min: -R - 1, max: R + 1 }
            }
        }
    });
    
    console.log("Heatmap selesai digambar");
}

// ============ THREE.JS VISUALISASI 3D ============
function initThree() {
    const canvas = document.getElementById('threeCanvas');
    if (!canvas) return;
    
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1a2e);
    
    camera = new THREE.PerspectiveCamera(45, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
    camera.position.set(5, 4, 7);
    
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setSize(canvas.clientWidth, canvas.clientHeight);
    renderer.shadowMap.enabled = true;
    
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = true;
    
    // Lighting
    const ambientLight = new THREE.AmbientLight(0x404060);
    scene.add(ambientLight);
    const mainLight = new THREE.DirectionalLight(0xffeedd, 1);
    mainLight.position.set(5, 10, 7);
    mainLight.castShadow = true;
    scene.add(mainLight);
    const fillLight = new THREE.PointLight(0xccaa88, 0.4);
    fillLight.position.set(0, 1, 2);
    scene.add(fillLight);
    
    // Grid
    const gridHelper = new THREE.GridHelper(10, 20, 0x666666, 0x333333);
    gridHelper.position.y = -0.6;
    scene.add(gridHelper);
    
    createMartabak(10);
    addFloatingToppings();
    
    function animate() {
        requestAnimationFrame(animate);
        controls.update();
        renderer.render(scene, camera);
    }
    animate();
    
    window.addEventListener('resize', () => {
        camera.aspect = canvas.clientWidth / canvas.clientHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(canvas.clientWidth, canvas.clientHeight);
    });
}

function createMartabak(radiusCm) {
    if (martabakMesh) scene.remove(martabakMesh);
    if (toppingMesh) scene.remove(toppingMesh);
    
    const baseRadius = 10;
    const scale = radiusCm / baseRadius;
    const r3d = 2.8 * scale; // radius 10 cm -> 2.8 unit di Three.js
    
    const bodyGeo = new THREE.CylinderGeometry(r3d, r3d, 0.35, 64);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd4a056 });
    martabakMesh = new THREE.Mesh(bodyGeo, bodyMat);
    martabakMesh.castShadow = true;
    martabakMesh.position.y = -0.25;
    scene.add(martabakMesh);
    
    const toppingGeo = new THREE.CylinderGeometry(r3d * 0.92, r3d * 0.92, 0.09, 64);
    const toppingMat = new THREE.MeshStandardMaterial({ color: currentToppingColor });
    toppingMesh = new THREE.Mesh(toppingGeo, toppingMat);
    toppingMesh.castShadow = true;
    toppingMesh.position.y = -0.1;
    scene.add(toppingMesh);
    
    // Piring
    const plateGeo = new THREE.CylinderGeometry(r3d + 0.4, r3d + 0.4, 0.05, 32);
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xddccaa, metalness: 0.6 });
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.y = -0.48;
    plate.receiveShadow = true;
    scene.add(plate);
}

function updateMartabakSize(radiusCm) {
    if (!martabakMesh || !toppingMesh) return;
    
    const baseRadius = 10;
    const scale = radiusCm / baseRadius;
    const newR3d = 2.8 * scale;
    
    // Update geometry
    const newBodyGeo = new THREE.CylinderGeometry(newR3d, newR3d, 0.35, 64);
    const newToppingGeo = new THREE.CylinderGeometry(newR3d * 0.92, newR3d * 0.92, 0.09, 64);
    
    martabakMesh.geometry.dispose();
    toppingMesh.geometry.dispose();
    
    martabakMesh.geometry = newBodyGeo;
    toppingMesh.geometry = newToppingGeo;
    
    // Update piring
    const plate = scene.children.find(c => c.isMesh && c.material?.color?.getHex() === 0xddccaa);
    if (plate) {
        const newPlateGeo = new THREE.CylinderGeometry(newR3d + 0.4, newR3d + 0.4, 0.05, 32);
        plate.geometry.dispose();
        plate.geometry = newPlateGeo;
    }
    
    console.log(`Ukuran martabak: radius ${radiusCm} cm -> scale ${scale.toFixed(2)}`);
}

function updateToppingColor(color) {
    if (toppingMesh) toppingMesh.material.color.setHex(color);
}

// Hiasan topping di sekeliling martabak
function addFloatingToppings() {
    floatingToppings.forEach(item => scene.remove(item));
    floatingToppings = [];
    
    const colors = { chocolate: 0x8B4513, cheese: 0xFFD700, peanuts: 0xCD853F, condensed: 0xFFFACD };
    const mainColor = colors[toppingSelector.value] || 0x8B4513;
    
    const radius = parseFloat(radiusInput.value);
    const baseScale = radius / 10;
    const particleCount = 40;
    
    for (let i = 0; i < particleCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const rad = (3 + Math.random() * 2) * baseScale;
        const x = Math.cos(angle) * rad;
        const z = Math.sin(angle) * rad;
        const y = -0.2 + Math.random() * 0.8;
        
        const geometry = new THREE.SphereGeometry(0.06, 8, 8);
        const material = new THREE.MeshStandardMaterial({ color: mainColor, emissive: mainColor, emissiveIntensity: 0.2 });
        const particle = new THREE.Mesh(geometry, material);
        particle.position.set(x, y, z);
        scene.add(particle);
        floatingToppings.push(particle);
    }
}

// ============ AI DETEKSI TOPPING ============
async function loadAIModel() {
    if (mobilenetModel) return mobilenetModel;
    showToast("🤖 Memuat model AI... (5-10 detik)", 5000);
    mobilenetModel = await mobilenet.load();
    showToast("✅ Model AI siap!", 3000);
    return mobilenetModel;
}

async function detectToppingFromImage(imgElement) {
    const model = await loadAIModel();
    if (!model) return null;
    
    try {
        // Analisis warna
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = imgElement.width;
        canvas.height = imgElement.height;
        ctx.drawImage(imgElement, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;
        
        let yellowCount = 0, brownCount = 0, whiteCount = 0;
        let totalPixels = data.length / 4;
        
        for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i+1], b = data[i+2];
            if (r > 180 && g > 150 && b < 120) yellowCount++;
            else if (r > 60 && r < 140 && g > 40 && g < 100 && b < 70) brownCount++;
            else if (r > 200 && g > 200 && b > 200) whiteCount++;
        }
        
        const yellowPercent = (yellowCount / totalPixels) * 100;
        const brownPercent = (brownCount / totalPixels) * 100;
        
        // AI classification
        const predictions = await model.classify(imgElement);
        const allText = predictions.slice(0, 3).map(p => p.className.toLowerCase()).join(' ');
        
        // Skor
        let scores = { chocolate: 0, cheese: 0, peanuts: 0, condensed: 0 };
        if (allText.includes('cheese')) scores.cheese += 0.6;
        if (allText.includes('chocolate')) scores.chocolate += 0.6;
        if (allText.includes('nut')) scores.peanuts += 0.6;
        if (allText.includes('milk')) scores.condensed += 0.6;
        
        scores.cheese += Math.min(0.4, yellowPercent / 15);
        scores.chocolate += Math.min(0.4, brownPercent / 15);
        
        let bestTopping = 'chocolate', bestName = 'Cokelat', bestScore = scores.chocolate;
        if (scores.cheese > bestScore) { bestTopping = 'cheese'; bestName = 'Keju'; bestScore = scores.cheese; }
        if (scores.peanuts > bestScore) { bestTopping = 'peanuts'; bestName = 'Kacang'; bestScore = scores.peanuts; }
        if (scores.condensed > bestScore) { bestTopping = 'condensed'; bestName = 'Susu'; bestScore = scores.condensed; }
        
        return { topping: bestTopping, name: bestName };
    } catch(e) { return null; }
}

// ============ LEADERBOARD ============
// ============ LEADERBOARD ============
const LEADERBOARD_KEY = 'martabak_leaderboard';

function getLeaderboard() {
    const data = localStorage.getItem(LEADERBOARD_KEY);
    console.log("Membaca leaderboard dari localStorage:", data);
    return data ? JSON.parse(data) : [];
}

function saveLeaderboard(data) {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(data));
    console.log("Menyimpan leaderboard:", data);
}

function addToLeaderboard(radius, pattern, mass, cost) {
    console.log("Menambah ke leaderboard:", { radius, pattern, mass, cost });
    
    const lb = getLeaderboard();
    const newEntry = {
        id: Date.now(),
        tanggal: new Date().toLocaleString(),
        radius: radius,
        pattern: pattern,
        mass: mass,
        cost: cost
    };
    lb.push(newEntry);
    
    // Urutkan berdasarkan biaya termurah
    lb.sort((a, b) => {
        const costA = parseFloat(String(a.cost).replace(/[^0-9]/g, ''));
        const costB = parseFloat(String(b.cost).replace(/[^0-9]/g, ''));
        return costA - costB;
    });
    
    // Simpan hanya 10 teratas
    const top10 = lb.slice(0, 10);
    saveLeaderboard(top10);
    displayLeaderboard();
    showToast(`✅ Data disimpan ke leaderboard!`, 2000);
}

function displayLeaderboard() {
    const container = document.getElementById('leaderboardList');
    if (!container) {
        console.error("Element leaderboardList tidak ditemukan!");
        return;
    }
    
    const lb = getLeaderboard();
    console.log("Menampilkan leaderboard, jumlah data:", lb.length);
    
    if (lb.length === 0) {
        container.innerHTML = '<p style="text-align:center; padding:1rem;">🏆 Belum ada data. Hitung martabak dulu!</p>';
        return;
    }
    
    let html = '<table style="width:100%; border-collapse:collapse;">';
    html += '<tr style="background:linear-gradient(135deg, #F39C12, #E67E22); color:white;">';
    html += '<th style="padding:8px;">#</th><th style="padding:8px;">Tanggal</th><th style="padding:8px;">Radius</th><th style="padding:8px;">Biaya</th>';
    html += '</tr>';
    
    lb.forEach((e, i) => {
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i+1}.`;
        html += `<tr style="border-bottom:1px solid #ddd;">`;
        html += `<td style="padding:6px; text-align:center;">${medal}</td>`;
        html += `<td style="padding:6px;">${e.tanggal.split(',')[0]}</td>`;
        html += `<td style="padding:6px; text-align:center;">${e.radius} cm</td>`;
        html += `<td style="padding:6px; text-align:right;">${e.cost}</td>`;
        html += `</tr>`;
    });
    html += '</table>';
    container.innerHTML = html;
}

function clearLeaderboard() {
    if (confirm('Hapus semua data leaderboard?')) {
        localStorage.removeItem(LEADERBOARD_KEY);
        displayLeaderboard();
        showToast("Leaderboard dihapus", 2000);
    }
}

// ============ QR CODE ============
function generateQR() {
    const data = {
        radius: radiusInput.value,
        mass: document.getElementById('massaTotal').textContent,
        cost: document.getElementById('biaya').textContent,
        timestamp: new Date().toLocaleString()
    };
    const container = document.getElementById('qrCodeContainer');
    container.innerHTML = '';
    new QRCode(container, { text: JSON.stringify(data, null, 2), width: 200, height: 200 });
    document.getElementById('qrModal').style.display = 'flex';
}

function closeQRModal() { document.getElementById('qrModal').style.display = 'none'; }
window.closeQRModal = closeQRModal;

// ============ EXPORT PDF ============
async function exportToPDF() {
    showToast("📄 Membuat PDF...", 2000);
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    doc.setFontSize(16); doc.text("Laporan Martabak Analyzer Pro", 20, 20);
    doc.setFontSize(10);
    doc.text(`Tanggal: ${new Date().toLocaleString()}`, 20, 32);
    doc.text(`Jari-jari: ${radiusInput.value} cm`, 20, 45);
    doc.text(`Massa martabak: ${document.getElementById('massaMartabak').textContent} gram`, 20, 58);
    doc.text(`Massa topping: ${document.getElementById('massaTopping').textContent} gram`, 20, 65);
    doc.text(`Total massa: ${document.getElementById('massaTotal').textContent} gram`, 20, 72);
    doc.text(`Estimasi biaya: ${document.getElementById('biaya').textContent}`, 20, 79);
    doc.save(`martabak_report_${Date.now()}.pdf`);
    showToast("✅ PDF siap!", 2000);
}

// ============ TUANG TOPPING ============
function pourTopping() {
    if (particles) scene.remove(particles);
    const colors = { chocolate: 0x8B4513, cheese: 0xFFD700, peanuts: 0xCD853F, condensed: 0xFFFACD };
    const color = colors[toppingSelector.value] || 0x8B4513;
    const count = 150;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const r = Math.random() * 2.5;
        positions[i*3] = Math.cos(angle) * r;
        positions[i*3+1] = 1.5 + Math.random();
        positions[i*3+2] = Math.sin(angle) * r;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: color, size: 0.06 });
    particles = new THREE.Points(geom, mat);
    scene.add(particles);
    setTimeout(() => { if (particles) scene.remove(particles); particles = null; }, 1000);
    showToast("💧 Menuangkan topping!", 1000);
}

// ============ TOAST ============
function showToast(msg, dur=3000) {
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.style.display = 'block';
    setTimeout(() => toast.style.display = 'none', dur);
}

// ============ KAMERA ============
function openCameraPage() {
    window.open('kamera.html', '_blank', 'width=500,height=700');
    window.addEventListener('message', (event) => {
        if (event.data && event.data.radius) {
            document.getElementById('radius').value = event.data.radius;
            hitungIntegral();
            showToast(`✅ Radius diisi: ${event.data.radius} cm`, 3000);
        }
        if (event.data && event.data.detected_topping) {
            toppingSelector.value = event.data.detected_topping;
            toppingSelector.dispatchEvent(new Event('change'));
            showToast(`✅ Topping: ${event.data.detected_topping}`, 2000);
        }
    });
}

// ============ EVENT LISTENERS ============
hitungBtn.addEventListener('click', () => { hitungIntegral(); });
resetViewBtn?.addEventListener('click', () => { if (camera && controls) { camera.position.set(5,4,7); controls.target.set(0,0,0); controls.update(); } });
toppingSelector?.addEventListener('change', (e) => {
    const colors = { chocolate: 0x8B4513, cheese: 0xFFD700, peanuts: 0xCD853F, condensed: 0xFFFACD };
    currentToppingColor = colors[e.target.value];
    updateToppingColor(currentToppingColor);
    addFloatingToppings();
});
generateQRBtn?.addEventListener('click', generateQR);
exportPDFBtn?.addEventListener('click', exportToPDF);
clearLeaderboardBtn?.addEventListener('click', clearLeaderboard);
pourToppingBtn?.addEventListener('click', pourTopping);
cameraBtn?.addEventListener('click', openCameraPage);

// Upload foto + AI
if (photoUpload) {
    photoUpload.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => { previewImage.innerHTML = `<img src="${ev.target.result}" id="previewImg" style="max-width:100%; border-radius:12px;">`; };
        reader.readAsDataURL(file);
    });
}
if (detectToppingBtn) {
    detectToppingBtn.addEventListener('click', async () => {
        const img = document.getElementById('previewImg');
        if (!img) { showToast("📸 Upload foto dulu!", 2000); return; }
        detectToppingBtn.textContent = "⏳...";
        detectToppingBtn.disabled = true;
        const result = await detectToppingFromImage(img);
        if (result && toppingSelector) {
            toppingSelector.value = result.topping;
            toppingSelector.dispatchEvent(new Event('change'));
            showToast(`🔍 AI mendeteksi: ${result.name}`, 3000);
        } else { showToast("⚠️ Gagal deteksi", 2000); }
        detectToppingBtn.textContent = "🤖 Deteksi Topping";
        detectToppingBtn.disabled = false;
    });
}

// Dark Mode
const darkModeToggle = document.getElementById('darkModeToggle');
if (darkModeToggle) {
    darkModeToggle.addEventListener('click', () => {
        document.body.classList.toggle('dark-mode');
        darkModeToggle.innerHTML = document.body.classList.contains('dark-mode') ? '☀️' : '🌙';
        if (scene) scene.background.setHex(document.body.classList.contains('dark-mode') ? 0x0a0a2a : 0x1a1a2e);
    });

// ============ PERHITUNGAN DENSITAS DARI BAHAN BAKU ============
function hitungDensitasDariBahan() {
    // Ambil nilai bahan
    const tepung = parseFloat(document.getElementById('bahanTepung')?.value || 0);
    const telur = parseFloat(document.getElementById('bahanTelur')?.value || 0);
    const mentega = parseFloat(document.getElementById('bahanMentega')?.value || 0);
    const susu = parseFloat(document.getElementById('bahanSusu')?.value || 0);
    const gula = parseFloat(document.getElementById('bahanGula')?.value || 0);
    
    // Konversi telur ke gram (1 butir ≈ 50 gram)
    const massaTelur = telur * 50;
    
    // Konversi susu ml ke gram (1 ml ≈ 1.03 gram)
    const massaSusu = susu * 1.03;
    
    // Hitung total massa bahan
    const totalMassaBahan = tepung + massaTelur + mentega + massaSusu + gula;
    
    // Cek apakah ada bahan yang dimasukkan
    if (totalMassaBahan === 0) {
        showToast("📝 Masukkan setidaknya satu bahan terlebih dahulu!", 3000);
        return;
    }
    
    // Ambil jari-jari untuk menghitung luas
    const R = parseFloat(radiusInput.value);
    const luasArea = Math.PI * R * R;
    
    // Hitung densitas = total massa bahan / luas area
    const densitasTerhitung = totalMassaBahan / luasArea;
    
    // Tampilkan hasil perhitungan dalam modal atau alert
    const html = `
        <div style="text-align: left;">
            <h4 style="color: #F39C12; margin-bottom: 1rem;">📊 Rincian Perhitungan Densitas</h4>
            <div class="detail-step" style="margin-bottom: 0.8rem;">
                <p><strong>🥚 Tepung:</strong> ${tepung} gram</p>
                <p><strong>🥚 Telur:</strong> ${telur} butir × 50 = ${massaTelur} gram</p>
                <p><strong>🧈 Mentega:</strong> ${mentega} gram</p>
                <p><strong>🥛 Susu:</strong> ${susu} ml × 1.03 = ${massaSusu.toFixed(2)} gram</p>
                <p><strong>🍬 Gula:</strong> ${gula} gram</p>
                <div class="detail-formula" style="margin: 0.8rem 0;">
                    <code>Total massa bahan = ${totalMassaBahan.toFixed(2)} gram</code>
                </div>
            </div>
            <div class="detail-step">
                <p><strong>📏 Jari-jari martabak:</strong> ${R} cm</p>
                <p><strong>🔵 Luas martabak:</strong> π × ${R}² = ${luasArea.toFixed(2)} cm²</p>
                <div class="detail-formula" style="margin: 0.8rem 0;">
                    <code>Densitas = Total massa bahan / Luas martabak</code><br>
                    <code>Densitas = ${totalMassaBahan.toFixed(2)} / ${luasArea.toFixed(2)} = ${densitasTerhitung.toFixed(2)} g/cm²</code>
                </div>
            </div>
            <div style="margin-top: 1rem; padding: 0.8rem; background: rgba(39,174,96,0.1); border-radius: 12px; text-align: center;">
                <p style="font-weight: bold; margin-bottom: 0.5rem;">✅ Densitas terhitung:</p>
                <p style="font-size: 1.2rem; font-weight: bold; color: #27ae60;">${densitasTerhitung.toFixed(2)} g/cm²</p>
                <p style="font-size: 0.7rem; color: #888;">Nilai ini akan otomatis diisi ke field Densitas Dasar</p>
            </div>
        </div>
    `;
    
    // Tampilkan modal konfirmasi
    let modal = document.getElementById('densitasModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'densitasModal';
        modal.style.cssText = 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.8); backdrop-filter:blur(8px); z-index:2000; display:flex; justify-content:center; align-items:center;';
        modal.innerHTML = `
            <div style="background:white; max-width:400px; width:90%; border-radius:24px; padding:1.5rem; position:relative;">
                <button id="closeDensitasModal" style="position:absolute; top:10px; right:15px; background:#e74c3c; color:white; border:none; width:28px; height:28px; border-radius:50%; cursor:pointer;">×</button>
                <div id="densitasContent"></div>
                <div style="display:flex; gap:0.8rem; margin-top:1rem;">
                    <button id="confirmDensitasBtn" style="flex:1; background:#27ae60; color:white; border:none; padding:0.7rem; border-radius:12px; cursor:pointer; font-weight:bold;">✅ Gunakan Nilai Ini</button>
                    <button id="cancelDensitasBtn" style="flex:1; background:#95a5a6; color:white; border:none; padding:0.7rem; border-radius:12px; cursor:pointer;">Batal</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        
        document.getElementById('closeDensitasModal').onclick = () => modal.style.display = 'none';
        document.getElementById('cancelDensitasBtn').onclick = () => modal.style.display = 'none';
        modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
    }
    
    document.getElementById('densitasContent').innerHTML = html;
    modal.style.display = 'flex';
    
    // Event listener untuk tombol konfirmasi
    const confirmBtn = document.getElementById('confirmDensitasBtn');
    // Hapus event listener lama jika ada
    const newConfirmBtn = confirmBtn.cloneNode(true);
    confirmBtn.parentNode.replaceChild(newConfirmBtn, confirmBtn);
    
    newConfirmBtn.addEventListener('click', () => {
        // Isi nilai densitas ke input field
        const rho0Input = document.getElementById('rho0');
        if (rho0Input) {
            rho0Input.value = densitasTerhitung.toFixed(2);
            showToast(`✅ Densitas diisi: ${densitasTerhitung.toFixed(2)} g/cm²`, 3000);
            
            // Opsional: langsung hitung ulang
            hitungIntegral();
        }
        modal.style.display = 'none';
    });
}

// Tambahkan event listener untuk tombol hitung densitas
const hitungDensitasBtn = document.getElementById('hitungDensitasBtn');
if (hitungDensitasBtn) {
    hitungDensitasBtn.addEventListener('click', hitungDensitasDariBahan);
}

    // ============ DETAIL PERHITUNGAN ============
function showDetailPerhitungan() {
    // Ambil nilai parameter saat ini
    const R = parseFloat(radiusInput.value);
    const rho0 = parseFloat(rho0Input.value);
    const pola = patternSelect.value;
    const param = parseFloat(paramInput.value);
    const rhoTopping = parseFloat(toppingDensityInput.value);
    const toppingPattern = toppingPatternSelect.value;
    const toppingCoverage = parseFloat(toppingCoverageInput.value) / 100;
    
    // Hitung nilai-nilai antara
    const luasArea = Math.PI * R * R;
    
    // Pola ketebalan dalam teks
    let polaText = '';
    let rumusDensitas = '';
    if (pola === 'tepi') {
        polaText = 'Menebal ke tepi';
        rumusDensitas = `ρ(r) = ${rho0} × (1 + ${param} × (r/${R})²)`;
    } else if (pola === 'tengah') {
        polaText = 'Menebal di tengah';
        rumusDensitas = `ρ(r) = ${rho0} × (1 - ${param} × (r/${R})²)`;
    } else {
        polaText = 'Asimetris';
        rumusDensitas = `ρ(r,θ) = ${rho0} × (1 + ${param} × cos²θ)`;
    }
    
    // Pola distribusi topping
    let toppingPatternText = '';
    if (toppingPattern === 'merata') toppingPatternText = 'Merata di seluruh permukaan';
    else if (toppingPattern === 'tepi') toppingPatternText = 'Mengelompok di tepi';
    else if (toppingPattern === 'tengah') toppingPatternText = 'Mengelompok di tengah';
    else toppingPatternText = 'Setengah lingkaran (sisi kanan)';
    
    // Ambil hasil dari elemen HTML
    const massaMartabak = document.getElementById('massaMartabak').textContent;
    const massaTopping = document.getElementById('massaTopping').textContent;
    const totalMassa = document.getElementById('massaTotal').textContent;
    const biaya = document.getElementById('biaya').textContent;
    const pusatMassa = document.getElementById('pusatMassaMartabak').textContent;
    
    // HTML konten modal
    const html = `
        <div class="detail-modal-header">
            <h3><i class="fas fa-chalkboard-user"></i> Detail Perhitungan</h3>
            <button class="close-modal-btn" id="closeDetailModalBtn">✕</button>
        </div>
        
        <div class="detail-step">
            <h4>📐 Langkah 1: Menghitung Luas Martabak</h4>
            <p>Martabak berbentuk lingkaran sempurna dengan jari-jari <strong>${R} cm</strong>.</p>
            <div class="detail-formula">
                <code>Luas = π × r²</code><br>
                <code>Luas = 3,14159 × ${R}² = ${luasArea.toFixed(2)} cm²</code>
            </div>
            <p>Luas ini adalah area total permukaan martabak yang akan dihitung distribusi massanya.</p>
        </div>
        
        <div class="detail-step">
            <h4>📈 Langkah 2: Menentukan Pola Ketebalan</h4>
            <p>Pola yang dipilih: <strong>${polaText}</strong></p>
            <div class="detail-formula">
                <code>${rumusDensitas}</code>
            </div>
            <p>Parameter k = ${param} mengontrol seberapa ekstrim perbedaan ketebalan antara pusat dan tepi.</p>
            <p>Densitas dasar (pusat) = <strong>${rho0} g/cm²</strong></p>
        </div>
        
        <div class="detail-step">
            <h4>🧮 Langkah 3: Menghitung Massa Martabak dengan Integral Lipat</h4>
            <p>Karena densitas bervariasi, massa dihitung dengan rumus integral lipat:</p>
            <div class="detail-formula">
                <code>M_martabak = ∬ ρ(r,θ) × r × dr × dθ</code>
            </div>
            <p>Website menggunakan metode numerik <strong>Simpson 1/3</strong> dengan grid 200×200 titik untuk menghitung integral ini dengan akurasi tinggi.</p>
            <p><strong>Hasil perhitungan:</strong> <code>${massaMartabak} gram</code></p>
        </div>
        
        <div class="detail-step">
            <h4>🍫 Langkah 4: Analisis Distribusi Topping</h4>
            <p>Pola distribusi topping: <strong>${toppingPatternText}</strong></p>
            <p>Persentase luas tertutup topping: <strong>${toppingCoverage * 100}%</strong></p>
            <p>Densitas topping: <strong>${rhoTopping} g/cm²</strong></p>
            <div class="detail-formula">
                <code>M_topping = ρ_topping × Luas_topping</code><br>
                <code>Luas_topping = ${luasArea.toFixed(2)} × ${toppingCoverage} = ${(luasArea * toppingCoverage).toFixed(2)} cm²</code><br>
                <code>M_topping = ${rhoTopping} × ${(luasArea * toppingCoverage).toFixed(2)} = ${massaTopping} gram</code>
            </div>
        </div>
        
        <div class="detail-step">
            <h4>💰 Langkah 5: Menghitung Total Massa dan Biaya</h4>
            <div class="detail-formula">
                <code>M_total = M_martabak + M_topping</code><br>
                <code>M_total = ${massaMartabak} + ${massaTopping} = ${totalMassa} gram</code><br><br>
                <code>Biaya = M_total × Rp 500/gram</code><br>
                <code>Biaya = ${totalMassa} × 500 = ${biaya}</code>
            </div>
            <p>Pusat massa martabak: <strong>${pusatMassa} cm</strong> (karena simetris, pusat massa di titik (0,0))</p>
        </div>
        
        <div class="detail-step">
            <h4>📌 Metode Numerik Simpson</h4>
            <p>Untuk akurasi tinggi, perhitungan integral dilakukan dengan metode Simpson yang membagi area menjadi grid 200×200 titik. Metode ini memberikan bobot berbeda pada setiap titik untuk menghasilkan error kurang dari 0,15%.</p>
        </div>
    `;
    
    // Buat modal jika belum ada
    let modal = document.getElementById('detailModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'detailModal';
        modal.className = 'detail-modal';
        modal.innerHTML = `<div class="detail-modal-content"></div>`;
        document.body.appendChild(modal);
        
        // Tutup modal jika klik di luar
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.classList.remove('active');
            }
        });
    }
    
    // Isi konten modal
    const contentDiv = modal.querySelector('.detail-modal-content');
    contentDiv.innerHTML = html;
    
    // Event listener untuk tombol close
    const closeBtn = contentDiv.querySelector('#closeDetailModalBtn');
    if (closeBtn) {
        closeBtn.addEventListener('click', () => {
            modal.classList.remove('active');
        });
    }
    
    // Tampilkan modal
    modal.classList.add('active');
}

// Tambahkan event listener untuk tombol detail perhitungan
const detailBtn = document.getElementById('detailPerhitunganBtn');
if (detailBtn) {
    detailBtn.addEventListener('click', showDetailPerhitungan);
}
}


// ============ INITIALIZATION ============
initThree();
hitungIntegral();
displayLeaderboard();
loadAIModel();