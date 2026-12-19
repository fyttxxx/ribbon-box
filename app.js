function createGalleryState(total) {
  let index = 0;
  let opened = false;
  const safeTotal = Math.max(1, Number(total) || 1);

  return {
    isOpen: () => opened,
    getIndex: () => index,
    open(targetIndex) {
      index = ((targetIndex % safeTotal) + safeTotal) % safeTotal;
      opened = true;
      return index;
    },
    close() {
      opened = false;
      return index;
    },
    next() {
      index = (index + 1) % safeTotal;
      return index;
    },
    prev() {
      index = (index - 1 + safeTotal) % safeTotal;
      return index;
    },
  };
}
function createLyricDeck(items) {
  const allItems = Array.isArray(items) ? items.slice() : [];
  let activeArtist = 'all';
  let visible = allItems.slice();
  let cursor = 0;

  function syncVisible() {
    visible =
      activeArtist === 'all'
        ? allItems.slice()
        : allItems.filter((item) => item.artist === activeArtist);
    if (visible.length === 0) {
      visible = allItems.slice();
    }
    cursor = 0;
    return visible;
  }

  return {
    getActiveArtist: () => activeArtist,
    filter(artist) {
      activeArtist = artist || 'all';
      return syncVisible();
    },
    current() {
      return visible[cursor] || null;
    },
    next() {
      if (!visible.length) return null;
      cursor = (cursor + 1) % visible.length;
      return visible[cursor];
    },
    prev() {
      if (!visible.length) return null;
      cursor = (cursor - 1 + visible.length) % visible.length;
      return visible[cursor];
    },
    random(rng = Math.random) {
      if (!visible.length) return null;
      if (visible.length === 1) return visible[0];
      let nextIdx = Math.floor(rng() * visible.length);
      if (nextIdx >= visible.length) nextIdx = visible.length - 1;
      if (nextIdx === cursor) {
        nextIdx = (cursor + 1) % visible.length;
      }
      cursor = nextIdx;
      return visible[cursor];
    },
  };
}
function selectVinylArtist(deck, artist) {
  if (deck.getActiveArtist() === artist) {
    return deck.next();
  }
  deck.filter(artist);
  return deck.current();
}
function createCakeState() {
  let stage = 'idle';

  return {
    getStage: () => stage,
    light() {
      if (stage === 'idle' || stage === 'wished') {
        stage = 'lit';
      }
      return stage;
    },
    blow() {
      if (stage !== 'lit') {
        return stage;
      }
      stage = 'wished';
      return stage;
    },
    reset() {
      stage = 'idle';
      return stage;
    },
  };
}
function cycleNickname(list, currentIdx) {
  const names = Array.isArray(list) && list.length ? list : ['宝宝'];
  const nextIndex = (currentIdx + 1) % names.length;
  return {
    index: nextIndex,
    value: names[nextIndex],
  };
}
function matchAudioForLyric(lyricItem, audioTracks) {
  if (!lyricItem || !audioTracks || typeof audioTracks !== 'object') return null;
  const track = audioTracks[lyricItem.id];
  return track ? { id: lyricItem.id, ...track } : null;
}
function resolveAutoplayTrack(lyrics, audioTracks) {
  if (!audioTracks || typeof audioTracks !== 'object') return null;
  const list = Array.isArray(lyrics) ? lyrics : [];
  for (let i = 0; i < list.length; i++) {
    const matched = matchAudioForLyric(list[i], audioTracks);
    if (matched) return matched;
  }
  return audioTracks.__bgm__ || audioTracks.__fallback__ || null;
}
function resolveMainBgmTrack(lyrics, audioTracks) {
  if (!audioTracks || typeof audioTracks !== 'object') return null;
  if (audioTracks.__bgm__) return audioTracks.__bgm__;
  return resolveAutoplayTrack(lyrics, audioTracks);
}
function computeLyricClipWindow(item) {
  const startSec = Number(item && item.startSec) || 0;
  const clipSec = Number(item && item.clipSec) || 16;
  return {
    startSec,
    endSec: startSec + clipSec,
  };
}
function getWhisperAudioSrc(clips, idx) {
  if (!Array.isArray(clips) || idx < 0 || idx >= clips.length) return null;
  return clips[idx] || null;
}

const playableAudioUrlCache = new Map();

/**
 * 将内嵌 base64 data URI 转为 Blob URL 并缓存，确保 Safari/Chrome 能精准 seek 到指定歌词秒数。
 */
