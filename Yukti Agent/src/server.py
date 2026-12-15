"""FastAPI server — the brain behind Yukti 360's robot assistant."""

import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from groq import Groq

from config import GROQ_API_KEY, GROQ_MODEL, SERVER_HOST, SERVER_PORT, CHROMA_DIR
from retriever import retrieve
from prompt import build_prompt

app = FastAPI(title='Yukti Agent')

app.add_middleware(
    CORSMiddleware,
    allow_origins=['*'],
    allow_methods=['*'],
    allow_headers=['*'],
)

groq_client = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None


class ChatRequest(BaseModel):
    query: str
    company_id: str = ''
    history: list[dict] = []


class ChatResponse(BaseModel):
    answer: str
    sources: list[dict]
    model: str


@app.get('/api/health')
def health():
    has_db = os.path.exists(CHROMA_DIR) and any(
        f.endswith('.sqlite3') for f in os.listdir(CHROMA_DIR)
    ) if os.path.exists(CHROMA_DIR) else False
    return {
        'status': 'ok',
        'model': GROQ_MODEL,
        'groq_configured': bool(GROQ_API_KEY),
        'knowledge_indexed': has_db,
    }


@app.post('/api/chat', response_model=ChatResponse)
def chat(req: ChatRequest):
    if not groq_client:
        return ChatResponse(
            answer='Groq API key not configured. Add GROQ_API_KEY to .env file.',
            sources=[],
            model='none',
        )

    chunks = retrieve(req.query)
    messages = build_prompt(req.query, chunks, req.history)

    response = groq_client.chat.completions.create(
        model=GROQ_MODEL,
        messages=messages,
        temperature=0.3,
        max_tokens=1024,
    )

    answer = response.choices[0].message.content or ''
    sources = [{'source': c['source'], 'score': c['score']} for c in chunks]

    return ChatResponse(answer=answer, sources=sources, model=GROQ_MODEL)


@app.post('/api/chat/stream')
def chat_stream(req: ChatRequest):
    if not groq_client:
        def error_gen():
            yield 'data: Groq API key not configured.\n\n'
        return StreamingResponse(error_gen(), media_type='text/event-stream')

    chunks = retrieve(req.query)
    messages = build_prompt(req.query, chunks, req.history)

    def generate():
        stream = groq_client.chat.completions.create(
            model=GROQ_MODEL,
            messages=messages,
            temperature=0.3,
            max_tokens=1024,
            stream=True,
        )
        for chunk in stream:
            delta = chunk.choices[0].delta.content
            if delta:
                yield f'data: {delta}\n\n'
        yield 'data: [DONE]\n\n'

    return StreamingResponse(generate(), media_type='text/event-stream')


if __name__ == '__main__':
    import uvicorn
    uvicorn.run('server:app', host=SERVER_HOST, port=SERVER_PORT, reload=True)
