/* Perfil y recuerdos privados. Supabase es la fuente de verdad. */
import {
    ensureGuestSession,
    createGuest,
    getGuest,
    updateGuest,
    uploadGuestAvatar,
    getGuestMemories,
    uploadGuestMemory,
    deletePendingMemory,
    MAX_MEMORIES
} from "../admin/scripts/services/guestService.js?v=sj-album-2";

const CONFIG = {

    maxMemories: MAX_MEMORIES,

    maxVideoDuration: 10,

    maxBioLength: 80
};


/* ============================================================
   STATE
   ============================================================ */

const state = {

    user: null,

    profile: null,

    memories: [],

    selection: [],

    avatarUrl: null,

    avatarFile: null,

    crop: {

        memoryId: null,

        zoom: 1,

        x: 0,

        y: 0,

        dragging: false,

        pointerId: null,

        startPointerX: 0,

        startPointerY: 0,

        startX: 0,

        startY: 0,

        baseWidth: 0,

        baseHeight: 0

    },

    deleteId: null,

    toastTimer: null

};


/* ============================================================
   ELEMENTS
   ============================================================ */

const el = {

    /* STATES */



    loading:
        document.querySelector(
            "[data-state-loading]"
        ),

    profileState:
        document.querySelector(
            "[data-state-profile]"
        ),

    dashboard:
        document.querySelector(
            "[data-state-dashboard]"
        ),


    /* CREATE PROFILE */

    profileForm:
        document.querySelector(
            "[data-profile-form]"
        ),

    profileName:
        document.querySelector(
            "[data-profile-name]"
        ),

    profileBio:
        document.querySelector(
            "[data-profile-bio]"
        ),

    nameError:
        document.querySelector(
            "[data-name-error]"
        ),

    bioCounter:
        document.querySelector(
            "[data-bio-counter]"
        ),


    /* FIRST AVATAR */

    avatarInput:
        document.querySelector(
            "[data-avatar-input]"
        ),

    avatarImage:
        document.querySelector(
            "[data-avatar-image]"
        ),

    avatarFallback:
        document.querySelector(
            "[data-avatar-fallback]"
        ),


    /* DASHBOARD PROFILE */

    dashboardAvatar:
        document.querySelector(
            "[data-dashboard-avatar]"
        ),

    dashboardAvatarFallback:
        document.querySelector(
            "[data-dashboard-avatar-fallback]"
        ),

    dashboardAvatarInput:
        document.querySelector(
            "[data-dashboard-avatar-input]"
        ),

    dashboardAvatarEdit:
        document.querySelector(
            "[data-dashboard-avatar-edit]"
        ),

    dashboardName:
        document.querySelector(
            "[data-dashboard-name]"
        ),

    dashboardBio:
        document.querySelector(
            "[data-dashboard-bio]"
        ),


    /* PROFILE EDITOR */

    editProfileButton:
        document.querySelector(
            "[data-edit-profile]"
        ),

    profileEditor:
        document.querySelector(
            "[data-profile-editor]"
        ),

    editProfileName:
        document.querySelector(
            "[data-edit-profile-name]"
        ),

    editProfileBio:
        document.querySelector(
            "[data-edit-profile-bio]"
        ),

    editBioCounter:
        document.querySelector(
            "[data-edit-bio-counter]"
        ),

    saveProfileEdit:
        document.querySelector(
            "[data-save-profile-edit]"
        ),

    cancelProfileEdit:
        document.querySelectorAll(
            "[data-cancel-profile-edit]"
        ),


    /* LIMIT */

    memoryTotal:
        document.querySelector(
            "[data-memory-total]"
        ),

    memoryLimitBar:
        document.querySelector(
            "[data-memory-limit-bar]"
        ),

    limitMessage:
        document.querySelector(
            "[data-limit-message]"
        ),


    /* UPLOAD */

    memoryInput:
        document.querySelector(
            "[data-memory-input]"
        ),

    uploadDropzone:
        document.querySelector(
            "[data-upload-dropzone]"
        ),

    uploadAvailability:
        document.querySelector(
            "[data-upload-availability]"
        ),


    /* SELECTION */

    selection:
        document.querySelector(
            "[data-selection]"
        ),

    selectionGrid:
        document.querySelector(
            "[data-selection-grid]"
        ),

    clearSelection:
        document.querySelector(
            "[data-clear-selection]"
        ),

    refresh: document.querySelector("[data-refresh-memories]"),

    sendMemories:
        document.querySelector(
            "[data-send-memories]"
        ),


    /* MEMORIES */

    memoriesEmpty:
        document.querySelector(
            "[data-memories-empty]"
        ),

    memoriesGrid:
        document.querySelector(
            "[data-memories-grid]"
        ),

    pendingCount:
        document.querySelector(
            "[data-pending-count]"
        ),

    approvedCount:
        document.querySelector(
            "[data-approved-count]"
        ),


    /* CROP */

    cropModal:
        document.querySelector(
            "[data-crop-modal]"
        ),

    cropStage:
        document.querySelector(
            "[data-crop-stage]"
        ),

    cropImage:
        document.querySelector(
            "[data-crop-image]"
        ),

    cropZoom:
        document.querySelector(
            "[data-crop-zoom]"
        ),

    closeCrop:
        document.querySelectorAll(
            "[data-close-crop]"
        ),

    confirmCrop:
        document.querySelector(
            "[data-confirm-crop]"
        ),


    /* LIGHTBOX */

    lightbox:
        document.querySelector(
            "[data-lightbox]"
        ),

    lightboxImage:
        document.querySelector(
            "[data-lightbox-image]"
        ),

    lightboxVideo:
        document.querySelector(
            "[data-lightbox-video]"
        ),

    lightboxOwner:
        document.querySelector(
            "[data-lightbox-owner]"
        ),

    closeLightbox:
        document.querySelectorAll(
            "[data-close-lightbox]"
        ),


    /* DELETE */

    deleteModal:
        document.querySelector(
            "[data-delete-modal]"
        ),

    cancelDelete:
        document.querySelectorAll(
            "[data-cancel-delete]"
        ),

    confirmDelete:
        document.querySelector(
            "[data-confirm-delete]"
        ),


    /* TOAST */

    toast:
        document.querySelector(
            "[data-toast]"
        ),

    toastTitle:
        document.querySelector(
            "[data-toast-title]"
        ),

    toastMessage:
        document.querySelector(
            "[data-toast-message]"
        )

};


