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
        
        if (!youtubeId) return alert('Tautan YouTube tidak valid. Harap periksa kembali.');

        updateVideoPreview(youtubeId);
        
        try {
            fetchBtn.textContent = "Mencari...";
            fetchBtn.disabled = true;

            const res = await fetch(`https://noembed.com/embed?dataType=json&url=${encodeURIComponent(url)}`);
            const data = await res.json();
            
            if (data.title) {
                document.getElementById('title').value = data.title;
                // Simpan rasio aspek ke dataset form untuk digunakan saat submit
                const aspect = (data.width && data.height) ? (data.width / data.height).toFixed(2) : 1.77;
                document.getElementById('addSongForm').dataset.aspectRatio = aspect;
            }
        } catch (err) {
            console.error('Metadata extraction failed:', err);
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

    let isSyncMode = false;

    // Logika UI untuk Toggle Sinkronisasi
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
            alert('Judul lagu atau Tautan YouTube wajib diisi untuk pencarian otomatis.');
            return;
        }

        try {
            searchBtn.textContent = 'Mencari...';
            searchBtn.disabled = true;

            const response = await fetch(`/api/lyrics?q=${encodeURIComponent(query)}&url=${encodeURIComponent(ytUrl)}&sync=${isSyncMode}`);
            const data = await response.json();

            if (response.ok && data.lyrics) {
                lyricsBox.value = data.lyrics;
                window.cachedSyncLyrics = data.lyrics; // Cache untuk auto-translate
                
                // Trigger event manual agar auto-resize text-area bekerja
                lyricsBox.dispatchEvent(new Event('input'));
                
                // Visual feedback
                lyricsBox.classList.add('ring-2', 'ring-green-500');
                setTimeout(() => lyricsBox.classList.remove('ring-2', 'ring-green-500'), 1500);
            } else {
                alert(data.error || 'Lirik tidak ditemukan di basis data MyTune.');
            }
        } catch (err) {
            alert('Gagal terhubung ke peladen pencarian lirik.');
        } finally {
            searchBtn.textContent = 'Cari Lirik';
            searchBtn.disabled = false;
        }
    });
};

const initSubmissionForm = () => {
    const form = document.getElementById('addSongForm');
    
    // Auto-resize untuk text area agar nyaman saat mengedit teks panjang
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
        
        const urlInput = document.getElementById('youtubeUrl').value.trim();
        const youtubeId = extractYouTubeId(urlInput);
        const title = document.getElementById('title').value.trim();
        
        if (!title || !youtubeId) return alert('Data wajib (Judul & Tautan YouTube) belum lengkap.');

        const syncLabel = document.getElementById('syncLabel');
        const timestamp = new Date().toISOString();
        const safeId = `track-${Date.now()}`;
        
        const payload = {
            id: safeId,
            title,
            title_translation: document.getElementById('titleTranslation').value.trim(),
            youtube_id: youtubeId,
            aspect_ratio: form.dataset.aspectRatio || 1.77,
            // Split berdasarkan baris baru untuk disimpan sebagai array di JSON
            lyrics: document.getElementById('lyrics').value.split('\n'),
            translation: document.getElementById('translation').value.split('\n'),
            is_synced: syncLabel ? syncLabel.textContent.includes('Sinkron') : false,
            created_at: timestamp,
            updated_at: timestamp
        };

        try {
            const res = await fetch('/api/songs');
            const tracks = await res.json();
            
            // Mencegah duplikasi video yang sama
            if (tracks.some(track => track.youtube_id === payload.youtube_id)) {
                return alert('Trek dari video ini sudah tersedia di dalam pangkalan data.');
            }
            
            tracks.push(payload);
            const saveReq = await fetch('/api/songs', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(tracks)
            });
            
            if (saveReq.ok) window.location.href = 'index.html';
            
        } catch (err) {
            alert('Kesalahan internal saat menyimpan data trek.');
        }
    });
};

document.addEventListener('DOMContentLoaded', () => {
    initSubmissionForm();
    initYoutubeFetcher();
    initLyricsFetcher();
});