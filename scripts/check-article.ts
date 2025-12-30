
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import axios from 'axios';

const STRAPI_URL = process.env.NEXT_PUBLIC_STRAPI_API_URL || 'http://localhost:1337/api';

async function main() {
  const slug = 'golden-teacher-mushrooms-how-it-feels-to-journey-on-these-shrooms'; // Use the slug from seed logs
  console.log(`Checking article: ${slug}`);

  try {
    const url = `${STRAPI_URL}/contents?filters[slug][$eq]=${slug}&populate=*`;
    console.log(`Fetching: ${url}`);
    
    const response = await axios.get(url);
    const data = response.data.data;

    if (data && data.length > 0) {
      const article = data[0]; // .attributes if Strapi 4 default, but my seed script uses flattened response?
      // Wait, seed script POSTs to /contents.
      // Strapi 4 API returns { data: [ { id, attributes: { ... } } ] }
      // UNLESS I have a transformer or using flattened response plugin.
      
      console.log('Article found ID:', article.id);
      console.log('Media field:', JSON.stringify(article.attributes?.media || article.media, null, 2));
      
      const media = article.attributes?.media?.data || article.media;
      
      if (media) {
          console.log('Media found:', media);
          const lastMedia = Array.isArray(media) ? media[media.length - 1] : media;
          const mediaUrl = lastMedia.url;
          console.log('Fetching media content from:', mediaUrl);
          try {
            const contentRes = await axios.get(mediaUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (compatible; Anima/1.0)',
                }
            });
            console.log('Content fetched successfully! Length:', contentRes.data.length);
            console.log('Preview:', contentRes.data.substring(0, 100));
          } catch (fetchErr: any) {
             console.error('Error fetching content:', fetchErr.message);
          }
      } else {
          console.log('Media MISSING!');
      }

    } else {
      console.log('Article NOT found');
    }

  } catch (error: any) {
    console.error('Error:', error.message);
    if (error.response) {
        console.error('Response:', error.response.data);
    }
  }
}

main();
