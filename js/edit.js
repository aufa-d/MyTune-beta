const toggleUIState = (element, stateClass, altClass) => {
    if (!element) return;
    element.classList.remove(altClass);
    element.classList.add(stateClass);
};

const updateVideoPreview = (youtubeId) => {
    const container = document.getElementById('videoPreviewContainer');
    const player = document.getElementById('videoPreviewPlayer');
    if (container && player && youtubeId) {
        player.src = `https://www.youtube.com/embed/${youtubeId}`;
        container.classList.remove('hidden');
    }
};

const initYoutubeFetcher = () => {
    const fetchBtn = document.getElementById('fetchYoutubeBtn');
    if (!fetchBtn) return;

    fetchBtn.addEventListener('click', async () => {
        const url = document.getElementById('youtubeUrl').value.trim();
        const youtubeId = extractYouTubeId(url);
        
        if (!youtubeId) return alert('Tautan YouTube tidak valid.');

        updateVideoPreview(youtubeId);
        
        try {
            fetchBtn.textContent = "Mencari...";
            fetchBtn.disabled = true;

            const res = await fetch(`https://noembed.com/embed?dataType=json&url=${encodeURIComponent(url)}`);
            const data = await res.json();

            if (data.title) {
                document.getElementById('title').value = data.title;
                const aspect = (data.width && data.height) ? (data.width / data.height).toFixed(2) : 1.77;
                document.getElementById('editSongForm').dataset.aspectRatio = aspect;
            }
        } catch (err) {
            console.error(err);
        } finally {
            fetchBtn.textContent = "Ekstrak Info";
            fetchBtn.disabled = false;
        }
    });
};

const initLyricsFetcher = () => {
    const searchBtn = document.getElementById('searchLyricsBtn');
    const syncToggleBtn = document.getElementById('syncToggle');
    const syncLabel = document.getElementById('syncLabel');
    const lyricsBox = document.getElementById('lyrics');

    if (!searchBtn) return;

    let isSyncMode = syncLabel?.textContent.includes('Sinkron') || false;

    if (syncToggleBtn) {
        syncToggleBtn.addEventListener('click', () => {
            isSyncMode = !isSyncMode;
            const dot = document.getElementById('syncDot');
            
            if (isSyncMode) {
                toggleUIState(syncToggleBtn, 'bg-blue-600', 'bg-gray-600');
                toggleUIState(dot, 'translate-x-6', 'translate-x-1');
                syncLabel.textContent = 'Mode Sinkron (LRC)';
            } else {
                toggleUIState(syncToggleBtn, 'bg-gray-600', 'bg-blue-600');
                toggleUIState(dot, 'translate-x-1', 'translate-x-6');
                syncLabel.textContent = 'Mode Teks Biasa';
            }
        });
    }

    searchBtn.addEventListener('click', async () => {
        const query = document.getElementById('title')?.value.trim() || '';
        const ytUrl = document.getElementById('youtubeUrl')?.value.trim() || '';

        if (!query && !ytUrl) {
            return alert('Harap isi Judul atau Tautan YouTube.');
        }

        try {
            searchBtn.textContent = 'Mencari...';
            searchBtn.disabled = true;

            const response = await fetch(`/api/lyrics?q=${encodeURIComponent(query)}&url=${encodeURIComponent(ytUrl)}&sync=${isSyncMode}`);
            const data = await response.json();

            if (response.ok && data.lyrics) {
                lyricsBox.value = data.lyrics;
                window.cachedSyncLyrics = data.lyrics; 
                lyricsBox.dispatchEvent(new Event('input'));
                
                lyricsBox.classList.add('ring-2', 'ring-green-500');
                setTimeout(() => lyricsBox.classList.remove('ring-2', 'ring-green-500'), 1500);
            } else {
                alert(data.error || 'Lirik tidak tersedia.');
            }
        } catch (err) {
            alert('Kesalahan komunikasi peladen.');
        } finally {
            searchBtn.textContent = 'Cari Lirik';
            searchBtn.disabled = false;
        }
    });
};

