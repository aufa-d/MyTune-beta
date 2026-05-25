let player;
let syncData = [];
let isSyncedSong = false;
let syncInterval;
let currentActiveIndex = -1;

let isTranslationActive = false;
let hasTranslationData = false;

const getSongId = () => new URLSearchParams(window.location.search).get('id');

// Parse raw LRC syntax array into structural object mapping time to lines
const parseLRC = (lyricsArray, translationsArray) => {
    const lrcRegex = /^\[(\d{2}):(\d{2})[.:](\d{2,3})\](.*)/;
    const validTranslations = (translationsArray || []).map(t => t.trim()).filter(Boolean);
    let transIdx = 0; 

    return lyricsArray.reduce((acc, line) => {
        const match = line.match(lrcRegex);
        if (match) {
            const text = match[4].trim();
            if (text) {
                const min = parseInt(match[1]) * 60;
                const sec = parseInt(match[2]);
                const ms = parseInt(match[3]) / (match[3].length === 3 ? 1000 : 100);
                
                acc.push({
                    time: min + sec + ms,
                    text,
                    translation: validTranslations[transIdx] || ""
                });
                transIdx++;
            }
        }
        return acc;
    }, []);
};

// Align left and right paragraph line heights to match scale differences smoothly.
// REFACTORED: Implemented DOM Batching (Read/Write isolation) to eliminate layout thrashing.
const synchronizeHeights = () => {
    const lyricsLines = document.querySelectorAll('#lyrics > p');
    const transLines = document.querySelectorAll('#translation > p');
    const transBox = document.getElementById('translation');

    // Phase 1: BATCH WRITE (Reset all to auto to allow natural flow calculation)
    for (let i = 0; i < lyricsLines.length; i++) {
        if (lyricsLines[i]) lyricsLines[i].style.height = 'auto';
        if (transLines[i]) transLines[i].style.height = 'auto';
    }

    // Exit immediately if translation pane is hidden (no need to match heights)
    if (!transBox || transBox.classList.contains('pane-inactive')) return;

    // Phase 2: BATCH READ (Measure natural heights without triggering reflows)
    const targetHeights = [];
    for (let i = 0; i < lyricsLines.length; i++) {
        if (lyricsLines[i] && transLines[i]) {
            targetHeights.push(Math.max(lyricsLines[i].offsetHeight, transLines[i].offsetHeight));
        } else {
            targetHeights.push(null);
        }
    }

    // Phase 3: BATCH WRITE (Apply calculated heights uniformly)
    for (let i = 0; i < lyricsLines.length; i++) {
        if (targetHeights[i] !== null) {
            lyricsLines[i].style.height = `${targetHeights[i]}px`;
            transLines[i].style.height = `${targetHeights[i]}px`;
        }
    }
};

// Evaluate playback track position to update style activation highlights sequentially
const updateHighlight = (currentTime) => {
    if (!syncData.length) return;

    let newIdx = -1;
    for (let i = 0; i < syncData.length; i++) {
        if (currentTime >= syncData[i].time) newIdx = i;
        else break;
    }

    if (newIdx !== currentActiveIndex) {
        currentActiveIndex = newIdx;

        syncData.forEach((_, i) => {
            const elL = document.getElementById(`lyric-${i}`);
            const elT = document.getElementById(`trans-${i}`);

            if (i === currentActiveIndex) {
                elL?.classList.add('active-lyric');
                elT?.classList.add('active-lyric'); 
            } else {
                elL?.classList.remove('active-lyric');
                elT?.classList.remove('active-lyric');
            }
        });
        
        const liveWrapper = document.getElementById('liveKaraokeWrapper');
        if (isSyncedSong && liveWrapper) {
            liveWrapper.classList.remove('hidden');
            const data = syncData[currentActiveIndex];
            if (data) {
                document.getElementById('liveOriginal').textContent = data.text || '🎵';
                document.getElementById('liveTranslation').textContent = data.translation || '🎵';
            }
        }
        synchronizeHeights();
    }
};

