// Royal Performance Lite: CSS animation pausing, without enumerating every
// running Web Animation. The long gallery is observed chapter by chapter.
export function initPerformance(app) {
    const observed = new WeakSet();
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
        for (const entry of entries) entry.target.classList.toggle('royal-offscreen', !entry.isIntersecting);
    }, { rootMargin: '150px 0px' }) : null;

    function register() {
        const targets = app.querySelectorAll(':scope > section[id], .og-chapter, .og-portal, .og-finale');
        for (const target of targets) {
            if (observed.has(target)) continue;
            observed.add(target);
            observer?.observe(target);
        }
    }
    new MutationObserver(register).observe(app, { childList: true });
    document.addEventListener('visibilitychange', () => {
        document.documentElement.classList.toggle('royal-tab-hidden', document.hidden);
    });
    register();
}
