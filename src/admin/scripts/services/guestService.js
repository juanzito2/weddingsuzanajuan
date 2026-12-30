/* ============================================================
   GUEST SERVICE — SUZANA & JUAN
   ============================================================

   Responsável por:

   - criar convidado
   - buscar convidado
   - editar perfil
   - buscar memórias
   - enviar arquivos
   - criar registros pending
   - excluir memórias pending
   - gerar URLs temporárias
   - mostrar o limite de 10 pendências imposto pelo banco

   ============================================================ */

import {
    createWeddingClient, signedMediaUrl,
    SUPABASE_STORAGE_BUCKET
} from "./supabaseClient.js?v=sj-album-2";


/* ============================================================
   CONFIG
   ============================================================ */

// Mantém a chave padrão usada pelos perfis já cadastrados.
const supabase = createWeddingClient();
const MAX_MEMORIES = 10;

const SIGNED_URL_DURATION = 60 * 60; // 1 hora


/* ============================================================
   AUTH — IDENTIDADE DO CONVIDADO
   ============================================================ */

export async function ensureGuestSession() {

    /*
     * Primeiro verificamos se este navegador
     * já possui uma sessão Supabase.
     */

    const {
        data: sessionData,
        error: sessionError
    } = await supabase.auth.getSession();


    if (sessionError) {
        console.error(
            "Error comprobando sesión:",
            sessionError
        );

        throw sessionError;
    }


    /*
     * Se já existe sessão, reutilizamos.
     */

    if (sessionData?.session?.user?.is_anonymous === true) {

        return sessionData.session.user;

    }


    /*
     * Caso contrário, criamos silenciosamente
     * um usuário anônimo.
     */

    const {
        data,
        error
    } = await supabase.auth.signInAnonymously();


    if (error) {

        console.error(
            "Error creando sesión anónima:",
            error
        );

        throw error;
    }


    if (!data?.user) {

        throw new Error(
            "No se pudo iniciar la sesión del invitado."
        );

    }


    return data.user;
}


/* ============================================================
   CREATE GUEST
   ============================================================ */

export async function createGuest({
    name,
    bio = ""
}) {

    const user =
        await ensureGuestSession();


    const cleanName =
        String(name || "")
            .trim();


    const cleanBio =
        String(bio || "")
            .trim()
            .slice(0, 80);


    if (!cleanName) {

        throw new Error(
            "El nombre es obligatorio."
        );

    }


    const {
        data,
        error
    } =
        await supabase
            .from("guests")
            .insert({

                /*
                 * IMPORTANTE:
                 *
                 * guests.id === auth.users.id
                 */

                id:
                    user.id,

                name:
                    cleanName,

                bio:
                    cleanBio || null

            })
            .select()
            .single();


    if (error) {

        console.error(
            "Error creando invitado:",
            error
        );

        throw error;

    }


    return mapGuest(data);
}

/* ============================================================
   GET GUEST
   ============================================================ */

export async function getGuest(
    guestId
) {

    if (!guestId) {
        return null;
    }


    const {
        data,
        error
    } =
        await supabase
            .from("guests")
            .select(`
                id,
                name,
                bio,
                avatar_path,
                created_at,
                updated_at
            `)
            .eq(
                "id",
                guestId
            )
            .maybeSingle();


    if (error) {

        console.error(
            "Error obteniendo invitado:",
            error
        );

        throw error;

    }


    if (!data) {
        return null;
    }


    const guest =
        mapGuest(data);


    guest.avatarUrl =
        await getSignedFileUrl(
            data.avatar_path
        );


    return guest;

}


/* ============================================================
   UPDATE GUEST
   ============================================================ */

export async function updateGuest(
    guestId,
    {
        name,
        bio
    }
) {

    if (!guestId) {

        throw new Error(
            "Invitado no válido."
        );

    }


    const cleanName =
        String(name || "").trim();


    const cleanBio =
        String(bio || "")
            .trim()
            .slice(0, 80);


    if (!cleanName) {

        throw new Error(
            "El nombre es obligatorio."
        );

    }


    const {
        data,
        error
    } =
        await supabase
            .from("guests")
            .update({
                name: cleanName,
                bio: cleanBio || null
            })
            .eq(
                "id",
                guestId
            )
            .select()
            .single();


    if (error) {

        console.error(
            "Error actualizando invitado:",
            error
        );

        throw error;

    }


    return mapGuest(data);

}


/* ============================================================
   UPLOAD AVATAR
   ============================================================ */

