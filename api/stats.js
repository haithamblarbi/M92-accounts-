// api/stats.js  (Vercel serverless function, Node 18+)
// Env vars (Vercel > Settings > Environment Variables):
//   YT_CHANNEL_ID  = id of the @imajah92 channel (starts with UC...)   [optional: resolved automatically from the handle]
//   YT_API_KEY     = YouTube Data API key                              [optional: avatar + subscriber count]
const KICK = 'majah92', DISCORD = 'm92';
const UA = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };

const j = async (u, h) => { const r = await fetch(u, { headers: h || UA }); if (!r.ok) throw new Error(r.status); return r.json(); };
const fmt = n => n == null ? null : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n);
const ago = d => { const m = Math.max(1, (Date.now() - new Date(d)) / 6e4 | 0);
  return m < 60 ? `قبل ${m} دقيقة` : m < 1440 ? `قبل ${m / 60 | 0} ساعة` : `قبل ${m / 1440 | 0} يوم`; };

async function discord() {
  const d = await j(`https://discord.com/api/v10/invites/${DISCORD}?with_counts=true`);
  return { members: fmt(d.approximate_member_count), online: fmt(d.approximate_presence_count) };
}

let cachedId;
async function ytId() {                       // env var wins; otherwise resolve the handle from the channel page
  if (process.env.YT_CHANNEL_ID) return process.env.YT_CHANNEL_ID;
  if (cachedId) return cachedId;
  const html = await (await fetch('https://www.youtube.com/@imajah92', { headers: { 'user-agent': 'Mozilla/5.0', 'accept-language': 'en', cookie: 'CONSENT=YES+1' } })).text();
  const m = html.match(/"channelId":"(UC[\w-]{22})"/) || html.match(/channel\/(UC[\w-]{22})/);
  return (cachedId = m && m[1]);
}

async function youtube() {
  const id = await ytId(), out = {};
  if (id) {                                   // RSS: free, no key, includes views
    const x = await (await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`)).text();
    const e = x.split('<entry>')[1];
    if (e) {
      const g = r => (e.match(r) || [])[1];
      const vid = g(/<yt:videoId>(.*?)</);
      out.latest = { title: g(/<media:title>(.*?)</), url: `https://youtu.be/${vid}`,
        thumb: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`, published: ago(g(/<published>(.*?)</)),
        views: fmt(+g(/<media:statistics views="(\d+)"/)) };
    }
  }
  if (process.env.YT_API_KEY && id) {         // official API: subscribers
    const c = await j(`https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${id}&key=${process.env.YT_API_KEY}`);
    out.subs = fmt(+c.items[0].statistics.subscriberCount);
  }
  return out;
}

// Kick has no open public endpoints for this. These are Kick's own website endpoints:
// unofficial, may change, and Cloudflare can block server requests. Failures are caught below.
async function kick() {
  const ch = await j(`https://kick.com/api/v2/channels/${KICK}`);
  const live = ch.livestream, out = { live: !!live, followers: fmt(ch.followers_count) };
  if (live) Object.assign(out, { title: live.session_title, category: live.categories?.[0]?.name, viewers: fmt(live.viewer_count) });
  try {
    const v = (await j(`https://kick.com/api/v2/channels/${KICK}/videos`))[0];
    if (v) out.last = { title: v.session_title, ended: ago(v.created_at), duration: Math.round(v.duration / 6e4) + ' د', peak: fmt(v.viewer_count) };
  } catch {}
  try {
    const c = await j(`https://kick.com/api/v2/channels/${KICK}/clips?sort=view&time=all`);
    out.clips = (c.clips || []).slice(0, 3).map(x => ({ title: x.title, views: fmt(x.views), dur: x.duration + 'ث', url: x.clip_url || `https://kick.com/${KICK}/clips/${x.id}` }));
  } catch {}
  return out;
}

module.exports = async (req, res) => {
  const ok = p => p.then(v => v, () => ({}));
  const [k, d, y] = await Promise.all([ok(kick()), ok(discord()), ok(youtube())]);
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
  res.status(200).json({ kick: k, discord: d, youtube: y });
};