// Handle core DOM injection based on track sync capabilities
const renderSongData = (song) => {
    document.getElementById('songTitle').textContent = song.title;
    document.getElementById('songTitleTranslation').textContent = song.title_translation || '';

    const ui = {
        lyrics: document.getElementById('lyrics'),
        trans: document.getElementById('translation'),
        toggleBtn: document.getElementById('toggleTranslation'),
        liveTransContainer: document.getElementById('liveTransContainer')
    };
    
    ui.lyrics.innerHTML = '';
    ui.trans.innerHTML = '';

    hasTranslationData = song.translation?.some(line => line.trim() !== "");

    if (isSyncedSong) {
        const createLineEl = (id, text, isTrans = false, onClickHandler = null) => {
            const p = document.createElement('p');
            p.className = `lyric-line text-lg ${isTrans && text ? 'trans-text' : ''} ${!text ? 'empty-line' : ''}`;
            if (!isTrans) p.classList.add('text-white');
            if (id) p.id = id;
            p.innerHTML = text || '&nbsp;';
            if (onClickHandler) p.onclick = onClickHandler;
            return p;
        };

        syncData.forEach((item, i) => {
            const seekAction = () => {
                if (player?.seekTo) {
                    player.seekTo(item.time, true);
                    player.playVideo();
                }
            };
            ui.lyrics.appendChild(createLineEl(`lyric-${i}`, item.text, false, seekAction));
            ui.trans.appendChild(createLineEl(`trans-${i}`, item.translation, true, seekAction));
        });

    } else {
        const rawLyrics = song.lyrics || [];
        const rawTrans = song.translation || [];
        const maxLines = Math.max(rawLyrics.length, rawTrans.length);

        for (let i = 0; i < maxLines; i++) {
            const lText = (rawLyrics[i] || "").trim();
            const tText = (rawTrans[i] || "").trim();

            const pL = document.createElement('p');
            pL.className = lText ? 'static-lyric-line' : 'static-empty-line';
            pL.innerHTML = lText || '&nbsp;';
            ui.lyrics.appendChild(pL);

            const pT = document.createElement('p');
            pT.className = tText ? 'static-trans-line' : 'static-empty-line';
            pT.innerHTML = tText || '&nbsp;';
            ui.trans.appendChild(pT);
        }
    }

    isTranslationActive = hasTranslationData;
    updateTranslationUIState(ui.trans, ui.liveTransContainer, ui.toggleBtn);
};

// Manipulate UI layout states and clear ghost gaps on the fly
const updateTranslationUIState = (transBox, liveTransBox, toggleBtn) => {
    const liveInner = document.getElementById('liveKaraokeInner');
    const mainWrapper = document.getElementById('mainLyricsWrapper');

    if (isTranslationActive) {
        transBox.classList.replace('pane-inactive', 'pane-active');
        liveTransBox?.classList.replace('pane-inactive', 'pane-active');
        
        liveInner?.classList.replace('gap-0', 'gap-5');
        mainWrapper?.classList.replace('gap-0', 'gap-6');

        toggleBtn.className = "px-5 py-2.5 bg-white text-black text-sm font-bold rounded-xl transition-colors shadow-md cursor-pointer";
        toggleBtn.textContent = "Sembunyikan Terjemahan";
    } else {
        transBox.classList.replace('pane-active', 'pane-inactive');
        liveTransBox?.classList.replace('pane-active', 'pane-inactive');
        
        liveInner?.classList.replace('gap-5', 'gap-0');
        mainWrapper?.classList.replace('gap-6', 'gap-0');
        
        if (hasTranslationData) {
            toggleBtn.className = "px-5 py-2.5 bg-[#262626] hover:bg-[#333] text-white text-sm font-bold rounded-xl transition-colors shadow-md cursor-pointer";
        } else {
            toggleBtn.className = "px-5 py-2.5 bg-gray-700 text-gray-500 text-sm font-bold rounded-xl transition cursor-not-allowed";
        }
        toggleBtn.textContent = "Tampilkan Terjemahan";
    }
    
    // Smooth Animation Loop: Continuously sync heights across the 400ms CSS flex transition
    // Prevents text wrapping glitches by reading sizes at 60 FPS safely
    const startTimestamp = performance.now();
    const syncLayoutLoop = (currentTime) => {
        synchronizeHeights();
        if (currentTime - startTimestamp < 450) { 
            requestAnimationFrame(syncLayoutLoop);
        }
    };
    requestAnimationFrame(syncLayoutLoop);
};

const setupInteractiveControls = (id) => {
    document.getElementById('backBtn').addEventListener('click', () => window.location.href = 'index.html');
    document.getElementById('editSongBtn').addEventListener('click', () => window.location.href = `edit.html?id=${id}`);
    
    const toggleBtn = document.getElementById('toggleTranslation');
    toggleBtn.addEventListener('click', () => {
        if (!hasTranslationData) return; 

        isTranslationActive = !isTranslationActive;
        updateTranslationUIState(
            document.getElementById('translation'),
            document.getElementById('liveTransContainer'),
            toggleBtn
        );
    });

    document.getElementById('deleteSongBtn').addEventListener('click', async () => {
        if (!confirm('Hapus trek dari database?')) return;
        
        const res = await fetch('/api/songs');
        const tracks = await res.json();
        const updatedTracks = tracks.filter(t => t.id !== id);
        
        await fetch('/api/songs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedTracks)
        });
        window.location.href = 'index.html';
    });
};

