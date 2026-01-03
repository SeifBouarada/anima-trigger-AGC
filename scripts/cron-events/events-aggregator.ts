import Parser from 'rss-parser';
import axios from 'axios';
import { Event } from '@/types/Event';

const parser = new Parser({
  customFields: {
    item: ['media:content', 'media:thumbnail', 'content:encoded', 'enclosure', 'image'],
  },
});

// Helper to extract content from HTML string by counting nested divs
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
    // Check for <div
    if (html.substr(index, 4) === '<div') {
      depth++;
      foundStart = true;
      index += 4;
    }
    // Check for </div
    else if (html.substr(index, 5) === '</div') {
      depth--;
      index += 5;
    }
    else {
      index++;
    }

    if (foundStart && depth === 0) {
      contentEndIndex = index; // Point after the closing > of the final </div>
      // We need to advance index past '>'
      const closingTagEnd = html.indexOf('>', index - 5);
      if (closingTagEnd !== -1) {
          contentEndIndex = closingTagEnd + 1;
      }
      break;
    }
  }

  if (contentEndIndex !== -1) {
    // Return the inner HTML (excluding the wrapper div) or include it?
    // Let's include the wrapper div to preserve classes, or exclude it.
    // The wrapper usually has 'entry-content' which might have styles.
    // Let's extract the INNER content.
    const fullDiv = html.substring(openTagStart, contentEndIndex);
    // Find the end of the first tag
    const firstTagEnd = fullDiv.indexOf('>') + 1;
    const lastTagStart = fullDiv.lastIndexOf('</div');
    return fullDiv.substring(firstTagEnd, lastTagStart);
  }

  return null;
}

export async function getEventDetails(id: string): Promise<Event | undefined> {
  const events = await fetchTranceEvents();
  const event = events.find(e => e.id === id);

  if (event && event.url && event.source === 'TranceAttack') {
    // Check if content is short (summary) and we need to fetch full content
    // RSS content usually ends with "appeared first on..."
    if (event.content && event.content.length < 2000 && event.content.includes('appeared first on')) {
      try {
        console.log(`Fetching full content for event: ${event.title}`);
        const { data } = await axios.get(event.url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
          }
        });
        
        const fullContent = extractContentFromHtml(data);
        if (fullContent) {
          event.content = fullContent;

          // Try to find image if missing
          if (!event.imageUrl) {
            // 1. Try og:image from full HTML
            const ogImageMatch = data.match(/<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i);
            if (ogImageMatch) {
              event.imageUrl = ogImageMatch[1];
            } else {
              // 2. Try first image in content
               const imgMatch = fullContent.match(/<img[^>]+src\s*=\s*["']([^"']+)["'][^>]*>/i);
               if (imgMatch) {
                 event.imageUrl = imgMatch[1];
                 // Remove the image tag from content to avoid duplication
                 event.content = event.content.replace(imgMatch[0], '');
               }
             }
           }

          // Re-extract metadata from full content
          const metadata = extractMetadata(fullContent);
          Object.assign(event, metadata);
          
          // Remove extracted metadata from content to avoid duplication
          // Handle both <p> wrapped and plain text versions
          event.content = event.content
            .replace(/<p[^>]*>\s*(?:<strong>)?\s*Rating:(?:<\/strong>)?\s*[\d\.]+\/10\s*<\/p>/gi, '')
            .replace(/<p[^>]*>\s*(?:<strong>)?\s*Perfect for:(?:<\/strong>)?\s*[^<]+<\/p>/gi, '')
            .replace(/Rating:\s*[\d\.]+\/10(<br\s*\/?>)?/gi, '')
            .replace(/Perfect for:\s*[^<\n]+(<br\s*\/?>)?/gi, '');
        }
      } catch (error) {
        console.error(`Error fetching full content for ${event.url}:`, error);
      }
    }
  }
  
  return event;
}

function extractImage(item: any): string | undefined {
  // 0. Check explicit image field (some feeds)
  if (item.image && item.image.url) {
    return item.image.url;
  }

  // 1. Try enclosure (standard RSS)
  if (item.enclosure && item.enclosure.url) {
    return item.enclosure.url;
  }
  
  // 2. Try media:content or media:thumbnail (common extensions)
  if (item['media:content']) {
      if (item['media:content'].$ && item['media:content'].$.url) return item['media:content'].$.url;
      if (item['media:content'].url) return item['media:content'].url;
  }
  if (item['media:thumbnail']) {
      if (item['media:thumbnail'].$ && item['media:thumbnail'].$.url) return item['media:thumbnail'].$.url;
      if (item['media:thumbnail'].url) return item['media:thumbnail'].url;
  }

  // 3. Try parsing content for first <img> tag
  const content = item['content:encoded'] || item.content;
  if (content) {
    // Robust regex for img src, handling spaces and different quotes
    const match = content.match(/<img[^>]+src\s*=\s*["']([^"']+)["']/i);
    if (match) {
      return match[1];
    }
  }
  
  return undefined;
}

function extractDescription(item: any): string {
  // Prefer contentSnippet which is usually plain text or shorter
  const text = item.contentSnippet || item.content || '';
  // Remove HTML tags if any remain
  const cleanText = text.replace(/<[^>]*>?/gm, '');
  // No truncation, let the UI handle it via CSS if needed
  return cleanText;
}