/* ============================================================
   INIT
   ============================================================ */

document.addEventListener(
    "DOMContentLoaded",
    init
);


async function init() {

    registerEvents();

    updateBioCounter();
    const retry = el.loading.querySelector("[data-retry]");
    retry.addEventListener("click", loadGuest);
    await loadGuest();
}

async function loadGuest() {
    const retry = el.loading.querySelector("[data-retry]");
    const indicator = el.loading.querySelector(".guest-loader");
    const message = el.loading.querySelector("p");
    retry.hidden = true;
    indicator.hidden = false;
    message.textContent = "Preparando tu espacio...";
    try {

        /*
         * 1. Inicia ou recupera
         * a sessão anônima Supabase
         */
        state.user =
            await ensureGuestSession();


        /*
         * 2. Procura o perfil
         * associado a este navegador
         */
        state.profile =
            await getGuest(
                state.user.id
            );


        /*
         * 3. Se já existe perfil,
         * carregamos as memórias reais
         */
        if (state.profile) {

            state.memories =
                await readMemories();

        } else {

            state.memories = [];

        }


        /*
         * Mantemos a pequena animação
         * inicial que seu site já tinha
         */
        setTimeout(() => {

            hideStates();


            if (state.profile) {

                el.dashboard.hidden =
                    false;

                renderDashboard();

            } else {

                el.profileState.hidden =
                    false;

            }

        }, 550);

    } catch (error) {

        indicator.hidden = true;
        message.textContent = "Tu espacio no está disponible en este momento.";
        retry.hidden = false;


        showToast(
            "No pudimos abrir tu espacio",
            "Comprueba tu conexión e inténtalo de nuevo."
        );

    }

}


/* ============================================================
   REGISTER EVENTS
   ============================================================ */

function registerEvents() {

    /* CREATE PROFILE */

    el.profileForm?.addEventListener(
        "submit",
        createProfile
    );


    el.profileBio?.addEventListener(
        "input",
        updateBioCounter
    );


    el.avatarInput?.addEventListener(
        "change",
        handleAvatar
    );


    /* EDIT PROFILE */

    el.editProfileButton?.addEventListener(
        "click",
        openProfileEditor
    );


    el.editProfileBio?.addEventListener(
        "input",
        updateEditBioCounter
    );


    el.saveProfileEdit?.addEventListener(
        "click",
        saveProfileChanges
    );


    el.cancelProfileEdit.forEach(
        button => {

            button.addEventListener(
                "click",
                closeProfileEditor
            );

        }
    );


    el.dashboardAvatarEdit?.addEventListener(
        "click",
        () => {
            el.dashboardAvatarInput?.click();
        }
    );

    el.dashboardAvatarInput?.addEventListener(
        "change",
        handleAvatar
    );


    /* UPLOAD */

    el.memoryInput?.addEventListener(
        "change",
        handleFiles
    );


    el.clearSelection?.addEventListener(
        "click",
        clearSelection
    );


    el.refresh?.addEventListener("click", refreshMemories);

    el.sendMemories?.addEventListener(
        "click",
        sendMemories
    );


    /* SELECTION */

    el.selectionGrid?.addEventListener(
        "click",
        handleSelectionClick
    );


    /* MEMORIES */

    el.memoriesGrid?.addEventListener(
        "click",
        handleMemoryClick
    );


    /* CROP */

    el.closeCrop.forEach(
        button => {

            button.addEventListener(
                "click",
                closeCrop
            );

        }
    );


    el.confirmCrop?.addEventListener(
        "click",
        confirmCrop
    );


    el.cropZoom?.addEventListener(
        "input",
        handleZoom
    );


    el.cropStage?.addEventListener(
        "pointerdown",
        startCropDrag
    );


    el.cropStage?.addEventListener(
        "pointermove",
        moveCrop
    );


    el.cropStage?.addEventListener(
        "pointerup",
        stopCropDrag
    );


    el.cropStage?.addEventListener(
        "pointercancel",
        stopCropDrag
    );


    /* LIGHTBOX */

    el.closeLightbox.forEach(
        button => {

            button.addEventListener(
                "click",
                closeLightbox
            );

        }
    );


    /* DELETE */

    el.cancelDelete.forEach(
        button => {

            button.addEventListener(
                "click",
                closeDeleteModal
            );

        }
    );


    el.confirmDelete?.addEventListener(
        "click",
        deleteMemory
    );


    /* KEYBOARD */

    document.addEventListener(
        "keydown",
        handleKeyboard
    );

}


/* ============================================================
   CREATE PROFILE
   ============================================================ */

async function createProfile(event) {

    event.preventDefault();


    const name =
        el.profileName
            .value
            .trim();


    const bio =
        el.profileBio
            .value
            .trim();


    if (!name) {

        el.nameError.hidden =
            false;

        el.profileName.focus();

        return;

    }


    el.nameError.hidden =
        true;


    try {

        /*
         * Evita dois envios enquanto
         * Supabase está trabalhando.
         */
        const submitButton =
            el.profileForm.querySelector(
                'button[type="submit"]'
            );


        if (submitButton) {

            submitButton.disabled =
                true;

        }


        /*
         * CRIA O PERFIL REAL
         * NA TABELA guests
         */
        const guest =
            await createGuest({

                name,

                bio

            });


        state.profile =
            guest;


        /*
         * Se o convidado escolheu uma foto
         * antes de criar o perfil,
         * agora que temos guest.id podemos
         * enviá-la ao Storage privado.
         */
        if (state.avatarFile) {

            try {

                const avatar =
                    await uploadGuestAvatar(
                        guest.id,
                        state.avatarFile
                    );


                state.profile.avatarPath =
                    avatar.path;

                state.profile.avatarUrl =
                    avatar.url;


                revokeBlob(state.avatarUrl);
                state.avatarUrl = avatar.url;


                state.avatarFile =
                    null;



            } catch (avatarError) {
                revokeBlob(state.avatarUrl);
                state.avatarUrl = null;

                console.error(
                    "Error guardando avatar inicial:",
                    avatarError
                );


                /*
                 * Não bloqueamos a criação
                 * do perfil caso apenas o
                 * avatar falhe.
                 */
                state.avatarFile =
                    null;


                showToast(
                    "Perfil creado",
                    "Tu perfil se ha creado, pero no pudimos guardar la fotografía."
                );

            }

        }


        state.memories = [];


        hideStates();


        el.dashboard.hidden =
            false;


        renderDashboard();


        if (!el.avatarImage?.getAttribute("src") || guest.avatarUrl) {
            showToast("Bienvenido, " + guest.name,
                "Tu espacio está preparado para guardar tus recuerdos.");
        }



    } catch (error) {

        console.error(
            "Error creando perfil:",
            error
        );


        showToast(
            "No pudimos crear tu perfil",
            "Comprueba tu conexión e inténtalo de nuevo."
        );

    } finally {

        const submitButton =
            el.profileForm.querySelector(
                'button[type="submit"]'
            );


        if (submitButton) {

            submitButton.disabled =
                false;

        }

    }

}


