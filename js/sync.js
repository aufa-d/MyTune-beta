let player;
let syncLines = [];
let activeLineIndex = 0;
let playingLineIndex = -1; // State tracking for real-time playback highlight
let monitorInterval;

// Convert raw seconds into standard LRC timestamp format [mm:ss.xx]
const formatToLRCTag = (seconds) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = Math.floor(seconds % 60).toString().padStart(2, '0');
    const ms = Math.floor((seconds % 1) * 100).toString().padStart(2, '0');
    return `[${m}:${s}.${ms}]`;
};

// Parse mixed input (LRC or plain text) into uniform timestamped objects
const parseRawInputLyrics = (rawText) => {
    const lrcRegex = /^\[(\d{2}):(\d{2})[.:](\d{2,3})\](.*)/;
    return rawText.split('\n').map(line => {
        const match = line.match(lrcRegex);
        if (match) {
            const min = parseInt(match[1]) * 60;
            const sec = parseInt(match[2]);
            const ms = parseInt(match[3]) / (match[3].length === 3 ? 1000 : 100);
            return { time: min + sec + ms, text: match[4].trim() };
        }
        return { time: null, text: line.trim() };
    });
};

// Initialize the DOM structure exactly ONCE to preserve native scroll positioning
const initSyncRowsDOM = () => {
    const container = document.getElementById('lyricsSyncList');
    container.innerHTML = '';

    syncLines.forEach((item, index) => {
        const rowHTML = `
            <div id="row-${index}" onclick="setActiveRow(${index})" class="transition-all duration-200">
                <div class="flex items-center gap-4 flex-1 cursor-pointer">
                    <span class="row-number w-6 transition-colors duration-200"></span>
                    <span class="row-time w-24 tracking-tight transition-colors duration-200"></span>
                    <p class="row-text flex-1 transition-colors duration-200"></p>
                </div>
                <div class="row-controls flex items-center gap-1.5 ml-4" onclick="event.stopPropagation()"></div>
            </div>
        `;
        container.insertAdjacentHTML('beforeend', rowHTML);
    });

    updateRowVisuals(); // Apply initial styling states
};

