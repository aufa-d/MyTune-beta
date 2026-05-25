// Mengekstrak ID YouTube dari berbagai varian URL menggunakan regex.
const extractYouTubeId = (url) => {
    const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?/\s]{11})/;
    const match = url.match(regex);
    return match ? match[1] : null;
};

// Mengonversi string waktu ISO menjadi format YYYY-MM-DD.
const formatDate = (dateString) => {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return '-';
    
    return d.toISOString().split('T')[0];
};

// Mengonversi string waktu ISO menjadi format "dd Mon yyyy, hh:mm" (WIB).
const formatDateTime = (dateString) => {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return '-';
    
    return d.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
};

const validateTitle = (title) => Boolean(title && title.trim().length > 0);
const validateYouTube = (url) => Boolean(extractYouTubeId(url));