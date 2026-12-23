// One registry for both the release packager and the running sketch menu.
// Public paths stay stable if the sketch registration order changes.
const pages = [
  ['add-venture', 'Add Venture', 'Solve arithmetic to fire your mercury ship. Collect droplets and unleash Twin Arc and Nova.'],
  ['cellular-origins', 'Cellular Origins', 'Follow evolving cells, kin colonies and microbial pressure.'],
  ['emergence-garden', 'Emergence Garden', 'Change local cell rules and discover living patterns.'],
  ['figget-a-balls', 'Figget-A-Balls', 'Survive among evolving learners. Gather, build and watch rival lineages adapt.'],
  ['geometry', 'Euclid', 'Explore living proofs, compass roses and draggable geometry.']
].map(([slug,name,description])=>({slug,name,description}));

const home = 'https://pishty.uk/apps/euclid/';
const page = name => pages.find(p=>p.name===name);
const title = name => (name || 'Euclid')+' — Pishty';
const description = name => page(name)?.description || 'An interactive generative sketch.';

// Static releases have a base tag pointing at the shared asset directory.
// Pin it before pushState changes how the browser resolves relative URLs.
const base = typeof document==='undefined' ? null : document.querySelector('base');
if(base) base.href=base.href;
function href(name) {
  const slug=page(name)?.slug;
  if(!slug) return null;
  return base ? new URL(slug+'/',base.href).href : '?sketch='+slug;
}

function current() {
  const url=new URL(location.href);
  const slug=base ? url.pathname.split('/').filter(Boolean).pop() : url.searchParams.get('sketch');
  return pages.find(p=>p.slug===slug)?.name;
}

function visit(name) {
  const next=href(name);
  if(next && current()!==name) history.pushState(null,'',next);
}

function syncTitle() {
  const name=current();
  document.title=title(name);
  const canonical=document.querySelector('link[rel="canonical"]');
  if(canonical) canonical.href=home+(name?page(name).slug+'/':'');
}

module.exports={pages,home,title,description,href,current,visit,syncTitle};
