
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import axios from 'axios';

const STRAPI_URL = process.env.NEXT_PUBLIC_STRAPI_API_URL || 'http://localhost:1337/api';
const STRAPI_TOKEN = process.env.STRAPI_API_TOKEN;

async function checkContent() {
    try {
        const res = await axios.get(`${STRAPI_URL}/contents/1203?populate=*`, {
            headers: { Authorization: `Bearer ${STRAPI_TOKEN}` }
        });
        const data = res.data.data;
        console.log('Title:', data.attributes.title);
        console.log('Cover:', data.attributes.cover?.data ? `ID ${data.attributes.cover.data[0]?.id}` : 'None');
        console.log('Media:', data.attributes.media?.data ? `ID ${data.attributes.media.data[0]?.id}` : 'None');
        console.log('Embed:', data.attributes.embed);
    } catch (e: any) {
        console.error('Error:', e.message);
    }
}

checkContent();
