import {
    createWeddingClient, signedMediaUrl, SUPABASE_STORAGE_BUCKET
} from "../../../../admin/scripts/services/supabaseClient.js?v=sj-album-2";

// O feed não reutiliza nem lê a sessão de convidado ou do painel.
const client = createWeddingClient("sj-album-public", false);
const bucket = client.storage.from(SUPABASE_STORAGE_BUCKET);
const picture = /^published\/[a-f0-9-]{36}\.jpg$/;
const movie = /^published\/[a-f0-9-]{36}\.(mp4|webm)$/;
const ttl = 300;

export async function readPublicAlbum(signal) {
    const groups = new Map();
    const photos = [];
    const seen = new Set();
    const size = 100;
    let offset = 0;
    for (;;) {
        const { data, error, count } = await client.from("album_publications")
            .select("id,author_alias,display_name,media_type,media_path,featured,published_at", { count: "exact" })
            .order("published_at", { ascending: false }).order("id")
            .range(offset, offset + size - 1).abortSignal(signal);
        if (error) throw error;
        for (const row of data) {
            const type = row.media_type;
            if (seen.has(row.id) || !row.author_alias || typeof row.display_name !== "string") continue;
            if (!(type === "image" ? picture.test(row.media_path)
                : type === "video" && movie.test(row.media_path))) continue;
            seen.add(row.id);
            const id = row.author_alias;
            const name = row.display_name;
            if (!groups.has(id)) groups.set(id, { id, name, stories: [] });
            const item = { type, name, path: row.media_path };
            groups.get(id).stories.push(item);
            if (type === "image" && row.featured === true) photos.push(item);
        }
        offset += data.length;
        if (!data.length || (count != null ? offset >= count : data.length < size)) break;
    }
    return { guests: Array.from(groups.values()), photos };
}

// Só assinar miniaturas próximas da tela e itens abertos. Pedidos do mesmo
// quadro são agrupados para poupar a conexão dos celulares.
const queued = new Map();
async function flush() {
    const batch = [...queued.entries()];
    queued.clear();
    for (let i = 0; i < batch.length; i += 50) {
        const part = batch.slice(i, i + 50);
        const signed = new Map();
        try {
            const { data, error } = await bucket.createSignedUrls(part.map(([path]) => path), ttl);
            if (!error) for (const file of data || []) {
                if (!file?.signedUrl || file.error) continue;
                const link = signedMediaUrl(file.path, file.signedUrl);
                if (link) signed.set(file.path, link);
            }
        } catch { /* uma publicação retirada não deve impedir as demais */ }
        for (const [path, callers] of part) {
            for (const finish of callers) finish(signed.get(path) || null);
        }
    }
}

export function publicSource(item) {
    if (item.src && item.expires > Date.now()) return Promise.resolve(item.src);
    if (!picture.test(item.path) && !movie.test(item.path)) return Promise.resolve(null);
    return new Promise(resolve => {
        if (!queued.size) setTimeout(flush, 0);
        if (!queued.has(item.path)) queued.set(item.path, []);
        queued.get(item.path).push(src => {
            item.src = src;
            item.expires = Date.now() + (ttl - 30) * 1000;
            resolve(src);
        });
    });
}