const initEditForm = (originalTrack) => {
    const form = document.getElementById('editSongForm');
    
    ['lyrics', 'translation'].forEach(id => {
        const box = document.getElementById(id);
        if (box) {
            box.addEventListener('input', () => {
                box.style.height = 'auto';
                box.style.height = `${Math.min(box.scrollHeight, window.innerHeight * 0.6)}px`;
            });
        }
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const syncLabel = document.getElementById('syncLabel');
        const timestamp = new Date().toISOString();

        const updatedTrack = {
            id: originalTrack.id, 
            title: document.getElementById('title').value.trim(),
            title_translation: document.getElementById('titleTranslation').value.trim(),
            youtube_id: extractYouTubeId(document.getElementById('youtubeUrl').value) || originalTrack.youtube_id,
            aspect_ratio: form.dataset.aspectRatio || originalTrack.aspect_ratio || 1.77,
            lyrics: document.getElementById('lyrics').value.split('\n'),
            translation: document.getElementById('translation').value.split('\n'),
            is_synced: syncLabel ? syncLabel.textContent.includes('Sinkron') : false,
            created_at: originalTrack.created_at || timestamp,
            updated_at: timestamp
        };

        try {
            const res = await fetch('/api/songs');
            const tracks = await res.json();
            const idx = tracks.findIndex(s => s.id === originalTrack.id);
            
            if (idx !== -1) tracks[idx] = updatedTrack;

            const saveReq = await fetch('/api/songs', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(tracks)
            });

            if (saveReq.ok) window.location.href = `song.html?id=${originalTrack.id}`; 
        } catch (err) {
            alert('Gagal mengaplikasikan pembaruan data.');
        }
    });
};

const setupManualSyncBridge = (trackId) => {
    const manualBtn = document.getElementById('manualSyncBtn');
    if (!manualBtn) return;

    manualBtn.addEventListener('click', () => {
        const lyricsText = document.getElementById('lyrics').value;
        const urlInput = document.getElementById('youtubeUrl').value;
        const youtubeId = extractYouTubeId(urlInput);

        if (!youtubeId) return alert('Tentukan tautan YouTube yang valid terlebih dahulu.');

        // Lempar keadaan saat ini ke sessionStorage sebelum pindah halaman
        sessionStorage.setItem('myTune_sync_trackId', trackId);
        sessionStorage.setItem('myTune_sync_youtubeId', youtubeId);
        sessionStorage.setItem('myTune_sync_lyrics', lyricsText);

        window.location.href = 'sync.html';
    });
};

const bootstrapper = async () => {
    const targetId = new URLSearchParams(window.location.search).get('id');
    if (!targetId) return window.location.href = 'index.html';

    try {
        const res = await fetch('/api/songs');
        const tracks = await res.json();
        const targetTrack = tracks.find(s => s.id === targetId);
        
        if (!targetTrack) return window.location.href = 'index.html';

        document.getElementById('title').value = targetTrack.title || '';
        document.getElementById('titleTranslation').value = targetTrack.title_translation || '';
        document.getElementById('youtubeUrl').value = `https://www.youtube.com/watch?v=${targetTrack.youtube_id}`;
        
        const lyricsBox = document.getElementById('lyrics');
        if (lyricsBox) {
            lyricsBox.value = (targetTrack.lyrics || []).join('\n');
            lyricsBox.style.height = `${lyricsBox.scrollHeight}px`;
        }

        const transBox = document.getElementById('translation');
        if (transBox) {
            transBox.value = (targetTrack.translation || []).join('\n');
            transBox.style.height = `${transBox.scrollHeight}px`;
        }

        if (targetTrack.is_synced) {
            const syncToggle = document.getElementById('syncToggle');
            if (syncToggle) {
                toggleUIState(syncToggle, 'bg-blue-600', 'bg-gray-600');
                toggleUIState(document.getElementById('syncDot'), 'translate-x-6', 'translate-x-1');
                document.getElementById('syncLabel').textContent = 'Mode Sinkron (LRC)';
            }
        }

        updateVideoPreview(targetTrack.youtube_id);
        
        initEditForm(targetTrack);
        initYoutubeFetcher();
        initLyricsFetcher();
        setupManualSyncBridge(targetTrack.id);

        // INTERSEPTOR: Cek apakah ada data balikan dari halaman sync.html
        const returnedLyrics = sessionStorage.getItem('myTune_return_lyrics');
        if (returnedLyrics) {
            if (lyricsBox) {
                lyricsBox.value = returnedLyrics;
                lyricsBox.dispatchEvent(new Event('input'));
            }
            // Otomatis paksa sistem ke mode sync aktif
            const syncToggle = document.getElementById('syncToggle');
            if (syncToggle) {
                toggleUIState(syncToggle, 'bg-blue-600', 'bg-gray-600');
                toggleUIState(document.getElementById('syncDot'), 'translate-x-6', 'translate-x-1');
                document.getElementById('syncLabel').textContent = 'Mode Sinkron (LRC)';
            }
            // Bersihkan flag agar tidak memicu interseptor berulang pada refresh normal
            sessionStorage.removeItem('myTune_return_lyrics');
        }

    } catch (err) {
        console.error('Initialization failed:', err);
    }
};

document.addEventListener('DOMContentLoaded', bootstrapper);