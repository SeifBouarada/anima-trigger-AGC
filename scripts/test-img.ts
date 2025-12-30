
import axios from 'axios';

async function testDownload() {
    const url = 'https://wsrv.nl/?url=img.youtube.com/vi/hAxpqfAQSeY/hqdefault.jpg';
    console.log(`Testing download from: ${url}`);
    try {
        const response = await axios.get(url, { 
            responseType: 'arraybuffer',
            timeout: 10000,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
            }
        });
        console.log(`Success! Status: ${response.status}, Size: ${response.data.length} bytes`);
    } catch (error: any) {
        console.error('Download failed:', error.message);
    }
}

testDownload();
