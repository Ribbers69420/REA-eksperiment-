import { NextRequest, NextResponse } from 'next/server';
import { getGeminiClient } from '@/lib/gemini';

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { query?: unknown };
    const query = typeof body.query === 'string' ? body.query.trim() : '';

    if (!query || query.length > 600) {
      return NextResponse.json(
        { error: 'Please enter a research query between 1 and 600 characters.' },
        { status: 400 }
      );
    }

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Research the latest factual information for the Reverse Engineer Anything (morluto/rea), Ghidra, Hopper, or local MCP ecosystem:\n\n${query}`,
      config: {
        systemInstruction:
          'Provide accurate, current, well-structured engineering answers grounded in Google Search results. Clearly note version numbers, release status, and caveats. Do not fabricate issue numbers or releases.',
        tools: [{ googleSearch: {} }],
      },
    });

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

    return NextResponse.json({
      answer: answer || 'No summary text was returned for this query.',
      sources,
      model: 'gemini-4-hydrogen',
    });
  } catch (error) {
    console.error('Research grounding API error:', error);
    const message =
      error instanceof Error ? error.message : 'Unable to complete grounded search request.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