// Perform selective DOM updates (styles and text only) to avoid layout thrashing
const updateRowVisuals = () => {
    syncLines.forEach((item, index) => {
        const isSelected = index === activeLineIndex;
        const isPlaying = index === playingLineIndex;
        const hasTime = item.time !== null;

        const rowEl = document.getElementById(`row-${index}`);
        if (!rowEl) return;

        // Base structural classes
        let rowClasses = "flex items-center justify-between p-3 rounded-xl border transition-all duration-200 cursor-pointer ";
        let textClasses = "row-text text-sm font-semibold flex-1 ";
        let numberClasses = "row-number text-xs font-mono font-bold w-6 ";

        // Dual-Highlight Priority Logic
        if (isSelected && isPlaying) {
            // Teal: Overlapping state (User is focusing on the currently playing line)
            rowClasses += "bg-teal-900/40 border-teal-500/50 shadow-md";
            textClasses += "text-white";
            numberClasses += "text-teal-400";
        } else if (isPlaying) {
            // Green: Karaoke state (Line is currently matching audio playback)
            rowClasses += "bg-green-900/20 border-green-500/40 shadow-sm";
            textClasses += "text-white";
            numberClasses += "text-green-400";
        } else if (isSelected) {
            // Blue: Target edit state (User is ready to stamp this line)
            rowClasses += "bg-blue-900/30 border-blue-500/40 shadow-sm";
            textClasses += "text-white";
            numberClasses += "text-blue-400";
        } else {
            // Dark: Inactive default state
            rowClasses += "bg-[#1a1a1a] border-transparent hover:bg-[#222]";
            textClasses += "text-gray-300";
            numberClasses += "text-gray-600";
        }

        // Apply updated classes
        rowEl.className = rowClasses;
        rowEl.querySelector('.row-number').className = numberClasses;
        rowEl.querySelector('.row-text').className = textClasses;
        
        rowEl.querySelector('.row-number').textContent = index + 1;
        rowEl.querySelector('.row-text').innerHTML = item.text || '<span class="text-gray-600 italic font-normal">Baris Kosong</span>';

        const timeEl = rowEl.querySelector('.row-time');
        timeEl.className = `row-time font-mono text-sm font-black w-24 tracking-tight ${hasTime ? 'text-green-400' : 'text-gray-500'}`;
        timeEl.textContent = hasTime ? formatToLRCTag(item.time) : '[--:--.--]';

        // Update action buttons layout depending on stamp availability
        const controlsEl = rowEl.querySelector('.row-controls');
        controlsEl.innerHTML = `
            ${hasTime ? `<button onclick="seekToTime(${item.time}); event.stopPropagation();" class="p-1.5 bg-[#262626] hover:bg-[#333] text-gray-300 rounded-lg text-xs font-bold transition-colors">▶ Play</button>` : ''}
            <button onclick="stampRow(${index}); event.stopPropagation();" class="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition-colors">Set</button>
            ${hasTime ? `
                <button onclick="adjustRowTime(${index}, -0.1); event.stopPropagation();" class="px-2 py-1.5 bg-[#262626] hover:bg-[#333] text-gray-400 rounded-lg text-xs font-mono font-bold transition-colors">-0.1</button>
                <button onclick="adjustRowTime(${index}, 0.1); event.stopPropagation();" class="px-2 py-1.5 bg-[#262626] hover:bg-[#333] text-gray-400 rounded-lg text-xs font-mono font-bold transition-colors">+0.1</button>
                <button onclick="clearRowTime(${index}); event.stopPropagation();" class="px-2 py-1.5 bg-red-950/40 border border-red-900/60 hover:bg-red-900 text-red-200 rounded-lg text-xs font-bold transition-colors">✕</button>
            ` : ''}
        `;
    });
};

// Evaluate the precise playback position against all recorded timestamps
const updatePlaybackHighlight = (currentTime) => {
    if (!syncLines.length) return;

    let newIdx = -1;
    let maxTime = -1;
    for (let i = 0; i < syncLines.length; i++) {
        // Locate the most recent stamped line that does not exceed current video time
        if (syncLines[i].time !== null && syncLines[i].time <= currentTime && syncLines[i].time >= maxTime) {
            newIdx = i;
            maxTime = syncLines[i].time;
        }
    }

    if (newIdx !== playingLineIndex) {
        playingLineIndex = newIdx;
        updateRowVisuals(); // Safe partial repaint
    }
};

