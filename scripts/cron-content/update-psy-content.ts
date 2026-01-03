/* eslint-disable no-console */
/* eslint-disable @typescript-eslint/no-explicit-any */
import Parser from 'rss-parser';
import axios from 'axios';
import * as cheerio from 'cheerio';
import * as path from 'path';
import { Buffer, Blob } from 'buffer';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import * as dotenv from 'dotenv';

// Load env vars from .env.local
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const STRAPI_URL = process.env.NEXT_PUBLIC_STRAPI_API_URL;
// Collect all STRAPI_TOKEN_ env vars
const tokens = Object.keys(process.env)
  .filter(key => key.startsWith('STRAPI_TOKEN_'))
  .sort()
  .map(key => process.env[key])
  .filter((t): t is string => !!t);

type Content = {
  type: 'article' | 'video' | 'thought';
  title: string;
  slug: string;
  description: string;
  imageUrl: string; // thumbnail/poster
  url: string;
  source: string;
  date: string;
  content?: string; // Full article content (HTML)
};

const slugify = (text: string) => {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w\-]+/g, '')
    .replace(/\-\-+/g, '-');
};

// Helper to extract content from HTML string by counting nested divs
// Useful for WordPress sites with "entry-content"
function extractContentFromHtml(html: string): string | null {
  const entryContentStart = html.indexOf('class="entry-content');
  if (entryContentStart === -1) return null;

  // Find the opening tag start (e.g. <div class="entry-content">)
  const openTagStart = html.lastIndexOf('<div', entryContentStart);
  if (openTagStart === -1) return null;

  let depth = 0;
  let index = openTagStart;
  let contentEndIndex = -1;
  let foundStart = false;

  // Simple parser to find the matching closing div
  while (index < html.length) {
    if (html.substr(index, 4) === '<div') {
      depth++;
      foundStart = true;
      index += 4;
    }
    else if (html.substr(index, 5) === '</div') {
      depth--;
      index += 5;
    }
    else {
      index++;
    }

    if (foundStart && depth === 0) {
      contentEndIndex = index;
      const closingTagEnd = html.indexOf('>', index - 5);
      if (closingTagEnd !== -1) {
          contentEndIndex = closingTagEnd + 1;
      }
      break;
    }
  }

  if (contentEndIndex !== -1) {
    const fullDiv = html.substring(openTagStart, contentEndIndex);
    const firstTagEnd = fullDiv.indexOf('>') + 1;
    const lastTagStart = fullDiv.lastIndexOf('</div');
    return fullDiv.substring(firstTagEnd, lastTagStart);
  }

  return null;
}

// Helper to upload file to Strapi
async function uploadFile(fileData: Buffer | string, filename: string, mimeType: string, token: string): Promise<number | null> {
  try {
    const formData = new FormData();
    const blob = new Blob([fileData as any], { type: mimeType });
    formData.append('files', blob as any, filename);

    const res = await fetch(`${STRAPI_URL}/upload`, {
      method: 'POST',
      headers: {
        Authorization: token,
      },
      body: formData,
    });

    if (!res.ok) {
      const err = await res.text();
      console.error(`Upload failed for ${filename}: ${res.status} ${err}`);
      return null;
    }

    const data = await res.json();
    if (Array.isArray(data) && data.length > 0) {
      return data[0].id;
    }
    return null;
  } catch (error) {
    console.error(`Error uploading ${filename}:`, error);
    return null;
  }
}

// Helper to scrape full content
const scrapeContent = async (url: string): Promise<{ content: string; hasVideo: boolean; imageUrl?: string }> => {
  try {
    const { data } = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
      },
      timeout: 15000
    });
    
    // 1. Try generic extraction via Readability first (as it handles many sites)
    const doc = new JSDOM(data, { url });
    const reader = new Readability(doc.window.document);
    const article = reader.parse();

    let content = '';
    
    // 2. If Readability fails or returns very short text, try specific "entry-content" extraction
    if (!article || !article.content || article.content.length < 500) {
        const manualContent = extractContentFromHtml(data);
        if (manualContent) {
            content = manualContent;
        } else if (article && article.content) {
            content = article.content;
        }
    } else {
        content = article.content;
    }

    // Check for video in the full raw data or the extracted content
    // We check raw data because Readability might strip iframes
    const hasVideo = data.includes('<iframe') || 
                     data.includes('youtube.com/embed') || 
                     data.includes('player.vimeo.com') ||
                     content.includes('<iframe');

    // Extract image if Readability found one
    let imageUrl = undefined;
    
    // Fallback: og:image
    if (!imageUrl) {
        const match = data.match(/<meta property="og:image" content="([^"]+)"/i);
        if (match) {
            imageUrl = match[1];
        }
    }

    return { content, hasVideo, imageUrl };

  } catch (error) {
    console.warn(`Failed to scrape ${url}:`, error instanceof Error ? error.message : String(error));
    return { content: '', hasVideo: false };
  }
};

