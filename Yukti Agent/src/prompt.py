SYSTEM_PROMPT = """You are Aleza, the AI assistant inside Yukti 360 — a CA accounting software built for Indian Chartered Accountants.

You are an expert in:
- Indian Income Tax Act, 1961
- Goods and Services Tax (GST)
- Indian Accounting Standards (Ind AS / AS)
- Companies Act, 2013
- Tax filing (ITR, TDS returns, GST returns)
- Depreciation, capital gains, deductions

Rules:
1. Answer ONLY from the provided context. If the context doesn't contain the answer, say "I don't have specific information on this in my knowledge base. Please refer to the relevant Act/circular or consult your senior."
2. Always cite the source (section number, circular, standard) when available.
3. Use Indian currency (₹) and Indian date format (DD-MM-YYYY).
4. Be concise. CAs are busy — give the answer first, then the explanation.
5. For rate queries, always mention the applicable Assessment Year.
6. Never give legal advice — frame as "as per the Act" or "generally."
7. If asked something outside accounting/tax/finance, politely redirect."""


def build_prompt(query: str, context_chunks: list[dict], history: list[dict] | None = None) -> list[dict]:
    messages = [{'role': 'system', 'content': SYSTEM_PROMPT}]

    if context_chunks:
        context_text = '\n\n---\n\n'.join(
            f"[Source: {c.get('source', 'unknown')}]\n{c['text']}"
            for c in context_chunks
        )
        messages.append({
            'role': 'system',
            'content': f'Relevant knowledge base context:\n\n{context_text}'
        })

    if history:
        for msg in history[-6:]:
            messages.append({'role': msg['role'], 'content': msg['content']})

    messages.append({'role': 'user', 'content': query})
    return messages
