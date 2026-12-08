// Link-preview card for a shop link (Lee 2026-12-08: "on share it should send
// the image preview of whatever in the store"). The website's /shop page has
// one fixed og:image, so shop links shared from the store's Share buttons go
// through /go/shop (server.js), which prints these tags, and the chat's own
// link previews use the same card for www.pacificrimathletics.com/shop links.
//   ?dojo=elite|aerial|ronin -> that bundle's photo, title and text
//   ?p=<shopify handle>      -> that product's first photo, title and price
// The bundle copy mirrors the dojo defaults in the Framer PRAShop component.
const STORE = "2emxpy-kg.myshopify.com";
const DOJOS = {
  elite: { title: "The Powerbatics Elite Dojo", price: 4200, image: "https://framerusercontent.com/images/bMBXUtOpDN8tqj5McWVz92XghM.jpg", text: "Everything. The A-Frame Rig, Aerial Silks, Aerial Straps and Aerial Hoop with their Rigging Kits, Rings, Parallettes, Handstand Canes, the Pullup Tower, 3 Vault Boxes and Puzzle Mats." },
  aerial: { title: "The Powerbatics Aerial Dojo", price: 3800, image: "https://framerusercontent.com/images/qgnb0VzsrPK20skugCP6QmAoWB0.jpg", text: "The A-Frame Rig with Aerial Silks, Aerial Straps and Aerial Hoop and all their Rigging Kits, plus Rings, Parallettes, Handstand Canes and the Pullup Tower." },
  ronin: { title: "The Powerbatics Ronin Dojo", price: 1800, image: "https://framerusercontent.com/images/PjdQpQAUcAVx82qgtoyO6SX6AQ.jpg", text: "Everything but the A-Frame Rig. Aerial Silks, Aerial Straps and Aerial Hoop with their Rigging Kits, Rings, Parallettes, Handstand Canes, the Pullup Tower, 3 Vault Boxes and Puzzle Mats." },
};
const CACHE = new Map(); // handle -> { at, data }
const TTL_MS = 30 * 60 * 1000;
const money = (n) => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const strip = (h) => String(h || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

export const isShopUrl = (u) => /^(www\.)?pacificrimathletics\.com$/i.test(u.hostname) && /^\/shop\/?$/.test(u.pathname);

// Returns { title, description, image } or null (plain shop link).
export async function shopPreview(params) {
  const dojo = String(params.get("dojo") || "").toLowerCase().replace(/[^a-z]/g, "");
  if (DOJOS[dojo]) { const d = DOJOS[dojo]; return { title: d.title, description: `${money(d.price)} bundle. ${d.text}`, image: d.image }; }
  const handle = String(params.get("p") || "").toLowerCase();
  if (!handle) {
    // Plain shop / tab link: a store card, never the site's discount card.
    const cat = String(params.get("cat") || "").toLowerCase();
    if (cat === "equipment") return { title: "PRA Shop · Equipment", description: "Rings, Parallettes, Handstand Canes, Aerial Silks, Straps and Hoops, Vault Boxes and the Powerbatics Dojo bundles.", image: DOJOS.elite.image };
    return { title: cat === "supplements" ? "PRA Shop · Supplements" : cat === "clothing" ? "PRA Shop · Clothing" : "PRA Shop", description: "Clothing, equipment and supplements from Pacific Rim Athletics.", image: DOJOS.elite.image }; // same as the website's /shop preview
  }
  if (!/^[a-z0-9-]{1,200}$/.test(handle)) return null;
  const hit = CACHE.get(handle);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;
  let data = null;
  try {
    // Public Storefront API (products/<handle>.json rate-limits server fetches).
    const r = await fetch(`https://${STORE}/api/2025-07/graphql.json`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(4000),
      body: JSON.stringify({ query: "query($h:String!) @inContext(country:US){ product(handle:$h){ title description featuredImage{url} priceRange{ minVariantPrice{amount} maxVariantPrice{amount} } } }", variables: { h: handle } }),
    });
    const p = r.ok ? (await r.json())?.data?.product : null;
    if (p) {
      const lo = Number(p.priceRange.minVariantPrice.amount), hi = Number(p.priceRange.maxVariantPrice.amount);
      const price = lo > 0 ? (lo === hi ? money(lo) : `${money(lo)} – ${money(hi)}`) : "";
      data = { title: p.title, description: [price, strip(p.description).slice(0, 200)].filter(Boolean).join(". "), image: p.featuredImage?.url || "" };
    }
  } catch {}
  if (CACHE.size > 500) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(handle, { at: Date.now(), data });
  return data;
}
