/* ============================================================
   ADMIN SERVICE — SUZANA & JUAN
   ============================================================ */

import { supabase } from "./adminClient.js";
import { SUPABASE_STORAGE_BUCKET, signedMediaUrl } from "./supabaseClient.js?v=sj-album-2";


const SIGNED_URL_DURATION = 60 * 60;
const bucket = supabase.storage.from(SUPABASE_STORAGE_BUCKET);


/* ============================================================
   AUTH — VERIFY ADMIN
   ============================================================ */

export async function verifyAdminSession() {

    const {
        data: sessionData,
        error: sessionError
    } = await supabase.auth.getSession();


    if (sessionError) {
        throw sessionError;
    }


    const session =
        sessionData?.session;


    if (!session?.user) {

        return {
            authorized: false,
            user: null
        };

    }


    /*
     * Sessões anônimas nunca são consideradas
     * administrativas.
     */

    if (
        session.user.is_anonymous === true
    ) {

        return {
            authorized: false,
            user: session.user
        };

    }


    const {
        data: isAdmin,
        error: adminError
    } = await supabase.rpc(
        "sj_album_moderator"
    );


    if (adminError) {
        throw adminError;
    }


    return {

        authorized:
            isAdmin === true,

        user:
            session.user

    };

}


/* ============================================================
   LOGOUT
   ============================================================ */

export async function logoutAdmin() {

    const {
        error
    } = await supabase.auth.signOut();


    if (error) {
        throw error;
    }

}


// Cada consulta cabe en una página de la API. Evita miles de firmas individuales.
async function readPages(table, columns, completeOnly = false) {
    const rows = [];
    const size = 100;
    for (;;) {
        let request = supabase.from(table).select(columns, { count: "exact" })
            .order("created_at", { ascending: false }).order("id");
        if (completeOnly) request = request.eq("upload_complete", true);
        const { data, count, error } = await request.range(rows.length, rows.length + size - 1);
        if (error) throw error;
        rows.push(...data);
        if (!data.length || (count != null ? rows.length >= count : data.length < size)) return rows;
    }
}

async function signedPaths(paths) {
    const targets = [...new Set(paths.filter(Boolean))];
    const urls = new Map();
    for (let i = 0; i < targets.length; i += 50) {
        const { data, error } = await bucket.createSignedUrls(targets.slice(i, i + 50), SIGNED_URL_DURATION);
        if (error) continue;
        for (const file of data ?? []) {
            if (file?.signedUrl && !file.error) urls.set(file.path, signedMediaUrl(file.path, file.signedUrl));
        }
    }
    return urls;
}

export async function getAdminGuests() {
    const rows = await readPages("guests", "id,name,bio,avatar_path,created_at,updated_at");
    const urls = await signedPaths(rows.map(row => row.avatar_path));
    return rows.map(guest => ({
        id: guest.id, name: guest.name, bio: guest.bio || "",
        avatarPath: guest.avatar_path, avatarUrl: urls.get(guest.avatar_path) || null,
        createdAt: guest.created_at, updatedAt: guest.updated_at
    }));
}

export async function getAdminMemories() {
    const rows = await readPages("guest_memories",
        "id,guest_id,type,storage_path,file_name,mime_type,duration,crop_x,crop_y,crop_zoom," +
        "status,featured,created_at,approved_at,publication_path,returned,upload_complete", true);
    const urls = await signedPaths(rows.map(row => row.storage_path));
    return rows.map(row => ({ ...mapMemory(row), originalUrl: urls.get(row.storage_path) || null }));
}


/* ============================================================
   GET ADMIN DATA
   ============================================================ */

export async function getAdminData() {

    /*
     * Fazemos as duas consultas em paralelo.
     */

    const [
        guests,
        memories
    ] = await Promise.all([

        getAdminGuests(),

        getAdminMemories()

    ]);


    /*
     * Associamos o perfil do convidado
     * às memórias somente no frontend.
     */

    const guestMap =
        new Map(
            guests.map(
                guest => [
                    guest.id,
                    guest
                ]
            )
        );


    const hydratedMemories =
        memories.map(
            memory => ({

                ...memory,

                guest:
                    guestMap.get(
                        memory.guestId
                    ) || null

            })
        );


    return {

        guests,

        memories:
            hydratedMemories

    };

}