/* ============================================================
   CREATE PROFILE BIO COUNTER
   ============================================================ */

function updateBioCounter() {

    if (
        !el.profileBio ||
        !el.bioCounter
    ) {
        return;
    }


    el.bioCounter.textContent =
        `${el.profileBio.value.length} / ${CONFIG.maxBioLength}`;

}


/* ============================================================
   INITIAL PROFILE AVATAR
   ============================================================ */

async function handleAvatar(event) {

    const file =
        event.target.files?.[0];


    event.target.value = "";


    if (!file) {
        return;
    }


    if (!isValidProfileImage(file)) {

        showToast(
            "Archivo no compatible",
            "Selecciona una fotografía JPG, PNG o WEBP."
        );

        return;

    }


    /*
     * Antes de criar o perfil ainda
     * não temos um registro guests.
     *
     * Guardamos temporariamente o File
     * em memória. NÃO localStorage.
     */
    if (!state.profile) {

        state.avatarFile =
            file;


        const previewUrl =
            URL.createObjectURL(file);


        revokeBlob(state.avatarUrl);
        state.avatarUrl = previewUrl;


        el.avatarImage.src =
            previewUrl;

        el.avatarImage.hidden =
            false;

        el.avatarFallback.hidden =
            true;


        return;

    }


    /*
     * Perfil já existe:
     * envia diretamente ao Storage.
     */
    try {

        const result =
            await uploadGuestAvatar(
                state.profile.id,
                file
            );


        state.profile.avatarPath =
            result.path;

        state.profile.avatarUrl =
            result.url;


        state.avatarUrl =
            result.url;


        renderProfile();


        showToast(
            "Fotografía actualizada",
            "Tu fotografía de perfil se ha guardado."
        );



    } catch (error) {

        console.error(
            "Error guardando avatar:",
            error
        );


        showToast(
            "No pudimos guardar la fotografía",
            "Prueba con otra imagen."
        );

    }

}


/* ============================================================
   PROFILE IMAGE VALIDATION
   ============================================================ */

function isValidProfileImage(file) {

    return [
        "image/jpeg",
        "image/png",
        "image/webp"
    ].includes(
        file.type
    );

}


/* ============================================================
   HIDE STATES
   ============================================================ */

function hideStates() {

    if (el.loading) {

        el.loading.hidden =
            true;

    }


    if (el.profileState) {

        el.profileState.hidden =
            true;

    }


    if (el.dashboard) {

        el.dashboard.hidden =
            true;

    }

}


/* ============================================================
   DASHBOARD
   ============================================================ */

function renderDashboard() {

    renderProfile();

    renderSelection();

    renderMemories();

    updateLimit();

}


/* ============================================================
   RENDER PROFILE
   ============================================================ */

function renderProfile() {

    if (!state.profile) {
        return;
    }


    /* NAME */

    el.dashboardName.textContent =
        state.profile.name;


    /* BIO */

    if (
        state.profile.bio
    ) {

        el.dashboardBio.textContent =
            state.profile.bio;


        el.dashboardBio.hidden =
            false;

    } else {

        el.dashboardBio.textContent =
            "";


        el.dashboardBio.hidden =
            true;

    }


    /* AVATAR */

    if (
        state.profile.avatarUrl
    ) {

        el.dashboardAvatar.src =
            state.profile.avatarUrl;


        el.dashboardAvatar.alt =
            `Foto de ${state.profile.name}`;


        el.dashboardAvatar.hidden =
            false;


        el.dashboardAvatarFallback.hidden =
            true;

    } else {

        el.dashboardAvatar.removeAttribute(
            "src"
        );


        el.dashboardAvatar.hidden =
            true;


        el.dashboardAvatarFallback.hidden =
            false;

    }

}


/* ============================================================
   OPEN PROFILE EDITOR
   ============================================================ */

function openProfileEditor() {

    if (
        !state.profile ||
        !el.profileEditor
    ) {
        return;
    }


    el.editProfileName.value =
        state.profile.name || "";


    el.editProfileBio.value =
        state.profile.bio || "";


    updateEditBioCounter();


    el.profileEditor.hidden =
        false;


    requestAnimationFrame(
        () => {

            el.editProfileName.focus();

        }
    );

}


/* ============================================================
   CLOSE PROFILE EDITOR
   ============================================================ */

function closeProfileEditor() {

    if (!el.profileEditor) {
        return;
    }


    el.profileEditor.hidden = true;
    el.editProfileButton?.focus();

}


/* ============================================================
   EDIT BIO COUNTER
   ============================================================ */

function updateEditBioCounter() {

    if (
        !el.editProfileBio ||
        !el.editBioCounter
    ) {
        return;
    }


    const length =
        el.editProfileBio
            .value
            .length;


    el.editBioCounter.textContent =
        `${length} / ${CONFIG.maxBioLength}`;

}


/* ============================================================
   SAVE PROFILE CHANGES
   ============================================================ */