function dataUriToPlayableUrl(src) {
  if (!src || typeof src !== 'string') return '';
  if (!src.startsWith('data:')) return src;
  if (playableAudioUrlCache.has(src)) return playableAudioUrlCache.get(src);
  if (
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    typeof Blob === 'undefined' ||
    typeof atob !== 'function'
  ) {
    return src;
  }
  const commaIdx = src.indexOf(',');
  if (commaIdx === -1) return src;
  const header = src.slice(5, commaIdx);
  if (!header.includes(';base64')) return src;
  const mime = header.split(';')[0] || 'audio/mpeg';
  const binary = atob(src.slice(commaIdx + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
  playableAudioUrlCache.set(src, blobUrl);
  return blobUrl;
}
function buildBgmPlaylist(lyrics, audioTracks) {
  if (!audioTracks || typeof audioTracks !== 'object') return [];
  const list = [];
  const seenIds = new Set();
  if (audioTracks.__bgm__ && audioTracks.__bgm__.src) {
    list.push({ id: '__bgm__', ...audioTracks.__bgm__ });
    seenIds.add('__bgm__');
  }
  const items = Array.isArray(lyrics) ? lyrics : [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || !item.id || seenIds.has(item.id)) continue;
    const track = audioTracks[item.id];
    if (!track || !track.src) continue;
    seenIds.add(item.id);
    list.push({
      id: item.id,
      artistName: track.artistName || item.artistName || '',
      title: track.title || item.song || item.id,
      src: track.src,
    });
  }
  return list;
}
function stepTrackIndex(total, currentIdx, delta) {
  const safeTotal = Number(total) || 0;
  if (safeTotal <= 0) return 0;
  const base = Number.isFinite(currentIdx) ? currentIdx : 0;
  const step = Number.isFinite(delta) ? delta : 0;
  return (((base + step) % safeTotal) + safeTotal) % safeTotal;
}
function formatAudioTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = String(Math.floor(total / 60)).padStart(2, '0');
  const secs = String(total % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}
function parseEncAssetSpec(spec) {
  if (!spec || typeof spec !== 'string' || !spec.startsWith('enc:')) return null;
  const firstColon = spec.indexOf(':');
  const secondColon = spec.indexOf(':', firstColon + 1);
  if (secondColon === -1) return null;
  const mime = spec.slice(firstColon + 1, secondColon).trim();
  const path = spec.slice(secondColon + 1).trim();
  if (!mime || !path) return null;
  return { mime, path };
}

async function derivePagesAesKey(passcode, saltB64, iterations) {
  const saltBin = atob(saltB64);
  const saltBytes = new Uint8Array(saltBin.length);
  for (let i = 0; i < saltBin.length; i++) {
    saltBytes[i] = saltBin.charCodeAt(i);
  }
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passcode),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: Number(iterations) || 310000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
}

async function decryptEncArrayBuffer(aesKey, arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.byteLength <= 28) {
    throw new Error('Encrypted payload too short');
  }
  const iv = bytes.slice(0, 12);
  const body = bytes.slice(12);
  return window.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, body);
}

