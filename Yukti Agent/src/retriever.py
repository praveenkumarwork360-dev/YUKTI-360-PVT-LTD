"""Searches vector store for relevant knowledge chunks given a user query."""

from sentence_transformers import SentenceTransformer
from config import EMBEDDING_MODEL, TOP_K, MIN_RELEVANCE_SCORE
from vectorstore import search

_embedder: SentenceTransformer | None = None


def _get_embedder() -> SentenceTransformer:
    global _embedder
    if _embedder is None:
        _embedder = SentenceTransformer(EMBEDDING_MODEL)
    return _embedder


def retrieve(query: str, top_k: int = TOP_K) -> list[dict]:
    embedder = _get_embedder()
    query_embedding = embedder.encode([query])[0].tolist()
    return search(query_embedding, top_k=top_k, min_score=MIN_RELEVANCE_SCORE)