async function saveProfileChanges() {

    if (
        !state.profile ||
        !state.user
    ) {
        return;
    }


    const name =
        el.editProfileName
            .value
            .trim();


    const bio =
        el.editProfileBio
            .value
            .trim();


    if (!name) {

        showToast(
            "Falta tu nombre",
            "Escribe tu nombre antes de guardar."
        );

        el.editProfileName.focus();

        return;
    }


    if (bio.length > CONFIG.maxBioLength) {

        showToast(
            "Biografía demasiado larga",
            `La biografía puede tener un máximo de ${CONFIG.maxBioLength} caracteres.`
        );

        return;
    }


    try {

        const updatedGuest =
            await updateGuest(
                state.user.id,
                {
                    name,
                    bio
                }
            );


        /*
         * Conservamos la URL firmada del avatar
         * que ya tenemos cargada.
         */

        state.profile = {
            ...state.profile,
            ...updatedGuest,
            avatarUrl:
                updatedGuest.avatarUrl ||
                state.profile.avatarUrl ||
                null
        };


        renderProfile();

        closeProfileEditor();


        showToast(
            "Perfil actualizado",
            "Tus cambios se han guardado correctamente."
        );




    } catch (error) {

        console.error(
            "Error actualizando perfil:",
            error
        );


        showToast(
            "No pudimos guardar los cambios",
            "Inténtalo de nuevo en unos segundos."
        );

    }

}


/* ============================================================
   HANDLE MEMORY FILES
   ============================================================ */

async function handleFiles(event) {

    const files =
        Array.from(
            event.target.files || []
        );


    event.target.value = "";


    if (!files.length) {
        return;
    }


    const available =
        getAvailableSlots();


    if (
        available <= 0
    ) {

        showLimitToast();

        return;

    }


    const candidates =
        files.slice(
            0,
            available
        );


    if (
        files.length >
        available
    ) {

        showToast(
            "Límite de recuerdos",

            `Solo tienes ${available} ${available === 1
                ? "espacio disponible"
                : "espacios disponibles"
            }.`
        );

    }


    for (
        const file
        of candidates
    ) {

        const memory =
            await prepareFile(
                file
            );


        if (memory && getAvailableSlots() > 0) {
            state.selection.push(memory);
        } else if (memory) {
            revokeBlob(memory.originalUrl);
        }

    }


    renderSelection();

    updateLimit();

}


/* ============================================================
   PREPARE MEMORY FILE
   ============================================================ */

async function prepareFile(file) {

    const type =
        getFileType(
            file
        );


    if (!type) {

        showToast(
            "Archivo no compatible",
            "Puedes compartir fotografías JPG, PNG, WEBP o vídeos MP4/WebM."
        );

        return null;

    }


    /* VIDEO */

    if (
        type === "video"
    ) {

        const duration =
            await getVideoDuration(
                file
            );


        if (
            !Number.isFinite(
                duration
            )
        ) {

            showToast(
                "No pudimos leer el vídeo",
                "Prueba con otro archivo."
            );

            return null;

        }


        if (
            duration >
            CONFIG.maxVideoDuration +
            0.15
        ) {

            showToast(
                "Vídeo demasiado largo",
                "Los vídeos pueden durar un máximo de 10 segundos."
            );

            return null;

        }


        return {

            id:
                createId(),

            file,

            type:
                "video",

            name:
                file.name,

            originalUrl:
                URL.createObjectURL(
                    file
                ),

            duration,

            crop:
                null

        };

    }


    /* IMAGE */

    return {

        id:
            createId(),

        file,

        type:
            "image",

        name:
            file.name,

        originalUrl:
            URL.createObjectURL(
                file
            ),

        crop: {

            x: 0,

            y: 0,

            zoom: 1

        }

    };

}


/* ============================================================
   MEMORY FILE TYPE
   ============================================================ */

function getFileType(file) {

    if (
        [
            "image/jpeg",
            "image/png",
            "image/webp"
        ].includes(
            file.type
        )
    ) {

        return "image";

    }


    if (
        [
            "video/mp4",
            "video/webm"
        ].includes(
            file.type
        )
    ) {

        return "video";

    }


    return null;

}


/* ============================================================
   VIDEO DURATION
   ============================================================ */

function getVideoDuration(file) {

    return new Promise(
        resolve => {

            const video =
                document.createElement(
                    "video"
                );


            const url =
                URL.createObjectURL(
                    file
                );


            video.preload =
                "metadata";


            video.onloadedmetadata =
                () => {

                    const duration =
                        video.duration;


                    URL.revokeObjectURL(
                        url
                    );


                    resolve(
                        duration
                    );

                };


            video.onerror =
                () => {

                    URL.revokeObjectURL(
                        url
                    );


                    resolve(
                        Infinity
                    );

                };


            video.src =
                url;

        }
    );

}


/* ============================================================
   RENDER SELECTION
   ============================================================ */

function renderSelection() {

    if (
        !el.selection ||
        !el.selectionGrid
    ) {
        return;
    }


    el.selectionGrid.replaceChildren();


    if (
        !state.selection.length
    ) {

        el.selection.hidden =
            true;

        return;

    }


    el.selection.hidden =
        false;


    state.selection.forEach(
        memory => {

            const card =
                document.createElement(
                    "article"
                );


            card.className =
                "guest-selection-card";


            card.dataset.selectionId =
                memory.id;


            /* IMAGE */

            if (
                memory.type ===
                "image"
            ) {

                const image =
                    document.createElement(
                        "img"
                    );


                image.src =
                    memory.originalUrl;


                image.alt =
                    "Fotografía seleccionada";


                applyCropPreview(
                    image,
                    memory.crop
                );


                card.appendChild(
                    image
                );

            }


            /* VIDEO */

            if (
                memory.type ===
                "video"
            ) {

                const video =
                    document.createElement(
                        "video"
                    );


                video.src =
                    memory.originalUrl;


                video.muted =
                    true;


                video.playsInline =
                    true;


                video.preload =
                    "metadata";


                card.appendChild(
                    video
                );


                const badge =
                    document.createElement(
                        "span"
                    );


                badge.className =
                    "guest-selection-card__video";


                badge.textContent =
                    `${formatDuration(
                        memory.duration
                    )} · Vídeo`;


                card.appendChild(
                    badge
                );

            }


            /* REMOVE */

            const remove =
                document.createElement(
                    "button"
                );


            remove.type =
                "button";


            remove.className =
                "guest-selection-card__remove";


            remove.dataset.removeSelection =
                memory.id;


            remove.setAttribute(
                "aria-label",
                "Quitar recuerdo"
            );


            remove.textContent =
                "×";


            card.appendChild(
                remove
            );


            /* OVERLAY */

            const overlay =
                document.createElement(
                    "div"
                );


            overlay.className =
                "guest-selection-card__overlay";


            /* CROP BUTTON */

            if (
                memory.type ===
                "image"
            ) {

                const adjust =
                    document.createElement(
                        "button"
                    );


                adjust.type =
                    "button";


                adjust.className =
                    "guest-selection-card__action";


                adjust.dataset.crop =
                    memory.id;


                adjust.textContent =
                    "Ajustar";


                overlay.appendChild(
                    adjust
                );

            }


            /* ORIGINAL */

            const original =
                document.createElement(
                    "button"
                );


            original.type =
                "button";


            original.className =
                "guest-selection-card__action";


            original.dataset.previewOriginal =
                memory.id;


            original.textContent =
                "Original";


            overlay.appendChild(
                original
            );


            card.appendChild(
                overlay
            );


            el.selectionGrid.appendChild(
                card
            );

        }
    );

}


