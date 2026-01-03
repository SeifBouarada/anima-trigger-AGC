
import https from 'https';
import http from 'http';

function fetchTextNative(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch (e) {
      reject(new Error(`Invalid URL: ${url}`));
      return;
    }
    
    const isHttps = parsedUrl.protocol === 'https:';
    const client = isHttps ? https : http;
    const port = parsedUrl.port || (isHttps ? 443 : 80);

    const options = {
      hostname: parsedUrl.hostname,
      port: port,
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'GET',
      family: 4,
      rejectUnauthorized: false,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      }
    };

    console.log(`Fetching ${url} with options:`, JSON.stringify(options, null, 2));

    const req = client.get(options, (res) => {
      console.log(`Response status: ${res.statusCode}`);
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`Request Failed. Status Code: ${res.statusCode}`));
        return;
      }

      res.setEncoding('utf8');
      let rawData = '';
      res.on('data', (chunk) => { rawData += chunk; });
      res.on('end', () => {
        resolve(rawData);
      });
    });

    req.on('error', (e) => {
      console.error('Request error event:', e);
      reject(e);
    });
  });
}

// Test with a local Strapi URL if possible, or just check the logic
// We'll try to fetch the Google homepage as a sanity check for external access
// And try to construct a Strapi URL based on env vars
const strapiUrl = 'http://localhost:1337/uploads/test.html'; // Hypothetical
console.log('Testing fetch...');
fetchTextNative('https://www.google.com').then(res => console.log('Google fetch success, length:', res.length)).catch(err => console.error('Google fetch failed:', err));
