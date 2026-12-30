/* ============================================================
   SUPABASE CLIENT — SUZANA & JUAN
   ============================================================ */

import {
    createClient
} from "../../../vendor/supabase-2.121.0.js";


/* ============================================================
   CONFIG
   ============================================================ */

const SUPABASE_URL =
    "https://gxcphuaxtpgyjcajevxi.supabase.co";


const SUPABASE_PUBLISHABLE_KEY =
    "sb_publishable_rJNzOEHjNxv3ln7LZjXN2g_zjTH_y73";


/* ============================================================
   CLIENT
   ============================================================ */

// Chaves de armazenamento diferentes impedem que o login do painel
// substitua a sessão anônima já associada a um perfil neste navegador.
export function createWeddingClient(storageKey, persistSession = true) {
    return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
            ...(storageKey ? { storageKey } : {}),
            persistSession,
            autoRefreshToken: persistSession,
            detectSessionInUrl: false
        }
    });
}

export const SUPABASE_STORAGE_BUCKET = "guest-media";

// Valida também as respostas do SDK antes de usá-las em atributos de mídia.
export function signedMediaUrl(path, value) {
    if (!path || !value) return null;
    try {
        const url = new URL(value);
        const expected = `/storage/v1/object/sign/${SUPABASE_STORAGE_BUCKET}/${path}`;
        if (url.origin !== SUPABASE_URL || url.username || url.password ||
            decodeURIComponent(url.pathname) !== expected || !url.searchParams.has("token")) return null;
        return url.href;
    } catch {
        return null;
    }
}
