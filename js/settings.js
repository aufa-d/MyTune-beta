document.addEventListener('DOMContentLoaded', async () => {
    const form = document.getElementById('settingsForm');
    const selectors = {
        llm: document.getElementById('llmSelect'),
        apiKeyContainer: document.getElementById('apiKeyContainer'),
        apiKeyLabel: document.getElementById('apiKeyLabel'),
        apiKeyInput: document.getElementById('apiKeyInput'),
        model: document.getElementById('modelSelect'),
        prompt: document.getElementById('promptInput'),
        saveBtn: document.getElementById('saveBtn')
    };

    // State penyimpan kunci secara sementara untuk menghindari reset saat pengguna mengganti LLM dropdown
    const state = {
        llm: 'Gemini AI',
        geminiKey: '',
        ollamaToken: ''
    };

    const cloudModels = [
        { id: 'gpt-oss:20b-cloud', name: 'GPT-OSS (20B Cloud)' },
        { id: 'gpt-oss:120b-cloud', name: 'GPT-OSS (120B Cloud)' },
        { id: 'qwen3.5:cloud', name: 'Qwen 3.5 (Standard Cloud)' },
        { id: 'qwen3.5:397b-cloud', name: 'Qwen 3.5 (397B Cloud)' }
    ];

    const geminiModels = [
        { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
        { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' }
    ];

    const refreshInterface = (activeLlm, previousLlm = null) => {
        // Bekukan nilai input sebelumnya ke memori
        if (previousLlm === 'Gemini AI') state.geminiKey = selectors.apiKeyInput.value;
        if (previousLlm === 'Ollama Cloud') state.ollamaToken = selectors.apiKeyInput.value;

        selectors.model.innerHTML = '';
        
        if (activeLlm === 'Ollama Cloud') {
            selectors.apiKeyContainer.style.display = 'flex';
            selectors.apiKeyLabel.textContent = "Autentikasi Ollama (Token)";
            selectors.apiKeyInput.placeholder = "Masukkan Token Cloud Bearer...";
            selectors.apiKeyInput.value = state.ollamaToken;

            cloudModels.forEach(m => {
                selectors.model.insertAdjacentHTML('beforeend', `<option value="${m.id}">${m.name}</option>`);
            });
        } else {
            selectors.apiKeyContainer.style.display = 'flex';
            selectors.apiKeyLabel.textContent = "Kunci API Gemini";
            selectors.apiKeyInput.placeholder = "Masukkan kredensial API...";
            selectors.apiKeyInput.value = state.geminiKey;

            geminiModels.forEach(m => {
                selectors.model.insertAdjacentHTML('beforeend', `<option value="${m.id}">${m.name}</option>`);
            });
        }
        state.llm = activeLlm;
    };

    // Listener interaksi antar muka
    let previousState = 'Gemini AI';
    selectors.llm.addEventListener('change', (e) => {
        refreshInterface(e.target.value, previousState);
        previousState = e.target.value;
    });

    // Inisialisasi awal (Fetch konfirgurasi)
    try {
        const response = await fetch('/api/config');
        const configData = await response.json();
        
        if (configData) {
            state.geminiKey = configData.gemini_api_key || '';
            state.ollamaToken = configData.ollama_cloud_token || ''; 
            selectors.llm.value = configData.llm || 'Gemini AI';
            previousState = selectors.llm.value;
            
            refreshInterface(selectors.llm.value);
            
            // Setel model dan prompt jika ada di sistem sebelumnya
            if (Array.from(selectors.model.options).some(opt => opt.value === configData.model)) {
                selectors.model.value = configData.model;
            }
            selectors.prompt.value = configData.prompt || '';
        }
    } catch (err) {
        console.error("Konfigurasi layanan gagal dimuat:", err);
    }

    // Submit Action
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        selectors.saveBtn.textContent = 'Menyimpan...';
        selectors.saveBtn.disabled = true;
        
        // Ekstraksi paksa nilai saat ini sebelum submit
        if (selectors.llm.value === 'Gemini AI') state.geminiKey = selectors.apiKeyInput.value;
        if (selectors.llm.value === 'Ollama Cloud') state.ollamaToken = selectors.apiKeyInput.value;

        const payload = {
            llm: selectors.llm.value,
            gemini_api_key: state.geminiKey,
            ollama_cloud_token: state.ollamaToken, 
            model: selectors.model.value,
            prompt: selectors.prompt.value.trim()
        };

        try {
            const req = await fetch('/api/config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (req.ok) alert('Preferensi Sistem AI Berhasil Disimpan!');
        } catch (err) {
            alert('Gangguan koneksi, pengaturan tidak dapat disimpan.');
        } finally {
            selectors.saveBtn.textContent = 'Simpan Preferensi';
            selectors.saveBtn.disabled = false;
        }
    });
});