// ========== RETRO GAMING AI CHATBOT JS ==========

// Global state
let currentMode = null;
let isRecording = false;

// Retro sound effects (using Web Audio API)
const AudioContext = window.AudioContext || window.webkitAudioContext;
const audioCtx = new AudioContext();

// Sound effect functions
function playBeep(frequency = 440, duration = 100) {
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    oscillator.frequency.value = frequency;
    oscillator.type = 'square';

    gainNode.gain.setValueAtTime(0.3, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + duration / 1000);

    oscillator.start(audioCtx.currentTime);
    oscillator.stop(audioCtx.currentTime + duration / 1000);
}

function playSelectSound() {
    playBeep(800, 100);
    setTimeout(() => playBeep(1200, 50), 100);
}

function playSuccessSound() {
    playBeep(523, 100); // C
    setTimeout(() => playBeep(659, 100), 100); // E
    setTimeout(() => playBeep(784, 200), 200); // G
}

function playErrorSound() {
    playBeep(200, 200);
    setTimeout(() => playBeep(150, 200), 200);
}

function playClickSound() {
    playBeep(1000, 50);
}

// Particle effect for mode selection
function createParticles(element) {
    const rect = element.getBoundingClientRect();
    const particleCount = 20;

    for (let i = 0; i < particleCount; i++) {
        const particle = document.createElement('div');
        particle.style.position = 'fixed';
        particle.style.left = rect.left + rect.width / 2 + 'px';
        particle.style.top = rect.top + rect.height / 2 + 'px';
        particle.style.width = '5px';
        particle.style.height = '5px';
        particle.style.background = ['#00ff41', '#ffff00', '#ff00ff', '#00ffff'][Math.floor(Math.random() * 4)];
        particle.style.borderRadius = '50%';
        particle.style.pointerEvents = 'none';
        particle.style.zIndex = '9999';
        particle.style.boxShadow = '0 0 10px currentColor';

        document.body.appendChild(particle);

        const angle = (Math.PI * 2 * i) / particleCount;
        const velocity = 100 + Math.random() * 100;
        const tx = Math.cos(angle) * velocity;
        const ty = Math.sin(angle) * velocity;

        particle.animate([
            { transform: 'translate(0, 0)', opacity: 1 },
            { transform: `translate(${tx}px, ${ty}px)`, opacity: 0 }
        ], {
            duration: 1000,
            easing: 'cubic-bezier(0, .9, .57, 1)'
        }).onfinish = () => particle.remove();
    }
}

// Konami code easter egg
let konamiCode = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
let konamiIndex = 0;

document.addEventListener('keydown', function(e) {
    if (e.key === konamiCode[konamiIndex]) {
        konamiIndex++;
        if (konamiIndex === konamiCode.length) {
            activateKonamiMode();
            konamiIndex = 0;
        }
    } else {
        konamiIndex = 0;
    }
});

function activateKonamiMode() {
    playSuccessSound();
    document.body.style.animation = 'rainbow 2s infinite';

    const style = document.createElement('style');
    style.textContent = `
        @keyframes rainbow {
            0% { filter: hue-rotate(0deg); }
            100% { filter: hue-rotate(360deg); }
        }
    `;
    document.head.appendChild(style);

    setTimeout(() => {
        document.body.style.animation = '';
    }, 5000);

    addBotMessage('🎮 KONAMI CODE ACTIVATED! You are a true gamer! 🎮');
}

