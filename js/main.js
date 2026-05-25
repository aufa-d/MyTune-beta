// Mengambil data dari endpoint utama. Mengembalikan array kosong jika terjadi kegagalan jaringan.
const fetchSongs = async () => {
    try {
        const response = await fetch('/api/songs');
        if (!response.ok) throw new Error('Network response was not ok');
        return await response.json();
    } catch (err) {
        console.error('Failed to load track database:', err);
        return [];
    }
};

// Merender daftar trek ke dalam grid DOM.
const renderTrackGrid = (tracks) => {
    const gridContainer = document.getElementById('songList');
    gridContainer.innerHTML = '';

    if (!tracks.length) {
        gridContainer.innerHTML = '<p class="col-span-full text-center text-gray-500">Tidak ada lagu yang ditemukan.</p>';
        return;
    }

    tracks.forEach(({ id, title, title_translation, youtube_id, created_at, updated_at }) => {
        const created = created_at ? formatDateTime(created_at) : '-';
        const updated = updated_at ? formatDateTime(updated_at) : '-';
        const safeTranslation = title_translation || '';

        // Menggunakan insertAdjacentHTML lebih cepat daripada innerHTML += di dalam loop
        const cardHTML = `
            <div onclick="window.location.href='song.html?id=${id}'" 
                 class="bg-[#121212] p-4 rounded-xl cursor-pointer border border-[#262626] transition-all duration-300 hover:bg-[#1a1a1a] hover:border-gray-600 hover:-translate-y-1 shadow-md">
                <div class="w-full aspect-video mb-4 overflow-hidden rounded-lg">
                    <img src="https://img.youtube.com/vi/${youtube_id}/hqdefault.jpg" 
                         alt="Thumbnail" 
                         class="w-full h-full object-cover transition-transform duration-500 hover:scale-105">
                </div>
                <h3 class="text-xl font-bold text-white truncate w-full" title="${title}">${title}</h3>
                <p class="text-gray-400 truncate w-full mb-3" title="${safeTranslation}">${safeTranslation}</p>
                <div class="border-t border-[#262626] pt-3">
                    <p class="text-[#888] text-xs">Ditambahkan: ${created}</p>
                    <p class="text-[#888] text-xs">Diperbarui: ${updated}</p>
                </div>
            </div>
        `;
        gridContainer.insertAdjacentHTML('beforeend', cardHTML);
    });
};

const initializeSearch = (allTracks) => {
    const searchInput = document.getElementById('searchBox');
    
    // Filter langsung mengevaluasi judul asli dan terjemahan secara case-insensitive
    searchInput.addEventListener('input', (e) => {
        const query = e.target.value.toLowerCase();
        const filteredTracks = allTracks.filter(track =>
            (track.title || '').toLowerCase().includes(query) ||
            (track.title_translation || '').toLowerCase().includes(query)
        );
        renderTrackGrid(filteredTracks);
    });
};

const init = async () => {
    document.getElementById('addSongBtn').addEventListener('click', () => {
        window.location.href = 'add.html';
    });

    const tracks = await fetchSongs();

    // Urutkan default berdasarkan pembaruan terbaru (LIFO)
    tracks.sort((a, b) => {
        const dateA = new Date(a.updated_at || a.created_at || 0);
        const dateB = new Date(b.updated_at || b.created_at || 0);
        return dateB - dateA;
    });

    renderTrackGrid(tracks);
    initializeSearch(tracks);
};

init();