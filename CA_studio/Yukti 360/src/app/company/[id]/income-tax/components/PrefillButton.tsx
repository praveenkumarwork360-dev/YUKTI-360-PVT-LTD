import { useState } from 'react';
import { mapBooksToItr, type ItrMapperInput } from '@/lib/accounting/itrMapper';
import { writeState } from '../lib/itrBridge';
import type { ItrKey } from '../lib/itrForms';

interface PrefillButtonProps {
  form: ItrKey;
  companyId: string;
  year: number;
  frame: HTMLIFrameElement | null;
}

export function PrefillButton({ form, companyId, year, frame }: PrefillButtonProps) {
  const [status, setStatus] = useState<'idle' | 'filling' | 'done' | 'error'>('idle');
  const [count, setCount] = useState(0);

  const fill = () => {
    setStatus('filling');
    try {
      const input: ItrMapperInput = { companyId, year };
      const data = mapBooksToItr(form, input);
      if (!data) {
        setStatus('error');
        return;
      }
      const n = writeState(frame, JSON.stringify(data));
      setCount(n);
      setStatus('done');
    } catch {
      setStatus('error');
    }
  };

  if (status === 'done') {
    return (
      <span className="text-xs text-green-600">
        Filled {count} section{count !== 1 ? 's' : ''} from books
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span className="text-xs text-red-600">
        Could not map books to {form.toUpperCase()}
      </span>
    );
  }

  return (
    <button
      onClick={fill}
      disabled={status === 'filling'}
      className="text-xs px-3 py-1 rounded border border-primary text-primary hover:bg-primary/5 disabled:opacity-50 transition-colors"
    >
      {status === 'filling' ? 'Filling…' : 'Auto-fill from books'}
    </button>
  );
}
