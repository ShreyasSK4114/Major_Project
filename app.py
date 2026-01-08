import os
import subprocess
import tempfile
import warnings
import sys
from flask import Flask, render_template, request, jsonify
from flask_cors import CORS
import numpy as np
from sentence_transformers import SentenceTransformer
import faiss
import requests
import json
import logging
import whisper
import torch
from datetime import datetime
from dotenv import load_dotenv
import PyPDF2
from io import BytesIO
import fitz  # PyMuPDF for better PDF extraction
import re

load_dotenv()  # Load .env file

OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY")

# Suppress warnings
warnings.filterwarnings("ignore")

app = Flask(__name__)
CORS(app)

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ==================== CONFIGURATION ====================
MODE = None  # 'audio' or 'pdf'
current_pdf_text = ""
current_pdf_filename = ""

# Initialize embedding model and FAISS for both modes
logger.info("Loading sentence transformer model...")
embedding_model = SentenceTransformer('all-MiniLM-L6-v2')
dimension = 384

# Separate indices for audio and PDF
audio_index = faiss.IndexFlatL2(dimension)
pdf_index = faiss.IndexFlatL2(dimension)
audio_chunks = []
pdf_chunks = []

# Initialize Whisper model (will load on first use)
whisper_model = None
WHISPER_MODEL_SIZE = "base"  # Options: tiny, base, small, medium, large

# Audio recording state - initialized as None
recording_process = None
output_file = None

# Serve the HTML template
@app.route('/')
def index():
    return render_template('index.html')

