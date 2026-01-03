
import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';
import axios from 'axios';
import * as cheerio from 'cheerio';

const JSON_PATH = path.join(process.cwd(), 'public', 'data', 'psy-spiritual-content.json');

// Helper to delay
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function scrapeUrl(url: string) {
    try {
        console.log(`Fetching ${url}...`);
        const { data } = await axios.get(url, {
            headers: {
                'User-Agent':
                    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
            },
            timeout: 10000,
        });

        const $ = cheerio.load(data);

        // Image
        const ogImage = $('meta[property="og:image"]').attr('content');

        // Content
        // Find the element with the most text in paragraphs
        let maxScore = 0;
        let bestContent = '';

        $('div, article, section, main').each((_i, el) => {
            const txt = $(el).text().trim();
            // simple heuristic: lots of text but not the whole body
            if (txt.length > 200 && txt.length < 500000) {
                // Check if it has paragraphs
                const pCount = $(el).find('p').length;
                if (pCount > 2) {
                    let score = txt.length;
                    const tagName = $(el)?.prop('tagName')?.toLowerCase();

                    // Prioritize semantic tags
                    if (tagName === 'article') score *= 2.0;
                    if (tagName === 'main') score *= 1.5;

                    if (score > maxScore) {
                        maxScore = score;
                        // Extract text from paragraphs
                        bestContent = $(el)
                            .find('p')
                            .map((_j, p) => $(p).text().trim())
                            .get()
                            .filter((t: string) => t.length > 0)
                            .join('\n\n');
                    }
                }
            }
        });

        return {
            image: ogImage || '',
            content: bestContent || '',
        };
    } catch (error) {
        console.error(`Error scraping ${url}:`, error instanceof Error ? error.message : error);
        return null;
    }
}

async function main() {
    try {
        const rawData = await fs.readFile(JSON_PATH, 'utf-8');
        const items = JSON.parse(rawData);

        let updatedCount = 0;

        for (const item of items) {
            // Check if needs scraping
            // We focus on items with empty images or very short descriptions (likely just RSS summaries)
            // And ensure it has a link
            const needsImage = !item.image || item.image.trim() === '';
            // RSS descriptions often end with "The post ... appeared first on ..."
            const isRssSummary = item.description && item.description.includes('appeared first on');
            const needsContent = !item.description || item.description.length < 500 || isRssSummary;

            if (item.link && (needsImage || needsContent)) {
                console.log(`Processing: ${item.title}`);

                const scraped = await scrapeUrl(item.link);

                if (scraped) {
                    let changed = false;

                    if (needsImage && scraped.image) {
                        console.log(`  -> Found image: ${scraped.image}`);
                        item.image = scraped.image;
                        changed = true;
                    }

                    if (
                        needsContent &&
                        scraped.content &&
                        scraped.content.length > (item.content?.length || 0)
                    ) {
                        console.log(
                            `  -> Found full content (${scraped.content.length} chars)`
                        );
                        item.content = scraped.content;
                        changed = true;
                    }

                    if (changed) {
                        updatedCount++;
                    }
                }

                // Be nice to servers
                await delay(1000);
            }
        }

        if (updatedCount > 0) {
            console.log(`Updating ${updatedCount} items in JSON...`);
            await fs.writeFile(JSON_PATH, JSON.stringify(items, null, 2));
            console.log('Done.');
        } else {
            console.log('No items updated.');
        }
    } catch (error) {
        console.error('Error in main:', error);
    }
}

main();
