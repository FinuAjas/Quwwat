import { tooOld } from './tier.js';

/**
 * The model's code calls three.js by its name, and the import map in the page says where that is. Browsers from before 2023 do not know such maps (Safari up to 16.3, and with it every iPhone
 * and iPad that stays with iOS 15): nothing goes by that name there. For them `load` fetches the modules as text, puts addresses in the place of names, and imports the result.
 * Modules without such names are imported as they are: the model shares them, and what they remember, with the scripts of the page.
 */
export async function load(path) {
  const url = new URL(path, document.baseURI).href; let old;
  try { return await import(url); } catch (err) { if (!tooOld(err)) throw err; old = err; }
  const ready = await address(url); try { return await import(ready); } catch (err) { console.warn(err); throw old; } // it lacks more than that
}

const NAMES = /((?:^\s*(?:import|export)\b[^'"`;(]*?\bfrom|^\s*import|\bimport\()\s*['"])([^'"\n]+)(?=['"])/gm, known = new Map(); // where a module names others; its address -> what to import instead
let map = null;
/** Where `name` in the module `from` leads, by the import map of the page. */
function resolve(name, from) {
  map ??= Object.entries(JSON.parse(document.querySelector('script[type^=importmap]').textContent).imports).map(([key, to]) => [key.startsWith('.') ? new URL(key, document.baseURI).href : key, new URL(to, document.baseURI).href]);
  const url = /^(\.|\/|https?:)/.test(name) ? new URL(name, from).href : name, found = map.find(([key]) => key === url || (key.endsWith('/') && url.startsWith(key)));
  return found ? found[1] + url.slice(found[0].length) : url;
}
/** The address to import the module `url` from: its own, unless it or something it imports goes by names. */
function address(url) {
  if (!known.has(url)) {
    const work = (async () => {
      const file = await fetch(url); if (!file.ok) throw new Error(`${file.status} for ${url}`);
      const text = await file.text(), to = new Map();
      await Promise.all([...text.matchAll(NAMES)].map(async ([, before, name]) => { const at = resolve(name, url); to.set(name, before.includes('import(') ? at : await address(at)); })); // import(): only when it comes to that
      if ([...to].every(([name, at]) => name.startsWith('.') && new URL(name, url).href === at)) return url;
      return URL.createObjectURL(new Blob([text.replace(NAMES, (all, before, name) => before + to.get(name))], { type: 'text/javascript' }));
    })();
    known.set(url, work); work.catch(() => known.delete(url));
  }
  return known.get(url);
}
