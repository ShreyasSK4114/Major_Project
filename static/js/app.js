// ============================================
//  AI ARCADE DASHBOARD - MAIN JAVASCRIPT
// ============================================

// Global state
let currentMode = null;
let isRecording = false;
let gameScore = 0;

// ========== GAME CONTROLS ==========
const dinoRunner = document.querySelector('.dino-runner');
const dino = document.querySelector('.dino');
let isJumping = false;
let gameActive = false;

// Show game during processing
function showGame() {
    if (dinoRunner) {
        dinoRunner.classList.add('active');
        gameActive = true;
        gameScore = 0;
    }
}

// Hide game when done
function hideGame() {
    if (dinoRunner) {
        dinoRunner.classList.remove('active');
        gameActive = false;
    }
}

// Jump function
function jump() {
    if (isJumping || !gameActive) return;
    isJumping = true;
    playSound(1000, 50);

    let jumpHeight = 0;
    const jumpUp = setInterval(() => {
        if (jumpHeight >= 60) {
            clearInterval(jumpUp);
            const jumpDown = setInterval(() => {
                if (jumpHeight <= 0) {
                    clearInterval(jumpDown);
                    isJumping = false;
                    if (gameActive) {
                        gameScore += 10;
                    }
                }
                jumpHeight -= 5;
                if (dino) dino.style.bottom = (5 + jumpHeight) + 'px';
            }, 20);
        }
        jumpHeight += 5;
        if (dino) dino.style.bottom = (5 + jumpHeight) + 'px';
    }, 20);
}

// Keyboard controls
document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && gameActive) {
        e.preventDefault();
        jump();
    }
});

// Click controls
dinoRunner?.addEventListener('click', () => {
    if (gameActive) jump();
});

// ========== SOUND EFFECTS ==========
const AudioContext = window.AudioContext || window.webkitAudioContext;
let audioCtx;

function initAudio() {
    if (!audioCtx) audioCtx = new AudioContext();
}

function playSound(frequency = 600, duration = 50) {
    initAudio();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.frequency.value = frequency;
    osc.type = 'sine';

    gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + duration / 1000);

    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + duration / 1000);
}

// ========== ENABLE CHAT ==========
function enableChat() {
    const chatInput = document.getElementById('chatInput');
    const sendBtn = document.getElementById('sendBtn');
    if (chatInput) chatInput.disabled = false;
    if (sendBtn) sendBtn.disabled = false;
}

function disableChat() {
    const chatInput = document.getElementById('chatInput');
    const sendBtn = document.getElementById('sendBtn');
    if (chatInput) chatInput.disabled = true;
    if (sendBtn) sendBtn.disabled = true;
}

// ========== INITIALIZATION ==========
document.addEventListener('DOMContentLoaded', () => {
    console.log('🎮 AI Arcade Dashboard Loaded');

    // ENABLE CHAT BY DEFAULT (users can test chat immediately)
    // enableChat();

    // Mode selection
    document.getElementById('audioNavBtn')?.addEventListener('click', () => {
        playSound(800, 50);
        selectMode('audio');
    });

    document.getElementById('pdfNavBtn')?.addEventListener('click', () => {
        playSound(800, 50);
        selectMode('pdf');
    });

    // Audio controls
    document.getElementById('startRecordBtn')?.addEventListener('click', () => {
        playSound(1000, 50);
        startRecording();
    });

    document.getElementById('stopRecordBtn')?.addEventListener('click', () => {
        playSound(600, 50);
        stopRecording();
    });

    document.getElementById('transcribeBtn')?.addEventListener('click', () => {
        playSound(1200, 50);
        transcribe();
    });

    // PDF upload
    const uploadBox = document.getElementById('uploadBox');
    const pdfInput = document.getElementById('pdfInput');

    uploadBox?.addEventListener('click', () => {
        playSound(800, 50);
        pdfInput.click();
    });

    pdfInput?.addEventListener('change', uploadPDF);

    // Drag and drop
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(evt => {
        uploadBox?.addEventListener(evt, (e) => {
            e.preventDefault();
            e.stopPropagation();
        });
    });

    ['dragenter', 'dragover'].forEach(evt => {
        uploadBox?.addEventListener(evt, () => {
            uploadBox.style.boxShadow = '0 0 30px rgba(255, 0, 0, 0.6)';
        });
    });

    ['dragleave', 'drop'].forEach(evt => {
        uploadBox?.addEventListener(evt, () => {
            uploadBox.style.boxShadow = '';
        });
    });

    uploadBox?.addEventListener('drop', (e) => {
        const files = e.dataTransfer.files;
        pdfInput.files = files;
        uploadPDF();
    });

    // Chat
    const chatInput = document.getElementById('chatInput');
    chatInput?.addEventListener('keypress', (e) => {
        if (e.key === 'Enter' && !chatInput.disabled) {
            playSound(800, 50);
            sendMessage();
        }
    });

    document.getElementById('sendBtn')?.addEventListener('click', () => {
        playSound(800, 50);
        sendMessage();
    });

    // Reset
    document.getElementById('resetBtn')?.addEventListener('click', () => {
        playSound(600, 50);
        resetSystem();
    });

    // Health check
    checkHealth();
    setInterval(checkHealth, 30000);
});