function createPagesAssetResolver(aesKey) {
  const promiseCache = new Map();
  return function resolveEncryptedSpec(spec) {
    const parsed = parseEncAssetSpec(spec);
    if (!parsed) return Promise.resolve(dataUriToPlayableUrl(spec));
    if (promiseCache.has(spec)) return promiseCache.get(spec);
    const task = fetch(parsed.path, { cache: 'force-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => decryptEncArrayBuffer(aesKey, buf))
      .then((plainBuf) => URL.createObjectURL(new Blob([plainBuf], { type: parsed.mime })));
    promiseCache.set(spec, task);
    return task;
  };
}

function launchConfetti(count) {
  const layer = document.getElementById('confetti-layer');
  if (!layer) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  const colors = ['#ff8fab', '#e63963', '#c8b6ff', '#ffb703', '#fad2e1'];
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.backgroundColor = colors[i % colors.length];
    piece.style.setProperty('--drift', `${(Math.random() - 0.5) * 180}px`);
    piece.style.animationDelay = `${(Math.random() * 0.45).toFixed(2)}s`;
    layer.appendChild(piece);
    window.setTimeout(() => {
      piece.remove();
    }, 3400);
  }
}

function initApp(providedData = null, assetResolver = null) {
  const data = providedData || window.__BIRTHDAY_DATA__;
  if (!data) return;

  function resolveMediaSrc(spec) {
    if (!spec) return Promise.resolve('');
    if (parseEncAssetSpec(spec) && typeof assetResolver === 'function') {
      return assetResolver(spec);
    }
    return Promise.resolve(dataUriToPlayableUrl(spec));
  }

  const tipEl = document.getElementById('browser-tip');
  if (tipEl && data.meta && data.meta.browserTip) {
    tipEl.textContent = data.meta.browserTip;
  }
  if (data.meta) {
    if (data.meta.pageTitle) document.title = data.meta.pageTitle;
    const dateLeft = document.getElementById('date-left');
    const dateRight = document.getElementById('date-right');
    const heroTitleText = document.getElementById('hero-title-text');
    const heroSubtitle = document.getElementById('hero-subtitle');
    const footerCopy = document.getElementById('footer-copy');
    const footerSign = document.getElementById('footer-sign');
    const whisperBtnLabel = document.getElementById('whisper-btn-label');
    if (dateLeft && data.meta.dateLeft) dateLeft.textContent = data.meta.dateLeft;
    if (dateRight && data.meta.dateRight) dateRight.textContent = data.meta.dateRight;
    if (heroTitleText && data.meta.heroTitle) heroTitleText.textContent = data.meta.heroTitle;
    if (heroSubtitle && data.meta.heroSubtitle) heroSubtitle.textContent = data.meta.heroSubtitle;
    if (footerCopy && data.meta.footerText) footerCopy.textContent = data.meta.footerText;
    if (footerSign && data.meta.footerSign) footerSign.textContent = data.meta.footerSign;
    if (whisperBtnLabel && data.meta.whisperBtnLabel) whisperBtnLabel.textContent = data.meta.whisperBtnLabel;
  }

  const galleryHeadingEl = document.getElementById('gallery-heading');
  if (galleryHeadingEl && data.meta && data.meta.galleryHeading) {
    galleryHeadingEl.textContent = data.meta.galleryHeading;
  }

  // 1. 爱称切换
  const nicknames = data.nicknames || ['宝宝', '宝贝', '熙熙', '老婆'];
  let nicknameIdx = 0;
  const nicknameBtn = document.getElementById('nickname-chip');
  const nicknameText = document.getElementById('nickname-text');
  const envelopeTo = document.querySelector('.envelope-to');

  if (nicknameBtn && nicknameText) {
    nicknameBtn.addEventListener('click', () => {
      const next = cycleNickname(nicknames, nicknameIdx);
      nicknameIdx = next.index;
      nicknameText.textContent = next.value;
      if (envelopeTo && data.meta) {
        envelopeTo.textContent = `To：我最爱的${data.meta.recipient}（${next.value}）`;
      }
    });
  }

  // 2. 开场信封与生日信
  const envelopeCard = document.getElementById('envelope-card');
  const envelopeBtn = document.getElementById('envelope-btn');
  const letterPanel = document.getElementById('letter-panel');
  const letterEyebrow = document.getElementById('letter-eyebrow');
  const letterHeading = document.getElementById('letter-heading');
  const letterParagraphs = document.getElementById('letter-paragraphs');
  const letterSign = document.getElementById('letter-sign');

  if (data.letter && letterParagraphs) {
    if (letterEyebrow) letterEyebrow.textContent = data.letter.eyebrow || '';
    if (letterHeading) letterHeading.textContent = data.letter.heading || '';
    letterParagraphs.innerHTML = '';
    (data.letter.paragraphs || []).forEach((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      letterParagraphs.appendChild(p);
    });
    if (letterSign) letterSign.textContent = `—— ${data.letter.signOff || ''}`;
  }

  if (data.letter) {
    const envelopeToEl = document.getElementById('envelope-to');
    const envelopeHintEl = document.getElementById('envelope-hint');
    const eyebrowEl = document.getElementById('letter-eyebrow');
    const headingEl = document.getElementById('letter-heading');
    const paragraphsEl = document.getElementById('letter-paragraphs');
    const signEl = document.getElementById('letter-sign');
    if (envelopeToEl && data.letter.envelopeTo) envelopeToEl.textContent = data.letter.envelopeTo;
    if (envelopeHintEl && data.letter.envelopeHint) envelopeHintEl.textContent = data.letter.envelopeHint;
    if (eyebrowEl && data.letter.eyebrow) eyebrowEl.textContent = data.letter.eyebrow;
    if (headingEl && data.letter.heading) headingEl.textContent = data.letter.heading;
    if (paragraphsEl && Array.isArray(data.letter.paragraphs)) {
      paragraphsEl.innerHTML = '';
      data.letter.paragraphs.forEach((line) => {
        const p = document.createElement('p');
        p.textContent = line;
        paragraphsEl.appendChild(p);
      });
    }
    if (signEl && data.letter.signOff) signEl.textContent = `—— ${data.letter.signOff}`;
  }

  if (letterPanel && envelopeBtn && envelopeCard) {
    letterPanel.classList.add('is-collapsed');
    envelopeBtn.addEventListener('click', () => {
      envelopeCard.classList.add('is-opened');
      letterPanel.classList.remove('is-collapsed');
      envelopeBtn.setAttribute('aria-expanded', 'true');
      launchConfetti(28);
    });
  }

  // 3. 周杰伦 × 许嵩 歌词点歌台 & 背景音乐自动播放
  const deck = createLyricDeck(data.lyrics || []);
  const vinylJay = document.getElementById('vinyl-jay');
  const vinylVae = document.getElementById('vinyl-vae');
  const artistTabs = document.getElementById('artist-tabs');
  const lyricArtistBadge = document.getElementById('lyric-artist-badge');
  const lyricSong = document.getElementById('lyric-song');
  const lyricQuote = document.getElementById('lyric-quote');
  const lyricNote = document.getElementById('lyric-note');

  const audioTracks = data.audioTracks || {};
  const hasAnyAudio = Object.keys(audioTracks).length > 0;
  const bgmAudio = document.getElementById('bgm-audio');
  const lyricAudio = document.getElementById('lyric-audio');
  const bgmBar = document.getElementById('bgm-bar');
  const bgmPrev = document.getElementById('bgm-prev');
  const bgmToggle = document.getElementById('bgm-toggle');
  const bgmNext = document.getElementById('bgm-next');
  const bgmSelect = document.getElementById('bgm-select');
  const bgmSeek = document.getElementById('bgm-seek');
  const bgmCurrent = document.getElementById('bgm-current');
  const bgmDuration = document.getElementById('bgm-duration');
  const lyricReplayBtn = document.getElementById('lyric-replay');
  const bgmStatus = document.getElementById('bgm-status');
  const bgmFab = document.getElementById('bgm-fab');

  const bgmPlaylist = buildBgmPlaylist(data.lyrics || [], audioTracks);
  const fallbackBgmTrack = resolveMainBgmTrack(data.lyrics || [], audioTracks);
  let mainBgmIndex = 0;
  let activeLyricClip = null;
  let lyricPlaySeq = 0;
  let loadedBgmTrackId = null;
  let loadedLyricTrackId = null;
  let loadedWhisperSlot = null;
  let bgmLoadSeq = 0;
  let whisperSeq = 0;
  let userPausedBgm = false;
  let waitingFirstGesture = false;
  let isSeekingSlider = false;

  function getMainBgmTrack() {
    return bgmPlaylist[mainBgmIndex] || fallbackBgmTrack;
  }

  function isSnippetPlaying() {
    return Boolean(lyricAudio && !lyricAudio.paused && activeLyricClip);
  }

  function isAnyAudioPlaying() {
    return Boolean((bgmAudio && !bgmAudio.paused) || isSnippetPlaying());
  }

  function syncProgressUi(overrideSec = null) {
    if (!bgmSeek) return;
    const targetAudio = activeLyricClip && lyricAudio ? lyricAudio : bgmAudio;
    const duration =
      targetAudio && Number.isFinite(targetAudio.duration) && targetAudio.duration > 0
        ? targetAudio.duration
        : 0;
    const rawCurrent =
      overrideSec !== null
        ? overrideSec
        : targetAudio && Number.isFinite(targetAudio.currentTime)
          ? targetAudio.currentTime
          : 0;
    const clamped = duration > 0 ? Math.min(duration, Math.max(0, rawCurrent)) : Math.max(0, rawCurrent);
    if (bgmDuration) bgmDuration.textContent = formatAudioTime(duration);
    if (bgmCurrent) bgmCurrent.textContent = formatAudioTime(clamped);
    bgmSeek.max = String(duration > 0 ? duration : 100);
    bgmSeek.disabled = duration <= 0;
    if (!isSeekingSlider || overrideSec !== null) {
      bgmSeek.value = String(duration > 0 ? clamped : 0);
    }
    const pct = duration > 0 ? Math.min(100, Math.max(0, (clamped / duration) * 100)) : 0;
    bgmSeek.style.setProperty('--seek-pct', `${pct.toFixed(1)}%`);
  }

  function updateAudioUi() {
    if (!hasAnyAudio) return;
    const snippetPlaying = isSnippetPlaying();
    const playing = isAnyAudioPlaying();
    const currentBgm = getMainBgmTrack();
    if (bgmToggle) {
      bgmToggle.textContent = playing ? '⏸️ 暂停音乐' : '🎵 播放背景音乐';
      bgmToggle.setAttribute('aria-pressed', String(playing));
    }
    if (bgmFab) {
      bgmFab.textContent = snippetPlaying ? '🎤 唱这句' : playing ? '🎶 播放中' : '🎵 音乐';
      bgmFab.classList.toggle('is-playing', playing);
    }
    if (bgmSelect && bgmPlaylist.length) {
      bgmSelect.value = String(mainBgmIndex);
    }
    if (bgmStatus) {
      if (snippetPlaying && activeLyricClip) {
        const label = `${activeLyricClip.track.artistName ? activeLyricClip.track.artistName + ' ' : ''}${activeLyricClip.track.title}`;
        bgmStatus.textContent = activeLyricClip.manualSeek
          ? `🎧 自由拉进度试听：${label}（播完回到背景音乐）`
          : `🎤 正在唱这句：${label}（唱完回到背景音乐）`;
      } else if (currentBgm) {
        const bgmLabel = `${currentBgm.artistName ? currentBgm.artistName + ' ' : ''}${currentBgm.title}`;
        bgmStatus.textContent = playing
          ? `🎵 网页背景音乐：${bgmLabel}`
          : `网页背景音乐已就绪：${bgmLabel}`;
      }
    }
    syncProgressUi();
  }

  async function startMainBgm(forcePlay = false) {
    const currentBgm = getMainBgmTrack();
    if (!bgmAudio || !currentBgm) return;
    if (userPausedBgm && !forcePlay) {
      updateAudioUi();
      return;
    }
    userPausedBgm = false;
    const seq = ++bgmLoadSeq;
    if (loadedBgmTrackId !== currentBgm.id || !bgmAudio.src) {
      try {
        const resolvedUrl = await resolveMediaSrc(currentBgm.src);
        if (seq !== bgmLoadSeq) return;
        loadedBgmTrackId = currentBgm.id;
        bgmAudio.src = resolvedUrl;
      } catch {
        updateAudioUi();
        return;
      }
    }
    if (seq !== bgmLoadSeq) return;
    const playPromise = bgmAudio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          waitingFirstGesture = false;
          updateAudioUi();
        })
        .catch(() => {
          waitingFirstGesture = true;
          updateAudioUi();
        });
    } else {
      updateAudioUi();
    }
  }

  async function switchMainBgmTrack(targetIndex, autoPlay = true) {
    if (!bgmAudio || !bgmPlaylist.length) return;
    mainBgmIndex = stepTrackIndex(bgmPlaylist.length, targetIndex, 0);
    const nextTrack = getMainBgmTrack();
    if (!nextTrack) return;

    lyricPlaySeq += 1;
    activeLyricClip = null;
    if (lyricAudio && !lyricAudio.paused) {
      lyricAudio.pause();
    }
    const seq = ++bgmLoadSeq;
    try {
      const resolvedUrl = await resolveMediaSrc(nextTrack.src);
      if (seq !== bgmLoadSeq) return;
      loadedBgmTrackId = nextTrack.id;
      bgmAudio.src = resolvedUrl;
      bgmAudio.load();
      try {
        bgmAudio.currentTime = 0;
      } catch {}
    } catch {
      updateAudioUi();
      return;
    }
    if (autoPlay) {
      userPausedBgm = false;
      startMainBgm(true);
    } else {
      updateAudioUi();
    }
  }

  function stopLyricSnippet(resumeBgm) {
    lyricPlaySeq += 1;
    activeLyricClip = null;
    if (lyricAudio && !lyricAudio.paused) {
      lyricAudio.pause();
    }
    if (resumeBgm && !userPausedBgm) {
      startMainBgm(true);
    } else {
      updateAudioUi();
    }
  }

  async function playLyricSnippet(item) {
    if (!lyricAudio || !hasAnyAudio || !item) return;
    const track = matchAudioForLyric(item, audioTracks);
    if (!track) return;

    const seq = ++lyricPlaySeq;
    const bounds = computeLyricClipWindow(item);
    userPausedBgm = false;
    if (bgmAudio && !bgmAudio.paused) {
      bgmAudio.pause();
    }

    activeLyricClip = {
      track,
      seq,
      startSec: bounds.startSec,
      endSec: bounds.endSec,
      seekReady: false,
    };
    if (!lyricAudio.paused) {
      lyricAudio.pause();
    }

    const seekAndPlay = () => {
      if (seq !== lyricPlaySeq || !activeLyricClip || activeLyricClip.seq !== seq) return;
      const targetSec =
        Number.isFinite(lyricAudio.duration) && lyricAudio.duration > 0
          ? Math.min(bounds.startSec, Math.max(0, lyricAudio.duration - 0.5))
          : bounds.startSec;

      const beginPlayback = () => {
        if (seq !== lyricPlaySeq || !activeLyricClip || activeLyricClip.seq !== seq) return;
        activeLyricClip.seekReady = true;
        const p = lyricAudio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (
              seq === lyricPlaySeq &&
              Math.abs((lyricAudio.currentTime || 0) - targetSec) > 1.5
            ) {
              try {
                lyricAudio.currentTime = targetSec;
              } catch {}
            }
            updateAudioUi();
          }).catch(() => updateAudioUi());
        } else {
          updateAudioUi();
        }
      };

      if (Math.abs((lyricAudio.currentTime || 0) - targetSec) > 0.35) {
        let started = false;
        const finishSeek = () => {
          if (started) return;
          started = true;
          beginPlayback();
        };
        lyricAudio.addEventListener('seeked', finishSeek, { once: true });
        try {
          lyricAudio.currentTime = targetSec;
        } catch {
          finishSeek();
        }
        setTimeout(() => {
          if (!started && seq === lyricPlaySeq) {
            lyricAudio.removeEventListener('seeked', finishSeek);
            finishSeek();
          }
        }, 160);
      } else {
        beginPlayback();
      }
    };

    let playableSrc = '';
    try {
      playableSrc = await resolveMediaSrc(track.src);
    } catch {
      updateAudioUi();
      return;
    }
    if (seq !== lyricPlaySeq || !activeLyricClip || activeLyricClip.seq !== seq) return;

    if (loadedLyricTrackId !== track.id || !lyricAudio.src) {
      loadedLyricTrackId = track.id;
      lyricAudio.src = playableSrc;
      lyricAudio.load();
      if (lyricAudio.readyState >= 1) {
        seekAndPlay();
      } else {
        lyricAudio.addEventListener('loadedmetadata', seekAndPlay, { once: true });
      }
    } else if (lyricAudio.readyState >= 1) {
      seekAndPlay();
    } else {
      lyricAudio.addEventListener('loadedmetadata', seekAndPlay, { once: true });
    }
    updateAudioUi();
  }

  if (hasAnyAudio && bgmAudio) {
    if (bgmBar) bgmBar.hidden = false;
    if (bgmFab) bgmFab.hidden = false;
    if (bgmSelect && bgmPlaylist.length) {
      bgmSelect.innerHTML = '';
      bgmPlaylist.forEach((track, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = `${track.artistName ? track.artistName + ' ' : ''}${track.title}`;
        bgmSelect.appendChild(opt);
      });
      bgmSelect.value = String(mainBgmIndex);
    }
    if (getMainBgmTrack()) {
      startMainBgm(false);
    }

    const resumeOnFirstGesture = () => {
      if (waitingFirstGesture && !userPausedBgm && !isSnippetPlaying()) {
        startMainBgm(true);
      }
      document.removeEventListener('pointerdown', resumeOnFirstGesture);
      document.removeEventListener('keydown', resumeOnFirstGesture);
    };
    document.addEventListener('pointerdown', resumeOnFirstGesture, { passive: true });
    document.addEventListener('keydown', resumeOnFirstGesture, { passive: true });

    lyricAudio?.addEventListener('timeupdate', () => {
      if (
        activeLyricClip &&
        activeLyricClip.seekReady &&
        !activeLyricClip.manualSeek &&
        !lyricAudio.seeking &&
        lyricAudio.currentTime >= activeLyricClip.endSec
      ) {
        stopLyricSnippet(true);
        return;
      }
      syncProgressUi();
    });
    lyricAudio?.addEventListener('loadedmetadata', () => syncProgressUi());
    lyricAudio?.addEventListener('durationchange', () => syncProgressUi());
    lyricAudio?.addEventListener('seeked', () => syncProgressUi());
    lyricAudio?.addEventListener('ended', () => {
      if (activeLyricClip) {
        stopLyricSnippet(true);
      }
    });

    const toggleBgm = () => {
      if (isAnyAudioPlaying()) {
        userPausedBgm = true;
        stopLyricSnippet(false);
        bgmAudio.pause();
        updateAudioUi();
      } else {
        userPausedBgm = false;
        startMainBgm(true);
      }
    };

    bgmToggle?.addEventListener('click', toggleBgm);
    bgmFab?.addEventListener('click', toggleBgm);
    bgmPrev?.addEventListener('click', () => {
      switchMainBgmTrack(stepTrackIndex(bgmPlaylist.length, mainBgmIndex, -1), true);
    });
    bgmNext?.addEventListener('click', () => {
      switchMainBgmTrack(stepTrackIndex(bgmPlaylist.length, mainBgmIndex, 1), true);
    });
    bgmSelect?.addEventListener('change', () => {
      switchMainBgmTrack(Number(bgmSelect.value) || 0, true);
    });
    lyricReplayBtn?.addEventListener('click', () => playLyricSnippet(deck.current()));

    if (bgmSeek) {
      const beginDrag = () => {
        isSeekingSlider = true;
      };
      const commitSeek = () => {
        isSeekingSlider = false;
        const targetAudio = activeLyricClip && lyricAudio ? lyricAudio : bgmAudio;
        const nextSec = Number(bgmSeek.value) || 0;
        if (targetAudio && Number.isFinite(targetAudio.duration) && targetAudio.duration > 0) {
          if (targetAudio === lyricAudio && activeLyricClip) {
            activeLyricClip.manualSeek = true;
          }
          try {
            targetAudio.currentTime = Math.min(targetAudio.duration, Math.max(0, nextSec));
          } catch {}
          updateAudioUi();
        }
      };
      bgmSeek.addEventListener('pointerdown', beginDrag, { passive: true });
      bgmSeek.addEventListener('touchstart', beginDrag, { passive: true });
      bgmSeek.addEventListener('input', () => {
        syncProgressUi(Number(bgmSeek.value) || 0);
      });
      bgmSeek.addEventListener('change', commitSeek);
      bgmSeek.addEventListener('pointerup', () => {
        if (isSeekingSlider) commitSeek();
      });
    }

    bgmAudio.addEventListener('timeupdate', () => syncProgressUi());
    bgmAudio.addEventListener('loadedmetadata', () => syncProgressUi());
    bgmAudio.addEventListener('durationchange', () => syncProgressUi());
    bgmAudio.addEventListener('seeked', () => syncProgressUi());
    bgmAudio.addEventListener('play', updateAudioUi);
    bgmAudio.addEventListener('pause', updateAudioUi);
  }

  function renderLyric(item, triggerAudio = false) {
    if (!item) return;
    if (lyricArtistBadge) {
      lyricArtistBadge.textContent = item.artistName;
      lyricArtistBadge.classList.toggle('is-vae', item.artist === 'vae');
    }
    if (lyricSong) lyricSong.textContent = item.song;
    if (lyricQuote) lyricQuote.textContent = item.lyric;
    if (lyricNote) lyricNote.textContent = item.note;
    if (vinylJay) vinylJay.classList.toggle('is-spinning', item.artist === 'jay');
    if (vinylVae) vinylVae.classList.toggle('is-spinning', item.artist === 'vae');

    if (triggerAudio && hasAnyAudio) {
      playLyricSnippet(item);
    }
  }

  function syncArtistTabUi(filterKey) {
    if (!artistTabs) return;
    artistTabs.querySelectorAll('.tab-btn').forEach((btn) => {
      const active = btn.dataset.filter === filterKey;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  function setArtistTab(filterKey) {
    syncArtistTabUi(filterKey);
    deck.filter(filterKey);
    renderLyric(deck.current(), true);
  }

  if (artistTabs) {
    artistTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (!btn) return;
      setArtistTab(btn.dataset.filter);
    });
  }

  if (vinylJay) {
    vinylJay.addEventListener('click', () => {
      const item = selectVinylArtist(deck, 'jay');
      syncArtistTabUi('jay');
      renderLyric(item, true);
    });
  }

  if (vinylVae) {
    vinylVae.addEventListener('click', () => {
      const item = selectVinylArtist(deck, 'vae');
      syncArtistTabUi('vae');
      renderLyric(item, true);
    });
  }

  document.getElementById('lyric-prev')?.addEventListener('click', () => renderLyric(deck.prev(), true));
  document.getElementById('lyric-next')?.addEventListener('click', () => renderLyric(deck.next(), true));
  document.getElementById('lyric-random')?.addEventListener('click', () => renderLyric(deck.random(), true));
  renderLyric(deck.current(), false);

  // 4. 33 张拍立得照片墙与全屏灯箱
  const photos = data.photos || [];
  const galleryGrid = document.getElementById('gallery-grid');
  const galleryFilter = document.getElementById('gallery-filter');
  const galleryState = createGalleryState(photos.length);

  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightboxCounter = document.getElementById('lightbox-counter');
  const lightboxClose = document.getElementById('lightbox-close');
  let lastFocusedEl = null;

  const resolvedPhotoUrls = new Map();
  const BLANK_IMG_PLACEHOLDER =
    'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  function hydratePhotoImg(imgEl, photo) {
    if (!imgEl || !photo) return;
    if (!parseEncAssetSpec(photo.src)) {
      imgEl.src = photo.src;
      return;
    }
    if (resolvedPhotoUrls.has(photo.index)) {
      imgEl.src = resolvedPhotoUrls.get(photo.index);
      imgEl.removeAttribute('data-pending');
      return;
    }
    imgEl.src = BLANK_IMG_PLACEHOLDER;
    imgEl.setAttribute('data-pending', 'true');
    resolveMediaSrc(photo.src)
      .then((blobUrl) => {
        resolvedPhotoUrls.set(photo.index, blobUrl);
        imgEl.src = blobUrl;
        imgEl.removeAttribute('data-pending');
      })
      .catch(() => {});
  }

  function renderLightbox(idx) {
    const photo = photos[idx];
    if (!photo || !lightboxImg) return;
    lightboxImg.alt = photo.caption;
    if (lightboxCaption) lightboxCaption.textContent = photo.caption;
    if (lightboxCounter) lightboxCounter.textContent = `${idx + 1} / ${photos.length}`;
    if (!parseEncAssetSpec(photo.src)) {
      lightboxImg.src = photo.src;
      return;
    }
    if (resolvedPhotoUrls.has(photo.index)) {
      lightboxImg.src = resolvedPhotoUrls.get(photo.index);
      return;
    }
    lightboxImg.src = BLANK_IMG_PLACEHOLDER;
    resolveMediaSrc(photo.src)
      .then((blobUrl) => {
        resolvedPhotoUrls.set(photo.index, blobUrl);
        if (galleryState.isOpen() && galleryState.getIndex() === idx) {
          lightboxImg.src = blobUrl;
        }
      })
      .catch(() => {});
  }

  function openLightbox(idx, triggerEl) {
    lastFocusedEl = triggerEl || document.activeElement;
    const current = galleryState.open(idx);
    renderLightbox(current);
    if (lightbox) {
      lightbox.hidden = false;
      document.body.classList.add('is-lightbox-open');
      lightboxClose?.focus();
    }
  }

  function closeLightbox() {
    galleryState.close();
    if (lightbox) {
      lightbox.hidden = true;
      document.body.classList.remove('is-lightbox-open');
    }
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
    }
  }

  function renderGallery(tagFilter) {
    if (!galleryGrid) return;
    galleryGrid.innerHTML = '';
    const list =
      tagFilter === 'all' ? photos : photos.filter((p) => p.tag === tagFilter);

    list.forEach((photo) => {
      const globalIdx = photos.indexOf(photo);
      const figure = document.createElement('figure');
      figure.className = `polaroid-card frame-${photo.frame}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'polaroid-btn';
      btn.setAttribute('aria-label', `放大查看第 ${photo.index} 张：${photo.caption}`);

      const img = document.createElement('img');
      img.className = 'polaroid-img';
      img.width = photo.width;
      img.height = photo.height;
      img.alt = photo.caption;
      img.loading = 'lazy';
      hydratePhotoImg(img, photo);

      const meta = document.createElement('div');
      meta.className = 'polaroid-meta';

      const tagSpan = document.createElement('span');
      tagSpan.className = `polaroid-tag theme-${photo.theme}`;
      tagSpan.textContent = photo.tag;

      const numSpan = document.createElement('span');
      numSpan.textContent = `#${String(photo.index).padStart(2, '0')}`;

      meta.appendChild(tagSpan);
      meta.appendChild(numSpan);

      const caption = document.createElement('figcaption');
      caption.className = 'polaroid-caption';
      caption.textContent = photo.caption;

      btn.appendChild(img);
      btn.appendChild(meta);
      btn.appendChild(caption);
      btn.addEventListener('click', () => openLightbox(globalIdx, btn));

      figure.appendChild(btn);
      galleryGrid.appendChild(figure);
    });
  }

  if (galleryFilter) {
    galleryFilter.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (!btn) return;
      galleryFilter.querySelectorAll('.tab-btn').forEach((item) => {
        const active = item === btn;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-selected', String(active));
      });
      renderGallery(btn.dataset.tag || 'all');
    });
  }
  renderGallery('all');

  lightboxClose?.addEventListener('click', closeLightbox);
  lightbox?.querySelector('[data-close-lightbox]')?.addEventListener('click', closeLightbox);
  document.getElementById('lightbox-prev')?.addEventListener('click', () => {
    renderLightbox(galleryState.prev());
  });
  document.getElementById('lightbox-next')?.addEventListener('click', () => {
    renderLightbox(galleryState.next());
  });

  document.addEventListener('keydown', (e) => {
    if (!galleryState.isOpen()) return;
    if (e.key === 'Escape') {
      closeLightbox();
    } else if (e.key === 'ArrowLeft') {
      renderLightbox(galleryState.prev());
    } else if (e.key === 'ArrowRight') {
      renderLightbox(galleryState.next());
    }
  });

  let touchStartX = 0;
  lightbox?.addEventListener(
    'touchstart',
    (e) => {
      if (e.changedTouches && e.changedTouches[0]) {
        touchStartX = e.changedTouches[0].clientX;
      }
    },
    { passive: true }
  );
  lightbox?.addEventListener(
    'touchend',
    (e) => {
      if (!galleryState.isOpen() || !e.changedTouches || !e.changedTouches[0]) return;
      const deltaX = e.changedTouches[0].clientX - touchStartX;
      if (Math.abs(deltaX) >= 40) {
        renderLightbox(deltaX > 0 ? galleryState.prev() : galleryState.next());
      }
    },
    { passive: true }
  );

  // 5. 视频放映室
  const videoEl = document.getElementById('memory-video');
  const videoHeading = document.getElementById('video-heading');
  const videoCaption = document.getElementById('video-caption');
  if (data.video && videoEl) {
    if (videoHeading) videoHeading.textContent = data.video.title;
    if (videoCaption) videoCaption.textContent = data.video.caption;
    if (!parseEncAssetSpec(data.video.src)) {
      videoEl.src = data.video.src;
    } else {
      resolveMediaSrc(data.video.src)
        .then((blobUrl) => {
          videoEl.src = blobUrl;
        })
        .catch(() => {});
    }
    videoEl.addEventListener('play', () => {
      stopLyricSnippet(false);
      if (bgmAudio && !bgmAudio.paused) {
        bgmAudio.pause();
      }
    });
  }

  // 6. 12·20 互动生日蛋糕
  const cakeState = createCakeState();
  const cakeStage = document.getElementById('cake-stage');
  const lightBtn = document.getElementById('btn-light-candles');
  const blowBtn = document.getElementById('btn-blow-candles');
  const wishModal = document.getElementById('wish-modal');
  const wishTitle = document.getElementById('wish-title');
  const wishMessage = document.getElementById('wish-message');
  const wishSign = document.getElementById('wish-sign');

  if (data.cake) {
    const cakeHeading = document.getElementById('cake-heading');
    const cakeSubtitle = document.getElementById('cake-subtitle');
    if (cakeHeading) cakeHeading.textContent = data.cake.title;
    if (cakeSubtitle) cakeSubtitle.textContent = data.cake.subtitle;
    if (wishTitle) wishTitle.textContent = data.cake.wishTitle;
    if (wishMessage) wishMessage.textContent = data.cake.wishMessage;
    if (wishSign) wishSign.textContent = `—— ${data.cake.wishSign}`;
  }

  lightBtn?.addEventListener('click', () => {
    const nextStage = cakeState.light();
    if (cakeStage) cakeStage.dataset.stage = nextStage;
    if (blowBtn) blowBtn.disabled = false;
    lightBtn.textContent = '🕯️ 蜡烛亮啦，快许个愿吧';
    if (wishModal) wishModal.hidden = true;
  });

  blowBtn?.addEventListener('click', () => {
    const nextStage = cakeState.blow();
    if (nextStage !== 'wished') return;
    if (cakeStage) cakeStage.dataset.stage = 'wished';
    blowBtn.disabled = true;
    if (lightBtn) lightBtn.textContent = '🕯️ 再点一次蜡烛';
    if (wishModal) wishModal.hidden = false;
    launchConfetti(48);
  });

  // 7. 漂浮昵称彩蛋悄悄话（支持原声录音 + 背景音乐自动避让）
  const whisperBtn = document.getElementById('whisper-btn');
  const whisperToast = document.getElementById('whisper-toast');
  const whisperAudio = document.getElementById('whisper-audio');
  const whispers = data.easterWhispers || [];
  const whisperClips = data.whisperClips || [];
  let whisperIdx = 0;
  let whisperTimer = null;

  function restoreBgmVolume() {
    if (bgmAudio) bgmAudio.volume = 1;
    if (lyricAudio) lyricAudio.volume = 1;
    if (whisperToast && !whisperToast.hidden) {
      if (whisperTimer) window.clearTimeout(whisperTimer);
      whisperTimer = window.setTimeout(() => {
        whisperToast.hidden = true;
      }, 2000);
    }
  }

  whisperAudio?.addEventListener('ended', restoreBgmVolume);
  whisperAudio?.addEventListener('pause', restoreBgmVolume);

  whisperBtn?.addEventListener('click', async () => {
    if (!whispers.length || !whisperToast) return;
    const slot = whisperIdx % whispers.length;
    whisperToast.textContent = whispers[slot];
    whisperToast.hidden = false;
    whisperIdx += 1;
    if (whisperTimer) window.clearTimeout(whisperTimer);

    const voiceSrc = getWhisperAudioSrc(whisperClips, slot);
    if (voiceSrc && whisperAudio) {
      const seq = ++whisperSeq;
      if (bgmAudio && !bgmAudio.paused) bgmAudio.volume = 0.18;
      if (lyricAudio && !lyricAudio.paused) lyricAudio.volume = 0.18;
      if (loadedWhisperSlot !== slot || !whisperAudio.src) {
        try {
          const playableUrl = await resolveMediaSrc(voiceSrc);
          if (seq !== whisperSeq) return;
          loadedWhisperSlot = slot;
          whisperAudio.src = playableUrl;
        } catch {
          restoreBgmVolume();
          return;
        }
      } else {
        try {
          whisperAudio.currentTime = 0;
        } catch {}
      }
      whisperTimer = window.setTimeout(() => {
        whisperToast.hidden = true;
      }, 15000);
      whisperAudio.play().catch(() => {
        restoreBgmVolume();
      });
    } else {
      whisperTimer = window.setTimeout(() => {
        whisperToast.hidden = true;
      }, 4500);
    }
  });
}

