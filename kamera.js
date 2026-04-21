// kamera.js - Deteksi jari-jari dan topping dengan kamera (bisa ganti depan/belakang)

const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const captureBtn = document.getElementById('captureBtn');
const backBtn = document.getElementById('backBtn');
const switchCameraBtn = document.getElementById('switchCameraBtn');
const resultInfo = document.getElementById('resultInfo');

let mobilenetModel = null;
let currentStream = null;
let useBackCamera = true; // true = kamera belakang, false = kamera depan

// Load AI model
async function loadAIModel() {
    if (mobilenetModel) return mobilenetModel;
    resultInfo.innerHTML = '<div class="loading">🤖 Memuat model AI...</div>';
    mobilenetModel = await mobilenet.load();
    console.log("Model AI siap");
    return mobilenetModel;
}

// Buka kamera dengan pilihan depan/belakang
async function startCamera() {
    // Hentikan stream lama jika ada
    if (currentStream) {
        currentStream.getTracks().forEach(track => track.stop());
    }
    
    // Tentukan kamera yang akan digunakan
    // facingMode: "user" = depan, "environment" = belakang
    const constraints = {
        video: {
            facingMode: useBackCamera ? { exact: "environment" } : "user"
        }
    };
    
    try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        video.srcObject = stream;
        currentStream = stream;
        resultInfo.innerHTML = '<div class="loading">✅ Kamera siap. Ambil foto martabak + koin.</div>';
        console.log("Kamera aktif, mode:", useBackCamera ? "Belakang" : "Depan");
    } catch (err) {
        console.error("Error membuka kamera:", err);
        // Fallback: coba tanpa facingMode (default kamera)
        try {
            const fallbackStream = await navigator.mediaDevices.getUserMedia({ video: true });
            video.srcObject = fallbackStream;
            currentStream = fallbackStream;
            resultInfo.innerHTML = '<div class="loading">✅ Kamera siap (mode default).</div>';
        } catch (err2) {
            resultInfo.innerHTML = '<div class="loading" style="color:red;">❌ Gagal membuka kamera. Izinkan akses kamera.</div>';
        }
    }
}

// Fungsi untuk mengganti kamera (depan/belakang)
function switchCamera() {
    useBackCamera = !useBackCamera;
    const modeText = useBackCamera ? "Belakang" : "Depan";
    resultInfo.innerHTML = `<div class="loading">🔄 Mengganti ke kamera ${modeText}...</div>`;
    startCamera();
}

// Analisis warna sederhana untuk deteksi topping (fallback)
function analyzeColor(imageData) {
    let yellowCount = 0, brownCount = 0, whiteCount = 0;
    const data = imageData.data;
    const totalPixels = data.length / 4;
    
    for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i+1], b = data[i+2];
        if (r > 180 && g > 150 && b < 120) yellowCount++;
        else if (r > 60 && r < 140 && g > 40 && g < 100 && b < 70) brownCount++;
        else if (r > 200 && g > 200 && b > 200) whiteCount++;
    }
    
    const yellowPercent = (yellowCount / totalPixels) * 100;
    const brownPercent = (brownCount / totalPixels) * 100;
    
    if (yellowPercent > 5) return { topping: 'cheese', name: 'Keju' };
    if (brownPercent > 8) return { topping: 'chocolate', name: 'Cokelat' };
    return { topping: 'chocolate', name: 'Cokelat' };
}

// Ambil foto dan deteksi
async function captureAndDetect() {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    resultInfo.innerHTML = '<div class="loading">🔍 Menganalisis gambar...</div>';
    
    await loadAIModel();
    
    const imgElement = new Image();
    imgElement.src = canvas.toDataURL();
    
    imgElement.onload = async () => {
        try {
            let detectedTopping = 'chocolate';
            let detectedToppingName = 'Cokelat';
            let distributionPattern = 'merata';
            let distributionName = 'Merata';
            
            if (mobilenetModel) {
                const predictions = await mobilenetModel.classify(imgElement);
                const allText = predictions.slice(0, 3).map(p => p.className.toLowerCase()).join(' ');
                console.log("AI deteksi:", allText);
                
                // Analisis warna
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
                
                console.log(`Warna: Kuning=${yellowPercent.toFixed(1)}%, Cokelat=${brownPercent.toFixed(1)}%`);
                
                // Prioritas keju jika ada warna kuning
                if (yellowPercent > 5 || allText.includes('cheese')) {
                    detectedTopping = 'cheese';
                    detectedToppingName = 'Keju';
                } else if (allText.includes('chocolate')) {
                    detectedTopping = 'chocolate';
                    detectedToppingName = 'Cokelat';
                } else if (allText.includes('nut')) {
                    detectedTopping = 'peanuts';
                    detectedToppingName = 'Kacang';
                } else if (allText.includes('milk')) {
                    detectedTopping = 'condensed';
                    detectedToppingName = 'Susu';
                }
            }
            
            // Tampilkan form input radius manual
            resultInfo.innerHTML = `
                <div class="result-item">
                    <span class="label">📏 Masukkan jari-jari martabak (cm):</span>
                    <input type="number" id="radiusInput" value="10" step="0.5" style="width:100px; padding:5px; border-radius:8px; border:1px solid #ddd;">
                </div>
                <div class="result-item">
                    <span class="label">🧀 Jenis topping terdeteksi:</span>
                    <span class="value"><span class="detected-badge ${detectedTopping === 'cheese' ? 'badge-cheese' : (detectedTopping === 'chocolate' ? 'badge-chocolate' : 'badge-condensed')}">${detectedTopping === 'cheese' ? '🧀' : (detectedTopping === 'chocolate' ? '🍫' : '🥛')} ${detectedToppingName}</span></span>
                </div>
                <div class="result-item">
                    <span class="label">📐 Pola distribusi topping:</span>
                    <span class="value">${distributionName}</span>
                </div>
                <div style="margin-top: 12px; padding-top: 8px; border-top: 1px solid #ddd;">
                    <button id="applyBtn" style="width:100%; background:#27ae60; padding:10px; border:none; border-radius:12px; color:white; font-weight:bold; cursor:pointer;">✅ Gunakan Hasil Ini</button>
                </div>
            `;
            
            document.getElementById('applyBtn')?.addEventListener('click', () => {
                const radiusInput = document.getElementById('radiusInput');
                const radiusCm = radiusInput ? parseFloat(radiusInput.value) : 10;
                
                if (window.opener) {
                    window.opener.postMessage({
                        radius: radiusCm,
                        detected_topping: detectedTopping,
                        distribution_pattern: distributionPattern
                    }, '*');
                    resultInfo.innerHTML = '<div class="loading" style="color:green;">✅ Data terkirim! Tutup jendela ini.</div>';
                    setTimeout(() => window.close(), 1500);
                } else {
                    alert('Data: Radius=' + radiusCm + 'cm, Topping=' + detectedToppingName);
                }
            });
            
        } catch (err) {
            console.error(err);
            resultInfo.innerHTML = `<div class="loading" style="color:red;">❌ Error: ${err.message}</div>`;
        }
    };
}

// Event listeners
backBtn.addEventListener('click', () => {
    window.close();
});

captureBtn.addEventListener('click', captureAndDetect);
switchCameraBtn.addEventListener('click', switchCamera);

// Mulai kamera
startCamera();

// Terima pesan dari parent window
window.addEventListener('message', (event) => {
    if (event.data && event.data.radius) {
        console.log('Data diterima:', event.data);
    }
});