/* ============================================================
   SELECTION CLICK
   ============================================================ */

function handleSelectionClick(event) {

    /* REMOVE */

    const remove =
        event.target.closest(
            "[data-remove-selection]"
        );


    if (remove) {

        removeFromSelection(
            remove.dataset
                .removeSelection
        );

        return;

    }


    /* CROP */

    const crop =
        event.target.closest(
            "[data-crop]"
        );


    if (crop) {

        openCrop(
            crop.dataset.crop
        );

        return;

    }


    /* ORIGINAL */

    const original =
        event.target.closest(
            "[data-preview-original]"
        );


    if (original) {

        const memory =
            state.selection.find(
                item =>
                    item.id ===
                    original.dataset
                        .previewOriginal
            );


        if (memory) {

            openLightbox(
                memory
            );

        }

    }

}


/* ============================================================
   REMOVE SELECTION
   ============================================================ */

function removeFromSelection(id) {

    const memory =
        state.selection.find(
            item =>
                item.id === id
        );


    if (!memory) {
        return;
    }


    revokeBlob(
        memory.originalUrl
    );


    state.selection =
        state.selection.filter(
            item =>
                item.id !== id
        );


    renderSelection();

    updateLimit();

}


/* ============================================================
   CLEAR SELECTION
   ============================================================ */

function clearSelection() {

    state.selection.forEach(
        memory => {

            revokeBlob(
                memory.originalUrl
            );

        }
    );


    state.selection = [];


    renderSelection();

    updateLimit();

}


/* ============================================================
   CROP OPEN
   ============================================================ */

function openCrop(id) {

    const memory =
        state.selection.find(
            item =>
                item.id === id
        );


    if (
        !memory ||
        memory.type !== "image"
    ) {
        return;
    }


    state.crop.memoryId =
        id;


    state.crop.zoom =
        memory.crop?.zoom || 1;


    /*
     * crop.x/y estão normalizados.
     * Aqui voltamos para pixels depois
     * de conhecer o tamanho do stage.
     */

    state.crop.x = 0;

    state.crop.y = 0;

    state.crop.dragging =
        false;


    el.cropZoom.value =
        state.crop.zoom;


    el.cropImage.onload =
        () => {

            initializeCropImage(
                memory
            );

        };


    el.cropImage.src =
        memory.originalUrl;


    openModal(
        el.cropModal
    );

}


/* ============================================================
   INITIALIZE CROP
   ============================================================ */

function initializeCropImage(
    memory
) {

    const stageSize =
        el.cropStage
            .getBoundingClientRect()
            .width;


    const naturalWidth =
        el.cropImage
            .naturalWidth;


    const naturalHeight =
        el.cropImage
            .naturalHeight;


    if (
        !stageSize ||
        !naturalWidth ||
        !naturalHeight
    ) {
        return;
    }


    const coverScale =
        Math.max(

            stageSize /
            naturalWidth,

            stageSize /
            naturalHeight

        );


    state.crop.baseWidth =
        naturalWidth *
        coverScale;


    state.crop.baseHeight =
        naturalHeight *
        coverScale;


    /*
     * Recupera posição normalizada.
     */

    state.crop.x =
        (
            memory.crop?.x || 0
        ) *
        stageSize;


    state.crop.y =
        (
            memory.crop?.y || 0
        ) *
        stageSize;


    clampCropPosition();

    updateCropTransform();

}


/* ============================================================
   CROP ZOOM
   ============================================================ */

function handleZoom(event) {

    state.crop.zoom =
        Number(
            event.target.value
        );


    clampCropPosition();

    updateCropTransform();

}


/* ============================================================
   CROP DRAG START
   ============================================================ */

function startCropDrag(event) {

    if (
        !state.crop.memoryId
    ) {
        return;
    }


    state.crop.dragging =
        true;


    state.crop.pointerId =
        event.pointerId;


    state.crop.startPointerX =
        event.clientX;


    state.crop.startPointerY =
        event.clientY;


    state.crop.startX =
        state.crop.x;


    state.crop.startY =
        state.crop.y;


    el.cropStage
        .setPointerCapture(
            event.pointerId
        );

}


/* ============================================================
   CROP DRAG MOVE
   ============================================================ */

function moveCrop(event) {

    if (
        !state.crop.dragging ||
        event.pointerId !==
        state.crop.pointerId
    ) {
        return;
    }


    const deltaX =
        event.clientX -
        state.crop.startPointerX;


    const deltaY =
        event.clientY -
        state.crop.startPointerY;


    state.crop.x =
        state.crop.startX +
        deltaX;


    state.crop.y =
        state.crop.startY +
        deltaY;


    clampCropPosition();

    updateCropTransform();

}


/* ============================================================
   CROP DRAG STOP
   ============================================================ */

function stopCropDrag(event) {

    if (
        event.pointerId !==
        state.crop.pointerId
    ) {
        return;
    }


    state.crop.dragging =
        false;


    try {

        el.cropStage
            .releasePointerCapture(
                event.pointerId
            );

    } catch {
        /* ignore */
    }


    state.crop.pointerId =
        null;

}


/* ============================================================
   CLAMP CROP
   ============================================================ */