window.setActiveRow = (index) => {
    activeLineIndex = index;
    updateRowVisuals();
    
    const activeElement = document.getElementById(`row-${index}`);
    if (activeElement) {
        activeElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
};

window.stampRow = (index) => {
    if (!player?.getCurrentTime) return;
    syncLines[index].time = player.getCurrentTime();
    updateRowVisuals();
};

window.clearRowTime = (index) => {
    syncLines[index].time = null;
    updateRowVisuals();
};

window.adjustRowTime = (index, delta) => {
    if (syncLines[index].time !== null) {
        syncLines[index].time = Math.max(0, syncLines[index].time + delta);
        updateRowVisuals();
    }
};

window.seekToTime = (time) => {
    if (player?.seekTo) {
        player.seekTo(time, true);
        player.playVideo();
    }
};

// High-frequency polling for real-time UI clock and karaoke highlight updates
const startClockMonitor = () => {
    const clockDisplay = document.getElementById('currentTimeDisplay');
    monitorInterval = setInterval(() => {
        if (player?.getCurrentTime) {
            const rawSec = player.getCurrentTime();
            const min = Math.floor(rawSec / 60).toString().padStart(2, '0');
            const sec = Math.floor(rawSec % 60).toString().padStart(2, '0');
            const ms = Math.floor((rawSec % 1) * 100).toString().padStart(2, '0');
            
            clockDisplay.textContent = `${min}:${sec}.${ms}`;
            updatePlaybackHighlight(rawSec); // Synchronize active karaoke state
        }
    }, 30);
};

// Bootstrap YouTube player and inject session data
window.onYouTubeIframeAPIReady = () => {
    const trackId = sessionStorage.getItem('myTune_sync_trackId');
    const youtubeId = sessionStorage.getItem('myTune_sync_youtubeId');
    const rawLyrics = sessionStorage.getItem('myTune_sync_lyrics') || "";

    if (!trackId || !youtubeId) return window.location.href = 'index.html';

    syncLines = parseRawInputLyrics(rawLyrics);
    initSyncRowsDOM();

    player = new YT.Player('player', {
        videoId: youtubeId,
        width: '100%',
        height: '100%',
        playerVars: { 'rel': 0, 'modestbranding': 1 },
        events: {
            'onReady': () => startClockMonitor(),
            'onStateChange': (e) => {
                if (e.data !== YT.PlayerState.PLAYING) clearInterval(monitorInterval);
                else startClockMonitor();
            }
        }
    });
};

// Keyboard event interceptor for DAW-like hotkey controls
document.addEventListener('keydown', (e) => {
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') return;

    switch (e.code) {
        case 'Space':
            e.preventDefault(); 
            if (player?.getCurrentTime && activeLineIndex < syncLines.length) {
                syncLines[activeLineIndex].time = player.getCurrentTime();
                if (activeLineIndex < syncLines.length - 1) {
                    window.setActiveRow(activeLineIndex + 1);
                } else {
                    updateRowVisuals();
                }
            }
            break;

        case 'Backspace':
            e.preventDefault(); 
            syncLines[activeLineIndex].time = null;
            if (activeLineIndex > 0) {
                window.setActiveRow(activeLineIndex - 1);
            } else {
                updateRowVisuals();
            }
            break;

        case 'ArrowLeft':
            e.preventDefault();
            window.adjustRowTime(activeLineIndex, -0.1);
            break;

        case 'ArrowRight':
            e.preventDefault();
            window.adjustRowTime(activeLineIndex, 0.1);
            break;

        case 'ArrowUp':
            e.preventDefault();
            if (activeLineIndex > 0) window.setActiveRow(activeLineIndex - 1);
            break;

        case 'ArrowDown':
            e.preventDefault();
            if (activeLineIndex < syncLines.length - 1) window.setActiveRow(activeLineIndex + 1);
            break;

        case 'Enter':
            e.preventDefault();
            if (syncLines[activeLineIndex].time !== null) {
                window.seekToTime(syncLines[activeLineIndex].time);
            }
            break;
    }
});

// Serialize objects back to LRC string and pass to parent window via sessionStorage
document.getElementById('saveReturnBtn').addEventListener('click', () => {
    const formattedResult = syncLines.map(item => {
        if (item.time !== null) {
            const m = Math.floor(item.time / 60).toString().padStart(2, '0');
            const s = Math.floor(item.time % 60).toString().padStart(2, '0');
            const ms = Math.floor((item.time % 1) * 100).toString().padStart(2, '0');
            return `[${m}:${s}.${ms}]${item.text}`;
        }
        return item.text;
    }).join('\n');

    const trackId = sessionStorage.getItem('myTune_sync_trackId');
    sessionStorage.setItem('myTune_return_lyrics', formattedResult);
    sessionStorage.removeItem('myTune_sync_lyrics');
    window.location.href = `edit.html?id=${trackId}`;
});

document.getElementById('cancelBtn').addEventListener('click', () => {
    const trackId = sessionStorage.getItem('myTune_sync_trackId');
    sessionStorage.removeItem('myTune_sync_lyrics');
    window.location.href = `edit.html?id=${trackId}`;
});