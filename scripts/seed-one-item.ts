
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import path from 'path';
import axios from 'axios';
import FormData from 'form-data';

// Configuration
const STRAPI_URL = process.env.NEXT_PUBLIC_STRAPI_API_URL || 'http://localhost:1337/api';

// User IDs to assign content to
const TARGET_USERS = [
    { id: 222, token: (process.env.STRAPI_TOKEN_222 || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MzgyLCJpYXQiOjE3NjY4Mjg4OTQsImV4cCI6MTc2OTQyMDg5NH0.i5YA2svErbVLG6Je9n-OlYS-SNh9UKOwpjnlOynLQvA').replace('Bearer ', '') },
    { id: 223, token: (process.env.STRAPI_TOKEN_223 || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MzgzLCJpYXQiOjE3NjY4Mjg4NTksImV4cCI6MTc2OTQyMDg1OX0.6NWB4RrUpqy-bWj7t9xvIIuxWCZVXYZ3mDb40bJtdMU').replace('Bearer ', '') },
    { id: 224, token: (process.env.STRAPI_TOKEN_224 || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6Mzg0LCJpYXQiOjE3NjY4MjgwODEsImV4cCI6MTc2OTQyMDA4MX0.XuYanN_PYNQjIu7Y8wTWBrZPqbIpTHImW4bs-HPVHWU').replace('Bearer ', '') }
];

// Helper to generate slug
function slugify(text: string) {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')     // Replace spaces with -
    .replace(/[^\w\-]+/g, '') // Remove all non-word chars
    .replace(/\-\-+/g, '-')   // Replace multiple - with single -
    .replace(/^-+/, '')       // Trim - from start of text
    .replace(/-+$/, '');      // Trim - from end of text
}

// Helper to download image and upload to Strapi
async function uploadImage(imageUrl: string, token: string): Promise<number | null> {
  try {
    const validExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg', '.tiff', '.bmp'];
    const ext = path.extname(new URL(imageUrl).pathname).toLowerCase();
    
    if (!validExtensions.includes(ext)) {
        console.log(`Skipping upload for non-image url: ${imageUrl}`);
        return null;
    }

    console.log(`Downloading image: ${imageUrl}`);
    const response = await axios.get(imageUrl, { responseType: 'arraybuffer' });
    const buffer = Buffer.from(response.data, 'binary');
    
    const filename = `image-${Date.now()}${ext}`;
    
    const formData = new FormData();
    formData.append('files', buffer, { filename: filename });

    console.log('Uploading image to Strapi...');
    const uploadRes = await axios.post(`${STRAPI_URL}/upload`, formData, {
      headers: {
        Authorization: `Bearer ${token}`,
        ...formData.getHeaders(),
      },
    });

    if (uploadRes.data && uploadRes.data[0]) {
      console.log(`Image uploaded successfully. ID: ${uploadRes.data[0].id}`);
      return uploadRes.data[0].id;
    }
    return null;
  } catch (error: any) {
    console.error(`Error uploading image (${imageUrl}):`);
    if (axios.isAxiosError(error)) {
        console.error('  Axios Error Code:', error.code);
        console.error('  Message:', error.message);
        if (error.response) {
            console.error('  Response status:', error.response.status);
            console.error('  Response data:', JSON.stringify(error.response.data, null, 2));
        }
    } else {
        console.error('  Unknown Error:', error);
    }
    return null;
  }
}

async function main() {
    // Test Item
    const item = {
        "type": "article",
        "title": "TEST SINGLE ITEM - Moodracer – Enigmatic roads",
        "description": "On the edge of an ancient town...",
        "image": "https://psychedelicalpha.com/wp-content/uploads/2025/12/2025-Year-in-Review-Psychedelics.png", // Changed to known working URL
        "embed": "",
    };

    console.log(`Processing Single Item: ${item.title}`);

    // Use User 222
    const targetUser = TARGET_USERS[0];
    const userId = targetUser.id;
    const userToken = targetUser.token;

    const slug = slugify(item.title);

    // Determine Type and Fix Video Data
    let contentType = item.type.toLowerCase();
    let embedUrl = item.embed;

    const youtubeRegex = /img\.youtube\.com\/vi\/([^\/]+)\//;
    const youtubeMatch = item.image ? item.image.match(youtubeRegex) : null;

    if (youtubeMatch && youtubeMatch[1]) {
        contentType = 'video';
        if (!embedUrl) {
            embedUrl = `https://www.youtube.com/watch?v=${youtubeMatch[1]}`;
            console.log(`  -> Identified as video from thumbnail. set embed to: ${embedUrl}`);
        }
    }

    // Handle Image Upload
    let coverId: number | null = null;
    if (item.image) {
        coverId = await uploadImage(item.image, userToken);
    }

    const payload = {
        data: {
        title: item.title,
        description: item.description,
        slug: slug,
        type: contentType,
        author: userId,
        publishedAt: new Date().toISOString(),
        embed: embedUrl || null,
        cover: coverId ? [coverId] : [], // Changed to array
        media: coverId ? [coverId] : [], 
        categories: [],
        },
    };

    console.log('Payload:', JSON.stringify(payload, null, 2));

    try {
        const createRes = await axios.post(`${STRAPI_URL}/contents?populate=*`, payload, {
            headers: {
            Authorization: `Bearer ${userToken}`,
            'Content-Type': 'application/json',
            },
        });
        console.log(`  -> Created successfully! ID: ${createRes.data.data.id}`);
        console.log('  -> Full Response Data:', JSON.stringify(createRes.data.data, null, 2));
    } catch (createError: any) {
        console.error('  -> Error creating content:', createError.message);
        if (createError.response) {
            console.error('Response data:', JSON.stringify(createError.response.data, null, 2));
        }
    }
}

main();
