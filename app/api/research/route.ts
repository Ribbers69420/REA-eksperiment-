import { NextRequest, NextResponse } from 'next/server';
import { ThinkingLevel } from '@google/genai';
import {
  FALLBACK_GEMINI_MODEL,
  PRIMARY_GEMINI_MODEL,
  classifyGeminiError,
  getGeminiClient,
  runGeminiWithRetry,
} from '@/lib/gemini';

interface CachedResearchResponse {
  answer: string;
  sources: { title: string; uri: string }[];
  model: string;
  expiresAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 50;
const researchCache = new Map<string, CachedResearchResponse>();

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getCachedResult(key: string): CachedResearchResponse | null {
  const entry = researchCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    researchCache.delete(key);
    return null;
  }
  return entry;
}

function setCachedResult(key: string, value: Omit<CachedResearchResponse, 'expiresAt'>): void {
  if (researchCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = researchCache.keys().next().value;
    if (oldestKey) researchCache.delete(oldestKey);
  }
  researchCache.set(key, {
    ...value,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { query?: unknown };
    const query = typeof body.query === 'string' ? body.query.trim() : '';

    if (!query || query.length > 600) {
      return NextResponse.json(
        { error: 'Please enter a research query between 1 and 600 characters.' },
        { status: 400 }
      );
    }

    const cacheKey = query.toLowerCase().replace(/\s+/g, ' ');
    const cached = getCachedResult(cacheKey);
    if (cached) {
      return NextResponse.json({
        answer: cached.answer,
        sources: cached.sources,
        model: cached.model,
        cached: true,
      });
    }

    const ai = getGeminiClient();
    const { result: response, model } = await runGeminiWithRetry(
      (activeModel) =>
        ai.models.generateContent({
          model: activeModel,
          contents: `Research the latest factual information for the Reverse Engineer Anything (morluto/rea), Ghidra, Hopper, or local MCP ecosystem:\n\n${query}`,
          config: {
            systemInstruction:
              'Provide accurate, current, concise engineering answers grounded in Google Search results. Clearly note version numbers, release status, and caveats. Do not fabricate issue numbers or releases.',
            tools: [{ googleSearch: {} }],
            ...(activeModel === PRIMARY_GEMINI_MODEL
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
          },
        }),
      {
        primaryModel: PRIMARY_GEMINI_MODEL,
        fallbackModel: FALLBACK_GEMINI_MODEL,
        retriesPerModel: 1,
        baseDelayMs: 700,
      }
    );

    const answer = response.text?.trim() || '';
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const seen = new Set<string>();
    const sources: { title: string; uri: string }[] = [];

    for (const chunk of chunks) {
      const uri = chunk?.web?.uri;
      const title = chunk?.web?.title;
      if (typeof uri === 'string' && isSafeHttpUrl(uri) && !seen.has(uri)) {
        seen.add(uri);
        sources.push({
          title: typeof title === 'string' && title.trim() ? title.trim() : uri,
          uri,
        });
      }
    }

    const payload = {
      answer: answer || 'No summary text was returned for this query.',
      sources,
      model,
    };

    setCachedResult(cacheKey, payload);
    return NextResponse.json(payload);
  } catch (error) {
    const classified = classifyGeminiError(error);
    if (classified.status === 429 || classified.status === 503) {
      console.warn(`Research grounding API ${classified.code} (${classified.status})`);
    } else {
      console.error(`Research grounding API error (${classified.code}):`, classified.message);
    }
    return NextResponse.json(
      {
        error: classified.message,
        code: classified.code,
        retryable: classified.retryable,
      },
      { status: classified.status }
    );
  }
}
