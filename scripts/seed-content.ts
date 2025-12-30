
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import fs from 'fs/promises';
import path from 'path';
import axios from 'axios';
import FormData from 'form-data';

// Configuration
const STRAPI_URL = process.env.NEXT_PUBLIC_STRAPI_API_URL || 'http://localhost:1337/api';
let STRAPI_TOKEN = process.env.STRAPI_API_TOKEN || process.argv[2];

const EMAIL_USER = process.env.EMAIL_USER;
const EMAIL_PASSWORD = process.env.EMAIL_PASSWORD;

// User IDs to assign content to
const TARGET_USERS = [
    { id: 222, token: (process.env.STRAPI_TOKEN_222 || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MzgyLCJpYXQiOjE3NjY4Mjg4OTQsImV4cCI6MTc2OTQyMDg5NH0.i5YA2svErbVLG6Je9n-OlYS-SNh9UKOwpjnlOynLQvA').replace('Bearer ', '') },
    { id: 223, token: (process.env.STRAPI_TOKEN_223 || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MzgzLCJpYXQiOjE3NjY4Mjg4NTksImV4cCI6MTc2OTQyMDg1OX0.6NWB4RrUpqy-bWj7t9xvIIuxWCZVXYZ3mDb40bJtdMU').replace('Bearer ', '') },
    { id: 224, token: (process.env.STRAPI_TOKEN_224 || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6Mzg0LCJpYXQiOjE3NjY4MjgwODEsImV4cCI6MTc2OTQyMDA4MX0.XuYanN_PYNQjIu7Y8wTWBrZPqbIpTHImW4bs-HPVHWU').replace('Bearer ', '') },
    { id: 225, token: (process.env.STRAPI_TOKEN_225 || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6Mzg1LCJpYXQiOjE3NjY4OTU1ODYsImV4cCI6MTc2OTQ4NzU4Nn0.Nk7Z3EyQowqor7k7UTCtJSzr-e_serPUyMkMAG3MQws').replace('Bearer ', '') },
    { id: 226, token: (process.env.STRAPI_TOKEN_226 || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6Mzg2LCJpYXQiOjE3NjY4OTY5OTMsImV4cCI6MTc2OTQ4ODk5M30.WmTQBgqvlmK0cBXUJewi9WM4CvBZ6Fbon87gyVYy4KA').replace('Bearer ', '') },
    { id: 227, token: (process.env.STRAPI_TOKEN_227 || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6Mzg3LCJpYXQiOjE3NjY4OTcxMzMsImV4cCI6MTc2OTQ4OTEzM30.Hu8et20iZfvZk2hRzzWDMeI7d840Qio8d0reVFT54yI').replace('Bearer ', '') },
    { id: 228, token: (process.env.STRAPI_TOKEN_228 || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6Mzg4LCJpYXQiOjE3NjY4OTcyNTgsImV4cCI6MTc2OTQ4OTI1OH0.oRYj-VSgvY-eCrf4suEvJsiSV4NmcSCAxSUKCjGHphc').replace('Bearer ', '') }

  ]
;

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
    // Basic validation of extension
    const validExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg', '.tiff', '.bmp'];
    // Handle query params in url
    const pathname = new URL(imageUrl).pathname;
    const ext = path.extname(pathname).toLowerCase();
    
    // Allow youtube maxresdefault.jpg
    if (!validExtensions.includes(ext) && !imageUrl.includes('maxresdefault.jpg') && !imageUrl.includes('hqdefault.jpg')) {
        console.log(`Skipping upload for non-image url: ${imageUrl}`);
        return null;
    }

    // console.log(`Downloading image: ${imageUrl}`);
    let buffer: Buffer;
    let finalExt = ext || '.jpg';

    try {
        const response = await axios.get(imageUrl, { 
            responseType: 'arraybuffer',
            timeout: 10000,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
            }
        });
        buffer = Buffer.from(response.data, 'binary');
    } catch (downloadError: any) {
        // Fallback for YouTube images using wsrv.nl proxy
        if (imageUrl.includes('youtube.com') || imageUrl.includes('youtu.be')) {
             console.log('Direct YouTube download failed, trying proxy (wsrv.nl)...');
             // Strip protocol to avoid double http/https
             const cleanUrl = imageUrl.replace(/^https?:\/\//, '');
             const proxyUrl = `https://wsrv.nl/?url=${cleanUrl}&output=jpg`;
             try {
                 const proxyRes = await axios.get(proxyUrl, {
                     responseType: 'arraybuffer',
                     timeout: 15000
                 });
                 buffer = Buffer.from(proxyRes.data, 'binary');
                 finalExt = '.jpg';
             } catch (proxyError: any) {
                 console.error('Proxy download also failed:', proxyError.message);
                 // Try hqdefault if maxresdefault failed via proxy
                 if (imageUrl.includes('maxresdefault.jpg')) {
                     return uploadImage(imageUrl.replace('maxresdefault.jpg', 'hqdefault.jpg'), token);
                 }
                 return null;
             }
        } else {
            throw downloadError;
        }
    }
    
    const filename = `image-${Date.now()}${finalExt}`;
    
    const formData = new FormData();
    formData.append('files', buffer!, { filename: filename });

    // console.log('Uploading image to Strapi...');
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
    // Retry with hqdefault if maxresdefault failed (and wasn't handled by proxy logic)
    if (imageUrl.includes('maxresdefault.jpg') && !imageUrl.includes('wsrv.nl')) {
        console.log('maxresdefault.jpg failed, trying hqdefault.jpg...');
        return uploadImage(imageUrl.replace('maxresdefault.jpg', 'hqdefault.jpg'), token);
    }

    console.error(`Error uploading image (${imageUrl}):`);
    if (axios.isAxiosError(error)) {
        console.error('  Axios Error Code:', error.code);
        // console.error('  Message:', error.message);
    } else {
        console.error('  Unknown Error:', error.message);
    }
    return null;
  }
}

// Helper to create a markdown file from content and upload to Strapi
async function uploadMarkdownContent(title: string, content: string, token: string): Promise<number | null> {
    try {
        if (!content) return null;

        const filename = `${slugify(title)}.md`;
        const buffer = Buffer.from(content, 'utf-8');
        
        const formData = new FormData();
        formData.append('files', buffer, { filename: filename, contentType: 'text/markdown' });

        // console.log('Uploading markdown file to Strapi...');
        const uploadRes = await axios.post(`${STRAPI_URL}/upload`, formData, {
            headers: {
                Authorization: `Bearer ${token}`,
                ...formData.getHeaders(),
            },
        });

        if (uploadRes.data && uploadRes.data[0]) {
            console.log(`Markdown uploaded successfully. ID: ${uploadRes.data[0].id}`);
            return uploadRes.data[0].id;
        }
        return null;
    } catch (error: any) {
        console.error('Error uploading markdown content:');
        if (axios.isAxiosError(error)) {
            console.error('  Axios Error Code:', error.code);
            console.error('  Message:', error.message);
        } else {
            console.error('  Unknown Error:', error.message);
        }
        return null;
    }
}

// Check if content exists and return ID
async function findContentId(slug: string, token: string): Promise<number | null> {
    try {
        const res = await axios.get(`${STRAPI_URL}/contents?filters[slug][$eq]=${slug}&pagination[limit]=1`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        
        const items = res.data.data || res.data;
        if (Array.isArray(items) && items.length > 0) {
            // Verify slug matches to avoid false positives if filter is ignored
            const found = items.find((i: any) => {
                const itemSlug = i.attributes?.slug || i.slug;
                return itemSlug === slug;
            });
            
            if (found) {
                console.log(`Found content for slug ${slug}: ID ${found.id}`);
                return found.id;
            }
        }
        return null;
    } catch (e) {
        return null;
    }
}

// Main function
async function main() {
  const hasUserTokens = TARGET_USERS.some(u => u.token && u.token.length > 0);
  if (!hasUserTokens) {
    console.error('Error: No user tokens found.');
    process.exit(1);
  }

  try {
    // 1. Read JSON file
    const jsonPath = path.join(process.cwd(), 'public', 'data', 'psy-spiritual-content.json');
    const rawData = await fs.readFile(jsonPath, 'utf-8');
    const items = JSON.parse(rawData);

    if (items.length === 0) {
      console.log('No items found in JSON.');
      return;
    }

    console.log(`Found ${items.length} items in JSON.`);
    const limit = 500;
    console.log(`Processing first ${limit} items...`);

    for (let i = 0; i < Math.min(items.length, limit); i++) {
      const item = items[i];
      
      if (!item.title) {
          console.log(`Skipping item ${i}: No title`);
          continue;
      }

      const slug = slugify(item.title);
      console.log(`Processing item ${i + 1}/${limit}: "${item.title}"`);

      // Determine User (Round Robin: 222 -> 223 -> 224)
      const userIndex = i % TARGET_USERS.length;
      const targetUser = TARGET_USERS[userIndex];
      const userId = targetUser.id;
      const userToken = targetUser.token;

      if (!userToken) {
          console.error(`Skipping item ${i}: User ${userId} has no token.`);
          continue;
      }

      // Check if exists
      const existingId = await findContentId(slug, userToken);
      if (existingId) {
        console.log(`  -> Content already exists (ID: ${existingId}). DELETING...`);
        try {
            await axios.delete(`${STRAPI_URL}/contents/${existingId}`, {
                headers: { Authorization: `Bearer ${userToken}` }
            });
            console.log('  -> Deleted.');
        } catch (e) {
            console.error('  -> Failed to delete:', e);
            continue;
        }
      }

      // Determine Type and Fix Video Data
      let contentType = item.type ? item.type.toLowerCase() : 'article';
      let embedUrl = item.embed;

      const youtubeRegex = /(?:youtube\.com\/watch\?v=|youtu\.be\/|img\.youtube\.com\/vi\/)([a-zA-Z0-9_-]{11})/;
      let videoId = null;
      if (item.image) {
          const match = item.image.match(youtubeRegex);
          if (match) videoId = match[1];
      }

      if (videoId) {
          contentType = 'video';
          if (!embedUrl) {
              embedUrl = `https://www.youtube.com/watch?v=${videoId}`;
              console.log(`  -> Identified as video from thumbnail. set embed to: ${embedUrl}`);
          }
          // Force high quality image
          if (!item.image.includes('maxresdefault') && !item.image.includes('hqdefault')) {
              item.image = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
          }
      }

      // Handle Image Upload
      let coverId: number | null = null;
      if (item.image) {
          coverId = await uploadImage(item.image, userToken);
      }

      // Handle Markdown Content Upload
      let mediaIds: number[] = [];
      if (item.content && contentType === 'article') {
          console.log(`  -> Uploading markdown content (${item.content.length} chars)...`);
          const markdownId = await uploadMarkdownContent(item.title, item.content, userToken);
          if (markdownId) {
              mediaIds.push(markdownId);
          }
      } else if (coverId) {
          // Legacy/Fallback: if no content but cover exists, use cover as media
          mediaIds.push(coverId);
      }

      // Prepare Payload
      // Append original link to description
      const originalLink = item.link || item.source || '';
      const descriptionWithLink = originalLink 
          ? `${item.description ? item.description + '\n\n' : ''}Source: ${originalLink}`
          : item.description;

      const payload = {
        data: {
          title: item.title,
          description: descriptionWithLink,
          slug: slug,
          type: contentType,
          author: userId,
          publishedAt: new Date().toISOString(),
          embed: embedUrl || null,
          cover: coverId ? [coverId] : [], // Connect relation as array
          media: mediaIds, // Connect to media (Markdown file or Image)
          categories: [],
        },
      };

      try {
        const createRes = await axios.post(`${STRAPI_URL}/contents?populate=*`, payload, {
          headers: {
            Authorization: `Bearer ${userToken}`,
            'Content-Type': 'application/json',
          },
        });
        console.log(`  -> Created successfully! ID: ${createRes.data.data.id}`);
      } catch (createError: any) {
        console.error('  -> Error creating content:', createError.message);
        if (createError.response) {
             // console.error('Response data:', JSON.stringify(createError.response.data, null, 2));
             console.error('  Response Status:', createError.response.status);
             console.error('  Response Error:', createError.response.data?.error?.message || 'Unknown');
        }
      }
    }

  } catch (error) {
    console.error('Fatal error:', error);
  }
}

main();
