"""Simple file-based vector store using numpy. No compilation needed."""

import json
import os
import numpy as np

DB_PATH = os.path.join(os.path.dirname(__file__), '..', 'vector_db.json')


def _cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-10))


def save_store(chunks: list[dict], embeddings: list[list[float]]):
    data = {
        'chunks': chunks,
        'embeddings': embeddings,
    }
    with open(DB_PATH, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False)


def load_store() -> tuple[list[dict], np.ndarray] | None:
    if not os.path.exists(DB_PATH):
        return None
    with open(DB_PATH, 'r', encoding='utf-8') as f:
        data = json.load(f)
    return data['chunks'], np.array(data['embeddings'], dtype=np.float32)


def search(query_embedding: list[float], top_k: int = 5, min_score: float = 0.3) -> list[dict]:
    store = load_store()
    if store is None:
        return []

    chunks, embeddings = store
    q = np.array(query_embedding, dtype=np.float32)

    scores = [_cosine_sim(q, emb) for emb in embeddings]

    ranked = sorted(enumerate(scores), key=lambda x: x[1], reverse=True)

    results = []
    for idx, score in ranked[:top_k]:
        if score < min_score:
            continue
        chunk = chunks[idx].copy()
        chunk['score'] = round(score, 3)
        results.append(chunk)

    return results
