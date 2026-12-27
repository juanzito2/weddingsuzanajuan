const pending = new Map();
export function preloadComponent(path) {
    if (!pending.has(path)) {
        pending.set(path, fetch(path + "?v=royal-performance-2").then(response => {
            if (!response.ok) throw new Error(`HTTP ${response.status}: ${path}`);
            return response.text();
        }).catch(() => null));
    }
    return pending.get(path);
}

export async function loadComponent(
componentPath,
containerId
) {


try {

    const container =
        document.getElementById(containerId);


    if (!container) {

        throw new Error(
            `Container "${containerId}" não encontrado.`
        );

    }


    let html = await preloadComponent(componentPath);
    pending.delete(componentPath);
    if (html === null) {
        const response = await fetch(componentPath + "?v=royal-performance-2");
        if (!response.ok) throw new Error(`HTTP ${response.status}: ${componentPath}`);
        html = await response.text();
    }

    const template =
        document.createElement("template");


    template.innerHTML =
        html.trim();


    const content =
        template.content.cloneNode(true);


    container.appendChild(content);


    console.log(
        `✓ Componente carregado: ${componentPath}`
    );


    return true;


} catch (error) {

    console.error(
        "❌ Erro no Component Loader:",
        error
    );


    return false;

}


}