// Initialize event listeners when DOM is ready
document.addEventListener('DOMContentLoaded', function() {
    // Add hover sound effects to all buttons
    document.querySelectorAll('.btn-retro, .mode-card').forEach(element => {
        element.addEventListener('mouseenter', () => {
            playBeep(600, 30);
        });
    });

    // Mode selection with particles
    document.getElementById('audioModeBtn').addEventListener('click', function() {
        playSelectSound();
        createParticles(this);
        selectMode('audio');
    });

    document.getElementById('pdfModeBtn').addEventListener('click', function() {
        playSelectSound();
        createParticles(this);
        selectMode('pdf');
    });

    // Audio controls
    document.getElementById('startRecordBtn').addEventListener('click', function() {
        playClickSound();
        startRecording();
    });

    document.getElementById('stopRecordBtn').addEventListener('click', function() {
        playClickSound();
        stopRecording();
    });

    document.getElementById('transcribeBtn').addEventListener('click', function() {
        playClickSound();
        transcribe();
    });

    // PDF upload
    document.getElementById('fileUploadArea').addEventListener('click', () => {
        playClickSound();
        document.getElementById('pdfInput').click();
    });

    document.getElementById('pdfInput').addEventListener('change', uploadPDF);

    // Drag and drop for PDF
    const uploadArea = document.getElementById('fileUploadArea');

    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        uploadArea.addEventListener(eventName, preventDefaults, false);
    });

    function preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
    }

    ['dragenter', 'dragover'].forEach(eventName => {
        uploadArea.addEventListener(eventName, () => {
            uploadArea.style.borderColor = '#ffff00';
            uploadArea.style.background = 'linear-gradient(135deg, #3a3a5e 0%, #2a2e47 100%)';
        });
    });

    ['dragleave', 'drop'].forEach(eventName => {
        uploadArea.addEventListener(eventName, () => {
            uploadArea.style.borderColor = '#00ff41';
            uploadArea.style.background = 'linear-gradient(135deg, #1a1a3e 0%, #0a0e27 100%)';
        });
    });

    uploadArea.addEventListener('drop', function(e) {
        const dt = e.dataTransfer;
        const files = dt.files;
        document.getElementById('pdfInput').files = files;
        uploadPDF();
    });

    // Chat
    document.getElementById('chatInput').addEventListener('keypress', function(event) {
        if (event.key === 'Enter') {
            playClickSound();
            sendMessage();
        }
    });

    document.getElementById('sendBtn').addEventListener('click', function() {
        playClickSound();
        sendMessage();
    });

    // Reset
    document.getElementById('resetBtn').addEventListener('click', function() {
        playClickSound();
        resetSystem();
    });

    // Initial health check
    checkHealth();
    setInterval(checkHealth, 30000);

    // Animate power bars on load
    animatePowerBars();
});

function animatePowerBars() {
    const bars = document.querySelectorAll('.power-bar');
    bars.forEach((bar, index) => {
        setTimeout(() => {
            bar.style.animation = 'powerPulse 1s infinite';
        }, index * 100);
    });
}

// Mode selection
async function selectMode(mode) {
    try {
        const response = await fetch('/set_mode', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({mode: mode})
        });

        const data = await response.json();

        if (data.status === 'success') {
            currentMode = mode;

            // Update UI with animation
            document.getElementById('audioModeBtn').classList.remove('active');
            document.getElementById('pdfModeBtn').classList.remove('active');
            document.getElementById(mode + 'ModeBtn').classList.add('active');

            document.getElementById('audioPanel').style.display = mode === 'audio' ? 'block' : 'none';
            document.getElementById('pdfPanel').style.display = mode === 'pdf' ? 'block' : 'none';

            document.getElementById('currentMode').textContent = mode.toUpperCase();

            addBotMessage(`⚡ Switched to ${mode.toUpperCase()} mode! ${mode === 'audio' ? 'Start recording to begin your quest!' : 'Upload a PDF to unlock knowledge!'}`);

            playSuccessSound();
        }
    } catch (error) {
        console.error('Error setting mode:', error);
        playErrorSound();
    }
}

