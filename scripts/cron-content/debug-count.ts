import dotenv from 'dotenv';
import path from 'path';
import axios from 'axios';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const STRAPI_URL = process.env.NEXT_PUBLIC_STRAPI_API_URL;
const tokens = Object.keys(process.env)
  .filter(key => key.startsWith('STRAPI_TOKEN_'))
  .map(key => process.env[key])
  .filter((t): t is string => !!t);

async function main() {
    if (!STRAPI_URL || !tokens[0]) {
        console.error('Missing config');
        return;
    }

    try {
        console.log(`Checking Strapi at: ${STRAPI_URL}`);
        const res = await axios.get(`${STRAPI_URL}/contents?pagination[limit]=100`, {
            headers: { Authorization: tokens[0] }
        });
        
        console.log(`Total items found: ${res.data.meta?.pagination?.total}`);
        console.log(`Items in response: ${res.data.data?.length}`);
        
        if (res.data.data?.length > 0) {
            console.log('First 5 items:');
            res.data.data.slice(0, 5).forEach((item: any) => {
                console.log(`- [${item.id}] ${item.attributes?.title || item.title} (Published: ${item.attributes?.publishedAt || item.publishedAt})`);
            });
        }
    } catch (e: any) {
        console.error('Error fetching:', e.response?.data || e.message);
    }
}

main();