const main = async () => {
  if (!STRAPI_URL || tokens.length === 0) {
    console.error('Missing configuration. Check .env.local for STRAPI_URL and STRAPI_TOKEN_*');
    return;
  }

  const contentItems: Content[] = [];
  const parser = new Parser();

  // 1. Psychedelic/Spiritual RSS Feeds
  const feeds = [
    'https://psychedelicstoday.com/feed/',
    'https://psychedelicalpha.com/feed', 
    'https://dailypsychedelicvideo.com/feed',
    'https://www.maps.org/feed/',
    'https://thethirdwave.co/feed',
    'https://erowid.org/general/rss.xml',
    'https://gaia.com/rss',
    'https://spiritvineretreats.com/feed',
  ];

  console.log('Fetching feeds...');
  for (const feed of feeds) {
    try {
      const feedData = await parser.parseURL(feed);
      for (const item of feedData.items) {
        const link = item.link || '';
        if (!link) continue;

        // Determine if it's likely a video from the RSS item itself
        const rssHasVideo = link.includes('youtube') || link.includes('vimeo') || (item.enclosure?.type?.includes('video') ?? false);
        
        let fullContent = '';
        let scrapedHasVideo = false;

        // Scrape full content
        if (link) {
            console.log(`Scraping: "${item.title}"`);
            // Add delay
            await new Promise(resolve => setTimeout(resolve, 1000));
            const scraped = await scrapeContent(link);
            fullContent = scraped.content;
            scrapedHasVideo = scraped.hasVideo;
            
            // Prefer scraped image if available
            if (scraped.imageUrl) {
                // We update the item image later
            }
            
            // Fallback to RSS content if scraping failed
            if (!fullContent || fullContent.length < 200) {
                const $rss = cheerio.load(item.content || item['content:encoded'] || '');
                fullContent = $rss.html(); // Use HTML
            }
            
            // Update image source if scraped one is better/exists
            if (scraped.imageUrl) {
                // Store it temporarily in item for processing
                (item as any).scrapedImage = scraped.imageUrl;
            }
        }

          // Determine Type
          // "if the main content of the target is a video, make as a content of type video"
          // "if the main is text, or only text, make it a content of type article"
          // "if the scraped item has less than 10 sentences create it as a content of type THOUGHT"
          let type: 'article' | 'video' | 'thought' = 'article';
          
          // Clean text for analysis
          const cleanText = fullContent.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
          // Simple sentence counting heuristic
          const sentenceCount = cleanText.split(/[.!?]+/).filter(s => s.trim().length > 0).length;

          // New strict video detection:
          // 1. Must contain iframe/embed logic
          // 2. AND content length must be relatively short OR explicit video site
          if (rssHasVideo || scrapedHasVideo) {
               // Heuristic: If content is short, it's likely just a video wrapper -> Video
               // If content is long, it's an article with a video -> Article? 
               const textLength = cleanText.length;
               
               if (textLength < 1000) {
                   type = 'video';
               } else {
                   type = 'article';
               }
               
               // Override: if source is specifically a video site
               if (link.includes('youtube.com') || link.includes('vimeo.com')) {
                   type = 'video';
               }

               // Double check: if type is video, ensure we actually have an embed string in content
               if (type === 'video') {
                  const hasEmbed = fullContent.includes('<iframe') || fullContent.includes('youtube.com/embed') || fullContent.includes('player.vimeo.com');
                  if (!hasEmbed) {
                      // If we classified as video but have no embed, fallback to article to be safe
                      // UNLESS it's a direct youtube/vimeo link, in which case we might need to construct the embed?
                      // For now, let's just fallback.
                      if (!link.includes('youtube.com') && !link.includes('vimeo.com')) {
                          console.log(`[Correction] classified as video but no embed found in content for ${item.title}. Fallback to article.`);
                          type = 'article';
                      }
                  }
               }
          } else {
               // Not a video, check if thought (short content)
               if (sentenceCount < 10) {
                   type = 'thought';
               } else {
                   type = 'article';
               }
          }

          // Special case: if it IS a video site but content extraction missed the embed (common with JS loaders),
          // we can try to construct a simple embed if we know the URL.
          if (type === 'video' && !fullContent.includes('<iframe')) {
              if (link.includes('youtube.com/watch?v=')) {
                  const vId = link.split('v=')[1]?.split('&')[0];
                  if (vId) {
                      fullContent = `<iframe width="560" height="315" src="https://www.youtube.com/embed/${vId}" frameborder="0" allowfullscreen></iframe>` + fullContent;
                  }
              }
          }

        const image = (item as any).scrapedImage ||
                      item.image?.url || 
                      item.enclosure?.url || 
                      (item['media:content'] ? item['media:content'].$.url : null) ||
                      (item['media:thumbnail'] ? item['media:thumbnail'].$.url : null) ||
                      '';

        // Extract image from content if missing
        let finalImage = image;
        if (!finalImage && fullContent) {
            const imgMatch = fullContent.match(/<img[^>]+src\s*=\s*["']([^"']+)["'][^>]*>/i);
            if (imgMatch) {
                finalImage = imgMatch[1];
            }
        }

        contentItems.push({
          type,
          title: item.title || '',
          slug: slugify(item.title || ''),
          description: item.contentSnippet || '',
          imageUrl: finalImage,
          url: link,
          source: feed,
          date: item.pubDate || new Date().toISOString(),
          content: fullContent,
        });
      }
    } catch (error) {
      console.error(`Error parsing feed ${feed}:`, error);
    }
  }

  // 2. YouTube API (Optional, if key exists)
  if (process.env.YOUTUBE_API_KEY) {
      // ... (Same as before, but push to contentItems)
      // Skipped for now as we focus on the RSS/Scraping requirement
  }

  // Dedupe
  const uniqueItems = Array.from(new Map(contentItems.map(c => [c.slug, c])).values());
  console.log(`Found ${uniqueItems.length} unique items to process.`);

  // Post to Strapi
  let added = 0;
  let errors = 0;

  // Pre-fetch existing slugs to avoid 403s on duplicates if possible
  // (Optional optimization, skipping for brevity, relying on try/catch)

  for (let i = 0; i < uniqueItems.length; i++) {
      const item = uniqueItems[i];
      const token = tokens[i % tokens.length]; // Round-robin

      try {
          // Append -full to slug for consistency with event scraper strategy if we want to force new entries
          // Or just use the slug. Let's use slug + '-c' for content to avoid collisions?
          // User didn't specify, but let's stick to clean slugs first.
          // If 403 happens, we might need the -full trick.
          // Let's try standard slug first.
          
          // Uploads
          let coverId: number | null = null;
          let mediaId: number | null = null;

          // 1. Upload Cover Image
          if (item.imageUrl) {
              try {
                  const imgRes = await axios.get(item.imageUrl, { responseType: 'arraybuffer' });
                  const buffer = Buffer.from(imgRes.data);
                  const ext = path.extname(item.imageUrl).split('?')[0] || '.jpg';
                  const filename = `${item.slug}-cover${ext}`;
                  
                  // Simple mime type detection
                  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
                  
                  coverId = await uploadFile(buffer, filename, mime, token);
                  if (coverId) console.log(`Uploaded cover for ${item.slug}: ${coverId}`);
              } catch (e) {
                  console.warn(`Failed to upload cover for ${item.slug}:`, e instanceof Error ? e.message : String(e));
              }
          }

          // 2. Upload Content as HTML file
          if (item.content) {
              try {
                  const contentBuffer = Buffer.from(item.content, 'utf-8');
                  mediaId = await uploadFile(contentBuffer, `${item.slug}.html`, 'text/html', token);
                  if (mediaId) console.log(`Uploaded content HTML for ${item.slug}: ${mediaId}`);
              } catch (e) {
                   console.warn(`Failed to upload content HTML for ${item.slug}:`, e instanceof Error ? e.message : String(e));
              }
          }
          
          const payload = {
              title: item.title,
              slug: item.slug,
              type: item.type,
              content: item.content, // Keeping content field as backup/fallback (robustness)
              description: item.description,
              // imageUrl: item.imageUrl,
              url: item.url,
              source: item.source,
              publishedAt: new Date().toISOString(),
              cover: coverId,
              media: mediaId, // "put in the content.media"
          };

          // Check if exists (head/get)
          try {
             const check = await axios.get(`${STRAPI_URL}/contents?filters[slug][$eq]=${item.slug}`, {
                 headers: { Authorization: token }
             });
             
             // Strict check: verify the returned item actually matches the slug
             // (Strapi might return default list if filter is ignored/malformed)
             const exists = check.data.data && check.data.data.some((existing: any) => existing.slug === item.slug);

             if (exists) {
                 const existingItem = check.data.data.find((e: any) => e.slug === item.slug);
                 // If missing media, cover, OR content (text backup), update it
                 if (existingItem && (!existingItem.media || !existingItem.cover || !existingItem.content)) {
                     console.log(`Updating existing item (missing media/cover/content): ${item.title}`);
                     await axios.put(`${STRAPI_URL}/contents/${existingItem.id}`, { data: payload }, {
                        headers: { Authorization: token }
                     });
                     console.log(`Updated [${item.type}]: ${item.title}`);
                     added++;
                     continue;
                 }

                 console.log(`Skipping existing: ${item.title}`);
                 continue;
             }
          } catch (e) {
              // Ignore check error
          }

          await axios.post(`${STRAPI_URL}/contents`, { data: payload }, {
              headers: { Authorization: token }
          });
          console.log(`Created [${item.type}]: ${item.title}`);
          added++;

      } catch (error: any) {
          console.error(`Error creating ${item.title}:`, error.response?.data || error.message);
          errors++;
      }
      
      await new Promise(resolve => setTimeout(resolve, 200));
  }

  console.log(`\nImport completed:`);
  console.log(`Added: ${added}`);
  console.log(`Errors: ${errors}`);
};

main().catch(console.error);
