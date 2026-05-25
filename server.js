const express = require('express');
const fs = require('fs/promises');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.static(__dirname));

const DATA_DIR = path.join(__dirname, 'data');
const INDEX_PATH = path.join(DATA_DIR, 'index.json');
const CONFIG_PATH = path.join(DATA_DIR, 'api.json');

// Memastikan direktori dan file default tersedia saat server menyala
async function initializeData() {
    try {
        await fs.mkdir(DATA_DIR, { recursive: true });
        
        await fs.access(INDEX_PATH).catch(() => fs.writeFile(INDEX_PATH, '[]', 'utf8'));
        
        await fs.access(CONFIG_PATH).catch(() => {
            const defaultConfig = {
                llm: "Gemini AI",
                gemini_api_key: "",
                ollama_cloud_token: "",
                model: "gemini-2.5-flash",
                prompt: ""
            };
            return fs.writeFile(CONFIG_PATH, JSON.stringify(defaultConfig, null, 2), 'utf8');
        });
    } catch (err) {
        console.error("Failed to initialize data files:", err);
    }
}
initializeData();

// --- Manajemen Data Lagu ---

app.get('/api/songs', async (req, res) => {
    try {
        const data = await fs.readFile(INDEX_PATH, 'utf8');
        res.json(JSON.parse(data || '[]'));
    } catch {
        res.json([]);
    }
});

app.post('/api/songs', async (req, res) => {
    try {
        await fs.writeFile(INDEX_PATH, JSON.stringify(req.body, null, 2), 'utf8');
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Gagal menyimpan data lagu.' });
    }
});

// --- Konfigurasi LLM ---

app.get('/api/config', async (req, res) => {
    try {
        const data = await fs.readFile(CONFIG_PATH, 'utf8');
        res.json(JSON.parse(data));
    } catch {
        res.json({});
    }
});

app.post('/api/config', async (req, res) => {
    try {
        await fs.writeFile(CONFIG_PATH, JSON.stringify(req.body, null, 2), 'utf8');
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Gagal menyimpan konfigurasi.' });
    }
});

// --- Gateway Terjemahan (Gemini & Ollama Cloud) ---

