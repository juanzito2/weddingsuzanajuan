export function initGalleryLightbox(root) {
    const buttons = [...root.querySelectorAll('.og-photo')]
        .sort((a, b) => Number(a.dataset.galleryIndex) - Number(b.dataset.galleryIndex));
    const box = root.querySelector('.og-lightbox');
    if (!box || !buttons.length) return;
    const img = box.querySelector('.og-lightbox__image');
    const counter = box.querySelector('.og-lightbox__counter');
    const close = box.querySelector('.og-lightbox__close');
    const prev = box.querySelector('.og-lightbox__prev');
    const next = box.querySelector('.og-lightbox__next');
    let index = 0, returnFocus = null, touch = null, cleanup = 0;
    const isOpen = () => box.classList.contains('is-open');

    function show(n) {
        clearTimeout(cleanup);
        index = (n + buttons.length) % buttons.length;
        const source = buttons[index].querySelector('img');
        img.alt = source.alt;
        img.src = source.dataset.fullSrc || source.dataset.previewSrc || source.currentSrc || source.src;
        counter.textContent = `${String(index + 1).padStart(2, '0')} / ${String(buttons.length).padStart(2, '0')}`;
    }
    function open(n) {
        returnFocus = document.activeElement;
        show(n);
        box.inert = false;
        box.setAttribute('aria-hidden', 'false');
        box.classList.add('is-open');
        document.body.classList.add('og-lightbox-open');
        close.focus({ preventScroll: true });
    }
    function hide() {
        if (!isOpen()) return;
        box.classList.remove('is-open');
        box.setAttribute('aria-hidden', 'true');
        box.inert = true;
        document.body.classList.remove('og-lightbox-open');
        returnFocus?.focus({ preventScroll: true });
        // Wait for fade-out, then release the image reference.
        cleanup = setTimeout(() => { if (!isOpen()) img.removeAttribute('src'); }, 300);
    }

    buttons.forEach((button, n) => button.addEventListener('click', () => open(n)));
    close.addEventListener('click', hide);
    prev.addEventListener('click', () => show(index - 1));
    next.addEventListener('click', () => show(index + 1));
    box.addEventListener('click', e => {
        if (e.target === box || e.target === box.querySelector('.og-lightbox__stage')) hide();
    });
    document.addEventListener('keydown', e => {
        if (!isOpen()) return;
        if (e.key === 'Escape') hide();
        if (e.key === 'ArrowLeft') show(index - 1);
        if (e.key === 'ArrowRight') show(index + 1);
        if (e.key === 'Tab') {
            const focusable = [close, prev, next];
            const current = focusable.indexOf(document.activeElement);
            if (e.shiftKey && current <= 0) { e.preventDefault(); next.focus(); }
            else if (!e.shiftKey && (current === 2 || current === -1)) { e.preventDefault(); close.focus(); }
        }
    });
    box.addEventListener('touchstart', e => {
        touch = [e.changedTouches[0].clientX, e.changedTouches[0].clientY];
    }, { passive: true });
    box.addEventListener('touchend', e => {
        if (!touch) return;
        const dx = e.changedTouches[0].clientX - touch[0];
        const dy = e.changedTouches[0].clientY - touch[1];
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) show(index + (dx < 0 ? 1 : -1));
        touch = null;
    }, { passive: true });
    box.addEventListener('touchcancel', () => { touch = null; }, { passive: true });
}
