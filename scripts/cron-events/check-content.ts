import dotenv from 'dotenv';
import path from 'path';
import axios from 'axios';

// Load env vars from .env.local
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const STRAPI_URL = process.env.NEXT_PUBLIC_STRAPI_API_URL;
// Use a specific token or find one
const TOKEN = process.env.STRAPI_TOKEN_DEEPSOULS_NEXTJS_READONLY || process.env.STRAPI_TOKEN_DEEPSOULS_NEXTJS_FULL_ACCESS || '';

async function main() {
    if (!STRAPI_URL || !TOKEN) {
        console.error('Missing configuration. Check .env.local');
        return;
    }

    try {
        const res = await axios.get(`${STRAPI_URL}/events?pagination[limit]=100&sort=id:desc`, {
            headers: { Authorization: TOKEN },
        });
        
        console.log(`Checking ${res.data.data.length} events for iframes...`);
        let foundIframe = false;
        
        res.data.data.forEach((event: any) => {
            const content = event.attributes ? event.attributes.content : event.content;
            if (content && content.includes('<iframe')) {
                console.log(`[IFRAME FOUND] ID: ${event.id}, Title: ${event.attributes ? event.attributes.title : event.title}`);
                foundIframe = true;
            }
        });
        
        if (!foundIframe) {
            console.log('No iframes found in any events.');
        }
    } catch (e: any) {
        console.error(e.response ? e.response.data : e.message);
    }
}

main();