async function mountEncryptedPagesGate(lockCfg) {
  const lockScreen = document.getElementById('lock-screen');
  const lockCard = lockScreen?.querySelector('.lock-card');
  const lockTitle = document.getElementById('lock-title');
  const lockSubtitle = document.getElementById('lock-subtitle');
  const lockHint = document.getElementById('lock-hint');
  const lockForm = document.getElementById('lock-form');
  const lockInput = document.getElementById('lock-input');
  const lockSubmit = document.getElementById('lock-submit');
  const lockError = document.getElementById('lock-error');

  document.body.classList.add('is-locked');
  if (lockScreen) lockScreen.hidden = false;
  if (lockTitle && lockCfg.title) lockTitle.textContent = lockCfg.title;
  if (lockSubtitle && lockCfg.subtitle) lockSubtitle.textContent = lockCfg.subtitle;
  if (lockHint && lockCfg.hint) lockHint.textContent = lockCfg.hint;

  async function tryUnlock(passcode, fromSession = false) {
    if (!passcode) return false;
    if (lockSubmit) {
      lockSubmit.disabled = true;
      lockSubmit.textContent = '✨ 正在解密惊喜内容…';
    }
    if (lockError) lockError.hidden = true;

    try {
      const aesKey = await derivePagesAesKey(passcode, lockCfg.saltB64, lockCfg.iterations);
      const res = await fetch(lockCfg.manifestPath || 'assets/manifest.enc', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const encBuf = await res.arrayBuffer();
      const plainBuf = await decryptEncArrayBuffer(aesKey, encBuf);
      const manifest = JSON.parse(new TextDecoder().decode(plainBuf));
      if (!manifest || manifest.magic !== 'yeyuxi-1220-ok') {
        throw new Error('Invalid manifest');
      }
      try {
        sessionStorage.setItem('yeyuxi_pages_pass', passcode);
      } catch {}
      document.body.classList.remove('is-locked');
      if (lockScreen) lockScreen.hidden = true;
      initApp(manifest, createPagesAssetResolver(aesKey));
      return true;
    } catch {
      if (fromSession) {
        try {
          sessionStorage.removeItem('yeyuxi_pages_pass');
        } catch {}
      } else {
        if (lockError) {
          lockError.textContent = '暗号不太对哦宝宝～再试一下吧 💕';
          lockError.hidden = false;
        }
        if (lockCard) {
          lockCard.classList.remove('is-shake');
          void lockCard.offsetWidth;
          lockCard.classList.add('is-shake');
        }
      }
      return false;
    } finally {
      if (lockSubmit) {
        lockSubmit.disabled = false;
        lockSubmit.textContent = '🔓 开启今日份甜蜜';
      }
    }
  }

  lockForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    tryUnlock(String(lockInput?.value || '').trim(), false);
  });

  try {
    const saved = sessionStorage.getItem('yeyuxi_pages_pass');
    if (saved) {
      await tryUnlock(saved, true);
    }
  } catch {}
}

function bootApp() {
  if (window.__BIRTHDAY_DATA__) {
    initApp();
    return;
  }
  if (window.__PAGES_LOCK__) {
    mountEncryptedPagesGate(window.__PAGES_LOCK__);
  }
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootApp);
  } else {
    bootApp();
  }
}