export async function uploadGuestAvatar(
    guestId,
    file
) {

    if (
        !guestId ||
        !file
    ) {

        throw new Error(
            "No se pudo guardar la fotografía de perfil."
        );

    }


    if (
        !file.type.startsWith(
            "image/"
        )
    ) {

        throw new Error(
            "La fotografía de perfil debe ser una imagen."
        );

    }


    validateMemoryFile(file, "image");
    const extension = getFileExtension(file);


    const path =
        `guests/${guestId}/avatar/avatar-${crypto.randomUUID()}.${extension}`;


    /*
     * Buscamos avatar anterior.
     */

    const {
        data: currentGuest,
        error: guestError
    } =
        await supabase
            .from("guests")
            .select(
                "avatar_path"
            )
            .eq(
                "id",
                guestId
            )
            .single();


    if (guestError) {

        throw guestError;

    }


    /*
     * Subimos nuevo avatar.
     */

    const {
        error: uploadError
    } =
        await supabase
            .storage
            .from(
                SUPABASE_STORAGE_BUCKET
            )
            .upload(
                path,
                file,
                {
                    cacheControl:
                        "0",

                    upsert:
                        false,

                    contentType:
                        file.type
                }
            );


    if (uploadError) {

        console.error(
            "Error subiendo avatar:",
            uploadError
        );

        throw uploadError;

    }


    /*
     * Actualizamos perfil.
     */

    const {
        error: updateError
    } =
        await supabase
            .from("guests")
            .update({
                avatar_path: path
            })
            .eq("id", guestId)
            .select("id")
            .single();


    if (updateError) {

        /*
         * Rollback:
         * se elimina el archivo nuevo.
         */

        await removeStorageFile(
            path
        );


        throw updateError;

    }


    /*
     * Eliminamos avatar anterior
     * después de guardar correctamente
     * el nuevo.
     */

    if (
        currentGuest?.avatar_path &&
        currentGuest.avatar_path !==
            path
    ) {

        await removeStorageFile(
            currentGuest.avatar_path
        );

    }


    return {
        path,

        url:
            await getSignedFileUrl(
                path
            )
    };

}


/* ============================================================
   GET MEMORIES
   ============================================================ */

export async function getGuestMemories(
    guestId
) {

    if (!guestId) {
        return [];
    }


    const {
        data,
        error
    } =
        await supabase
            .from(
                "guest_memories"
            )
            .select(`
                id,
                guest_id,
                type,
                storage_path,
                file_name,
                mime_type,
                duration,
                crop_x,
                crop_y,
                crop_zoom,
                status,
                featured,
                created_at,
                approved_at,
                upload_complete,
                publication_path,
                returned
            `)
            .eq(
                "guest_id",
                guestId
            )
            .order(
                "created_at",
                {
                    ascending:
                        false
                }
            );


    if (error) {

        console.error(
            "Error obteniendo recuerdos:",
            error
        );

        throw error;

    }


    const memories =
        await Promise.all(

            (data || [])
                .map(
                    async row => {

                        const memory =
                            mapMemory(row);


                        memory.originalUrl = row.upload_complete ? await getSignedFileUrl(row.storage_path) : null;


                        return memory;

                    }
                )

        );


    return memories;

}


/* ============================================================
   COUNT MEMORIES
   ============================================================ */

export async function getGuestMemoryCount(guestId) {
    if (!guestId) return 0;
    const { count, error } = await supabase.from("guest_memories")
        .select("id", { count: "exact", head: true })
        .eq("guest_id", guestId).eq("status", "pending").eq("returned", false);
    if (error) throw error;
    return count || 0;
}

export async function getAvailableMemorySlots(guestId) {
    return Math.max(0, MAX_MEMORIES - await getGuestMemoryCount(guestId));
}

export async function uploadGuestMemory(guestId, { file, type, duration = null, crop = null }) {
    if (!guestId || !file) throw new Error("Archivo no válido.");
    validateMemoryFile(file, type, duration);
    const id = crypto.randomUUID();
    const path = `guests/${guestId}/memories/${id}.${getFileExtension(file)}`;

    // Reservar uma vaga no banco antes de ocupar o Storage. A reserva já
    // conta como pendente e o arquivo só pode ser gravado nesse caminho.
    const { error: reservationError } = await supabase.from("guest_memories").insert({
        id, guest_id: guestId, type, storage_path: path,
        file_name: file.name.slice(0, 255), mime_type: file.type,
        duration: type === "video" ? duration : null,
        crop_x: crop?.x ?? 50, crop_y: crop?.y ?? 50, crop_zoom: crop?.zoom ?? 1
    });
    if (reservationError) {
        if (reservationError.message?.includes("GUEST_MEMORY_LIMIT_REACHED")) {
            throw Object.assign(new Error("Ya tienes 10 recuerdos pendientes."), {
                code: "GUEST_MEMORY_LIMIT_REACHED"
            });
        }
        throw reservationError;
    }
    const { error: uploadError } = await supabase.storage.from(SUPABASE_STORAGE_BUCKET)
        .upload(path, file, { cacheControl: "0", upsert: false, contentType: file.type });
    if (uploadError) {
        await cancelIncomplete(guestId, id);
        throw uploadError;
    }

    // O servidor confirma a existência do objeto antes de liberar a moderação.
    const { data, error } = await supabase.from("guest_memories")
        .update({ upload_complete: true })
        .eq("id", id).eq("guest_id", guestId).select().single();
    if (error) {
        // Uma resposta perdida não deve criar um segundo envio da mesma foto.
        await cancelIncomplete(guestId, id);
        const { data: saved } = await supabase.from("guest_memories")
            .select().eq("id", id).eq("guest_id", guestId)
            .eq("upload_complete", true).maybeSingle();
        if (saved) return { ...mapMemory(saved), originalUrl: await getSignedFileUrl(path) };
        throw error;
    }
    return { ...mapMemory(data), originalUrl: await getSignedFileUrl(path) };
}