function clampCropPosition() {

    const stageSize =
        el.cropStage
            .getBoundingClientRect()
            .width;


    if (!stageSize) {
        return;
    }


    const width =
        state.crop.baseWidth *
        state.crop.zoom;


    const height =
        state.crop.baseHeight *
        state.crop.zoom;


    const maxX =
        Math.max(
            0,
            (
                width -
                stageSize
            ) / 2
        );


    const maxY =
        Math.max(
            0,
            (
                height -
                stageSize
            ) / 2
        );


    state.crop.x =
        clamp(
            state.crop.x,
            -maxX,
            maxX
        );


    state.crop.y =
        clamp(
            state.crop.y,
            -maxY,
            maxY
        );

}


/* ============================================================
   UPDATE CROP TRANSFORM
   ============================================================ */

function updateCropTransform() {

    el.cropImage.style.width =
        `${state.crop.baseWidth}px`;


    el.cropImage.style.height =
        `${state.crop.baseHeight}px`;


    el.cropImage.style.transform = `
        translate(
            calc(-50% + ${state.crop.x}px),
            calc(-50% + ${state.crop.y}px)
        )
        scale(${state.crop.zoom})
    `;

}


/* ============================================================
   CONFIRM CROP
   ============================================================ */

function confirmCrop() {

    const memory =
        state.selection.find(
            item =>
                item.id ===
                state.crop.memoryId
        );


    if (!memory) {

        closeCrop();

        return;

    }


    const stageSize =
        el.cropStage
            .getBoundingClientRect()
            .width;


    memory.crop = {

        x:
            stageSize
                ? state.crop.x /
                stageSize
                : 0,

        y:
            stageSize
                ? state.crop.y /
                stageSize
                : 0,

        zoom:
            state.crop.zoom

    };


    closeCrop();

    renderSelection();


    showToast(
        "Encuadre guardado",
        "Así se mostrará esta fotografía en la galería."
    );

}


/* ============================================================
   APPLY CROP PREVIEW
   ============================================================ */

function applyCropPreview(
    image,
    crop
) {

    if (!crop) {
        return;
    }


    image.style.objectFit =
        "cover";


    /*
     * Como preview visual usamos
     * object-position + zoom.
     *
     * O crop definitivo continua sendo
     * salvo separadamente.
     */

    const positionX =
        clamp(
            50 +
            (
                crop.x || 0
            ) *
            100,

            0,
            100
        );


    const positionY =
        clamp(
            50 +
            (
                crop.y || 0
            ) *
            100,

            0,
            100
        );


    image.style.objectPosition = `${positionX}% ${positionY}%`;
    image.style.transformOrigin = image.style.objectPosition;


    image.style.transform =
        `scale(${crop.zoom || 1})`;

}


/* ============================================================
   CLOSE CROP
   ============================================================ */

function closeCrop() {

    closeModal(
        el.cropModal
    );


    state.crop.memoryId =
        null;


    state.crop.dragging =
        false;

}


/* ============================================================
   CROP — UI <-> DATABASE
   ============================================================ */

function toDatabaseCrop(crop) {

    if (!crop) {
        return null;
    }


    return {

        x: clamp(
            50 + Number(crop.x || 0) * 100,
            0,
            100
        ),

        y: clamp(
            50 + Number(crop.y || 0) * 100,
            0,
            100
        ),

        zoom: clamp(
            Number(crop.zoom || 1),
            1,
            3
        )

    };

}


function fromDatabaseCrop(crop) {

    if (!crop) {
        return null;
    }


    return {

        x:
            (
                Number(crop.x ?? 50) -
                50
            ) / 100,

        y:
            (
                Number(crop.y ?? 50) -
                50
            ) / 100,

        zoom:
            clamp(
                Number(crop.zoom ?? 1),
                1,
                3
            )

    };

}


/* ============================================================
   SEND MEMORIES
   ============================================================ */

function pendingCount() {
    return state.memories.filter(item => item.status === "pending").length;
}

function displayMemory(memory) {
    return { ...memory, crop: memory.type === "image" ? fromDatabaseCrop(memory.crop) : null };
}

async function readMemories() {
    return (await getGuestMemories(state.user.id)).map(displayMemory);
}

let syncing = false;

function setBusy(value) {
    syncing = value;
    for (const button of [el.sendMemories, el.refresh, el.confirmDelete, el.clearSelection]) {
        if (button) button.disabled = value;
    }
    el.memoryInput.disabled = value || getAvailableSlots() === 0;
    el.selectionGrid.inert = value;
}

async function refreshMemories() {
    if (syncing || !state.user) return;
    setBusy(true);
    try {
        state.memories = await readMemories();
        renderMemories();
        updateLimit();
        showToast("Estado actualizado", "Ya puedes consultar tus recuerdos.");
    } catch {
        showToast("No pudimos actualizar", "Conservamos los últimos datos. Vuelve a intentarlo.");
    } finally {
        setBusy(false);
    }
}

async function sendMemories() {
    if (syncing || !state.selection.length || !state.profile || !state.user) return;
    setBusy(true);
    const sent = new Set();
    let full = false;
    try {
        for (const memory of [...state.selection]) {
            if (pendingCount() >= CONFIG.maxMemories) {
                full = true;
                break;
            }
            try {
                const saved = await uploadGuestMemory(state.user.id, {
                    file: memory.file, type: memory.type, duration: memory.duration || null,
                    crop: memory.type === "image" ? toDatabaseCrop(memory.crop) : null
                });
                state.memories.unshift(displayMemory(saved));
                sent.add(memory.id);
                revokeBlob(memory.originalUrl);
            } catch (error) {
                if (error.code === "GUEST_MEMORY_LIMIT_REACHED") {
                    full = true;
                    break;
                }
            }
        }
        // El identificador de selección no coincide con el identificador de la fila.
        state.selection = state.selection.filter(item => !sent.has(item.id));
        if (state.selection.length) {
            try { state.memories = await readMemories(); } catch { /* el último estado sigue en pantalla */ }
        }
        renderSelection();
        renderMemories();
        updateLimit();
        if (full) showLimitToast();
        else if (state.selection.length) {
            showToast(sent.size ? "Envío parcial" : "No pudimos enviar tus recuerdos",
                "Conservamos la selección pendiente. Actualiza el estado antes de volver a intentarlo.");
        } else {
            showToast("Recuerdos recibidos", "Los novios los revisarán antes de publicarlos.");
        }
    } finally {
        setBusy(false);
    }
}