// Audio recording functions
async function startRecording() {
    try {
        const response = await fetch('/start_recording', {method: 'POST'});
        const data = await response.json();

        if (data.status === 'recording') {
            isRecording = true;
            document.getElementById('recordingIndicator').classList.add('active');
            document.getElementById('startRecordBtn').disabled = true;
            document.getElementById('stopRecordBtn').disabled = false;
            document.getElementById('audioStatusText').textContent = 'RECORDING';
            showStatus('audioStatus', '🎙️ Recording started... Capture those sounds!', 'info');
            playSuccessSound();
        } else {
            showStatus('audioStatus', data.message, 'error');
            playErrorSound();
        }
    } catch (error) {
        showStatus('audioStatus', '❌ Error: ' + error.message, 'error');
        playErrorSound();
    }
}

async function stopRecording() {
    try {
        const response = await fetch('/stop_recording', {method: 'POST'});
        const data = await response.json();

        isRecording = false;
        document.getElementById('recordingIndicator').classList.remove('active');
        document.getElementById('startRecordBtn').disabled = false;
        document.getElementById('stopRecordBtn').disabled = true;
        document.getElementById('transcribeBtn').disabled = false;
        document.getElementById('audioStatusText').textContent = 'STOPPED';
        showStatus('audioStatus', '⏹️ Recording stopped! Ready to transcribe.', 'info');
        playSuccessSound();
    } catch (error) {
        showStatus('audioStatus', '❌ Error: ' + error.message, 'error');
        playErrorSound();
    }
}

async function transcribe() {
    try {
        showStatus('audioStatus', '⚡ Transcribing... Processing your audio data! <span class="loading"></span>', 'info');
        document.getElementById('transcribeBtn').disabled = true;

        const response = await fetch('/transcribe', {method: 'POST'});
        const data = await response.json();

        if (data.status === 'success') {
            document.getElementById('audioChunks').textContent = data.chunks_count;
            document.getElementById('audioStatusText').textContent = 'READY';
            showStatus('audioStatus', '✅ Transcription complete! Power level increased!', 'success');
            document.getElementById('chatInput').disabled = false;
            document.getElementById('sendBtn').disabled = false;
            addBotMessage(`🎉 Transcription complete! Collected ${data.chunks_count} text chunks. Your adventure begins now!`);
            playSuccessSound();
        } else {
            showStatus('audioStatus', '❌ ' + data.message, 'error');
            document.getElementById('transcribeBtn').disabled = false;
            playErrorSound();
        }
    } catch (error) {
        showStatus('audioStatus', '❌ Error: ' + error.message, 'error');
        document.getElementById('transcribeBtn').disabled = false;
        playErrorSound();
    }
}

// PDF upload function
async function uploadPDF() {
    const fileInput = document.getElementById('pdfInput');
    const file = fileInput.files[0];

    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
        showStatus('pdfStatus', '⚡ Processing PDF... Analyzing document! <span class="loading"></span>', 'info');

        const response = await fetch('/upload_pdf', {
            method: 'POST',
            body: formData
        });

        const data = await response.json();

        if (data.status === 'success') {
            document.getElementById('pdfChunks').textContent = data.chunks_count;
            document.getElementById('pdfStatusText').textContent = 'LOADED';
            showStatus('pdfStatus', `✅ PDF processed! ${data.chunks_count} chunks unlocked!`, 'success');
            document.getElementById('chatInput').disabled = false;
            document.getElementById('sendBtn').disabled = false;
            addBotMessage(`📚 PDF "${data.filename}" successfully loaded! Discovered ${data.chunks_count} knowledge chunks. Ask me anything!`);
            playSuccessSound();
        } else {
            showStatus('pdfStatus', '❌ ' + data.message, 'error');
            playErrorSound();
        }
    } catch (error) {
        showStatus('pdfStatus', '❌ Error: ' + error.message, 'error');
        playErrorSound();
    }
}

