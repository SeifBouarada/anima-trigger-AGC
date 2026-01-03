
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import axios from 'axios';

// Configuration
const STRAPI_URL = process.env.NEXT_PUBLIC_STRAPI_API_URL || 'http://localhost:1337/api';
const STRAPI_TOKEN = process.env.STRAPI_API_TOKEN || process.argv[2];

async function main() {
  if (!STRAPI_TOKEN) {
    console.error('No token provided');
    process.exit(1);
  }

  // Target ID: 888
  const contentId = 888;

  try {
    // 1. Get the current content to see raw structure (if possible via admin API?)
    // But we are using content API.
    
    // 2. Try to update 'cover' with a dummy image ID or just check if we can set it.
    // First, let's upload an image to get a fresh ID.
    // Or just use an existing one if we knew it.
    // I'll skip upload for now and just try to update the 'cover' field with the ID from the previous run if I could find it.
    // Since I can't find it, I'll upload a placeholder or the original image.
    
    // Let's assume the previous upload worked and returned an ID.
    // I'll upload a small image to get an ID.
    
    // const imageUrl = "https://via.placeholder.com/150.png";
    // const response = await axios.get(imageUrl, { responseType: 'arraybuffer' });
    // const buffer = Buffer.from(response.data, 'binary');
    const buffer = Buffer.from('fake image data', 'utf-8'); // This might fail validation if Strapi checks mime type carefully, but usually 'files' needs name
    const FormData = require('form-data');
    const formData = new FormData();
    formData.append('files', buffer, { filename: 'test-cover.png' });
    
    console.log('Uploading test image...');
    const uploadRes = await axios.post(`${STRAPI_URL}/upload`, formData, {
      headers: {
        Authorization: `Bearer ${STRAPI_TOKEN}`,
        ...formData.getHeaders(),
      },
    });
    
    const imageId = uploadRes.data[0].id;
    console.log('Image ID:', imageId);
    
    // 3. Update Content - Try sending cover as SINGLE ID
    console.log('Updating content 888 with cover (single ID)...');
    try {
        const updateRes = await axios.put(`${STRAPI_URL}/contents/${contentId}`, {
            data: {
                cover: imageId, // Single ID
                // media: [imageId] // Keep media as array?
            }
        }, {
            headers: { Authorization: `Bearer ${STRAPI_TOKEN}` }
        });
        console.log('Update success (single ID)!', updateRes.data);
    } catch (e) {
        
        // 4. Try sending cover as ARRAY
        console.log('Updating content 888 with cover (ARRAY)...');
        try {
            const updateRes2 = await axios.put(`${STRAPI_URL}/contents/${contentId}`, {
                data: {
                    cover: [imageId]
                }
            }, {
                headers: { Authorization: `Bearer ${STRAPI_TOKEN}` }
            });
            console.log('Update success (ARRAY)!', updateRes2.data);
        } catch (e2) {
         
        }
    }

  } catch (error) {    
  }
}

main();