function renderMemories() {

    if (
        !el.memoriesGrid ||
        !el.memoriesEmpty
    ) {
        return;
    }


    el.memoriesGrid.replaceChildren();


    const hasMemories =
        state.memories.length > 0;


    el.memoriesEmpty.hidden =
        hasMemories;


    el.memoriesGrid.hidden =
        !hasMemories;


    let pending = 0;

    let approved = 0;


    state.memories.forEach(
        memory => {

            if (
                memory.status ===
                "pending"
            ) {

                pending++;

            }


            if (
                memory.status ===
                "approved"
            ) {

                approved++;

            }


            const card =
                createMemoryCard(
                    memory
                );


            el.memoriesGrid.appendChild(
                card
            );

        }
    );


    el.pendingCount.textContent =
        pending;


    el.approvedCount.textContent =
        approved;

}


/* ============================================================
   CREATE MEMORY CARD
   ============================================================ */

function createMemoryCard(memory) {

    const article =
        document.createElement(
            "article"
        );


    article.className =
        "guest-memory";


    article.dataset.memoryId =
        memory.id;


    /* IMAGE */

    if (
        memory.type === "image" &&
        hasUsableUrl(
            memory.originalUrl
        )
    ) {

        const image =
            document.createElement(
                "img"
            );


        image.src =
            memory.originalUrl;


        image.alt =
            "Recuerdo compartido";


        applyCropPreview(
            image,
            memory.crop
        );


        article.appendChild(
            image
        );

    }


    /* VIDEO */

    else if (
        memory.type === "video" &&
        hasUsableUrl(
            memory.originalUrl
        )
    ) {

        const video =
            document.createElement(
                "video"
            );


        video.src =
            memory.originalUrl;


        video.muted =
            true;


        video.playsInline =
            true;


        video.preload =
            "metadata";


        article.appendChild(
            video
        );


        const play =
            document.createElement(
                "span"
            );


        play.className =
            "guest-memory__play";


        play.innerHTML = `
            <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
            >
                <path d="M9 7l8 5-8 5Z"></path>
            </svg>
        `;


        article.appendChild(
            play
        );

    }


    /* FALLBACK */

    else {

        const fallback =
            document.createElement(
                "div"
            );


        fallback.className =
            "guest-memory__fallback";


        fallback.innerHTML = `
            <span>SJ</span>
        `;


        article.appendChild(
            fallback
        );

    }


    /* STATUS */

    const status =
        document.createElement(
            "span"
        );


    status.className =
        `guest-memory__status guest-memory__status--${memory.status}`;


    status.textContent = memory.status === "approved"
        ? (memory.published ? "Publicado" : "Aprobado · sin publicar")
        : memory.status === "returned" ? "Retirado"
        : memory.uploadComplete === false ? "Envío incompleto" : "Pendiente";


    article.appendChild(
        status
    );


    /*
     * EXCLUSÃO SOMENTE PENDING
     */

    if (memory.status === "pending" || memory.status === "returned") {

        const remove =
            document.createElement(
                "button"
            );


        remove.type =
            "button";


        remove.className =
            "guest-memory__delete";


        remove.dataset.deleteMemory =
            memory.id;


        remove.setAttribute(
            "aria-label",
            "Eliminar recuerdo pendiente"
        );


        remove.textContent =
            "×";


        article.appendChild(
            remove
        );

    }


    return article;

}


/* ============================================================
   MEMORY CLICK
   ============================================================ */

function handleMemoryClick(event) {

    const deleteButton =
        event.target.closest(
            "[data-delete-memory]"
        );


    if (deleteButton) {

        event.stopPropagation();


        requestDelete(
            deleteButton.dataset
                .deleteMemory
        );


        return;

    }


    const card =
        event.target.closest(
            "[data-memory-id]"
        );


    if (!card) {
        return;
    }


    const memory =
        state.memories.find(
            item =>
                item.id ===
                card.dataset.memoryId
        );


    if (!memory) {
        return;
    }


    openLightbox(
        memory
    );

}


/* ============================================================
   REQUEST DELETE
   ============================================================ */

function requestDelete(id) {

    const memory =
        state.memories.find(
            item =>
                item.id === id
        );


    if (!memory) {
        return;
    }


    /*
     * REGRA:
     *
     * Approved não pode ser eliminado
     * pelo convidado.
     */

    if (!["pending", "returned"].includes(memory.status)) {

        showToast(
            "Recuerdo publicado",
            "Los recuerdos aprobados ya no pueden eliminarse desde tu espacio."
        );

        return;

    }


    state.deleteId =
        id;


    openModal(
        el.deleteModal
    );

}


/* ============================================================
   DELETE MEMORY
   ============================================================ */

async function deleteMemory() {
    if (syncing || !state.user) return;
    const memory = state.memories.find(item => item.id === state.deleteId);
    if (!memory || !["pending", "returned"].includes(memory.status)) {
        closeDeleteModal();
        return;
    }
    setBusy(true);
    try {
        const cleaned = await deletePendingMemory(state.user.id, memory.id);
        state.memories = state.memories.filter(item => item.id !== memory.id);
        revokeBlob(memory.originalUrl);
        showToast("Recuerdo retirado", cleaned
            ? "Tu colección se ha actualizado."
            : "El archivo privado queda pendiente de limpieza.");
    } catch {
        try { state.memories = await readMemories(); } catch { /* conservar los datos */ }
        showToast("No se pudo confirmar la eliminación", "Actualiza el estado e inténtalo de nuevo.");
    } finally {
        closeDeleteModal();
        renderMemories();
        updateLimit();
        setBusy(false);
    }
}

function closeDeleteModal() {

    closeModal(
        el.deleteModal
    );


    state.deleteId =
        null;

}


/* ============================================================
   LIGHTBOX
   ============================================================ */

