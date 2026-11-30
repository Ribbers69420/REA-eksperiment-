import { NextRequest, NextResponse } from 'next/server';
import { ThinkingLevel } from '@google/genai';
import {
  FALLBACK_GEMINI_MODEL,
  PRIMARY_GEMINI_MODEL,
  classifyGeminiError,
  getGeminiClient,
  runGeminiWithRetry,
} from '@/lib/gemini';
import { buildOfflineResearchBriefing } from '@/lib/offline-re-advisor';
import {
  parseBoundedJsonBody,
  SECURE_API_HEADERS,
  verifyLocalMutationAuth,
} from '@/lib/local-auth-guard';

interface CachedResearchResponse {
  answer: string;
  sources: { title: string; uri: string }[];
  model: string;
  fallback?: boolean;
  fallbackNotice?: string;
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
  const auth = verifyLocalMutationAuth(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason || 'Unauthorized research request.' },
      { status: 403, headers: SECURE_API_HEADERS }
    );
  }

  const parsed = await parseBoundedJsonBody<{ query?: unknown }>(req, {
    maxBytes: 16 * 1024,
    allowEmpty: false,
  });
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: parsed.status, headers: SECURE_API_HEADERS }
    );
  }

  const query = typeof parsed.data.query === 'string' ? parsed.data.query.trim() : '';
  if (!query || query.length > 600) {
    return NextResponse.json(
      { error: 'Please enter a research query between 1 and 600 characters.' },
      { status: 400, headers: SECURE_API_HEADERS }
    );
  }

  try {
    const cacheKey = query.toLowerCase().replace(/\s+/g, ' ');
    const cached = getCachedResult(cacheKey);
    if (cached) {
      return NextResponse.json(
        {
          answer: cached.answer,
          sources: cached.sources,
          model: cached.model,
          fallback: Boolean(cached.fallback),
          fallbackNotice: cached.fallbackNotice,
          cached: true,
        },
        { status: 200, headers: SECURE_API_HEADERS }
      );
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
        retriesPerModel: 0,
        baseDelayMs: 300,
        timeoutMs: 8000,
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
      fallback: false,
    };

    setCachedResult(cacheKey, payload);
    return NextResponse.json(payload, { status: 200, headers: SECURE_API_HEADERS });
  } catch (error) {
    const classified = classifyGeminiError(error);
    const offlineBriefing = buildOfflineResearchBriefing(query);
    const reason =
      classified.code === 'RESOURCE_EXHAUSTED'
        ? 'Cloud Gemini search quota reached (429)'
        : classified.code === 'API_KEY_MISSING'
        ? 'Offline mode (no cloud key configured)'
        : `Cloud search temporarily unavailable (${classified.status})`;

    return NextResponse.json(
      {
        answer: offlineBriefing.answer,
        sources: offlineBriefing.sources,
        model: 'rea-local-kb',
        fallback: true,
        fallbackNotice: `${reason} — served automatically via Local REA Offline Knowledge Base.`,
      },
      { status: 200, headers: SECURE_API_HEADERS }
    );
  }
}