// ========== MODE SELECTION ==========
async function selectMode(mode) {
    try {
        const res = await fetch('/set_mode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode })
        });

        const data = await res.json();

        if (data.status === 'success') {
            currentMode = mode;

            // Update UI
            document.querySelectorAll('.nav-btn').forEach(btn => {
                btn.classList.remove('active');
            });
            document.getElementById(mode + 'NavBtn')?.classList.add('active');

            document.getElementById('audioPanel').style.display = mode === 'audio' ? 'block' : 'none';
            document.getElementById('pdfPanel').style.display = mode === 'pdf' ? 'block' : 'none';

            document.getElementById('sidebarMode').textContent = mode.toUpperCase();

            const msg = mode === 'audio' 
                ? 'Click START to begin recording.'
                : 'Upload a PDF file to begin.';
            addBotMessage(`Mode switched to ${mode.toUpperCase()}. ${msg}`);

            // KEEP CHAT ENABLED - users should be able to chat anytime
            // Only disable during processing

            playSound(1200, 100);
        }
    } catch (err) {
        console.error('Mode selection error:', err);
    }
}

// ========== AUDIO RECORDING ==========
async function startRecording() {
    try {
        const res = await fetch('/start_recording', { method: 'POST' });
        const data = await res.json();

        if (data.status === 'recording') {
            isRecording = true;
            document.getElementById('recIndicator')?.classList.add('active');
            document.getElementById('startRecordBtn').disabled = true;
            document.getElementById('stopRecordBtn').disabled = false;
            document.getElementById('audioStatusValue').textContent = 'RECORDING';
            document.getElementById('sidebarStatus').textContent = 'REC';
            showAlert('audioAlert', '🎙️ Recording started!');
            playSound(1200, 100);
        } else {
            showAlert('audioAlert', data.message || 'Failed to start');
        }
    } catch (err) {
        showAlert('audioAlert', 'Error: ' + err.message);
    }
}

async function stopRecording() {
    try {
        const res = await fetch('/stop_recording', { method: 'POST' });

        isRecording = false;
        document.getElementById('recIndicator')?.classList.remove('active');
        document.getElementById('startRecordBtn').disabled = false;
        document.getElementById('stopRecordBtn').disabled = true;
        document.getElementById('transcribeBtn').disabled = false;
        document.getElementById('audioStatusValue').textContent = 'STOPPED';
        document.getElementById('sidebarStatus').textContent = 'READY';
        showAlert('audioAlert', '⏹️ Recording stopped. Click PROCESS.');
        playSound(1200, 100);
    } catch (err) {
        showAlert('audioAlert', 'Error: ' + err.message);
    }
}

async function transcribe() {
    try {
        showAlert('audioAlert', '⚡ Transcribing... Play game! 🎮');
        document.getElementById('transcribeBtn').disabled = true;
        document.getElementById('audioStatusValue').textContent = 'PROCESSING';
        document.getElementById('sidebarStatus').textContent = 'PROC';

        showGame();

        const res = await fetch('/transcribe', { method: 'POST' });
        const data = await res.json();

        hideGame();

        if (data.status === 'success') {
            document.getElementById('audioChunksValue').textContent = data.chunks_count;
            document.getElementById('sidebarChunks').textContent = data.chunks_count;
            document.getElementById('audioStatusValue').textContent = 'READY';
            document.getElementById('sidebarStatus').textContent = 'READY';
            showAlert('audioAlert', `✅ Done! Score: ${gameScore}`);

            // ENABLE CHAT after transcription
            enableChat();

            addBotMessage(`Transcription complete! ${data.chunks_count} chunks created. Game score: ${gameScore}! Ask me anything about the audio.`);
            playSound(1500, 150);
        } else {
            showAlert('audioAlert', data.message || 'Failed');
            document.getElementById('transcribeBtn').disabled = false;
            document.getElementById('audioStatusValue').textContent = 'ERROR';
            document.getElementById('sidebarStatus').textContent = 'ERROR';
        }
    } catch (err) {
        hideGame();
        showAlert('audioAlert', 'Error: ' + err.message);
        document.getElementById('transcribeBtn').disabled = false;
        document.getElementById('audioStatusValue').textContent = 'ERROR';
        document.getElementById('sidebarStatus').textContent = 'ERROR';
    }
}

