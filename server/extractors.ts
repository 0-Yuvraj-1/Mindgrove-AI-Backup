import { assertSafeExternalUrl } from './security.ts';

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&nbsp;/g, ' ');
}

async function fetchTextWithLimit(url: URL): Promise<{ html: string; finalUrl: string }> {
  const response = await fetch(url.toString(), {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(12000),
  });

  if (response.url) {
    await assertSafeExternalUrl(response.url);
  }

  if (!response.ok) {
    throw new Error(`Website returned HTTP ${response.status} (${response.statusText || 'Error'}).`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (
    contentType &&
    !contentType.includes('text/') &&
    !contentType.includes('html') &&
    !contentType.includes('xml') &&
    !contentType.includes('json')
  ) {
    throw new Error(`Unsupported web content type "${contentType}". Upload files directly instead.`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > MAX_RESPONSE_BYTES) {
    return {
      html: buffer.subarray(0, MAX_RESPONSE_BYTES).toString('utf8'),
      finalUrl: response.url || url.toString(),
    };
  }
  return {
    html: buffer.toString('utf8'),
    finalUrl: response.url || url.toString(),
  };
}

export async function extractWebpageContent(rawUrl: string): Promise<{
  title: string;
  text: string;
  finalUrl: string;
}> {
  const safeUrl = await assertSafeExternalUrl(rawUrl);
  const { html, finalUrl } = await fetchTextWithLimit(safeUrl);

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : safeUrl.hostname;

  const cleaned = decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<(br|p|div|li|h[1-6]|tr|section|article)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (cleaned.length < 40) {
    throw new Error(
      'Could not extract readable text from this page (it may require JavaScript rendering or login).'
    );
  }

  return {
    title,
    text: cleaned.slice(0, 28000),
    finalUrl,
  };
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (u.pathname === '/watch') {
        const v = u.searchParams.get('v');
        return v && /^[a-zA-Z0-9_-]{6,20}$/.test(v) ? v : null;
      }
      const parts = u.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return /^[a-zA-Z0-9_-]{6,20}$/.test(parts[1]) ? parts[1] : null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function extractYouTubeTranscript(rawUrl: string): Promise<{
  title: string;
  videoId: string;
  transcript: string;
  watchUrl: string;
}> {
  const safeUrl = await assertSafeExternalUrl(rawUrl);
  const videoId = extractYouTubeVideoId(safeUrl.toString());
  if (!videoId) {
    throw new Error('Please provide a valid YouTube video URL (youtube.com/watch?v=... or youtu.be/...).');
  }

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const { html } = await fetchTextWithLimit(new URL(watchUrl));

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/\s*-\s*YouTube\s*$/i, '').trim())
    : `YouTube Video (${videoId})`;

  const marker = 'ytInitialPlayerResponse = ';
  const markerIndex = html.indexOf(marker);
  if (markerIndex === -1) {
    throw new Error(
      `YouTube video "${rawTitle}" could not be parsed for captions (transcript access may be restricted by YouTube).`
    );
  }

  let braceDepth = 0;
  let startIdx = -1;
  let endIdx = -1;
  let inString = false;
  let escaped = false;

  for (let i = markerIndex + marker.length; i < html.length; i++) {
    const ch = html[i];
    if (startIdx === -1) {
      if (ch === '{') {
        startIdx = i;
        braceDepth = 1;
      }
      continue;
    }
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      braceDepth++;
    } else if (ch === '}') {
      braceDepth--;
      if (braceDepth === 0) {
        endIdx = i + 1;
        break;
      }
    }
  }

  if (startIdx === -1 || endIdx === -1) {
    throw new Error(`Could not locate player metadata for YouTube video "${rawTitle}".`);
  }

  let playerData: {
    captions?: {
      playerCaptionsTracklistRenderer?: {
        captionTracks?: Array<{ baseUrl?: string; languageCode?: string; kind?: string }>;
      };
    };
    videoDetails?: { title?: string; shortDescription?: string; author?: string };
  };

  try {
    playerData = JSON.parse(html.slice(startIdx, endIdx));
  } catch {
    throw new Error(`Could not decode YouTube metadata for "${rawTitle}".`);
  }

  const title = playerData.videoDetails?.title || rawTitle;
  const tracks = playerData.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];

  if (!tracks.length) {
    throw new Error(
      `No captions or transcript tracks are available on YouTube for "${title}". Mindgrove only ingests real transcripts when captions exist.`
    );
  }

  const preferred =
    tracks.find((t) => t.languageCode?.startsWith('en') && t.kind !== 'asr') ||
    tracks.find((t) => t.languageCode?.startsWith('en')) ||
    tracks[0];

  if (!preferred?.baseUrl) {
    throw new Error(`No downloadable caption URL was found for "${title}".`);
  }

  const captionUrl = new URL(preferred.baseUrl);
  captionUrl.searchParams.set('fmt', 'json3');
  await assertSafeExternalUrl(captionUrl.toString());

  const captionRes = await fetch(captionUrl.toString(), {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(10000),
  });

  if (!captionRes.ok) {
    throw new Error(
      `YouTube denied access to the caption track for "${title}" (HTTP ${captionRes.status}).`
    );
  }

  const captionBody = await captionRes.text();
  let transcript = '';

  try {
    const json = JSON.parse(captionBody) as {
      events?: Array<{ segs?: Array<{ utf8?: string }> }>;
    };
    transcript = (json.events || [])
      .flatMap((ev) => (ev.segs || []).map((s) => s.utf8 || ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  } catch {
    transcript = decodeHtmlEntities(captionBody.replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
  }

  if (transcript.length < 20) {
    throw new Error(`The caption track for "${title}" was empty or unavailable.`);
  }

  const authorLine = playerData.videoDetails?.author ? `Channel: ${playerData.videoDetails.author}\n` : '';
  return {
    title,
    videoId,
    transcript: `${authorLine}${transcript}`.slice(0, 28000),
    watchUrl,
  };
}