// Chat functions with typing animation
async function sendMessage() {
    const input = document.getElementById('chatInput');
    const message = input.value.trim();

    if (!message) return;

    addUserMessage(message);
    input.value = '';

    // Show typing indicator
    const typingDiv = document.createElement('div');
    typingDiv.className = 'message-retro bot-message-retro typing-indicator';
    typingDiv.id = 'typingIndicator';
    typingDiv.innerHTML = `
        <div class="avatar-retro bot-avatar">🤖</div>
        <div class="message-bubble-retro">
            <div class="message-header">AI COMPANION</div>
            <div class="message-text">Thinking<span class="dots">...</span></div>
        </div>
    `;
    document.getElementById('chatMessages').appendChild(typingDiv);
    document.getElementById('chatMessages').scrollTop = document.getElementById('chatMessages').scrollHeight;

    try {
        const response = await fetch('/chat', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({message: message})
        });

        const data = await response.json();

        // Remove typing indicator
        const indicator = document.getElementById('typingIndicator');
        if (indicator) indicator.remove();

        if (data.status === 'success') {
            addBotMessage(data.answer);
            playBeep(800, 50);
        } else {
            addBotMessage('❌ Error: ' + data.message);
            playErrorSound();
        }
    } catch (error) {
        const indicator = document.getElementById('typingIndicator');
        if (indicator) indicator.remove();
        addBotMessage('❌ Error: ' + error.message);
        playErrorSound();
    }
}

function addUserMessage(text) {
    const chatMessages = document.getElementById('chatMessages');
    const messageDiv = document.createElement('div');
    messageDiv.className = 'message-retro user-message-retro';
    messageDiv.innerHTML = `
        <div class="avatar-retro user-avatar">👤</div>
        <div class="message-bubble-retro">
            <div class="message-header">YOU</div>
            <div class="message-text">${escapeHtml(text)}</div>
        </div>
    `;
    chatMessages.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function addBotMessage(text) {
    const chatMessages = document.getElementById('chatMessages');
    const messageDiv = document.createElement('div');
    messageDiv.className = 'message-retro bot-message-retro';
    messageDiv.innerHTML = `
        <div class="avatar-retro bot-avatar">🤖</div>
        <div class="message-bubble-retro">
            <div class="message-header">AI COMPANION</div>
            <div class="message-text">${escapeHtml(text)}</div>
        </div>
    `;
    chatMessages.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Utility functions
function showStatus(elementId, message, type) {
    const statusBox = document.getElementById(elementId);
    statusBox.innerHTML = message;
    statusBox.className = 'status-box-retro show ' + type;
}

async function resetSystem() {
    if (!confirm('⚠️ RESET SYSTEM? All progress will be lost!')) return;

    try {
        const response = await fetch('/reset', {method: 'POST'});
        const data = await response.json();

        if (data.status === 'success') {
            playSuccessSound();
            setTimeout(() => location.reload(), 500);
        }
    } catch (error) {
        console.error('Reset error:', error);
        playErrorSound();
    }
}

async function checkHealth() {
    try {
        const response = await fetch('/health');
        const data = await response.json();

        const statusElement = document.getElementById('apiStatus');
        if (data.openrouter_key_set) {
            statusElement.textContent = '✓ READY';
            statusElement.style.color = '#00ff41';
        } else {
            statusElement.textContent = '✗ NO KEY';
            statusElement.style.color = '#ff0000';
        }
    } catch (error) {
        document.getElementById('apiStatus').textContent = '✗ ERROR';
        document.getElementById('apiStatus').style.color = '#ff0000';
    }
}

// Add CSS for typing indicator dots animation
const style = document.createElement('style');
style.textContent = `
    .dots {
        animation: dotPulse 1.5s infinite;
    }
    @keyframes dotPulse {
        0%, 20% { content: '.'; }
        40% { content: '..'; }
        60%, 100% { content: '...'; }
    }
`;
document.head.appendChild(style);

console.log('%c🎮 RETRO AI CHATBOT LOADED 🎮', 'color: #00ff41; font-size: 20px; font-family: monospace; text-shadow: 2px 2px 0 #ff00ff;');
console.log('%cTry the Konami Code: ↑ ↑ ↓ ↓ ← → ← → B A', 'color: #ffff00; font-size: 14px; font-family: monospace;');