/* Somente a projeção de cópias aprovadas é lida pela página pública.
 * A autorização final e as transições de estado são verificadas no banco.
 */
async function fetchForReview(memoryId) {
    if (!memoryId) throw new Error("Recuerdo no válido.");
    const { data, error } = await supabase.from("guest_memories")
        .select("*").eq("id", memoryId).eq("upload_complete", true).single();
    if (error || !data) throw error || new Error("Actualiza el panel antes de continuar.");
    return data;
}

// Una segunda revisión o una retirada concurrente invalida el cambio.
function sameRevision(query, row) {
    query = query.eq("id", row.id).eq("status", row.status)
        .eq("upload_complete", true).eq("featured", row.featured);
    return row.publication_path
        ? query.eq("publication_path", row.publication_path)
        : query.is("publication_path", null);
}

async function changeReview(row, patch) {
    const { data, error } = await sameRevision(
        supabase.from("guest_memories").update(patch), row
    ).select().single();
    if (error || !data) throw error || new Error("Actualiza el panel antes de continuar.");
    return mapMemory(data);
}

async function removeUnlinked(...paths) {
    const targets = paths.filter(Boolean);
    if (!targets.length) return true;
    try {
        const { data, error } = await bucket.remove(targets);
        return !error && data?.length === targets.length;
    } catch {
        return false;
    }
}

function cropFields(crop) {
    return {
        crop_x: normalizeCropValue(crop?.x, 50),
        crop_y: normalizeCropValue(crop?.y, 50),
        crop_zoom: normalizeZoom(crop?.zoom)
    };
}

// Reproduce object-fit: cover y transform-origin de la vista previa.
// Recodificar evita publicar el original y sus metadatos fotográficos.
async function croppedPhoto(blob, crop) {
    const image = new Image();
    const url = URL.createObjectURL(blob);
    try {
        image.src = url;
        await image.decode();
        const width = image.naturalWidth;
        const height = image.naturalHeight;
        const side = Math.min(width, height) / crop.crop_zoom;
        const canvas = document.createElement("canvas");
        const size = Math.min(1600, Math.max(1, Math.round(side)));
        canvas.width = canvas.height = size;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("No se pudo preparar la fotografía.");
        context.fillStyle = "#fff";
        context.fillRect(0, 0, size, size);
        context.drawImage(image, (width - side) * crop.crop_x / 100,
            (height - side) * crop.crop_y / 100, side, side, 0, 0, size, size);
        const file = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .91));
        if (!file || file.type !== "image/jpeg") throw new Error("No se pudo crear la copia.");
        return file;
    } finally {
        URL.revokeObjectURL(url);
    }
}

