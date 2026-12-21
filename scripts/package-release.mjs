import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import routes from '../src/routes.js';

const commit = process.env.GITHUB_SHA;
if (!/^[0-9a-f]{40}$/.test(commit || '')) throw new Error('Set GITHUB_SHA to the source commit');
const js = readFileSync('docs/js/main.js');
const hash = createHash('sha256').update(js).digest('hex').slice(0, 16);
const asset = `js/main-${hash}.js`;
const template = readFileSync('docs/index.html', 'utf8');
const html = template.replace(/src="js\/main\.js(?:\?[^"]*)?"/, `src="${asset}"`);
if (html === template) throw new Error('Production script reference not found');
mkdirSync('dist/js', { recursive: true });
mkdirSync('dist/images', { recursive: true });
writeFileSync(`dist/${asset}`, js);
copyFileSync('docs/images/fav.png', 'dist/images/fav.png');
copyFileSync('docs/images/add-venture.jpg', 'dist/images/add-venture.jpg');

// The same JavaScript entry point serves every page. Publish metadata in
// the HTML so a link preview works without running the game.
const escape = text => text.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
writeFileSync('dist/index.html', html.replace('<head>', '<head>\n    <base href="./" />'));
for (const {slug,name,description} of routes.pages) {
  const title = escape(routes.title(name));
  const url = routes.home + slug + '/';
  const image = routes.home + 'images/add-venture.jpg';
  const preview = slug === 'add-venture';
  const meta = `<base href="../" />
    <title>${title}</title>
    <meta name="description" content="${escape(description)}" />
    <link rel="canonical" href="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Pishty" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${escape(description)}" />
    <meta property="og:url" content="${url}" />
    <meta name="twitter:card" content="${preview ? 'summary_large_image' : 'summary'}" />${preview ? `
    <meta property="og:image" content="${image}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="Add Venture's mercury fighter with Twin Arc and Nova ready" />
    <meta name="twitter:image" content="${image}" />
    <meta name="twitter:image:alt" content="Add Venture's mercury fighter with Twin Arc and Nova ready" />` : ''}`;
  const page = html.replace(/<title>[\s\S]*?<link rel="canonical"[^>]*>/, meta)
    .replace('apple-mobile-web-app-title" content="Euclid"', `apple-mobile-web-app-title" content="${escape(name)}"`);
  if (!page.includes(meta)) throw new Error('Missing page metadata for '+slug);
  mkdirSync('dist/'+slug, {recursive:true});
  writeFileSync(`dist/${slug}/index.html`, page);
}
writeFileSync('dist/release.json', JSON.stringify({ commit, asset }) + '\n');
console.log(`Packaged ${commit}: ${asset} and ${routes.pages.length} sketch links`);
