document.addEventListener('DOMContentLoaded', () => {
    const ui = {
        btn: document.getElementById('translateBtn'),
        output: document.getElementById('translation'),
        titleOut: document.getElementById('titleTranslation'),
        titleIn: document.getElementById('title'),
        lyricsIn: document.getElementById('lyrics')
    };

    if (!ui.btn || !ui.output) return;

    // Memastikan lirik berhasil diekstrak meskipun format respons AI tidak sempurna
    const parseAIResponse = (rawText) => {
        let finalLyrics = rawText;
        let finalTitle = "";

        const codeStart = rawText.indexOf('```');
        if (codeStart !== -1) {
            const textStart = rawText.indexOf('\n', codeStart);
            const codeEnd = rawText.lastIndexOf('```');

            // Ekstraksi blok kode lirik
            finalLyrics = (codeEnd === codeStart) 
                ? rawText.substring(textStart + 1).trim()
                : rawText.substring(textStart + 1, codeEnd).trim();

            // Ekstraksi teks sebelum lirik untuk mendeteksi terjemahan judul
            const titlePart = rawText.substring(0, codeStart).replace(/\*/g, '').trim();
            const titleLine = titlePart.split('\n').find(line => line.includes('(') && line.includes(')')) || titlePart;
            
            const lastOpen = titleLine.lastIndexOf('(');
            const lastClose = titleLine.lastIndexOf(')');

            finalTitle = (lastOpen !== -1 && lastClose > lastOpen)
                ? titleLine.substring(lastOpen + 1, lastClose).trim()
                : titleLine.replace(/^judul:\s*/i, '').trim();
        }

        return { finalLyrics, finalTitle };
    };

    ui.btn.addEventListener('click', async () => {
        const currentTitle = ui.titleIn?.value.trim() || "";
        const lyricsToTranslate = ui.lyricsIn?.value.trim() || "";

        if (!lyricsToTranslate) {
            return alert("Lirik kosong. Harap isi data lirik sebelum melakukan terjemahan.");
        }

        try {
            ui.btn.disabled = true;
            ui.btn.classList.replace('bg-green-600', 'bg-gray-600');
            ui.btn.textContent = "Menerjemahkan...";

            const response = await fetch('/api/translate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: currentTitle, lyrics: lyricsToTranslate })
            });

            const data = await response.json();

            if (response.ok && data.translatedText) {
                const { finalLyrics, finalTitle } = parseAIResponse(data.translatedText);

                // Trigger event manual agar tinggi textarea beradaptasi dengan teks baru
                ui.output.value = finalLyrics;
                ui.output.dispatchEvent(new Event('input')); 
                
                // Visual feedback (Outline hijau sementara)
                ui.output.classList.add('ring-2', 'ring-green-500');
                setTimeout(() => ui.output.classList.remove('ring-2', 'ring-green-500'), 2000);
                
                if (ui.titleOut && finalTitle) {
                    ui.titleOut.value = finalTitle;
                    ui.titleOut.classList.add('ring-2', 'ring-green-500');
                    setTimeout(() => ui.titleOut.classList.remove('ring-2', 'ring-green-500'), 2000);
                }
            } else {
                alert(data.error || "Kegagalan pada mesin AI.");
            }
        } catch (err) {
            alert("Gangguan komunikasi dengan peladen AI.");
        } finally {
            ui.btn.disabled = false;
            ui.btn.textContent = "Terjemahkan";
            ui.btn.classList.replace('bg-gray-600', 'bg-green-600');
        }
    });
});