function openLightbox(memory) {

    if (
        !hasUsableUrl(
            memory.originalUrl
        )
    ) {

        showToast(
            "Vista no disponible",
            "Actualiza el estado. Si el envío se interrumpió, retíralo e inténtalo de nuevo."
        );

        return;

    }


    /*
     * ORIGINAL.
     *
     * Nunca aplicamos crop aqui.
     */


    el.lightboxImage.hidden =
        true;


    el.lightboxVideo.hidden =
        true;


    el.lightboxVideo.pause();


    el.lightboxVideo.removeAttribute(
        "src"
    );


    if (
        memory.type ===
        "image"
    ) {

        el.lightboxImage.src =
            memory.originalUrl;


        el.lightboxImage.hidden =
            false;

    }


    if (
        memory.type ===
        "video"
    ) {

        el.lightboxVideo.src =
            memory.originalUrl;


        el.lightboxVideo.hidden =
            false;

    }


    el.lightboxOwner.textContent =
        state.profile?.name ||
        "Invitado";


    openModal(
        el.lightbox
    );

}


/* ============================================================
   CLOSE LIGHTBOX
   ============================================================ */

function closeLightbox() {

    el.lightboxVideo.pause();


    closeModal(
        el.lightbox
    );

}


/* ============================================================
   UPDATE LIMIT
   ============================================================ */

function updateLimit() {

    const stored = pendingCount();


    const selected =
        state.selection.length;


    const total =
        stored +
        selected;


    const remaining =
        Math.max(
            0,

            CONFIG.maxMemories -
            total
        );


    /* MAIN NUMBER */

    el.memoryTotal.textContent =
        String(
            stored
        ).padStart(
            2,
            "0"
        );


    /* BAR */

    const percentage =
        Math.min(
            100,

            (
                stored /
                CONFIG.maxMemories
            ) *
            100
        );


    el.memoryLimitBar.style.width =
        `${percentage}%`;


    /* LIMIT */

    if (
        remaining === 0
    ) {

        el.limitMessage.textContent =
            "Las fotos y los vídeos aprobados liberan espacio automáticamente. Actualiza el estado para comprobarlo.";


        el.uploadAvailability.textContent =
            "Sin espacios disponibles";


        el.uploadDropzone.classList.add(
            "is-disabled"
        );


        el.memoryInput.disabled =
            true;

    } else {

        el.limitMessage.textContent =
            "Puedes tener hasta 10 recuerdos pendientes. Los aprobados dejan espacio para otros.";


        el.uploadAvailability.textContent =
            `${remaining} ${remaining === 1
                ? "espacio disponible"
                : "espacios disponibles"
            }`;


        el.uploadDropzone.classList.remove(
            "is-disabled"
        );


        el.memoryInput.disabled =
            false;

    }

}


/* ============================================================
   AVAILABLE SLOTS
   ============================================================ */

function getAvailableSlots() {

    return Math.max(

        0,

        CONFIG.maxMemories -
        pendingCount() -
        state.selection.length

    );

}


/* ============================================================
   LIMIT TOAST
   ============================================================ */

function showLimitToast() {

    showToast(
        "Límite alcanzado",
        "Puedes tener hasta 10 recuerdos pendientes a la vez. Actualiza el estado o retira uno de los pendientes."
    );

}


/* ============================================================
   MODALS
   ============================================================ */

function openModal(modal) {

    if (!modal) {
        return;
    }


    modal.hidden =
        false;


    modal.setAttribute(
        "aria-hidden",
        "false"
    );


    document.body
        .classList
        .add(
            "guest-modal-open"
        );


    requestAnimationFrame(
        () => {

            modal.classList.add(
                "is-open"
            );


            requestAnimationFrame(
                () => {

                    modal.classList.add(
                        "is-visible"
                    );

                }
            );

        }
    );

}


function closeModal(modal) {

    if (!modal) {
        return;
    }


    modal.classList.remove(
        "is-visible"
    );


    setTimeout(
        () => {

            modal.classList.remove(
                "is-open"
            );


            modal.hidden =
                true;


            modal.setAttribute(
                "aria-hidden",
                "true"
            );


            const openModal =
                document.querySelector(
                    ".guest-modal.is-open"
                );


            if (!openModal) {

                document.body
                    .classList
                    .remove(
                        "guest-modal-open"
                    );

            }

        },

        350
    );

}


/* ============================================================
   TOAST
   ============================================================ */

function showToast(
    title,
    message
) {

    if (!el.toast) {
        return;
    }


    clearTimeout(
        state.toastTimer
    );


    el.toastTitle.textContent =
        title;


    el.toastMessage.textContent =
        message;


    el.toast.hidden =
        false;


    requestAnimationFrame(
        () => {

            requestAnimationFrame(
                () => {

                    el.toast.classList.add(
                        "is-visible"
                    );

                }
            );

        }
    );


    state.toastTimer =
        setTimeout(
            () => {

                el.toast.classList.remove(
                    "is-visible"
                );


                setTimeout(
                    () => {

                        el.toast.hidden =
                            true;

                    },

                    350
                );

            },

            5000
        );

}


/* ============================================================
   KEYBOARD
   ============================================================ */

function handleKeyboard(event) {

    if (
        event.key !==
        "Escape"
    ) {
        return;
    }


    if (
        el.cropModal &&
        !el.cropModal.hidden
    ) {

        closeCrop();

        return;

    }


    if (
        el.deleteModal &&
        !el.deleteModal.hidden
    ) {

        closeDeleteModal();

        return;

    }


    if (
        el.lightbox &&
        !el.lightbox.hidden
    ) {

        closeLightbox();

        return;

    }


    if (
        el.profileEditor &&
        !el.profileEditor.hidden
    ) {

        closeProfileEditor();

    }

}


/* ============================================================
   HELPERS
   ============================================================ */

function clamp(
    value,
    min,
    max
) {

    return Math.min(

        Math.max(
            value,
            min
        ),

        max

    );

}


function formatDuration(seconds) {

    const safe =
        Math.max(
            0,
            Math.round(
                seconds || 0
            )
        );


    return `0:${String(
        safe
    ).padStart(
        2,
        "0"
    )}`;

}


function createId() {

    if (
        window.crypto &&
        typeof crypto.randomUUID ===
        "function"
    ) {

        return crypto.randomUUID();

    }


    return (
        Date.now()
            .toString(36) +

        Math.random()
            .toString(36)
            .slice(2)
    );

}


function revokeBlob(url) {

    if (
        typeof url ===
        "string" &&

        url.startsWith(
            "blob:"
        )
    ) {

        try {

            URL.revokeObjectURL(
                url
            );

        } catch {
            /* ignore */
        }

    }

}


function hasUsableUrl(url) {

    return (
        typeof url ===
        "string" &&

        url.length > 0
    );

}