app.post('/api/translate', async (req, res) => {
    try {
        const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
        const { title, lyrics } = req.body;

        if (!config.prompt) return res.status(400).json({ error: "System prompt belum diatur." });
        if (!lyrics) return res.status(400).json({ error: "Data lirik diperlukan." });

        const userMessage = `Judul:\n${title || "Tidak diketahui"}\n\nLirik:\n${lyrics}`;
        let translatedText = "";

        if (config.llm === "Ollama Cloud") {
            if (!config.ollama_cloud_token) return res.status(400).json({ error: "Ollama Cloud token kosong." });

            const response = await fetch("https://ollama.com/api/generate", {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${config.ollama_cloud_token}`
                },
                body: JSON.stringify({
                    model: config.model,
                    system: config.prompt,
                    prompt: userMessage,
                    stream: false
                })
            });

            if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                throw new Error(errData.error || response.statusText);
            }

            const data = await response.json();
            translatedText = data.response;

        } else {
            if (!config.gemini_api_key) return res.status(400).json({ error: "API Key Gemini kosong." });

            const genAI = new GoogleGenerativeAI(config.gemini_api_key);
            const model = genAI.getGenerativeModel({
                model: config.model,
                systemInstruction: config.prompt
            });

            const result = await model.generateContent(userMessage);
            translatedText = result.response.text();
        }

        res.json({ translatedText: translatedText.trim() });
    } catch (error) {
        console.error("Translation error:", error.message);
        res.status(500).json({ error: error.message || "Terjadi kesalahan internal pada layanan AI." });
    }
});

// --- Ekstraksi & Metadata ---

// Membersihkan raw string YouTube menjadi artis dan judul standar
function extractMetadata(rawTitle = "", channelName = "") {
    const safeChannel = channelName.replace(/\s*-\s*Topic|Official|VEVO|Channel|Music/ig, '').trim();
    let cleanTitle = rawTitle
        .replace(/（/g, '(').replace(/）/g, ')')
        .replace(/\[.*?\]|\(.*?\)|【.*?】/g, '')
        .trim();

    let artist = safeChannel;
    let title = cleanTitle;

    if (cleanTitle.includes(' - ')) {
        [artist, ...title] = cleanTitle.split(' - ');
        title = title.join(' - ');
    } else if (cleanTitle.includes(' | ')) {
        [artist, ...title] = cleanTitle.split(' | ');
        title = title.join(' | ');
    } else {
        const regex = new RegExp(safeChannel, 'ig');
        let potentialTitle = cleanTitle.replace(regex, '').replace(/^[-:]\s*|\s*[-:]$/g, '').trim();
        if (potentialTitle.length > 1) title = potentialTitle;
    }

    const quoteMatch = title.match(/["“”「」『』](.*?)["“”「」『』]/);
    if (quoteMatch) title = quoteMatch[1];

    return { artist: artist.trim(), title: title.trim() };
}

app.get('/api/youtube-info', async (req, res) => {
    const { url } = req.query;
    if (!url) return res.status(400).json({ error: 'URL tidak valid.' });

    try {
        const response = await fetch(`https://noembed.com/embed?dataType=json&url=${encodeURIComponent(url)}`);
        const data = await response.json();
        
        if (data.error) return res.status(404).json({ error: 'Video tidak ditemukan.' });

        const metadata = extractMetadata(data.title, data.author_name);
        res.json({
            parsed_title: `${metadata.artist} - ${metadata.title}`,
            original_title: data.title,
            author: data.author_name,
            aspect_ratio: (data.width && data.height) ? (data.width / data.height).toFixed(2) : 1.77
        });
    } catch (error) {
        res.status(500).json({ error: 'Gagal mengekstrak metadata YouTube.' });
    }
});

// --- Pencarian Lirik ---

app.get('/api/lyrics', async (req, res) => {
    const query = req.query.q?.trim() || "";
    const videoUrl = req.query.url?.trim() || "";
    const isSync = req.query.sync === 'true';

    let target = { artist: '', title: query };

    // Gunakan metadata YouTube sebagai kueri fallback jika URL tersedia
    if (videoUrl && /youtu\.?be/.test(videoUrl)) {
        try {
            const ytRes = await fetch(`https://noembed.com/embed?dataType=json&url=${encodeURIComponent(videoUrl)}`);
            const ytData = await ytRes.json();
            if (ytData?.title) target = extractMetadata(ytData.title, ytData.author_name);
        } catch (err) {
            // Abaikan jika gagal (lanjut pakai query string)
        }
    }

    const finalQuery = `${target.artist} ${target.title}`.trim();
    if (!finalQuery) return res.status(400).json({ error: "Parameter pencarian tidak valid." });

    try {
        // Provider Utama: Paxsenix (Apple Music)
        try {
            const searchRes = await fetch(`https://lyrics.paxsenix.org/apple-music/search?q=${encodeURIComponent(finalQuery)}`);
            const searchData = await searchRes.json();

            if (searchData?.length > 0) {
                const match = searchData.find(item => 
                    JSON.stringify(item).toLowerCase().includes(target.title.toLowerCase())
                ) || searchData[0];

                const trackId = match.id || match.trackId || match.track_id;
                
                if (trackId) {
                    const lyricRes = await fetch(`https://lyrics.paxsenix.org/apple-music/lyrics?id=${trackId}`);
                    const lyricData = await lyricRes.json();

                    if (!lyricData.error) {
                        const rawLines = lyricData.content || lyricData.lyrics || lyricData.data || (Array.isArray(lyricData) ? lyricData : []);
                        let syncVersion = "", unsyncVersion = "";

                        rawLines.forEach(line => {
                            // Ekstrak vokal utama
                            let textStr = Array.isArray(line.text) ? line.text.map(t => t.text).join('') : (line.text || line.words || line.line || '');
                            if (Array.isArray(line.syllables)) textStr = line.syllables.map(s => s.text).join('');

                            // Gabungkan vokal latar ke dalam tanda kurung
                            let bgStr = Array.isArray(line.backgroundText) ? line.backgroundText.map(t => t.text).join('') : (line.backgroundText || '');
                            if (bgStr.trim()) {
                                textStr += bgStr.trim().startsWith('(') ? ` ${bgStr.trim()}` : ` (${bgStr.trim()})`;
                            }

                            const cleanText = textStr.trim();
                            unsyncVersion += cleanText + '\n';

                            // Injeksi tag waktu jika meminta mode Sync
                            if (isSync && line.timestamp !== undefined) {
                                const totalSec = Number(line.timestamp) / 1000;
                                const min = Math.floor(totalSec / 60).toString().padStart(2, '0');
                                const sec = (totalSec % 60).toFixed(2).padStart(5, '0');
                                syncVersion += `[${min}:${sec}]${cleanText}\n`;
                            } else {
                                syncVersion += cleanText + '\n';
                            }
                        });

                        if (syncVersion.trim()) {
                            return res.json({ lyrics: syncVersion.trim(), rawUnsync: unsyncVersion.trim() });
                        }
                    }
                }
            }
        } catch (e) {
            console.log("Paxsenix API failed, switching to LRCLIB.");
        }

        // Provider Fallback: LRCLIB
        let lrcRes = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(finalQuery)}`);
        let lrcData = await lrcRes.json();

        // Coba ulang dengan judul spesifik jika kueri artis+judul tidak ketemu
        if (!lrcData?.length) {
            lrcRes = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(target.title)}`);
            lrcData = await lrcRes.json();
        }

        if (lrcData?.length > 0) {
            const track = lrcData[0];
            let syncVer = isSync ? (track.syncedLyrics || track.plainLyrics) : (track.plainLyrics || track.syncedLyrics);
            let unsyncVer = track.plainLyrics || track.syncedLyrics;

            // Bersihkan tag waktu jika fallback salah mengembalikan data
            if (unsyncVer) unsyncVer = unsyncVer.replace(/\[\d{2}:\d{2}.\d{2,3}\]/g, '').trim();
            if (!isSync && syncVer) syncVer = syncVer.replace(/\[\d{2}:\d{2}.\d{2,3}\]/g, '').trim();

            return res.json({ lyrics: syncVer || "", rawUnsync: unsyncVer || "" });
        }

        throw new Error("Lirik tidak ditemukan di semua provider.");

    } catch (error) {
        res.status(404).json({ error: error.message || "Lirik tidak ditemukan." });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`MyTune Server berjalan di: http://localhost:${PORT}`));