import Parser from 'rss-parser';
import axios from 'axios';
import * as cheerio from 'cheerio';
import fs from 'fs/promises';
import path from 'path';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';

type Content = {
  type: 'article' | 'video';
  title: string;
  description: string;
  image: string; // thumbnail/poster
  link: string;
  embed?: string; // for videos
  source: string;
  date: string;
  ownerEmail: string;
  content?: string; // Full article content
};

// Helper to scrape full content
const scrapeContent = async (url: string): Promise<string> => {
  try {
    const { data } = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
      },
      timeout: 10000
    });
    
    // Use JSDOM and Readability to extract main content
    const doc = new JSDOM(data, { url });
    const reader = new Readability(doc.window.document);
    const article = reader.parse();

    if (article && article.content) {
        // Convert clean HTML to Markdown using Turndown
        const turndownService = new TurndownService({
            headingStyle: 'atx',
            codeBlockStyle: 'fenced'
        });
        
        // Configure turndown to keep some elements if needed, or remove others
        turndownService.remove(['script', 'style', 'iframe', 'object', 'video', 'audio']);
        
        let markdown = turndownService.turndown(article.content);
        
        // Add title if not present
        if (!markdown.startsWith('# ')) {
            markdown = `# ${article.title}\n\n${markdown}`;
        }
        
        return markdown;
    }

    return '';
  } catch (error) {
    console.warn(`Failed to scrape ${url}:`, error instanceof Error ? error.message : String(error));
    return '';
  }
};

const main = async () => {
  const contentItems: Content[] = [];
  const parser = new Parser();
  const ownerEmails = ['hidri_slim92@126.com', 'hidri_slim922@126.com'];

  // 1. Psychedelic/Spiritual RSS Feeds
  const feeds = [
    'https://psychedelicstoday.com/feed/', // Articles + videos
    'https://psychedelicalpha.com/feed', 
    'https://dailypsychedelicvideo.com/feed',
    'https://www.maps.org/feed/', // Science/spirituality
    'https://thethirdwave.co/feed', // Retreats, experiences
    'https://erowid.org/general/rss.xml', // Safety, spirituality
    'https://gaia.com/rss', // Spiritual videos/articles
    'https://spiritvineretreats.com/feed', // Ayahuasca/spiritual
  ];

  for (const feed of feeds) {
    try {
      const feedData = await parser.parseURL(feed);
      for (const item of feedData.items) {
        const $ = cheerio.load(item.content || '');
        const textContent = $.text().trim();
        const image = item.enclosure?.url || $('img').first().attr('src') || '';
        const hasVideo = item.link?.includes('youtube') || item.link?.includes('vimeo') || (item.enclosure?.type?.includes('video') ?? false);
        const embed = item.link?.includes('youtube') ? item.link.replace('watch?v=', 'embed/') : ''; // Simple embed
        
        // Determine type based on text length and video presence
        let type: 'article' | 'video' = 'article';
        if (hasVideo) {
           // If video exists but text is long (> 500 chars), treat as article.
           // Otherwise treat as video (video with descriptive text).
           if (textContent.length > 500) {
             type = 'article';
           } else {
             type = 'video';
           }
        } else {
           type = 'article';
        }

        let fullContent = '';
        if (type === 'article' && item.link) {
            console.log(`Scraping article: "${item.title}"`);
            fullContent = await scrapeContent(item.link);
            
            // Fallback to RSS content if scraping failed or returned very little
            if (!fullContent || fullContent.length < 200) {
                console.log('  -> Scraping failed or too short, falling back to RSS content.');
                // Convert RSS HTML to text/markdown-ish
                const $rss = cheerio.load(item.content || '');
                $rss('p').each((_, el) => { $(el).append('\n\n'); });
                $rss('br').replaceWith('\n');
                fullContent = $rss.text().trim();
            }
        }

        contentItems.push({
          type,
          title: item.title || '',
          description: item.contentSnippet || '',
          image,
          link: item.link || '',
          embed,
          source: feed,
          date: item.pubDate || '',
          ownerEmail: ownerEmails[Math.floor(Math.random() * ownerEmails.length)],
          content: fullContent,
        });
      }
    } catch (error) {
      console.error(`Error parsing feed ${feed}:`, error);
    }
  }

  // 2. YouTube API for Videos (replace with your key)
  const ytKey = process.env.YOUTUBE_API_KEY || 'YOUR_YOUTUBE_API_KEY';
  const ytQuery = 'psychedelics spirituality meditation retreats 2025';
  
  if (process.env.YOUTUBE_API_KEY) {
    try {
      const ytRes = await axios.get(`https://www.googleapis.com/youtube/v3/search?part=snippet&q=${ytQuery}&type=video&maxResults=20&key=${ytKey}`);
      for (const vid of ytRes.data.items) {
        contentItems.push({
          type: 'video', // YouTube items are always videos
          title: vid.snippet.title,
          description: vid.snippet.description,
          image: vid.snippet.thumbnails.high.url,
          link: `https://www.youtube.com/watch?v=${vid.id.videoId}`,
          embed: `https://www.youtube.com/embed/${vid.id.videoId}`,
          source: 'youtube',
          date: vid.snippet.publishedAt,
          ownerEmail: ownerEmails[Math.floor(Math.random() * ownerEmails.length)],
        });
      }
    } catch (error) {
      console.error('Error fetching YouTube data:', error);
    }
  }

  // Dedupe by title + date
  const unique = Array.from(new Map(contentItems.map(c => [`${c.title}-${c.date}`, c])).values())
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  // Save to public JSON
  await fs.writeFile(
    path.join(process.cwd(), 'public', 'data', 'psy-spiritual-content.json'),
    JSON.stringify(unique, null, 2)
  );

  console.log(`Fetched ${unique.length} psychedelic/spiritual items with images/videos!`);
};

main().catch(console.error);