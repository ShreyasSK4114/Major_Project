# 🎧📄 Audio & PDF AI Chatbot

A dual-mode AI chatbot that allows users to:
- 🎤 Record system audio and transcribe it using OpenAI Whisper
- 📄 Upload PDF documents and ask questions about their content
- 💬 Chat intelligently using semantic search with FAISS and Sentence Transformers

The application is built using **Flask** and runs locally with a **Python 3.10 Conda environment**.

---

## 🚀 Features

### 🔊 Audio Mode
- Records system audio using FFmpeg
- Transcribes speech using Whisper (local model)
- Splits transcription into chunks
- Uses FAISS + embeddings for semantic search
- Chat over transcribed audio

### 📄 PDF Mode
- Upload PDF files
- Extract text using PyMuPDF (fallback: PyPDF2)
- Chunk and embed document text
- Generate summaries
- Ask contextual questions from the PDF

---

## 🧠 Tech Stack

- **Backend**: Flask, Flask-CORS  
- **Speech-to-Text**: OpenAI Whisper  
- **Embeddings**: Sentence-Transformers (MiniLM)  
- **Vector Search**: FAISS  
- **PDF Processing**: PyMuPDF, PyPDF2  
- **AI Chat**: OpenRouter (DeepSeek model)  
- **Environment**: Conda (Python 3.10)

---

## 📁 Project Structure

Major_Project
│── app.py
│── .env
│── venv\ # Conda environment
│── templates
|── static 
│── temp_audio
│── temp_pdfs\


---

## ⚙️ Setup Instructions

### 1️⃣ Create Conda Environment
```bash
conda create --prefix ./venv python=3.10 -y
conda activate ./venv

2️⃣ Install Core Dependencies (Conda)
conda install -c conda-forge numpy=1.24.4 faiss-cpu pytorch cpuonly ffmpeg mkl mkl-service -y

3️⃣ Install Python Packages (Pip)
pip install flask flask-cors sentence-transformers openai-whisper PyMuPDF PyPDF2 python-dotenv requests huggingface-hub==0.14.1

🔑 Environment Variables

Create a .env file:

OPENROUTER_API_KEY=your_api_key_here

▶️ Run the Application
python app.py


Open in browser:

http://localhost:5000

http://localhost:5000/health