const setupTimeShiftControl = (song) => {
    const container = document.getElementById('timeShiftContainer');
    if (!song.is_synced) return container?.classList.add('hidden');
    
    container?.classList.remove('hidden');
    container?.classList.add('flex');

    let offset = 0;
    const display = document.getElementById('shiftDisplay');
    const lrcRegex = /^\[(\d{2}):(\d{2})[.:](\d{2,3})\](.*)/;

    const refreshDisplay = () => {
        display.textContent = `${offset > 0 ? '+' : ''}${offset.toFixed(1)}s`;
        if (offset !== 0) display.classList.add('text-yellow-400');
        else display.classList.remove('text-yellow-400');
    };

    document.getElementById('shiftMinBig').addEventListener('click', () => { offset -= 1.0; refreshDisplay(); });
    document.getElementById('shiftMinSmall').addEventListener('click', () => { offset -= 0.1; refreshDisplay(); });
    document.getElementById('shiftPlusSmall').addEventListener('click', () => { offset += 0.1; refreshDisplay(); });
    document.getElementById('shiftPlusBig').addEventListener('click', () => { offset += 1.0; refreshDisplay(); });

    document.getElementById('applyShiftBtn').addEventListener('click', async (e) => {
        if (offset === 0) return alert('Waktu kompensasi tidak boleh 0.');
        
        const btn = e.target;
        btn.textContent = 'Menyimpan...';
        btn.disabled = true;

        const shiftedLyrics = song.lyrics.map(line => {
            const match = line.match(lrcRegex);
            if (match) {
                const totalSec = (parseInt(match[1]) * 60) + parseInt(match[2]) + (parseInt(match[3]) / (match[3].length === 3 ? 1000 : 100)) + offset;
                const safeSec = Math.max(0, totalSec); 
                
                const m = Math.floor(safeSec / 60).toString().padStart(2, '0');
                const s = Math.floor(safeSec % 60).toString().padStart(2, '0');
                const ms = Math.floor((safeSec % 1) * 100).toString().padStart(2, '0');
                
                return `[${m}:${s}.${ms}]${match[4]}`;
            }
            return line; 
        });

        try {
            const res = await fetch('/api/songs');
            const tracks = await res.json();
            const idx = tracks.findIndex(t => t.id === song.id);
            
            if (idx !== -1) {
                tracks[idx].lyrics = shiftedLyrics;
                const saveReq = await fetch('/api/songs', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(tracks)
                });
                if (saveReq.ok) window.location.reload(); 
            }
        } catch (err) {
            alert('Gagal menerapkan pergeseran waktu LRC.');
            btn.textContent = 'Terapkan';
            btn.disabled = false;
        }
    });
};

window.onYouTubeIframeAPIReady = () => {
    const id = getSongId();
    fetch('/api/songs').then(r => r.json()).then(tracks => {
        const track = tracks.find(t => t.id === id);
        if (!track) {
            return document.body.innerHTML = `<div class="flex h-screen items-center justify-center text-white text-2xl font-bold">Data tidak ditemukan</div>`;
        }

        const transBox = document.getElementById('translation');
        const liveTransBox = document.getElementById('liveTransContainer');
        transBox.classList.add('pane-active');
        liveTransBox?.classList.add('pane-active');

        isSyncedSong = track.is_synced;
        if (isSyncedSong) syncData = parseLRC(track.lyrics, track.translation);

        renderSongData(track);
        setupInteractiveControls(id);
        setupTimeShiftControl(track);

        player = new YT.Player('player', {
            videoId: track.youtube_id,
            width: '100%',
            height: '100%',
            playerVars: { 'rel': 0, 'modestbranding': 1 },
            events: {
                'onStateChange': (e) => {
                    if (e.data === YT.PlayerState.PLAYING && isSyncedSong) {
                        syncInterval = setInterval(() => {
                            if (player?.getCurrentTime) updateHighlight(player.getCurrentTime());
                        }, 50);
                    } else {
                        clearInterval(syncInterval);
                    }
                }
            }
        });
    });
};

let resizeTimer;
window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(synchronizeHeights, 100); 
});