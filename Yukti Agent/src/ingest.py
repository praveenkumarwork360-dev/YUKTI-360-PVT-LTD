"""Reads documents from knowledge/ folder, chunks them, embeds, stores in vector_db.json."""

import os
import sys
from sentence_transformers import SentenceTransformer

from config import KNOWLEDGE_DIR, EMBEDDING_MODEL, CHUNK_SIZE, CHUNK_OVERLAP
from vectorstore import save_store


def read_text_file(path: str) -> str:
    with open(path, 'r', encoding='utf-8', errors='ignore') as f:
        return f.read()


def read_pdf_file(path: str) -> str:
    from PyPDF2 import PdfReader
    reader = PdfReader(path)
    text = []
    for page in reader.pages:
        t = page.extract_text()
        if t:
            text.append(t)
    return '\n'.join(text)


def read_file(path: str) -> str:
    ext = os.path.splitext(path)[1].lower()
    if ext == '.pdf':
        return read_pdf_file(path)
    if ext in ('.txt', '.md', '.csv'):
        return read_text_file(path)
    return ''


def chunk_text(text: str, chunk_size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP) -> list[str]:
    words = text.split()
    chunks = []
    start = 0
    while start < len(words):
        end = start + chunk_size
        chunk = ' '.join(words[start:end])
        if chunk.strip():
            chunks.append(chunk)
        start = end - overlap
    return chunks


def ingest():
    if not os.path.exists(KNOWLEDGE_DIR):
        print(f'Knowledge directory not found: {KNOWLEDGE_DIR}')
        sys.exit(1)

    print(f'Loading embedding model: {EMBEDDING_MODEL}...')
    embedder = SentenceTransformer(EMBEDDING_MODEL)

    all_chunks = []
    doc_count = 0

    for root, _dirs, files in os.walk(KNOWLEDGE_DIR):
        for fname in files:
            fpath = os.path.join(root, fname)
            text = read_file(fpath)
            if not text.strip():
                continue

            doc_count += 1
            rel_path = os.path.relpath(fpath, KNOWLEDGE_DIR)
            topic = os.path.dirname(rel_path) or 'general'
            chunks = chunk_text(text)

            print(f'  [{doc_count}] {rel_path} -> {len(chunks)} chunks')

            for i, chunk in enumerate(chunks):
                all_chunks.append({
                    'text': chunk,
                    'source': rel_path,
                    'topic': topic,
                    'chunk_index': i,
                })

    if not all_chunks:
        print('No documents found. Add PDFs/TXT/MD files to knowledge/ folder.')
        sys.exit(1)

    print(f'\nEmbedding {len(all_chunks)} chunks...')
    texts = [c['text'] for c in all_chunks]
    embeddings = embedder.encode(texts, show_progress_bar=True, batch_size=32)

    save_store(all_chunks, embeddings.tolist())

    print(f'\nDone! Indexed {len(all_chunks)} chunks from {doc_count} documents.')


if __name__ == '__main__':
    ingest()