function extractMetadata(content: string) {
  if (!content) return {};
  
  // Helper to strip HTML tags for cleaner matching, preserving line breaks
  const stripTags = (str: string) => {
    return str
      .replace(/<br\s*\/?>/gi, '\n') // Replace <br> with newline
      .replace(/<\/p>/gi, '\n')      // Replace </p> with newline
      .replace(/<[^>]*>/g, '')       // Strip other tags
      .trim();
  };
  const cleanContent = stripTags(content);

  const artistMatch = cleanContent.match(/Artist:\s*([^\n]+)/i);
  const trackMatch = cleanContent.match(/Track:\s*([^\n]+)/i);
  const labelMatch = cleanContent.match(/Label:\s*([^\n]+)/i);
  const releaseDateMatch = cleanContent.match(/Release Date:\s*([^\n]+)/i);
  const ratingMatch = cleanContent.match(/Rating:\s*([\d\.]+)\/10/i);
  const perfectForMatch = cleanContent.match(/Perfect for:\s*([^\n]+)/i);

  return {
    artist: artistMatch ? artistMatch[1].trim() : undefined,
    track: trackMatch ? trackMatch[1].trim() : undefined,
    label: labelMatch ? labelMatch[1].trim() : undefined,
    releaseDate: releaseDateMatch ? releaseDateMatch[1].trim() : undefined,
    rating: ratingMatch ? ratingMatch[1] : undefined,
    perfectFor: perfectForMatch ? perfectForMatch[1].trim() : undefined,
  };
}

// Mock function for deduplication
function dedupe(events: Event[]): Event[] {
  const uniqueEvents = new Map<string, Event>();
  
  events.forEach(event => {
    // Create a unique key based on title, date, and location
    const key = `${event.title.toLowerCase()}-${event.date}-${event.location.toLowerCase()}`;
    if (!uniqueEvents.has(key)) {
      uniqueEvents.set(key, event);
    }
  });

  return Array.from(uniqueEvents.values());
}

export async function fetchTranceEvents(): Promise<Event[]> {
  const allEvents: Event[] = [];

  // 1. TranceAttack RSS (Confirmed working)
  try {
    const feed = await parser.parseURL('https://tranceattack.net/feed/');
    
    // Process items sequentially to avoid rate limiting/blocking by the target server
    const taEvents: Event[] = [];
    for (const item of feed.items) {
      // If content is short (likely a summary), try to fetch the full page
      let content = item['content:encoded'] || item.content || '';
      
      const metadata = extractMetadata(content);
      
      let imageUrl = extractImage(item);
      
      // If no image found in RSS item OR content is a summary, try to fetch from the page content
      const isSummary = content.length < 2000 && content.includes('appeared first on');
      
      if ((!imageUrl || isSummary) && item.link) {
        try {
          // Add a small delay between requests to be polite
          await new Promise(resolve => setTimeout(resolve, 1000)); 

          console.log(`Scraping page for: ${item.title} (${item.link})`);
          const { data } = await axios.get(item.link, {
             headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
              'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
              'Accept-Language': 'en-US,en;q=0.5',
              'Referer': 'https://www.google.com/',
            },
            timeout: 15000 // Increased timeout to 15s
          });
          
          // 1. Try og:image if missing
          if (!imageUrl) {
            const ogImageMatch = data.match(/<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i);
            if (ogImageMatch) {
              imageUrl = ogImageMatch[1];
            }
          }

          // 2. Extract full content
          const fullContent = extractContentFromHtml(data);
          if (fullContent) {
            // Update content if we found full content
            content = fullContent;

            // Clean up content (remove metadata lines that are duplicated)
            content = content
              .replace(/<p[^>]*>\s*(?:<strong>)?\s*Rating:(?:<\/strong>)?\s*[\d\.]+\/10\s*<\/p>/gi, '')
              .replace(/<p[^>]*>\s*(?:<strong>)?\s*Perfect for:(?:<\/strong>)?\s*[^<]+<\/p>/gi, '')
              .replace(/Rating:\s*[\d\.]+\/10(<br\s*\/?>)?/gi, '')
              .replace(/Perfect for:\s*[^<\n]+(<br\s*\/?>)?/gi, '');

            // Try to find image in content if still missing
            if (!imageUrl) {
              const imgMatch = fullContent.match(/<img[^>]+src\s*=\s*["']([^"']+)["'][^>]*>/i);
              if (imgMatch) {
                imageUrl = imgMatch[1];
                // Remove the image tag from content to avoid duplication
                content = content.replace(imgMatch[0], '');
              }
            }
            
            // Re-extract metadata from full content (it might be more complete)
            const fullMetadata = extractMetadata(content);
            Object.assign(metadata, fullMetadata);
          }
        } catch (err: any) {
          console.error(`Failed to scrape page for ${item.title}: ${err.message}`);
        }
      }

      taEvents.push({
        id: item.guid || item.link || Math.random().toString(36).substr(2, 9),
        title: item.title || 'Unknown Event',
        date: item.pubDate || new Date().toISOString(),
        location: 'See link for details', 
        url: item.link || '',
        source: 'TranceAttack',
        imageUrl: imageUrl,
        description: extractDescription(item),
        content: content,
        ...metadata
      });
    }
    allEvents.push(...taEvents);
  } catch (error) {
    console.error('Error fetching TranceAttack RSS:', error);
  }

  return dedupe(allEvents).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}
