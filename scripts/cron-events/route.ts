import { NextResponse } from 'next/server';
import { fetchTranceEvents } from '@/scripts/cron-events/events-aggregator';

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

export async function GET() {
  if (!STRAPI_URL || tokens.length === 0) {
    return NextResponse.json({ error: 'Missing configuration. Check .env.local' }, { status: 500 });
  }

  try {
    const events = await fetchTranceEvents();
    
    // Fetch all existing content to reliably check for duplicates
    let existingMap = new Map<string, any>();
    let validTokenForFetch = '';

    // Try to find a working token for fetching
    for (const t of tokens) {
        try {
            const res = await fetch(`${STRAPI_URL}/events?pagination[limit]=1000`, {
                headers: { Authorization: t },
            });
            if (res.ok) {
                validTokenForFetch = t;
                const data = await res.json();
                const items = data.data || [];
                items.forEach((item: any) => {
                    const s = item.attributes ? item.attributes.slug : item.slug;
                    if (s) existingMap.set(s, item);
                });
                break;
            }
        } catch (e) {
            // continue
        }
    }

    if (!validTokenForFetch) {
        // We can optionally proceed without checking existing map (blind create), 
        // or return error. Returning error is safer to avoid duplicates.
        return NextResponse.json({ error: 'All tokens failed to fetch existing events. Check permissions.' }, { status: 403 });
    }

    const results = {
      total: events.length,
      added: 0,
      updated: 0,
      errors: 0,
      details: [] as string[]
    };

    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      const token = tokens[i % tokens.length];

      try {
        const slug = slugify(event.title);
        
        const payload = {
          data: {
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
          }
        };

        const existingItem = existingMap.get(slug);

        if (existingItem) {
             const existingId = existingItem.id || existingItem.documentId;
             const updateRes = await fetch(`${STRAPI_URL}/events/${existingId}`, {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json', Authorization: validTokenForFetch },
                  body: JSON.stringify(payload),
             });
             
             if (!updateRes.ok) {
                 throw new Error(`Failed to update: ${updateRes.status}`);
             }
             
             results.updated++;
             results.details.push(`Updated: ${event.title}`);
        } else {
             const createRes = await fetch(`${STRAPI_URL}/events`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: token },
                  body: JSON.stringify(payload),
             });

             if (!createRes.ok) {
                 const errorData = await createRes.json();
                 throw new Error(`Failed to create: ${JSON.stringify(errorData)}`);
             }
             
             results.added++;
             results.details.push(`Added: ${event.title} (User ${i % tokens.length})`);
        }

      } catch (err: any) {
        console.error(`Error processing event ${event.title}:`, err);
        results.errors++;
        results.details.push(`Error (${event.title}): ${err.message}`);
      }
    }

    return NextResponse.json(results);
  } catch (error: any) {
    console.error('Global error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