async function cancelIncomplete(guestId, memoryId) {
    try {
        const { data, error } = await supabase.from("guest_memories").delete()
            .eq("guest_id", guestId).eq("id", memoryId)
            .eq("status", "pending").eq("upload_complete", false)
            .select("storage_path").maybeSingle();
        if (!error && data) await removeStorageFile(data.storage_path);
    } catch { /* uma reserva incompleta também pode ser cancelada no perfil */ }
}

export async function updateMemoryCrop(
    guestId,
    memoryId,
    crop
) {

    if (
        !guestId ||
        !memoryId
    ) {

        throw new Error(
            "Recuerdo no válido."
        );

    }


    const {
        data,
        error
    } =
        await supabase
            .from(
                "guest_memories"
            )
            .update({

                crop_x:
                    crop?.x ?? 50,

                crop_y:
                    crop?.y ?? 50,

                crop_zoom:
                    crop?.zoom ?? 1

            })
            .eq(
                "id",
                memoryId
            )
            .eq(
                "guest_id",
                guestId
            )
            .eq(
                "status",
                "pending"
            )
            .select()
            .single();


    if (error) {

        console.error(
            "Error guardando encuadre:",
            error
        );

        throw error;

    }


    return mapMemory(data);

}


/* ============================================================
   DELETE PENDING MEMORY
   ============================================================ */

export async function deletePendingMemory(guestId, memoryId) {
    if (!guestId || !memoryId) throw new Error("Recuerdo no válido.");
    // O DELETE condicional é atômico com a verificação do status. Se o
    // moderador já aprovou a foto, o Storage permanece intacto.
    const { data, error } = await supabase.from("guest_memories").delete()
        .eq("id", memoryId).eq("guest_id", guestId).eq("status", "pending")
        .select("storage_path").single();
    if (error || !data) throw error || new Error("Este recuerdo ya no se puede retirar.");
    return removeStorageFile(data.storage_path);
}

export async function getSignedFileUrl(
    path
) {

    if (!path) {
        return null;
    }


    const {
        data,
        error
    } =
        await supabase
            .storage
            .from(
                SUPABASE_STORAGE_BUCKET
            )
            .createSignedUrl(
                path,
                SIGNED_URL_DURATION
            );


    return error ? null : signedMediaUrl(path, data?.signedUrl);
}

async function removeStorageFile(path) {
    if (!path) return true;
    try {
        const { error, data } = await supabase.storage.from(SUPABASE_STORAGE_BUCKET).remove([path]);
        return !error && data?.length === 1;
    } catch { return false; }
}

function validateMemoryFile(
    file,
    type,
    duration
) {

    const allowedImages = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];


    const allowedVideos = [
        "video/mp4",
        "video/webm"
    ];


    if (
        type ===
        "image"
    ) {

        if (
            !allowedImages.includes(
                file.type
            )
        ) {

            throw new Error(
                "Formato de imagen no compatible."
            );

        }


        return;

    }


    if (
        type ===
        "video"
    ) {

        if (
            !allowedVideos.includes(
                file.type
            )
        ) {

            throw new Error(
                "Formato de vídeo no compatible."
            );

        }


        if (
            !Number.isFinite(Number(duration)) || Number(duration) <= 0 ||
            Number(duration) >
            10.15
        ) {

            throw new Error(
                "Este vídeo dura más de 10 segundos. Elige un fragmento más corto para compartirlo."
            );

        }


        return;

    }


    throw new Error(
        "Tipo de archivo no compatible."
    );

}


/* ============================================================
   MAP GUEST
   ============================================================ */

function mapGuest(row) {

    if (!row) {
        return null;
    }


    return {

        id:
            row.id,

        name:
            row.name,

        bio:
            row.bio || "",

        avatarPath:
            row.avatar_path || null,

        avatarUrl:
            null,

        createdAt:
            row.created_at,

        updatedAt:
            row.updated_at

    };

}


/* ============================================================
   MAP MEMORY
   ============================================================ */

function mapMemory(row) {

    return {

        id:
            row.id,

        guestId:
            row.guest_id,

        type:
            row.type,

        storagePath:
            row.storage_path,

        fileName:
            row.file_name,

        mimeType:
            row.mime_type,

        duration:
            row.duration,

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

        status: row.returned ? "returned" : row.status,

        uploadComplete: row.upload_complete,
        published: row.status === "approved" && Boolean(row.publication_path),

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
   FILE EXTENSION
   ============================================================ */

function getFileExtension(file) {
    return {
        "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
        "video/mp4": "mp4", "video/webm": "webm"
    }[file.type];
}

export { MAX_MEMORIES };