// ========== PDF UPLOAD ==========
async function uploadPDF() {
    const fileInput = document.getElementById('pdfInput');
    const file = fileInput.files[0];

    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
        showAlert('pdfAlert', '⚡ Processing... Play game! 🎮');
        document.getElementById('pdfStatusValue').textContent = 'PROCESSING';
        document.getElementById('sidebarStatus').textContent = 'PROC';

        showGame();

        const res = await fetch('/upload_pdf', {
            method: 'POST',
            body: formData
        });

        const data = await res.json();

        hideGame();

        if (data.status === 'success') {
            document.getElementById('pdfChunksValue').textContent = data.chunks_count;
            document.getElementById('sidebarChunks').textContent = data.chunks_count;
            document.getElementById('pdfStatusValue').textContent = 'LOADED';
            document.getElementById('sidebarStatus').textContent = 'READY';
            showAlert('pdfAlert', `✅ Done! Score: ${gameScore}`);

            // ENABLE CHAT after PDF upload
            enableChat();

            addBotMessage(`PDF "${data.filename}" processed! ${data.chunks_count} chunks created. Game score: ${gameScore}! Ask me anything.`);
            playSound(1500, 150);
        } else {
            showAlert('pdfAlert', data.message || 'Failed');
            document.getElementById('pdfStatusValue').textContent = 'ERROR';
            document.getElementById('sidebarStatus').textContent = 'ERROR';
        }
    } catch (err) {
        hideGame();
        showAlert('pdfAlert', 'Error: ' + err.message);
        document.getElementById('pdfStatusValue').textContent = 'ERROR';
        document.getElementById('sidebarStatus').textContent = 'ERROR';
    }
}

// ========== CHAT ==========
async function sendMessage() {
    const input = document.getElementById('chatInput');
    const message = input.value.trim();

    if (!message) return;

    // Check if we have data loaded
    const chunks = document.getElementById('sidebarChunks').textContent;
    if (chunks === '0') {
        addBotMessage('⚠️ Please upload a PDF or transcribe audio first before chatting!');
        return;
    }

    addUserMessage(message);
    input.value = '';

    // Typing indicator
    const typing = document.createElement('div');
    typing.className = 'chat-msg bot-msg';
    typing.id = 'typing';
    typing.innerHTML = `
        <div class="msg-avatar">🤖</div>
        <div class="msg-bubble">
            <div class="msg-name">AI COMPANION</div>
            <div class="msg-text">Thinking...</div>
        </div>
    `;
    document.getElementById('chatMessages').appendChild(typing);
    scrollChat();

    showGame();

    try {
        const res = await fetch('/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message })
        });

        const data = await res.json();

        hideGame();

        document.getElementById('typing')?.remove();

        if (data.status === 'success') {
            addBotMessage(data.answer + ` (Score: ${gameScore})`);
            playSound(800, 50);
        } else {
            addBotMessage('Error: ' + (data.message || 'Failed'));
        }
    } catch (err) {
        hideGame();
        document.getElementById('typing')?.remove();
        addBotMessage('Error: ' + err.message);
    }
}

function addUserMessage(text) {
    const div = document.createElement('div');
    div.className = 'chat-msg user-msg';
    div.innerHTML = `
        <div class="msg-avatar">👤</div>
        <div class="msg-bubble">
            <div class="msg-name">YOU</div>
            <div class="msg-text">${escapeHtml(text)}</div>
        </div>
    `;
    document.getElementById('chatMessages').appendChild(div);
    scrollChat();
}

function addBotMessage(text) {
    const div = document.createElement('div');
    div.className = 'chat-msg bot-msg';
    div.innerHTML = `
        <div class="msg-avatar">🤖</div>
        <div class="msg-bubble">
            <div class="msg-name">AI COMPANION</div>
            <div class="msg-text">${escapeHtml(text)}</div>
        </div>
    `;
    document.getElementById('chatMessages').appendChild(div);
    scrollChat();
}

function scrollChat() {
    const chat = document.getElementById('chatMessages');
    if (chat) chat.scrollTop = chat.scrollHeight;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ========== UTILITIES ==========
function showAlert(id, msg) {
    const alert = document.getElementById(id);
    if (!alert) return;

    alert.textContent = msg;
    alert.className = 'alert-message show';

    setTimeout(() => alert.classList.remove('show'), 5000);
}

async function resetSystem() {
    if (!confirm('⚠️ Reset all progress?')) return;

    try {
        const res = await fetch('/reset', { method: 'POST' });
        const data = await res.json();

        if (data.status === 'success') {
            playSound(1200, 100);
            setTimeout(() => location.reload(), 500);
        }
    } catch (err) {
        console.error('Reset error:', err);
    }
}

async function checkHealth() {
    try {
        const res = await fetch('/health');
        const data = await res.json();

        const api = document.getElementById('sidebarAPI');
        if (data.openrouter_key_set) {
            api.textContent = '●';
            api.style.color = '#ff0000';
        } else {
            api.textContent = '○';
            api.style.color = '#666666';
        }
    } catch (err) {
        const api = document.getElementById('sidebarAPI');
        api.textContent = '✗';
        api.style.color = '#666666';
    }
}

console.log('%c🎮 AI Arcade Dashboard Ready!', 'color: #ff0000; font-size: 16px; font-weight: bold;');
console.log('%c💬 Chat is ALWAYS enabled - type anytime!', 'color: #ff0000;');
console.log('%c🦖 Press SPACEBAR during processing to play!', 'color: #ff0000;');