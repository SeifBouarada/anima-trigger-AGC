import dotenv from 'dotenv';
import path from 'path';
import axios from 'axios';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const STRAPI_URL = process.env.NEXT_PUBLIC_STRAPI_API_URL;
const tokens = Object.keys(process.env)
  .filter(key => key.startsWith('STRAPI_TOKEN_'))
  .map(key => process.env[key])
  .filter((t): t is string => !!t);

const slugify = (text: string) => {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w\-]+/g, '')
    .replace(/\-\-+/g, '-');
};

async function main() {
    // Test case from logs: "PS 25 Morning Show – Day One"
    const title = "PS 25 Morning Show – Day One";
    const slug = slugify(title);
    
    console.log(`Testing check for slug: ${slug}`);
    
    try {
        const url = `${STRAPI_URL}/contents?filters[slug][$eq]=${slug}`;
        console.log(`GET ${url}`);
        
        const res = await axios.get(url, {
            headers: { Authorization: tokens[0] }
        });
        
        console.log('Response status:', res.status);
        console.log('Response data structure keys:', Object.keys(res.data));
        if (res.data.data) {
             console.log('Data length:', res.data.data.length);
             console.log('Data content:', JSON.stringify(res.data.data, null, 2));
        } else {
            console.log('No data property in response');
            console.log('Full response:', JSON.stringify(res.data, null, 2));
        }

    } catch (e: any) {
        console.error('Error:', e.message);
        if (e.response) {
            console.error('Response data:', e.response.data);
        }
    }
}

main();
