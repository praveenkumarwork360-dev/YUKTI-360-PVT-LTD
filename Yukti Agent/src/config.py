import os
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), '..', '.env'))

GROQ_API_KEY = os.getenv('GROQ_API_KEY', '')
GROQ_MODEL = 'llama-3.1-8b-instant'
EMBEDDING_MODEL = 'all-MiniLM-L6-v2'

KNOWLEDGE_DIR = os.path.join(os.path.dirname(__file__), '..', 'knowledge')

CHUNK_SIZE = 500
CHUNK_OVERLAP = 50
TOP_K = 5
MIN_RELEVANCE_SCORE = 0.3

SERVER_HOST = '0.0.0.0'
SERVER_PORT = 8000