# ==================== MODE SELECTION ====================
@app.route('/set_mode', methods=['POST'])
def set_mode():
    """Set the current working mode (audio or pdf)"""
    global MODE, audio_chunks, pdf_chunks, audio_index, pdf_index, recording_process
    
    try:
        data = request.json
        mode = data.get('mode', '').lower()
        
        if mode not in ['audio', 'pdf']:
            return jsonify({
                'status': 'error',
                'message': 'Invalid mode. Choose "audio" or "pdf".'
            }), 400
        
        MODE = mode
        logger.info(f"Mode set to: {MODE}")
        
        # Reset appropriate data
        if mode == 'audio':
            # Clear PDF data
            pdf_chunks = []
            pdf_index = faiss.IndexFlatL2(dimension)
            logger.info("PDF data cleared, audio mode active")
        else:  # pdf mode
            # Clear audio data
            audio_chunks = []
            audio_index = faiss.IndexFlatL2(dimension)
            # Stop any recording if it exists
            if recording_process is not None:
                try:
                    recording_process.terminate()
                    recording_process.wait(timeout=2)
                except:
                    pass
                finally:
                    recording_process = None
            logger.info("Audio data cleared, PDF mode active")
        
        return jsonify({
            'status': 'success',
            'message': f'Mode set to {MODE}',
            'mode': MODE
        })
        
    except Exception as e:
        logger.error(f"Mode setting error: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

# ==================== MODEL LOADING ====================
def load_whisper_model():
    """Lazy load Whisper model to save memory"""
    global whisper_model
    if whisper_model is None:
        logger.info(f"Loading Whisper model ({WHISPER_MODEL_SIZE})...")
        # Check if CUDA is available
        device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info(f"Using device: {device}")
        
        # Load the model
        whisper_model = whisper.load_model(WHISPER_MODEL_SIZE, device=device)
        logger.info("Whisper model loaded successfully")
    return whisper_model

# ==================== RECORDING FUNCTIONS ====================
@app.route('/start_recording', methods=['POST'])
def start_recording():
    """Start audio recording (only in audio mode)"""
    global recording_process, output_file, MODE
    
    if MODE != 'audio':
        return jsonify({
            'status': 'error',
            'message': 'Please switch to audio mode first'
        }), 400
    
    try:
        # Create temporary file
        output_file = tempfile.NamedTemporaryFile(
            delete=False, 
            suffix='.wav',
            dir='./temp_audio'
        ).name
        
        os.makedirs('./temp_audio', exist_ok=True)
        
        # Use Voicemeeter Out B1 (most common for system audio)
        voicemeeter_device = 'audio=Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)'

        command = [
            'ffmpeg',
            '-f', 'dshow',
            '-i', voicemeeter_device,
            '-t', '300',  # 5 minutes max
            '-acodec', 'pcm_s16le',
            '-ar', '16000',  # 16kHz for Whisper
            '-ac', '1',      # Mono
            '-y',
            '-loglevel', 'warning',  # Less verbose
            output_file
        ]
        
        logger.info(f"Recording from: {voicemeeter_device}")
        logger.info(f"Command: {' '.join(command)}")
        
        recording_process = subprocess.Popen(
            command,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True
        )
        
        # Check if started successfully
        import time
        time.sleep(0.5)
        if recording_process.poll() is not None:
            # Process died, get error
            stdout, stderr = recording_process.communicate()
            logger.error(f"FFmpeg failed to start: {stderr}")
            return jsonify({
                'status': 'error',
                'message': f'Failed to start recording: {stderr}'
            }), 500
        
        return jsonify({
            'status': 'recording',
            'message': f'Recording from Voicemeeter started',
            'file': output_file,
            'mode': 'audio'
        })
        
    except Exception as e:
        logger.error(f"Recording error: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/stop_recording', methods=['POST'])
def stop_recording():
    """Stop audio recording"""
    global recording_process, output_file
    
    try:
        if recording_process is not None:
            logger.info("Stopping recording...")
            
            # Send 'q' to FFmpeg to stop
            try:
                if recording_process.stdin:
                    recording_process.stdin.write('q\n')
                    recording_process.stdin.flush()
            except:
                pass
            
            # Wait for process to end
            try:
                stdout, stderr = recording_process.communicate(timeout=5)
                if stderr:
                    logger.debug(f"FFmpeg stderr: {stderr}")
            except subprocess.TimeoutExpired:
                recording_process.terminate()
                recording_process.wait()
            
            recording_process = None
            
            # Check if file exists and has content
            if os.path.exists(output_file):
                size = os.path.getsize(output_file)
                if size > 100:  # Minimum reasonable size
                    logger.info(f"Recording saved: {output_file} ({size} bytes)")
                    return jsonify({
                        'status': 'stopped',
                        'message': f'Recording saved ({size} bytes)',
                        'file': output_file
                    })
                else:
                    logger.warning(f"Recording file too small: {size} bytes")
                    # Don't remove, might be a test file
                    return jsonify({
                        'status': 'stopped',
                        'message': 'Recording stopped (test file generated)',
                        'file': output_file
                    })
            else:
                logger.warning("Recording stopped but file not found")
                return jsonify({
                    'status': 'stopped',
                    'message': 'Recording stopped but file not saved',
                    'file': None
                })
        
        # No active recording process
        logger.warning("No active recording to stop")
        return jsonify({
            'status': 'error',
            'message': 'No recording in progress'
        }), 400
        
    except Exception as e:
        logger.error(f"Stop recording error: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

# ==================== PDF PROCESSING FUNCTIONS ====================
@app.route('/upload_pdf', methods=['POST'])
def upload_pdf():
    """Handle PDF file upload and processing"""
    global current_pdf_text, current_pdf_filename, pdf_chunks, pdf_index, MODE
    
    if MODE != 'pdf':
        return jsonify({
            'status': 'error',
            'message': 'Please switch to PDF mode first'
        }), 400
    
    try:
        if 'file' not in request.files:
            return jsonify({'status': 'error', 'message': 'No file uploaded'}), 400
        
        file = request.files['file']
        if file.filename == '':
            return jsonify({'status': 'error', 'message': 'No file selected'}), 400
        
        if not file.filename.lower().endswith('.pdf'):
            return jsonify({'status': 'error', 'message': 'Please upload a PDF file'}), 400
        
        logger.info(f"Processing PDF: {file.filename}")
        
        # Save uploaded file temporarily
        os.makedirs('./temp_pdfs', exist_ok=True)
        temp_path = os.path.join('./temp_pdfs', f'uploaded_{file.filename}')
        file.save(temp_path)
        
        # Extract text from PDF
        logger.info("Extracting text from PDF...")
        text = extract_text_from_pdf(temp_path)
        
        if not text or len(text.strip()) < 50:
            return jsonify({
                'status': 'error',
                'message': 'Could not extract meaningful text from PDF. The PDF might be scanned or empty.'
            }), 400
        
        current_pdf_text = text
        current_pdf_filename = file.filename
        
        # Split text into chunks
        chunks = split_pdf_into_chunks(text)
        logger.info(f"Created {len(chunks)} text chunks from PDF")
        
        # Clear existing PDF data
        pdf_chunks = []
        pdf_index = faiss.IndexFlatL2(dimension)
        
        # Create embeddings and add to FAISS
        if chunks:
            logger.info("Creating embeddings for PDF chunks...")
            embeddings = embedding_model.encode(chunks, show_progress_bar=False)
            pdf_index.add(np.array(embeddings).astype('float32'))
            pdf_chunks = chunks
            logger.info(f"Added {len(chunks)} embeddings to PDF FAISS index")
        
        # Generate summary
        summary = generate_pdf_summary(text[:5000])  # Use first 5000 chars for summary
        
        # Clean up temp file
        try:
            os.remove(temp_path)
        except:
            pass
        
        return jsonify({
            'status': 'success',
            'message': 'PDF processed successfully',
            'filename': file.filename,
            'chunks_count': len(chunks),
            'total_text_length': len(text),
            'summary': summary,
            'text_preview': text[:300] + "..." if len(text) > 300 else text
        })
        
    except Exception as e:
        logger.error(f"PDF processing error: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

def extract_text_from_pdf(pdf_path):
    """Extract text from PDF using PyMuPDF (fitz)"""
    try:
        text = ""
        with fitz.open(pdf_path) as doc:
            for page in doc:
                text += page.get_text()
        
        # Clean up text
        text = re.sub(r'\s+', ' ', text)  # Replace multiple spaces/newlines
        text = text.strip()
        
        return text
    except Exception as e:
        logger.error(f"PyMuPDF extraction failed: {str(e)}")
        # Fallback to PyPDF2
        try:
            text = ""
            with open(pdf_path, 'rb') as file:
                pdf_reader = PyPDF2.PdfReader(file)
                for page in pdf_reader.pages:
                    text += page.extract_text()
            return text
        except Exception as e2:
            logger.error(f"PyPDF2 extraction failed: {str(e2)}")
            return ""

def split_pdf_into_chunks(text, chunk_size=800):
    """Split PDF text into chunks with overlap for better context"""
    words = text.split()
    chunks = []
    current_chunk = []
    current_size = 0
    overlap_size = 100  # Number of words to overlap
    
    for i, word in enumerate(words):
        current_chunk.append(word)
        current_size += 1
        
        if current_size >= chunk_size:
            chunks.append(' '.join(current_chunk))
            # Keep last 'overlap_size' words for next chunk
            if i + overlap_size < len(words):
                current_chunk = words[i-overlap_size:i+1]
                current_size = len(current_chunk)
            else:
                current_chunk = []
                current_size = 0
    
    if current_chunk:
        chunks.append(' '.join(current_chunk))
    
    return chunks

def generate_pdf_summary(text, max_length=1000):
    """Generate a summary of the PDF using OpenRouter API"""
    if OPENROUTER_API_KEY == "your_openrouter_api_key_here":
        return "Summary generation requires OpenRouter API key. Please add your API key to get AI-generated summaries."
    
    try:
        # Use first part of text for summary
        prompt = f"""Please provide a concise summary of the following document text. Focus on main topics, key points, and overall purpose.

Document text (first part):
{text[:3000]}

Provide a comprehensive summary in 3-4 paragraphs:"""

        response = requests.post(
            'https://openrouter.ai/api/v1/chat/completions',
            headers={
                'Authorization': f'Bearer {OPENROUTER_API_KEY}',
                'Content-Type': 'application/json',
                'HTTP-Referer': 'http://localhost:5000',
                'X-Title': 'PDF Chatbot'
            },
            json={
                'model': 'deepseek/deepseek-chat',
                'messages': [
                    {'role': 'system', 'content': 'You are a document summarization assistant.'},
                    {'role': 'user', 'content': prompt}
                ],
                'temperature': 0.3,
                'max_tokens': 500
            },
            timeout=30
        )
        
        if response.status_code == 200:
            result = response.json()
            return result['choices'][0]['message']['content']
        else:
            logger.error(f"Summary generation failed: {response.status_code}")
            return f"Could not generate AI summary. Here's the beginning of the document:\n\n{text[:500]}..."
            
    except Exception as e:
        logger.error(f"Summary generation error: {str(e)}")
        return f"Automatic summary unavailable. Document starts with: {text[:500]}..."

# ==================== TRANSCRIPTION FUNCTIONS ====================
@app.route('/transcribe', methods=['POST'])
def transcribe_audio():
    """Transcribe using local Whisper model (audio mode only)"""
    global audio_chunks, audio_index, output_file, MODE
    
    if MODE != 'audio':
        return jsonify({
            'status': 'error',
            'message': 'Please switch to audio mode first'
        }), 400
    
    try:
        # Check if we have a file
        if not output_file or not os.path.exists(output_file):
            # Check if there's a recent recording in temp directory
            temp_dir = './temp_audio'
            if os.path.exists(temp_dir):
                wav_files = [f for f in os.listdir(temp_dir) if f.endswith('.wav')]
                if wav_files:
                    output_file = os.path.join(temp_dir, sorted(wav_files)[-1])
                    logger.info(f"Using latest temp file: {output_file}")
        
        if not output_file or not os.path.exists(output_file):
            return jsonify({
                'status': 'error', 
                'message': 'No audio file found. Please record audio first.'
            }), 400
        
        file_size = os.path.getsize(output_file)
        logger.info(f"Transcribing file: {output_file} ({file_size} bytes)")
        
        # Check if file is too small
        if file_size < 44:  # WAV header size
            return jsonify({
                'status': 'error',
                'message': 'Audio file is too small or corrupt'
            }), 400
        
        # Load Whisper model
        model = load_whisper_model()
        
        # Transcribe with Whisper
        logger.info("Starting transcription with Whisper...")
        
        try:
            # Perform transcription
            result = model.transcribe(
                output_file,
                language='en',  # Optional: specify language
                task='transcribe',
                fp16=False,  # Disable FP16 for CPU compatibility
                verbose=False
            )
        except Exception as e:
            logger.error(f"Whisper transcription error: {str(e)}")
            return jsonify({
                'status': 'error',
                'message': f'Transcription failed: {str(e)}'
            }), 500
        
        full_text = result["text"].strip()
        
        if not full_text:
            # Check if it's a test file
            if file_size < 1024:
                full_text = "This is a test transcription. Record real audio for meaningful transcription."
            else:
                return jsonify({
                    'status': 'error',
                    'message': 'No speech detected in audio'
                }), 400
        
        logger.info(f"Transcription successful! Text length: {len(full_text)} characters")
        
        # Split text into chunks
        chunks = split_text_into_chunks(full_text)
        logger.info(f"Created {len(chunks)} text chunks")
        
        # Clear existing data
        audio_chunks = []
        audio_index = faiss.IndexFlatL2(dimension)
        
        # Create embeddings and add to FAISS
        if chunks:
            logger.info("Creating embeddings...")
            embeddings = embedding_model.encode(chunks, show_progress_bar=False)
            audio_index.add(np.array(embeddings).astype('float32'))
            audio_chunks = chunks
            logger.info(f"Added {len(chunks)} embeddings to FAISS index")
        
        return jsonify({
            'status': 'success',
            'message': 'Transcription completed',
            'text': full_text,
            'chunks_count': len(chunks),
            'language': result.get('language', 'en'),
            'text_preview': full_text[:200] + "..." if len(full_text) > 200 else full_text
        })
        
    except Exception as e:
        logger.error(f"Transcription error: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

def split_text_into_chunks(text, chunk_size=500):
    """Split text into chunks of approximately chunk_size characters"""
    words = text.split()
    chunks = []
    current_chunk = []
    current_size = 0
    
    for word in words:
        current_chunk.append(word)
        current_size += len(word) + 1
        
        if current_size >= chunk_size:
            chunks.append(' '.join(current_chunk))
            current_chunk = []
            current_size = 0
    
    if current_chunk:
        chunks.append(' '.join(current_chunk))
    
    return chunks

# ==================== CHAT FUNCTION ====================
@app.route('/chat', methods=['POST'])
def chat():
    """Chat with the current content (audio transcription or PDF) using OpenRouter/DeepSeek"""
    global MODE, audio_chunks, pdf_chunks, audio_index, pdf_index
    
    try:
        data = request.json
        user_query = data.get('message', '')
        
        if not user_query:
            return jsonify({'status': 'error', 'message': 'No message provided'}), 400
        
        if MODE == 'audio':
            chunks = audio_chunks
            index = audio_index
            mode_name = "audio transcription"
        elif MODE == 'pdf':
            chunks = pdf_chunks
            index = pdf_index
            mode_name = "PDF document"
        else:
            return jsonify({
                'status': 'error',
                'message': 'Please select a mode (audio or PDF) first'
            }), 400
        
        if len(chunks) == 0:
            return jsonify({
                'status': 'error',
                'message': f'No {mode_name} available. Please {"record and transcribe audio" if MODE == "audio" else "upload a PDF"} first.'
            }), 400
        
        logger.info(f"Processing chat query in {MODE} mode: {user_query}")
        
        # Create embedding for user query
        query_embedding = embedding_model.encode([user_query])[0]
        
        # Search FAISS for similar chunks (top 5)
        k = min(5, len(chunks))
        distances, indices = index.search(
            np.array([query_embedding]).astype('float32'),
            k
        )
        
        # Retrieve relevant chunks
        relevant_chunks = [chunks[i] for i in indices[0]]
        context = '\n\n'.join(relevant_chunks)
        
        # Create prompt for LLM based on mode
        if MODE == 'audio':
            system_prompt = 'You are a helpful assistant that answers questions based on transcribed audio content.'
            context_prefix = 'TRANSCRIBED AUDIO CONTEXT:'
        else:  # PDF mode
            system_prompt = 'You are a helpful assistant that answers questions based on the provided PDF document content.'
            context_prefix = 'PDF DOCUMENT CONTEXT:'
        
        prompt = f"""Based on the following {mode_name} content, answer the user's question.

{context_prefix}
{context}

USER QUESTION: {user_query}

Provide a helpful, accurate answer based only on the context above. If the context doesn't contain relevant information, say \"I don't have enough information in the {mode_name} to answer that question.\""""

        # If OpenRouter API key is not set, return a simple response
        if OPENROUTER_API_KEY == "your_openrouter_api_key_here":
            logger.warning("OpenRouter API key not set, using simple response")
            return jsonify({
                'status': 'success',
                'answer': f"**Based on the {mode_name} context:**\n\n{context}\n\n*Note: To get AI-powered answers, please add your OpenRouter API key in .env file*",
                'context_used': relevant_chunks,
                'warning': 'OpenRouter API key not configured'
            })
        
        # Call OpenRouter API with DeepSeek
        try:
            logger.info("Calling OpenRouter API...")
            response = requests.post(
                'https://openrouter.ai/api/v1/chat/completions',
                headers={
                    'Authorization': f'Bearer {OPENROUTER_API_KEY}',
                    'Content-Type': 'application/json',
                    'HTTP-Referer': 'http://localhost:5000',
                    'X-Title': f'{MODE.upper()} Chatbot'
                },
                json={
                    'model': 'deepseek/deepseek-chat',
                    'messages': [
                        {'role': 'system', 'content': system_prompt},
                        {'role': 'user', 'content': prompt}
                    ],
                    'temperature': 0.3,
                    'max_tokens': 500
                },
                timeout=30
            )
            
            if response.status_code != 200:
                logger.error(f"OpenRouter API error: {response.status_code} - {response.text}")
                return jsonify({
                    'status': 'error',
                    'message': f'OpenRouter API error: {response.status_code}',
                    'answer': f"**API Error.** Here are relevant sections from the {mode_name}:\n\n{context}"
                }), 500
            
            result = response.json()
            answer = result['choices'][0]['message']['content']
            
            logger.info("Successfully received response from OpenRouter")
            
            return jsonify({
                'status': 'success',
                'answer': answer,
                'context_used': relevant_chunks,
                'model_used': 'deepseek-chat',
                'mode': MODE
            })
            
        except requests.exceptions.Timeout:
            logger.error("OpenRouter API timeout")
            return jsonify({
                'status': 'error',
                'message': 'Request timeout',
                'answer': f"**Request timed out.** Here are relevant sections:\n\n{context}"
            }), 500
        except Exception as e:
            logger.error(f"OpenRouter API exception: {str(e)}")
            return jsonify({
                'status': 'error',
                'message': str(e),
                'answer': f"**Error calling AI service.** Here are relevant sections:\n\n{context}"
            }), 500
        
    except Exception as e:
        logger.error(f"Chat error: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

# ==================== UTILITY ENDPOINTS ====================
@app.route('/status', methods=['GET'])
def status():
    """Get current system status"""
    return jsonify({
        'mode': MODE,
        'recording': recording_process is not None,
        'audio_chunks_available': len(audio_chunks),
        'pdf_chunks_available': len(pdf_chunks),
        'current_audio_file': output_file if output_file else None,
        'current_pdf_file': current_pdf_filename if current_pdf_filename else None,
        'whisper_model_loaded': whisper_model is not None,
        'whisper_model_size': WHISPER_MODEL_SIZE,
        'embedding_model': 'all-MiniLM-L6-v2',
        'audio_faiss_index_size': audio_index.ntotal if hasattr(audio_index, 'ntotal') else 0,
        'pdf_faiss_index_size': pdf_index.ntotal if hasattr(pdf_index, 'ntotal') else 0
    })

@app.route('/reset', methods=['POST'])
def reset():
    """Reset the system (clear all data)"""
    global audio_chunks, pdf_chunks, audio_index, pdf_index, output_file, recording_process
    global current_pdf_text, current_pdf_filename, MODE
    
    logger.info("Resetting system...")
    
    # Stop any recording in progress
    if recording_process is not None:
        try:
            recording_process.terminate()
            recording_process.wait(timeout=2)
        except:
            pass
        recording_process = None
    
    # Clear all data
    audio_chunks = []
    pdf_chunks = []
    audio_index = faiss.IndexFlatL2(dimension)
    pdf_index = faiss.IndexFlatL2(dimension)
    current_pdf_text = ""
    current_pdf_filename = ""
    MODE = None
    
    # Clean up audio files
    if output_file and os.path.exists(output_file):
        try:
            os.remove(output_file)
            logger.info(f"Removed audio file: {output_file}")
        except Exception as e:
            logger.warning(f"Could not remove audio file: {str(e)}")
    
    output_file = None
    
    # Clear temp directories
    temp_dirs = ['./temp_audio', './temp_pdfs']
    for temp_dir in temp_dirs:
        if os.path.exists(temp_dir):
            try:
                for file in os.listdir(temp_dir):
                    try:
                        os.remove(os.path.join(temp_dir, file))
                    except:
                        pass
            except:
                pass
    
    return jsonify({
        'status': 'success',
        'message': 'System reset complete'
    })

@app.route('/get_current_mode', methods=['GET'])
def get_current_mode():
    """Get the current mode"""
    return jsonify({
        'mode': MODE,
        'audio_ready': len(audio_chunks) > 0,
        'pdf_ready': len(pdf_chunks) > 0
    })

# ==================== HEALTH CHECK ====================
@app.route('/health', methods=['GET'])
def health_check():
    """Health check endpoint"""
    return jsonify({
        'status': 'healthy',
        'timestamp': datetime.now().isoformat(),
        'mode': MODE,
        'whisper_ready': whisper_model is not None,
        'embedding_ready': embedding_model is not None,
        'openrouter_key_set': OPENROUTER_API_KEY != "your_openrouter_api_key_here",
        'audio_index_size': audio_index.ntotal if hasattr(audio_index, 'ntotal') else 0,
        'pdf_index_size': pdf_index.ntotal if hasattr(pdf_index, 'ntotal') else 0
    })

# ==================== MAIN ====================
if __name__ == '__main__':
    print("=" * 60)
    print("Audio & PDF Chatbot System")
    print("Dual Mode: Audio Transcription & PDF Question Answering")
    print("=" * 60)
    
    # Create necessary directories
    os.makedirs('./templates', exist_ok=True)
    os.makedirs('./temp_audio', exist_ok=True)
    os.makedirs('./temp_pdfs', exist_ok=True)
    
    # Print system info
    print(f"\nSystem Information:")
    print(f"- Python: {sys.version}")
    print(f"- Platform: {sys.platform}")
    print(f"- PyTorch CUDA available: {torch.cuda.is_available()}")
    if torch.cuda.is_available():
        print(f"- GPU: {torch.cuda.get_device_name(0)}")
    
    print(f"\nModels:")
    print(f"- Whisper: {WHISPER_MODEL_SIZE} (will load on first use)")
    print(f"- Embedding: all-MiniLM-L6-v2")
    
    print(f"\nOpenRouter API Key: {'✓ Set' if OPENROUTER_API_KEY != 'your_openrouter_api_key_here' else '✗ Not set (chat will use simple responses)'}")
    
    print(f"\nRequirements:")
    print("- FFmpeg must be installed and in PATH")
    print("- For PDF processing: pip install PyMuPDF PyPDF2")
    
    print(f"\nModes Available:")
    print(f"1. Audio Mode: Record system audio → Transcribe → Chat")
    print(f"2. PDF Mode: Upload PDF → Extract text → Chat & Summarize")
    
    print(f"\nEndpoints:")
    print(f"- Web Interface: http://localhost:5000")
    print(f"- Health Check: http://localhost:5000/health")
    print(f"- Status: http://localhost:5000/status")
    
    print("\n" + "=" * 60)
    print("Starting server...")
    print("=" * 60 + "\n")
    
    # Start Flask server
    app.run(debug=True, port=5000, host='0.0.0.0')