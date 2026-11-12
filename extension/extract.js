// Functions injected into the page by popup.js. Each runs only after the student
// clicks, and must be self-contained because it is serialised into the tab.

// Runs in the page's own world, because the player data lives there. Tries the
// caption track first, then the transcript panel, which opens the panel on the
// student's page. Null means use the paste box.
export async function readYouTube() {
  const clean = parts => parts.map(p => p.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const fromTrack = async () => {
    // The player's response stays current across YouTube's in-page navigation;
    // ytInitialPlayerResponse only describes the first video loaded.
    const player = document.querySelector('#movie_player')?.getPlayerResponse?.() ?? window.ytInitialPlayerResponse;
    const tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
    const track = tracks.find(t => t.languageCode?.startsWith('en') && t.kind !== 'asr')
      ?? tracks.find(t => t.languageCode?.startsWith('en')) ?? tracks[0];
    if (!track) return '';
    try {
      const res = await fetch(`${track.baseUrl}&fmt=json3`);
      const data = JSON.parse(await res.text());
      return clean((data.events ?? []).flatMap(e => (e.segs ?? []).map(s => s.utf8 ?? '')));
    } catch {
      return ''; // YouTube often answers with an empty body; the panel still works.
    }
  };
  const fromPanel = async () => {
    // Only a panel on screen counts: YouTube can leave the last video's transcript
    // hidden in the page after an in-page navigation.
    const segments = () => [...document.querySelectorAll('transcript-segment-view-model span[role="text"], ytd-transcript-segment-renderer .segment-text')]
      .filter(s => s.offsetParent !== null);
    if (!segments().length) {
      // The button only appears once the description has loaded.
      const button = () => document.querySelector('ytd-video-description-transcript-section-renderer button');
      for (let i = 0; i < 40 && !button(); i++) await new Promise(r => setTimeout(r, 200));
      button()?.click();
    }
    // The panel fills in steps, so wait until the count stops changing.
    let count = 0;
    let steady = 0;
    for (let i = 0; i < 25 && steady < 4; i++) {
      await new Promise(r => setTimeout(r, 200));
      const now = segments().length;
      steady = now > 0 && now === count ? steady + 1 : 0;
      count = now;
    }
    return clean(segments().map(s => s.textContent ?? ''));
  };
  return (await fromTrack()) || (await fromPanel()) || null;
}

// Needs vendor/Readability.js injected first. Readability changes the document it
// reads, so it gets a copy.
export function readArticle() {
  const article = new Readability(document.cloneNode(true)).parse();
  return (article?.textContent ?? document.body?.innerText ?? '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
}

export function pageContentType() {
  return document.contentType;
}

// What the student has highlighted on the page, if anything.
export function readSelection() {
  return (window.getSelection()?.toString() ?? '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
}

// A Google Doc draws its text on a canvas, so there is nothing on the page to read.
// The document's own plain-text export is fetched instead, as the signed-in reader.
export async function readGoogleDoc() {
  const id = location.pathname.match(/\/document\/d\/([^/]+)/)?.[1];
  if (!id) return null;
  const res = await fetch(`/document/d/${id}/export?format=txt`);
  if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('text/plain')) return null;
  return (await res.text()).replace(/^\uFEFF/, '').trim();
}
