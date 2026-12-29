import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';

export interface HumanVerificationPayload {
  _hp: string;
  _formStartedAt: number;
  _challengeToken: string;
  _challengeAnswer: string;
}

interface HumanVerificationFieldProps {
  resetKey?: number;
  onChange: (payload: HumanVerificationPayload) => void;
}

const FALLBACK_BACKEND_ORIGIN = 'https://ais-pre-msgxrh5i2ex3ckban2mi3o-596832212.asia-southeast1.run.app';

export const HumanVerificationField: React.FC<HumanVerificationFieldProps> = ({
  resetKey = 0,
  onChange
}) => {
  const [question, setQuestion] = useState<string>('');
  const [token, setToken] = useState<string>('');
  const [answer, setAnswer] = useState<string>('');
  const [honeypot, setHoneypot] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const startedAtRef = useRef<number>(Date.now());

  const fetchChallenge = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAnswer('');
    startedAtRef.current = Date.now();

    const tryUrl = async (url: string) => {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) return null;
      const text = await r.text();
      if (!text || text.trim().startsWith('<')) return null;
      return JSON.parse(text);
    };

    try {
      let data = await tryUrl('/api/human-challenge').catch(() => null);
      if (!data?.challengeToken && typeof window !== 'undefined' && window.location.origin !== FALLBACK_BACKEND_ORIGIN) {
        data = await tryUrl(`${FALLBACK_BACKEND_ORIGIN}/api/human-challenge`).catch(() => null);
      }
      if (data?.challengeToken && data?.question) {
        setToken(String(data.challengeToken));
        setQuestion(String(data.question));
      } else {
        setError('Could not load verification. Tap refresh to retry.');
      }
    } catch {
      setError('Could not load verification. Tap refresh to retry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchChallenge();
  }, [fetchChallenge, resetKey]);

  useEffect(() => {
    onChange({
      _hp: honeypot,
      _formStartedAt: startedAtRef.current,
      _challengeToken: token,
      _challengeAnswer: answer.trim()
    });
  }, [honeypot, token, answer, onChange]);

  return (
    <div className="space-y-1.5">
      {/* Off-screen honeypot field: real users never see or fill this */}
      <div
        aria-hidden="true"
        className="absolute -left-[9999px] top-auto w-px h-px overflow-hidden opacity-0 pointer-events-none"
      >
        <label htmlFor="tba-website-url">Leave this field empty</label>
        <input
          id="tba-website-url"
          name="website_url"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
        />
      </div>

      <div className="p-3 rounded-xl bg-black/45 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-red-950/60 border border-red-600/35 text-[#e61e2b] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] font-mono text-neutral-300 leading-tight">
              Human Verification <span className="text-[#e61e2b]">*</span>
            </div>
            <div className="text-xs font-mono text-white font-semibold mt-0.5">
              {loading ? 'Loading check...' : error ? 'Unavailable' : `${question} = ?`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9-]*"
            required
            aria-label="Human verification answer"
            placeholder="Answer"
            value={answer}
            onChange={(e) => setAnswer(e.target.value.replace(/[^\d-]/g, '').slice(0, 3))}
            className="w-24 px-3 py-2 rounded-lg bg-neutral-950 border border-white/15 focus:border-[#e61e2b] focus:ring-1 focus:ring-[#e61e2b]/40 focus:outline-none text-xs font-mono text-white text-center"
          />
          <button
            type="button"
            onClick={fetchChallenge}
            disabled={loading}
            title="New verification question"
            aria-label="Refresh verification question"
            className="p-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <p className="text-[11px] font-mono text-amber-300 px-1">{error}</p>
      )}
    </div>
  );
};