async function publish(row, featured, crop) {
    const { data: source, error } = await bucket.download(row.storage_path);
    if (error || !source) throw error || new Error("No se pudo leer el original.");
    const fields = cropFields(crop ?? mapMemory(row).crop);
    const photo = row.type === "image";
    const extension = photo ? "jpg" : { "video/mp4": "mp4", "video/webm": "webm" }[row.mime_type];
    if (!extension || (!photo && source.type !== row.mime_type)) {
        throw new Error("Tipo de archivo no compatible.");
    }
    const file = photo ? await croppedPhoto(source, fields) : source;
    const path = `published/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await bucket.upload(path, file, {
        cacheControl: "0", upsert: false, contentType: file.type
    });
    if (uploadError) throw uploadError;
    let memory;
    try {
        memory = await changeReview(row, {
            ...fields, status: "approved", featured: photo && Boolean(featured),
            publication_path: path
        });
    } catch (failure) {
        // El Storage conserva todo objeto que siga vinculado a una publicación.
        await removeUnlinked(path);
        throw failure;
    }
    memory.storageClean = await removeUnlinked(row.publication_path);
    return memory;
}

export async function approveMemory(memoryId, { featured = false, crop = null } = {}) {
    const row = await fetchForReview(memoryId);
    if (row.status !== "pending") throw new Error("El recuerdo ya se ha revisado.");
    return publish(row, featured, crop);
}

export async function updateAdminMemoryCrop(memoryId, crop) {
    const row = await fetchForReview(memoryId);
    if (row.type !== "image") throw new Error("Selecciona una fotografía.");
    if (row.status === "approved") {
        if (!row.publication_path) throw new Error("Retira y vuelve a aprobar esta fotografía anterior.");
        return publish(row, row.featured, crop);
    }
    return changeReview(row, cropFields(crop));
}

export async function setMemoryFeatured(memoryId, featured) {
    const row = await fetchForReview(memoryId);
    if (row.status !== "approved" || row.type !== "image" || !row.publication_path) {
        throw new Error("Solo las fotografías publicadas pueden destacarse.");
    }
    return changeReview(row, { featured: Boolean(featured) });
}

export async function unpublishMemory(memoryId) {
    const row = await fetchForReview(memoryId);
    if (row.status !== "approved") throw new Error("El recuerdo ya se ha retirado.");
    const memory = await changeReview(row, {
        status: "pending", featured: false, publication_path: null
    });
    memory.storageClean = await removeUnlinked(row.publication_path);
    return memory;
}

export async function discardMemory(memoryId, expectedStatus) {
    const row = await fetchForReview(memoryId);
    if (expectedStatus && expectedStatus !== row.status) throw new Error("Actualiza el panel.");
    // La misma transacción retira la copia del álbum y quita las referencias.
    const { data, error } = await sameRevision(supabase.from("guest_memories").delete(), row)
        .select("storage_path,publication_path").single();
    if (error || !data) throw error || new Error("No se pudo retirar el recuerdo.");
    return removeUnlinked(data.storage_path, data.publication_path);
}


/* ============================================================
   STATISTICS
   ============================================================ */

export function calculateAdminStats(
    guests,
    memories
) {

    const safeGuests =
        Array.isArray(guests)
            ? guests
            : [];


    const safeMemories =
        Array.isArray(memories)
            ? memories
            : [];


    return {

        guests:
            safeGuests.length,

        pending:
            safeMemories.filter(
                memory =>
                    memory.status ===
                    "pending"
            ).length,

        approved:
            safeMemories.filter(
                memory =>
                    memory.status ===
                    "approved"
            ).length,

        featured:
            safeMemories.filter(
                memory =>
                    memory.status ===
                    "approved" &&
                    memory.featured ===
                    true
            ).length

    };

}


/* ============================================================
   MAP MEMORY
   ============================================================ */

function mapMemory(row) {

    return {

        id:
            row.id,

        guestId: row.guest_id,
        publicationPath: row.publication_path || null,
        returned: Boolean(row.returned),

        type:
            row.type,

        storagePath:
            row.storage_path,

        fileName:
            row.file_name || "",

        mimeType:
            row.mime_type || "",

        duration:
            row.duration === null ||
            row.duration === undefined
                ? null
                : Number(
                    row.duration
                ),

        crop: {

            x:
                Number(
                    row.crop_x ??
                    50
                ),

            y:
                Number(
                    row.crop_y ??
                    50
                ),

            zoom:
                Number(
                    row.crop_zoom ??
                    1
                )

        },

        status:
            row.status,

        featured:
            Boolean(
                row.featured
            ),

        originalUrl:
            null,

        createdAt:
            row.created_at,

        approvedAt:
            row.approved_at

    };

}


/* ============================================================
   CROP HELPERS
   ============================================================ */

function normalizeCropValue(
    value,
    fallback
) {

    const number =
        Number(value);


    if (
        !Number.isFinite(number)
    ) {

        return fallback;

    }


    return Math.min(
        100,
        Math.max(
            0,
            number
        )
    );

}


function normalizeZoom(
    value
) {

    const number =
        Number(value);


    if (
        !Number.isFinite(number)
    ) {

        return 1;

    }


    return Math.min(
        3,
        Math.max(
            1,
            number
        )
    );

}