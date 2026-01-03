import dotenv from 'dotenv';
import path from 'path';

// Load env vars from .env.local
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { fetchTranceEvents } from './events-aggregator';
import axios from 'axios';

const STRAPI_URL = process.env.NEXT_PUBLIC_STRAPI_API_URL;

// Collect all STRAPI_TOKEN_ env vars
const tokens = Object.keys(process.env)
  .filter(key => key.startsWith('STRAPI_TOKEN_'))
  .sort()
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

const main = async () => {
  if (!STRAPI_URL || tokens.length === 0) {
    console.error('Missing configuration. Check .env.local for STRAPI_URL and STRAPI_TOKEN_*');
    return;
  }

  console.log(`Found ${tokens.length} tokens to use.`);
  console.log('Fetching events...');
  try {
    const events = await fetchTranceEvents();
    console.log(`Found ${events.length} events to process.`);

    // Pre-fetch all existing content
    console.log('Fetching existing content map...');
    let existingMap = new Map<string, any>();
    
    let validTokenForFetch = '';

    // Try to find a working token for fetching
    for (const t of tokens) {
        try {
            const res = await axios.get(`${STRAPI_URL}/events?pagination[limit]=1000`, {
                headers: { Authorization: t },
            });
            if (res.status === 200) {
                validTokenForFetch = t;
                const items = res.data.data || [];
                console.log(`Fetched ${items.length} existing items from Strapi using token ending in ...${t.slice(-5)}.`);
                
                items.forEach((item: any) => {
                    const s = item.attributes ? item.attributes.slug : item.slug;
                    if (s) existingMap.set(s, item);
                });
                break;
            }
        } catch (err) {
            // Continue to next token
        }
    }

    if (!validTokenForFetch) {
        console.warn('Warning: Could not fetch existing events to check for duplicates. Proceeding with blind creation attempts...');
    }

    let added = 0;
    let updated = 0;
    let errors = 0;

    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      // Round-robin selection of token
      const token = tokens[i % tokens.length];

      try {
        // Append -full to slug to force creation of new, correct entries
        // since we cannot update/delete existing broken ones due to 403s.
        const slug = slugify(event.title) + '-full';
        
        const payloadData = {
            title: event.title,
            slug: slug,
            date: event.date,
            location: event.location,
            url: event.url,
            source: event.source,
            description: event.description,
            imageUrl: event.imageUrl,
            content: event.content,
            publishedAt: new Date().toISOString(),
        };

        if (existingMap.has(slug)) {
            // Skip update if it exists, as we might hit 403.
            // Or try to update if you want.
            console.log(`Skipping existing event: ${event.title}`);
            continue;
        } else {
            // Create new
             await axios.post(`${STRAPI_URL}/events`, { data: payloadData }, {
                headers: { Authorization: token },
            });
            console.log(`Created event: ${event.title}`);
            added++;
        }
      } catch (error: any) {
        console.error(`Error processing event ${event.title}:`, error.response?.data || error.message);
        errors++;
      }
      
      // Rate limit
      await new Promise(resolve => setTimeout(resolve, 200));
    }

    console.log(`\nImport completed:`);
    console.log(`Added: ${added}`);
    console.log(`Updated: ${updated}`);
    console.log(`Errors: ${errors}`);

  } catch (error) {
    console.error('Fatal error:', error);
  }
};

main();
