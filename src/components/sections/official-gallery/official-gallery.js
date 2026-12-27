import { initGalleryLightbox } from './lightbox/lightbox.js?v=2';

// Only nearby chapters retain decoded previews. The full photo is requested
// exclusively by the lightbox. A wider unload margin avoids flicker on scrolling.
function initPreviewWindow(root) {
    const photos = [...root.querySelectorAll('.og-photo')];
    const getImage = photo => photo.querySelector('img[data-preview-src]');
    const load = photo => {
        const image = getImage(photo);
        if (image && !image.hasAttribute('src')) image.src = image.dataset.previewSrc;
    };
    const unload = photo => {
        const image = getImage(photo);
        if (image && !photo.contains(document.activeElement)) image.removeAttribute('src');
    };
    if (!('IntersectionObserver' in window)) {
        photos.forEach(photo => { const image = getImage(photo); if (image) image.loading = 'lazy'; load(photo); });
        return;
    }
    const mobile = matchMedia('(max-width: 850px), (pointer: coarse)').matches;
    const loadObserver = new IntersectionObserver(entries => {
        for (const entry of entries) if (entry.isIntersecting) load(entry.target);
    }, { rootMargin: mobile ? '450px 0px' : '700px 0px' });
    const unloadObserver = new IntersectionObserver(entries => {
        for (const entry of entries) if (!entry.isIntersecting) unload(entry.target);
    }, { rootMargin: mobile ? '950px 0px' : '1400px 0px' });
    photos.forEach(photo => {
        loadObserver.observe(photo);
        unloadObserver.observe(photo);
        photo.addEventListener('focusin', () => load(photo));
    });
}

export function initOfficialGallery() {
    const root = document.getElementById('official-gallery');
    if (!root || root.dataset.initialized === 'true') return;
    root.dataset.initialized = 'true';

    const reveal = [...root.querySelectorAll('.og-reveal')];
    if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        reveal.forEach(el => el.classList.add('is-visible'));
    } else {
        const observer = new IntersectionObserver(entries => {
            for (const entry of entries) if (entry.isIntersecting) {
                entry.target.classList.add('is-visible');
                observer.unobserve(entry.target);
            }
        }, { threshold: .08 });
        reveal.forEach(el => observer.observe(el));
    }

    // Static tiled stars are drawn in CSS instead of creating up to 453 animated nodes.
    initPreviewWindow(root);
    initGalleryLightbox(root);
    console.log('✓ Official Gallery Lite inicializada');
}
