
import axios from 'axios';
import 'dotenv/config';

// Add .env.local manually if not loaded
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const STRAPI_URL = process.env.NEXT_PUBLIC_STRAPI_API_URL || 'http://localhost:1337/api';
// Use one of the tokens
const TOKEN = process.env.STRAPI_TOKEN_222 || 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MzgyLCJpYXQiOjE3NjY4Mjg4OTQsImV4cCI6MTc2OTQyMDg5NH0.i5YA2svErbVLG6Je9n-OlYS-SNh9UKOwpjnlOynLQvA';

async function test() {
    console.log('Testing findContentId...');
    console.log('URL:', STRAPI_URL);
    
    // Test 1: Search for a known slug that shouldn't exist (or should)
    // "Son Libre Festival 2023. Once Upon a Time x TAS Visuals" -> "son-libre-festival-2023-once-upon-a-time-x-tas-visuals"
    const slug1 = 'son-libre-festival-2023-once-upon-a-time-x-tas-visuals';
    
    // Test 2: Search for another slug
    // "The Psychedelic News Feed: December 15 – 21, 2025" -> "the-psychedelic-news-feed-december-15-21-2025"
    const slug2 = 'the-psychedelic-news-feed-december-15-21-2025';
    
    await check(slug1);
    await check(slug2);
}

async function check(slug: string) {
    try {
        console.log(`\nChecking pagination start...`);
        // Page 1
        let url = `${STRAPI_URL}/contents?pagination[limit]=5&pagination[start]=0`;
        console.log('Requesting Page 1:', url);
        let res = await axios.get(url, { headers: { Authorization: TOKEN } });
        logData(res, 'Page 1');

        // Page 2
        url = `${STRAPI_URL}/contents?pagination[limit]=5&pagination[start]=5`;
        console.log('Requesting Page 2:', url);
        res = await axios.get(url, { headers: { Authorization: TOKEN } });
        logData(res, 'Page 2');
        
    } catch (e) {
       
    }
}

function logData(res: any, label: string) {
    const data = res.data.data || res.data;
    if (Array.isArray(data)) {
        console.log(`[${label}] Count:`, data.length);
        if (data.length > 0) {
             console.log(`[${label}] First ID: ${data[0].id}, Slug: '${data[0].slug}'`);
        }
    }
}
// test();
check('ignore');
